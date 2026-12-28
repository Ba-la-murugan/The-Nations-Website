import { Castle, Trophy } from 'lucide-react'

export function DiscordMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.11 13.11 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  )
}

export function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.26A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.55.38-2.26V6.63H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.37l3.99-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.63l3.99 3.11c.95-2.85 3.6-4.97 6.72-4.97Z"
      />
    </svg>
  )
}

export function BandMark({ size = 18 }: { size?: number }) {
  return (
    <img
      src="/images/band-icon.png"
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size, borderRadius: 4, objectFit: 'contain', display: 'block' }}
      aria-hidden="true"
    />
  )
}

export function ProviderIcon({ provider }: { provider: 'google' | 'band' | 'discord' }) {
  if (provider === 'google') {
    return (
      <span className="provider-icon-wrap" aria-hidden="true">
        <GoogleMark size={17} />
      </span>
    )
  }
  if (provider === 'band') {
    return (
      <span className="provider-icon-wrap" style={{ background: '#00ee65', borderColor: '#00d85b' }} aria-hidden="true">
        <BandMark size={18} />
      </span>
    )
  }
  return (
    <span className="provider-icon-wrap" style={{ background: '#5865f2', borderColor: '#5865f2', color: '#ffffff' }} aria-hidden="true">
      <DiscordMark size={17} />
    </span>
  )
}

export function TownHallBadge({ level }: { level: number | null | undefined }) {
  if (!level) return <span className="hint">-</span>
  return (
    <span className="th-badge tabular" title={`Town Hall ${level}`}>
      <Castle size={13} aria-hidden="true" />
      TH{level}
    </span>
  )
}

export function LeagueIcon({
  name,
  iconUrl,
  size = 22,
}: {
  name?: string | null
  iconUrl?: string | null
  size?: number
}) {
  if (iconUrl) {
    return (
      <img
        src={iconUrl}
        alt={name ?? 'League'}
        title={name ?? undefined}
        width={size}
        height={size}
        className="clash-inline-icon"
        style={{ width: size, height: size }}
        loading="lazy"
      />
    )
  }
  if (name) {
    return <Trophy size={Math.max(14, size - 6)} aria-hidden="true" style={{ color: 'var(--warn-text)', flexShrink: 0 }} />
  }
  return null
}

export function InlineClanBadge({
  name,
  badgeUrl,
  size = 22,
}: {
  name?: string | null
  badgeUrl?: string | null
  size?: number
}) {
  if (!badgeUrl) return null
  return (
    <img
      src={badgeUrl}
      alt={name ? `${name} badge` : ''}
      title={name ?? undefined}
      width={size}
      height={size}
      className="clash-inline-icon"
      style={{ width: size, height: size }}
      loading="lazy"
    />
  )
}
