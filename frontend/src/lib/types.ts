export type Overview = {
  clans: number
  members?: number
  fetchedAt: string | null
  live: boolean
}

export type PublicClan = {
  tag: string
  name: string
  members: number
  warState: 'preparation' | 'inWar' | 'warEnded' | 'notInWar' | 'unknown'
  warStateLabel: string
  warEndTime: string | null
  description: string | null
  badgeUrl: string | null
  leader: string | null
  coLeaders: string[]
}

export type PublicClans = {
  clans: PublicClan[]
  fetchedAt: string | null
  live: boolean
}

export type Announcement = {
  id: string
  title: string
  text: string
  createdAt: string
  editedAt: string | null
}

export type PulsePage = {
  items: Announcement[]
  page: number
  hasMore: boolean
}

export type BoardRow = {
  tag: string
  name: string
  league: string
  position: number
  state: 'open' | 'full' | 'started' | 'finished' | 'not_open' | 'no_data'
  spots: number
  filled: number
  month: string
  savedAt: string
  badgeUrl: string | null
}

export type Board = {
  rows: BoardRow[]
  checkedAt: string | null
}

export type BaseLink = { level: number; url: string }

export type WhichClanLeague = {
  league: string
  clans: BoardRow[]
}

export type WhichClan = {
  townHall: number
  leagues: WhichClanLeague[]
  hasRule: boolean
}

export type BotCommands = {
  help: string | null
  commands: { name: string; reply: string }[]
}

export type HelpPostSummary = {
  id: string
  number: number
  body: string
  state: 'open' | 'closed'
  createdAt: string
  editedAt: string | null
  commentCount: number
}

export type HelpPost = HelpPostSummary & {
  writer: { id: string; name: string | null; pictureUrl: string | null }
  canEdit?: boolean
  level?: string
  accounts?: { tag: string; name: string | null }[]
  comments: HelpComment[]
  events: HelpEvent[]
}

export type HelpComment = {
  id: string
  body: string
  byAdmin: boolean
  createdAt: string
  editedAt: string | null
  writer: { id: string; name: string | null; pictureUrl: string | null }
}

export type HelpEvent = {
  id: string
  kind: 'closed' | 'reopened'
  actorName: string | null
  createdAt: string
}

export type NotificationItem = {
  id: string
  kind: string
  body: string
  link: string | null
  read: boolean
  createdAt: string
}

export type Notifications = {
  items: NotificationItem[]
  unread: number
  page: number
  hasMore: boolean
}

export type NotificationSettings = Record<string, boolean>

export type RolePage = {
  people: {
    id: string
    displayName: string
    role: 'none' | 'rep' | 'admin' | 'owner'
    cwlTeam: boolean
    level: string
    accounts: { tag: string; name: string | null; clanName: string | null; rank: string | null }[]
  }[]
  page: number
  hasMore: boolean
}
