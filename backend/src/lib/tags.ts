// S7's tag rule: upper case, `#` added when missing, the letter O read as zero,
// and only the characters 0289PYLQGRJCUV after the `#`.
const VALID = /^[0289PYLQGRJCUV]{3,15}$/

export function normaliseTag(input: string): string | null {
  const cleaned = input
    .trim()
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/^#/, '')

  if (!VALID.test(cleaned)) return null
  return `#${cleaned}`
}

export function isHomeClan(tag: string | null, homeClans: string[]): boolean {
  return tag !== null && homeClans.includes(tag.toUpperCase())
}
