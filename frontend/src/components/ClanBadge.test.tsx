import { describe, expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ClanBadge } from './ui'

describe('ClanBadge', () => {
  test('renders the Clash API badge image when badgeUrl is provided', () => {
    const html = renderToStaticMarkup(
      <ClanBadge
        name="Blast Nation"
        badgeUrl="https://api-assets.clashofclans.com/badges/200/example.png"
        size="md"
      />,
    )

    expect(html).toContain('<img')
    expect(html).toContain('src="https://api-assets.clashofclans.com/badges/200/example.png"')
    expect(html).toContain('alt="Blast Nation clan badge"')
    expect(html).toContain('clan-badge-img--md')
  })

  test('falls back to the clan initial when badgeUrl is missing', () => {
    const html = renderToStaticMarkup(<ClanBadge name="Zen Nation" badgeUrl={null} size="lg" />)

    expect(html).not.toContain('<img')
    expect(html).toContain('clan-badge-fallback--lg')
    expect(html).toContain('>Z<')
  })

  test('falls back to N when both badgeUrl and clan name are empty', () => {
    const html = renderToStaticMarkup(<ClanBadge name="   " badgeUrl={undefined} />)

    expect(html).toContain('>N<')
  })
})
