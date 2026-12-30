import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))

function walk(dir, exts) {
  const out = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      out.push(...walk(full, exts))
    } else if (exts.includes(extname(entry))) {
      out.push(full)
    }
  }
  return out
}

const AUDIT_ACTION_LITERAL_RE = /(["'`])bot\.(?:text|link|command)\.[a-z-]+\1/g
const RUNTIME_PG_IMPORT_RE = /(?:^|[;\n])\s*import\s+(?:['"]pg['"]|(?!type\b)[^'";]*?\bfrom\s+['"]pg['"])/
const BOT_SCHEMA_REF_RE = /\bbot\.[a-z_]|"bot"\s*\.\s*"?[a-z_]/i

export function hasInterpolatedSqlQuery(text) {
  const matcher = /\.query\b/g
  let match

  while ((match = matcher.exec(text)) !== null) {
    let i = match.index + match[0].length
    while (i < text.length && /\s/.test(text[i])) i += 1

    if (text[i] === '<') {
      let depth = 1
      i += 1
      const limit = Math.min(text.length, i + 4000)
      while (i < limit && depth > 0) {
        if (text[i] === '=' && text[i + 1] === '>') {
          i += 2
          continue
        }
        if (text[i] === '<') depth += 1
        else if (text[i] === '>') depth -= 1
        i += 1
      }
      if (depth !== 0) continue
      while (i < text.length && /\s/.test(text[i])) i += 1
    }

    if (text[i] !== '(') continue
    i += 1
    while (i < text.length && /\s/.test(text[i])) i += 1
    if (text[i] !== '`') continue
    i += 1

    while (i < text.length) {
      if (text[i] === '\\') {
        i += 2
        continue
      }
      if (text[i] === '`') break
      if (text[i] === '$' && text[i + 1] === '{') return true
      i += 1
    }
  }

  return false
}

export function checkBackendSource(rel, text) {
  const found = []

  if (hasInterpolatedSqlQuery(text)) {
    found.push('SQL template literal interpolation (${...}) inside .query() is forbidden.')
  }

  if (/\{\s*\.\.\.\s*(?:req\.body|request\.body|body|payload)\b/.test(text)) {
    found.push('Spreading untrusted request bodies/payloads is forbidden; map fields explicitly.')
  }

  if (/\bMath\.random\s*\(/.test(text)) {
    found.push('Math.random() is forbidden in backend source; use node:crypto CSPRNG.')
  }

  if (rel !== 'backend/src/config.ts' && rel !== 'backend/src/db.ts') {
    if (/\bprocess\.env\b/.test(text)) {
      found.push('process.env may only be read in backend/src/config.ts and backend/src/db.ts.')
    }
  }

  if (rel !== 'backend/src/db.ts') {
    if (RUNTIME_PG_IMPORT_RE.test(text)) {
      found.push('Runtime pg client imports are restricted to backend/src/db.ts.')
    }
  }

  if (rel !== 'backend/src/data/botdb.ts') {
    const withoutAuditActions = text.replace(AUDIT_ACTION_LITERAL_RE, '$1$1')
    if (BOT_SCHEMA_REF_RE.test(withoutAuditActions)) {
      found.push('References to schema bot.* are restricted to backend/src/data/botdb.ts.')
    }
  }

  return found
}

export function runGuardrails() {
  const violations = []

  function fail(file, message) {
    violations.push(`${relative(repoRoot, file).replace(/\\/g, '/')}: ${message}`)
  }

  const backendSrc = walk(join(repoRoot, 'backend', 'src'), ['.ts'])
  const frontendSrc = walk(join(repoRoot, 'frontend', 'src'), ['.ts', '.tsx'])
  const htmlFiles = [
    join(repoRoot, 'frontend', 'index.html'),
    ...walk(join(repoRoot, 'frontend', 'public'), ['.html']),
  ]
  const publicDocs = [
    join(repoRoot, 'README.md'),
    ...walk(join(repoRoot, 'docs'), ['.md']),
  ]

  for (const file of [...backendSrc, ...frontendSrc]) {
    const rel = relative(repoRoot, file).replace(/\\/g, '/')
    if (rel.endsWith('.test.ts') || rel.endsWith('.test.tsx')) continue
    const text = readFileSync(file, 'utf8')

    if (/\bdangerouslySetInnerHTML\b|\.(?:innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(|\bdocument\.write\s*\(|\beval\s*\(|\bnew\s+Function\s*\(/.test(text)) {
      fail(file, 'Forbidden XSS or dynamic code execution sink detected.')
    }

    if (/\bAccess-Control-Allow-Origin['"`\s,:]*\*/i.test(text)) {
      fail(file, 'Wildcard Access-Control-Allow-Origin is forbidden.')
    }

    if (/\b(?:localStorage|sessionStorage)\.setItem\s*\(\s*['"`][^'"`]*(?:token|jwt|session|secret|key)/i.test(text)) {
      fail(file, 'Storing tokens, sessions, or secrets in Web Storage is forbidden.')
    }
  }

  for (const file of backendSrc) {
    const rel = relative(repoRoot, file).replace(/\\/g, '/')
    const text = readFileSync(file, 'utf8')
    for (const message of checkBackendSource(rel, text)) {
      fail(file, message)
    }
  }

  for (const file of htmlFiles) {
    const text = readFileSync(file, 'utf8')
    if (/<style\b|\sstyle\s*=/i.test(text)) {
      fail(file, 'Inline <style> or style="" in static HTML violates strict style-src \'self\' CSP.')
    }
  }

  for (const file of publicDocs) {
    const text = readFileSync(file, 'utf8')
    if (/\bdev docs\/|\bDEC-\d+\b|\bT-P\d+-\d+\b|\bLEGACY_MAP\b/.test(text)) {
      fail(file, 'Public documentation must not reference internal plan IDs or dev docs paths.')
    }
  }

  return {
    violations,
    counts: {
      backend: backendSrc.length,
      frontend: frontendSrc.length,
      html: htmlFiles.length,
      docs: publicDocs.length,
    },
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { violations, counts } = runGuardrails()
  if (violations.length > 0) {
    console.error('Security guardrails failed:')
    for (const v of violations) {
      console.error(`  - ${v}`)
    }
    process.exit(1)
  }

  console.log(
    `Security guardrails passed (${counts.backend} backend files, ${counts.frontend} frontend files, ${counts.html} HTML files, ${counts.docs} public docs).`,
  )
}
