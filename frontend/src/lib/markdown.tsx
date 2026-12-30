import type { ReactNode } from 'react'

// A small, safe Markdown reader for Help Desk posts (S25). It never builds an
// HTML string: every node is a React element, so raw HTML in the text shows as
// text. Only http(s) links become links; pictures become links, never images.

function safeHref(target: string): string | null {
  const value = target.trim()
  // eslint-disable-next-line no-control-regex
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return null
  try {
    const parsed = new URL(value)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return null
    }
    if (parsed.username || parsed.password || /["'<>`\s\\]/.test(parsed.hostname)) {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function inline(text: string, keyPrefix = 'i'): ReactNode[] {
  const pattern =
    /`([^`]+)`|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\n]+)\*|_([^_\n]+)_|!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)/g

  const nodes: ReactNode[] = []
  let last = 0
  let match: RegExpExecArray | null
  let index = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))

    const key = `${keyPrefix}-${index++}`
    const [, code, bold1, bold2, strike, italic1, italic2, imageAlt, imageUrl, linkText, linkUrl] =
      match

    if (code !== undefined) {
      nodes.push(<code key={key}>{code}</code>)
    } else if (bold1 !== undefined || bold2 !== undefined) {
      nodes.push(<strong key={key}>{inline(bold1 ?? bold2 ?? '', key)}</strong>)
    } else if (strike !== undefined) {
      nodes.push(<del key={key}>{inline(strike, key)}</del>)
    } else if (italic1 !== undefined || italic2 !== undefined) {
      nodes.push(<em key={key}>{inline(italic1 ?? italic2 ?? '', key)}</em>)
    } else if (imageUrl !== undefined) {
      const href = safeHref(imageUrl)
      nodes.push(
        href ? (
          <a key={key} href={href} rel="noopener noreferrer nofollow" target="_blank">
            {imageAlt?.trim() || imageUrl}
          </a>
        ) : (
          imageAlt ?? ''
        ),
      )
    } else if (linkUrl !== undefined) {
      const href = safeHref(linkUrl)
      nodes.push(
        href ? (
          <a key={key} href={href} rel="noopener noreferrer nofollow" target="_blank">
            {inline(linkText ?? '', key)}
          </a>
        ) : (
          linkText ?? ''
        ),
      )
    }

    last = match.index + match[0].length
  }

  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

type ListItem = { text: string; task?: boolean | null }

function flushParagraph(buffer: string[], out: ReactNode[], key: string) {
  if (buffer.length === 0) return
  out.push(<p key={key}>{inline(buffer.join(' '), key)}</p>)
  buffer.length = 0
}

export function renderMarkdown(source: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const out: ReactNode[] = []
  const paragraph: string[] = []
  let key = 0
  let index = 0

  const nextKey = () => `md-${key++}`

  while (index < lines.length) {
    const line = lines[index]
    const trimmed = line.trim()

    // Fenced code block.
    if (trimmed.startsWith('```')) {
      flushParagraph(paragraph, out, nextKey())
      const code: string[] = []
      index += 1
      while (index < lines.length && !lines[index].trim().startsWith('```')) {
        code.push(lines[index])
        index += 1
      }
      index += 1
      out.push(
        <pre key={nextKey()}>
          <code>{code.join('\n')}</code>
        </pre>,
      )
      continue
    }

    if (trimmed === '') {
      flushParagraph(paragraph, out, nextKey())
      index += 1
      continue
    }

    // Horizontal rule.
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph(paragraph, out, nextKey())
      out.push(<hr key={nextKey()} />)
      index += 1
      continue
    }

    // Heading.
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading) {
      flushParagraph(paragraph, out, nextKey())
      const level = Math.min(heading[1].length + 1, 4) // never larger than an h2
      const content = inline(heading[2], nextKey())
      out.push(
        level === 2 ? <h2 key={nextKey()}>{content}</h2> : level === 3 ? <h3 key={nextKey()}>{content}</h3> : <h4 key={nextKey()}>{content}</h4>,
      )
      index += 1
      continue
    }

    // Table: a header row followed by a separator row.
    if (trimmed.includes('|') && index + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[index + 1])) {
      flushParagraph(paragraph, out, nextKey())
      const split = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim())
      const header = split(trimmed)
      index += 2
      const rows: string[][] = []
      while (index < lines.length && lines[index].includes('|') && lines[index].trim() !== '') {
        rows.push(split(lines[index]))
        index += 1
      }
      out.push(
        <table key={nextKey()}>
          <thead>
            <tr>
              {header.map((cell, cellIndex) => (
                <th key={cellIndex}>{inline(cell, nextKey())}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{inline(cell, nextKey())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      )
      continue
    }

    // Blockquote.
    if (trimmed.startsWith('>')) {
      flushParagraph(paragraph, out, nextKey())
      const quoted: string[] = []
      while (index < lines.length && lines[index].trim().startsWith('>')) {
        quoted.push(lines[index].trim().replace(/^>\s?/, ''))
        index += 1
      }
      out.push(<blockquote key={nextKey()}>{inline(quoted.join(' '), nextKey())}</blockquote>)
      continue
    }

    // Unordered list and task list.
    if (/^[-*+]\s+/.test(line)) {
      flushParagraph(paragraph, out, nextKey())
      const items: ListItem[] = []
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        const item = lines[index].replace(/^\s*[-*+]\s+/, '')
        const task = /^\[( |x|X)\]\s+/.exec(item)
        items.push({
          text: task ? item.replace(/^\[( |x|X)\]\s+/, '') : item,
          task: task ? task[1].toLowerCase() === 'x' : null,
        })
        index += 1
      }
      out.push(
        <ul key={nextKey()}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>
              {item.task === null ? null : (
                <span aria-hidden="true">{item.task ? '✓ ' : '☐ '}</span>
              )}
              {inline(item.text, nextKey())}
            </li>
          ))}
        </ul>,
      )
      continue
    }

    // Ordered list.
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flushParagraph(paragraph, out, nextKey())
      const items: string[] = []
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*\d+[.)]\s+/, ''))
        index += 1
      }
      out.push(
        <ol key={nextKey()}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{inline(item, nextKey())}</li>
          ))}
        </ol>,
      )
      continue
    }

    paragraph.push(trimmed)
    index += 1
  }

  flushParagraph(paragraph, out, nextKey())
  return out
}

// The first line of a post, as plain text, for the list (S25).
export function firstLine(source: string, max = 80): string {
  const line =
    source
      .split(/\r?\n/)
      .map((value) => value.replace(/[#>*_`~\-[\]()]/g, ' ').replace(/\s+/g, ' ').trim())
      .find((value) => value.length > 0) ?? ''

  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}
