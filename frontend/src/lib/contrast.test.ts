import { expect, test } from 'vitest'

// NFR-06: every text colour is measured against its own background in both
// themes. The values are DESIGN.md's; the table with the numbers is in
// dev docs/DESIGN.md and docs/design.md. WCAG 2.2 AA needs 4.5:1 for body text.
function channel(value: number): number {
  const v = value / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground)
  const b = luminance(background)
  const light = Math.max(a, b)
  const dark = Math.min(a, b)
  return (light + 0.05) / (dark + 0.05)
}

const PAIRS: Array<[string, string, string]> = [
  ['dark', '#fafafa', '#000000'],
  ['dark', '#a1a1aa', '#111114'],
  ['dark', '#00e0ff', '#000000'],
  ['dark', '#ff5a5a', '#111114'],
  ['dark', '#adff2f', '#111114'],
  ['dark', '#001318', '#00e0ff'],
  ['light', '#09090b', '#fafafa'],
  ['light', '#52525b', '#ffffff'],
  ['light', '#0e7490', '#fafafa'],
  ['light', '#0e7490', '#ffffff'],
  ['light', '#0b5c73', '#fafafa'],
  ['light', '#b91c1c', '#ffffff'],
  ['light', '#3f6212', '#ffffff'],
  ['light', '#ffffff', '#0e7490'],
  ['dark', '#002a19', '#00ee65'],
  ['light', '#002a19', '#00ee65'],
  ['dark', '#ffffff', '#4e5ce6'],
  ['light', '#ffffff', '#4e5ce6'],
]

for (const [theme, foreground, background] of PAIRS) {
  test(`${theme}: ${foreground} on ${background} passes WCAG AA`, () => {
    const ratio = contrast(foreground, background)
    expect(ratio).toBeGreaterThanOrEqual(4.5)
  })
}

test('the light focus ring is a darker cyan, because the bright one fails on white', () => {
  expect(contrast('#06b6d4', '#fafafa')).toBeLessThan(4.5)
  expect(contrast('#0e7490', '#fafafa')).toBeGreaterThanOrEqual(4.5)
})
