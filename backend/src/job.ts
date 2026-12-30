import type { Pool } from 'pg'
import { cleanup } from './cleanup.ts'
import type { ClashClient } from './clash/client.ts'
import { refreshStaleClashAccounts } from './clash/refresh.ts'
import { logError, logInfo } from './log.ts'
import { cwlOpenRound, type BoardSource } from './notifications.ts'
import { deliverQueued, type PushKeys } from './push.ts'

const FIVE_MINUTES = 5 * 60 * 1000

export type JobOptions = {
  intervalMs?: number
  push?: PushKeys | null
  board?: BoardSource | null
  clash?: ClashClient | null
  homeClanTags?: string[]
  fetchImpl?: typeof fetch
  now?: () => Date
}

// The scheduled job (DEC-18): a timer inside the server, every 5 minutes, and a
// run never starts while the last one is still going (SHARED_VPS V-13). The
// clean-up runs once a day; every run refreshes stale Clash accounts (S7, S8),
// looks for a CWL clan that just opened (S21), and sends the notifications
// still waiting for a device (T-P8-03).
export function startJob(pool: Pool, options: JobOptions = {}) {
  const intervalMs = options.intervalMs ?? FIVE_MINUTES
  const now = options.now ?? (() => new Date())
  const fetchImpl = options.fetchImpl ?? fetch
  const push = options.push ?? null
  const board = options.board ?? null
  const clash = options.clash ?? null
  const homeClanTags = options.homeClanTags ?? []

  let running = false
  let stopped = false
  let lastCleanup = ''

  const tick = async () => {
    if (running || stopped) return
    running = true

    try {
      const at = now()
      const day = at.toISOString().slice(0, 10)

      if (day !== lastCleanup) {
        try {
          const counts = await cleanup(pool, at)
          lastCleanup = day
          logInfo('job.cleanup', { counts })
        } catch (error) {
          logError('job.cleanup', error)
        }
      }

      if (clash) {
        const refreshed = await refreshStaleClashAccounts(pool, clash, homeClanTags, at).catch(
          (error: unknown) => {
            logError('job.clash_refresh', error)
            return 0
          },
        )
        if (refreshed > 0) logInfo('job.clash_refresh', { refreshed })
      }

      if (board) {
        const snapshot = await board().catch((error: unknown) => {
          // The bot's database cannot be read: this run does no "clan opened"
          // check, and nothing is guessed (S21).
          logError('job.board_read', error)
          return null
        })
        const round = await cwlOpenRound(pool, snapshot, at)
        if (round.opened > 0) logInfo('job.cwl_open', { opened: round.opened })
      }

      const sent = await deliverQueued(pool, push, fetchImpl, at)
      if (sent.sent + sent.gone + sent.failed > 0) {
        logInfo('job.push_deliveries', { counts: sent })
      }
    } catch (error) {
      logError('job.tick', error)
    } finally {
      running = false
    }
  }

  const timer = setInterval(() => {
    void tick()
  }, intervalMs)
  void tick()

  return () => {
    stopped = true
    clearInterval(timer)
  }
}
