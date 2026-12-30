import type { Pool } from 'pg'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { hashToken, newToken } from './sessions.ts'

const RP_NAME = 'The Nations'
const CHALLENGE_TTL_MS = 5 * 60 * 1000

export type PasskeyRow = {
  id: string
  person_id: string
  label: string
  public_key: Buffer
  counter: string | number
  device_type: string
  backed_up: boolean
  transports: string[]
  created_at: Date
  last_used_at: Date | null
}

export type PasskeySummary = {
  id: string
  label: string
  deviceType: string
  backedUp: boolean
  createdAt: string
  lastUsedAt: string | null
}

export function relyingParty(publicUrl: string): { rpID: string; origin: string } {
  const parsed = new URL(publicUrl)
  return { rpID: parsed.hostname, origin: parsed.origin }
}

export function toPasskeySummary(row: Pick<PasskeyRow, 'id' | 'label' | 'device_type' | 'backed_up' | 'created_at' | 'last_used_at'>): PasskeySummary {
  return {
    id: row.id,
    label: row.label,
    deviceType: row.device_type,
    backedUp: row.backed_up,
    createdAt: new Date(row.created_at).toISOString(),
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
  }
}

export async function listPasskeys(pool: Pool, personId: string): Promise<PasskeySummary[]> {
  const result = await pool.query<PasskeyRow>(
    `SELECT id, label, device_type, backed_up, created_at, last_used_at
       FROM passkeys
      WHERE person_id = $1
      ORDER BY created_at DESC, id ASC`,
    [personId],
  )
  return result.rows.map(toPasskeySummary)
}

export async function startPasskeyRegistration(
  pool: Pool,
  args: {
    personId: string
    displayName: string | null
    label: string
    publicUrl: string
    now: Date
  },
) {
  const { rpID } = relyingParty(args.publicUrl)
  const existing = await pool.query<{ id: string; transports: string[] }>(
    'SELECT id, transports FROM passkeys WHERE person_id = $1',
    [args.personId],
  )

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: args.displayName?.trim() || 'The Nations member',
    userDisplayName: args.displayName?.trim() || 'The Nations member',
    userID: Buffer.from(args.personId, 'utf8'),
    attestationType: 'none',
    excludeCredentials: existing.rows.map((row) => ({
      id: row.id,
      transports: row.transports,
    })),
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'preferred',
    },
  })

  const token = newToken()
  await pool.query(
    `INSERT INTO passkey_challenges (id_hash, challenge, purpose, person_id, label, expires_at)
     VALUES ($1, $2, 'register', $3, $4, $5)`,
    [
      hashToken(token),
      options.challenge,
      args.personId,
      args.label,
      new Date(args.now.getTime() + CHALLENGE_TTL_MS),
    ],
  )

  return { token, options }
}

export async function finishPasskeyRegistration(
  pool: Pool,
  args: {
    token: string
    personId: string
    response: RegistrationResponseJSON
    publicUrl: string
    now: Date
  },
): Promise<PasskeySummary | null> {
  const consumed = await pool.query<{ challenge: string; label: string | null }>(
    `DELETE FROM passkey_challenges
      WHERE id_hash = $1 AND purpose = 'register' AND person_id = $2 AND expires_at > $3
      RETURNING challenge, label`,
    [hashToken(args.token), args.personId, args.now],
  )

  const row = consumed.rows[0]
  if (!row) return null

  const { rpID, origin } = relyingParty(args.publicUrl)
  const verification = await verifyRegistrationResponse({
    response: args.response,
    expectedChallenge: row.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserPresence: true,
    requireUserVerification: false,
  })

  if (!verification.verified || !verification.registrationInfo) return null

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo
  const label = row.label?.trim() || 'Passkey'
  const transports = Array.isArray(credential.transports) ? credential.transports : []

  const inserted = await pool.query<PasskeyRow>(
    `INSERT INTO passkeys (id, person_id, label, public_key, counter, device_type, backed_up, transports, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, label, device_type, backed_up, created_at, last_used_at`,
    [
      credential.id,
      args.personId,
      label,
      Buffer.from(credential.publicKey),
      credential.counter,
      credentialDeviceType,
      credentialBackedUp,
      transports,
      args.now,
    ],
  )

  return toPasskeySummary(inserted.rows[0])
}

export async function startPasskeyLogin(
  pool: Pool,
  args: { publicUrl: string; now: Date },
) {
  const { rpID } = relyingParty(args.publicUrl)
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'preferred',
  })

  const token = newToken()
  await pool.query(
    `INSERT INTO passkey_challenges (id_hash, challenge, purpose, person_id, label, expires_at)
     VALUES ($1, $2, 'login', NULL, NULL, $3)`,
    [hashToken(token), options.challenge, new Date(args.now.getTime() + CHALLENGE_TTL_MS)],
  )

  return { token, options }
}

export async function finishPasskeyLogin(
  pool: Pool,
  args: {
    token: string
    response: AuthenticationResponseJSON
    publicUrl: string
    now: Date
  },
): Promise<{ personId: string; passkeyId: string } | null> {
  const consumed = await pool.query<{ challenge: string }>(
    `DELETE FROM passkey_challenges
      WHERE id_hash = $1 AND purpose = 'login' AND expires_at > $2
      RETURNING challenge`,
    [hashToken(args.token), args.now],
  )

  const challengeRow = consumed.rows[0]
  if (!challengeRow) return null

  const found = await pool.query<PasskeyRow>(
    `SELECT id, person_id, public_key, counter, transports
       FROM passkeys
      WHERE id = $1`,
    [args.response.id],
  )

  const stored = found.rows[0]
  if (!stored) return null

  const { rpID, origin } = relyingParty(args.publicUrl)
  const verification = await verifyAuthenticationResponse({
    response: args.response,
    expectedChallenge: challengeRow.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: false,
    credential: {
      id: stored.id,
      publicKey: new Uint8Array(stored.public_key),
      counter: Number(stored.counter),
      transports: stored.transports as never,
    },
  })

  if (!verification.verified) return null

  await pool.query(
    `UPDATE passkeys
        SET counter = $2, backed_up = $3, last_used_at = $4
      WHERE id = $1 AND person_id = $5`,
    [
      stored.id,
      verification.authenticationInfo.newCounter,
      verification.authenticationInfo.credentialBackedUp,
      args.now,
      stored.person_id,
    ],
  )

  return { personId: stored.person_id, passkeyId: stored.id }
}
