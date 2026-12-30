// Small shared helpers. Everything is text in, text out: nothing here makes HTML.

export const CLAN_TAG_PATTERN = /^#?[0289PYLQGRJCUV]{3,15}$/i

// S7's tag rule: upper case, `#` added when missing, the letter O read as zero.
export function normaliseTag(input: string): string | null {
  const cleaned = input.trim().toUpperCase().replace(/O/g, '0').replace(/^#/, '')

  if (!CLAN_TAG_PATTERN.test(cleaned)) return null
  return `#${cleaned}`
}

// S3: the join link is built from the tag, never typed.
export function clanLink(tag: string): string {
  return `https://link.clashofclans.com/en?action=OpenClanProfile&tag=${encodeURIComponent(
    tag.replace(/^#/, ''),
  )}`
}

// Times are kept in UTC and shown in each visitor's own local timezone.
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Unknown time'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown time'

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date)
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown date'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown date'

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'unknown'

  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return 'unknown'

  const seconds = Math.max(0, Math.round((now.getTime() - then) / 1000))

  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`

  return formatDate(iso)
}

// Anything a person types that is shown in a title or a list is cut and cleaned
// (S11, S23): control characters go, and the length is bounded.
export function cleanText(value: string, max = 40): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`
}

export function leagueName(name: string): string {
  const match = /^master\s*([123])$/i.exec(name.trim())
  return match ? `Master ${match[1]}` : name
}

const LEVEL_LABELS: Record<string, string> = {
  guest: 'Guest',
  member: 'Member',
  'co-leader': 'Co-Leader',
  rep: 'Rep',
  admin: 'Admin',
  owner: 'Owner',
}

export function levelLabel(level: string): string {
  return LEVEL_LABELS[level] ?? level
}

export function percent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0
  return Math.min(100, Math.round((numerator / denominator) * 1000) / 10)
}

export function safeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  // eslint-disable-next-line no-control-regex
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null
    if (parsed.username || parsed.password || /["'<>`\s\\]/.test(parsed.hostname)) return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function safeInternalPath(raw: string | null | undefined, fallback = '/app'): string {
  if (!raw) return fallback
  if (raw.length > 300) return fallback
  if (!raw.startsWith('/') || raw.startsWith('//')) return fallback
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback
  return raw
}
