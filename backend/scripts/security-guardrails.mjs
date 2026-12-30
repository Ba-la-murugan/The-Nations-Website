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

  if (/\.query(?:<[^>\n]+>)?\s*\(\s*`[^`]*\$\{/.test(text)) {
    fail(file, 'SQL template literal interpolation (${...}) inside .query() is forbidden.')
  }

  if (/\{\s*\.\.\.\s*(?:req\.body|request\.body|body|payload)\b/.test(text)) {
    fail(file, 'Spreading untrusted request bodies/payloads is forbidden; map fields explicitly.')
  }

  if (/\bMath\.random\s*\(/.test(text)) {
    fail(file, 'Math.random() is forbidden in backend source; use node:crypto CSPRNG.')
  }

  if (rel !== 'backend/src/config.ts' && rel !== 'backend/src/db.ts') {
    if (/\bprocess\.env\b/.test(text)) {
      fail(file, 'process.env may only be read in backend/src/config.ts and backend/src/db.ts.')
    }
  }

  if (rel !== 'backend/src/db.ts') {
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*import\s+(?!type\b).*from\s+['"]pg['"]/.test(line)) {
        fail(file, 'Runtime pg client imports are restricted to backend/src/db.ts.')
      }
    }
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

if (violations.length > 0) {
  console.error('Security guardrails failed:')
  for (const v of violations) {
    console.error(`  - ${v}`)
  }
  process.exit(1)
}

console.log(
  `Security guardrails passed (${backendSrc.length} backend files, ${frontendSrc.length} frontend files, ${htmlFiles.length} HTML files, ${publicDocs.length} public docs).`,
)
