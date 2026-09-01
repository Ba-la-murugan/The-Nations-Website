import type { Pool } from 'pg'
import { cleanup } from './cleanup.ts'

const FIVE_MINUTES = 5 * 60 * 1000

// The scheduled job (DEC-18): a timer inside the server, every 5 minutes, and a
// run never starts while the last one is still going (SHARED_VPS V-13). The
// clean-up runs once a day; the timed notifications join it in T-P8-02.
export function startJob(pool: Pool, intervalMs: number = FIVE_MINUTES) {
  let running = false
  let lastCleanup = ''

  const tick = async () => {
    if (running) return
    running = true

    try {
      const day = new Date().toISOString().slice(0, 10)

      if (day !== lastCleanup) {
        const counts = await cleanup(pool)
        lastCleanup = day
        console.log('daily clean-up', counts)
      }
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
