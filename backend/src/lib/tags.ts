// S7's tag rule: upper case, `#` added when missing, the letter O read as zero,
// and only the characters 0289PYLQGRJCUV after the `#`.
const VALID = /^[0289PYLQGRJCUV]{3,15}$/

export function normaliseTag(input: string): string | null {
  let value = input.trim()

  // A tag in a URL arrives percent-encoded (%23QPGPQ0RP); read it once.
  try {
    value = decodeURIComponent(value)
  } catch {
    // A stray % is not a tag character; validation below refuses it.
  }

  const cleaned = value
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/^#/, '')

  if (!VALID.test(cleaned)) return null
  return `#${cleaned}`
}

export function isHomeClan(tag: string | null, homeClans: string[]): boolean {
  return tag !== null && homeClans.includes(tag.toUpperCase())
}
