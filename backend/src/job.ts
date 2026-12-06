import type { Pool } from 'pg'
import { cleanup } from './cleanup.ts'
import { cwlOpenRound, type BoardSource } from './notifications.ts'
import { deliverQueued, type PushKeys } from './push.ts'

const FIVE_MINUTES = 5 * 60 * 1000

export type JobOptions = {
  intervalMs?: number
  push?: PushKeys | null
  board?: BoardSource | null
  fetchImpl?: typeof fetch
  now?: () => Date
}

// The scheduled job (DEC-18): a timer inside the server, every 5 minutes, and a
// run never starts while the last one is still going (SHARED_VPS V-13). The
// clean-up runs once a day; every run looks for a CWL clan that just opened
// (S21) and sends the notifications still waiting for a device (T-P8-03).
export function startJob(pool: Pool, options: JobOptions = {}) {
  const intervalMs = options.intervalMs ?? FIVE_MINUTES
  const now = options.now ?? (() => new Date())
  const fetchImpl = options.fetchImpl ?? fetch
  const push = options.push ?? null
  const board = options.board ?? null

  let running = false
  let lastCleanup = ''

  const tick = async () => {
    if (running) return
    running = true

    try {
      const at = now()
      const day = at.toISOString().slice(0, 10)

      if (day !== lastCleanup) {
        const counts = await cleanup(pool, at)
        lastCleanup = day
        console.log('daily clean-up', counts)
      }

      if (board) {
        const snapshot = await board().catch((error: unknown) => {
          // The bot's database cannot be read: this run does no "clan opened"
          // check, and nothing is guessed (S21).
          console.error('board read failed', error instanceof Error ? error.message : error)
          return null
        })
        const round = await cwlOpenRound(pool, snapshot, at)
        if (round.opened > 0) console.log('cwl open notifications', round)
      }

      const sent = await deliverQueued(pool, push, fetchImpl, at)
      if (sent.sent + sent.gone + sent.failed > 0) console.log('push deliveries', sent)
    } catch (error) {
      console.error('scheduled job failed', error)
    } finally {
      running = false
    }
  }

  const timer = setInterval(tick, intervalMs)
  void tick()

  return () => clearInterval(timer)
}
