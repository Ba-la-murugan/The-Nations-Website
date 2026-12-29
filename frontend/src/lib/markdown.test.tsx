import { describe, expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderMarkdown, firstLine } from './markdown'
import { clanLink, cleanText, normaliseTag, formatDateTime, leagueName } from './format'

describe('tags and links', () => {
  test('a tag is upper case, has a #, and reads O as zero', () => {
    expect(normaliseTag('qpgpq0rp')).toBe('#QPGPQ0RP')
    expect(normaliseTag('QPGPQORP')).toBe('#QPGPQ0RP')
    expect(normaliseTag('#qpgpq0rp')).toBe('#QPGPQ0RP')
    expect(normaliseTag('bad!')).toBeNull()
    expect(normaliseTag('')).toBeNull()
  })

  test('the join link is built from the tag without the #', () => {
    expect(clanLink('#QPGPQ0RP')).toBe(
      'https://link.clashofclans.com/en?action=OpenClanProfile&tag=QPGPQ0RP',
    )
  })

  test('names from the game are cut and cleaned', () => {
    expect(cleanText('  Blast\u0000 clan  ', 40)).toBe('Blast clan')
    expect(cleanText('a'.repeat(50), 10)).toHaveLength(10)
  })

  test('league names are shown as the site says them', () => {
    expect(leagueName('Master 1')).toBe('Master 1')
    expect(leagueName('master2')).toBe('Master 2')
    expect(leagueName('Crystal League I')).toBe('Crystal League I')
  })

  test('times are formatted in the visitor local timezone and handle invalid input', () => {
    const formatted = formatDateTime('2026-12-06T00:00:00.000Z')
    expect(formatted).toContain('2026')
    expect(formatted).toMatch(/Dec/i)
    expect(formatDateTime(null)).toBe('Unknown time')
    expect(formatDateTime('not-a-date')).toBe('Unknown time')
  })
})

describe('the Markdown reader', () => {
  test('formats the allowed kinds into elements, never HTML strings', () => {
    const html = renderToStaticMarkup(<>{renderMarkdown('# Title\n\n**bold** and _italic_')}</>)
    expect(html).toContain('<h2>Title</h2>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<em>italic</em>')
    expect(html).not.toContain('<script')
  })

  test('raw HTML shows as text', () => {
    const html = renderToStaticMarkup(<>{renderMarkdown('<script>alert(1)</script>')}</>)
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  test('only http(s) links become links', () => {
    const safe = renderToStaticMarkup(<>{renderMarkdown('[docs](https://example.com/page)')}</>)
    expect(safe).toContain('href="https://example.com/page"')
    expect(safe).toContain('rel="noopener noreferrer nofollow"')

    const unsafe = renderToStaticMarkup(<>{renderMarkdown('[click](javascript:alert(1))')}</>)
    expect(unsafe).not.toContain('href="javascript')
    expect(unsafe).toContain('click')
  })

  test('a picture becomes a link, never an image request', () => {
    const html = renderToStaticMarkup(<>{renderMarkdown('![alt](https://example.com/a.png)')}</>)
    expect(html).not.toContain('<img')
    expect(html).toContain('href="https://example.com/a.png"')
  })

  test('lists, quotes, code and tables are elements', () => {
    const html = renderToStaticMarkup(
      <>
        {renderMarkdown('- one\n- two\n\n> quote\n\n```\ncode\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |')}
      </>,
    )
    expect(html).toContain('<ul>')
    expect(html).toContain('<blockquote>')
    expect(html).toContain('<pre>')
    expect(html).toContain('<table>')
  })

  test('the list line is plain text, cut to 80 characters', () => {
    expect(firstLine('## Hello **world**')).toBe('Hello world')
    expect(firstLine('x'.repeat(120))).toHaveLength(80)
  })
})
