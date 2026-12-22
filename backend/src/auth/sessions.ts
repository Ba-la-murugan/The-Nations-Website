import { createHash, randomBytes } from 'node:crypto'
import type { Pool } from 'pg'

export const SESSION_COOKIE = '__Host-tn_session'
export const LOGIN_COOKIE = '__Host-tn_login'
export const PASSKEY_COOKIE = '__Host-tn_passkey'

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000
const NINETY_DAYS = 90 * 24 * 60 * 60 * 1000

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export type SessionRow = {
  personId: string
  provider: string
  discordTwoFactor: boolean
  lastLoginAt: Date
}

export async function createSession(
  pool: Pool,
  personId: string,
  provider: 'discord' | 'google' | 'band' | 'passkey',
  discordTwoFactor: boolean,
  now: Date = new Date(),
): Promise<string> {
  const token = newToken()

  await pool.query(
    `INSERT INTO sessions (token_hash, person_id, provider, discord_two_factor, created_at,
       last_seen_at, last_login_at, expires_at, idle_expires_at)
     VALUES ($1, $2, $3, $4, $5, $5, $5, $6, $7)`,
    [
      hashToken(token),
      personId,
      provider,
      discordTwoFactor,
      now,
      new Date(now.getTime() + NINETY_DAYS),
      new Date(now.getTime() + THIRTY_DAYS),
    ],
  )

  return token
}

export async function endSession(pool: Pool, token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
}

export async function endAllSessions(pool: Pool, personId: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE person_id = $1', [personId])
}

export async function touchSession(pool: Pool, token: string, now: Date = new Date()): Promise<void> {
  await pool.query(
    `UPDATE sessions
        SET last_seen_at = $2, idle_expires_at = $2::timestamptz + interval '30 days'
      WHERE token_hash = $1 AND last_seen_at < $2::timestamptz - interval '1 hour'`,
    [hashToken(token), now],
  )
}

export function sessionCookie(token: string) {
  return {
    value: token,
    httpOnly: true,
    secure: true,
    sameSite: 'Lax' as const,
    path: '/',
    maxAge: Math.floor(NINETY_DAYS / 1000),
  }
}

export function loginCookie(token: string) {
  return {
    value: token,
    httpOnly: true,
    secure: true,
    sameSite: 'Lax' as const,
    path: '/',
    maxAge: 10 * 60,
  }
}

export function passkeyCookie(token: string) {
  return {
    value: token,
    httpOnly: true,
    secure: true,
    sameSite: 'Lax' as const,
    path: '/',
    maxAge: 5 * 60,
  }
}

export function clearedCookie() {
  return {
    value: '',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax' as const,
    path: '/',
    maxAge: 0,
  }
}
