import { createECDH, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/auth/sessions.ts'
import { ClashUnavailable, type ClashClient, type PlayerInfo } from '../src/clash/client.ts'
import { startJob } from '../src/job.ts'
import { safeErrorInfo, sanitizeLogText } from '../src/log.ts'
import { migrate } from '../src/migrations.ts'
import { bufferToBase64Url } from '../src/push.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const ORIGIN = 'https://thenations.test'
const HOME_CLAN = '#QPGPQ0RP'
const SECOND_HOME = '#CYPJC0PJ'
const OUTSIDE_CLAN = '#220000000'
const NOW = new Date('2026-12-22T12:00:00.000Z')

let pool: Pool

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  await truncateAll(pool)
})

afterAll(async () => {
  await pool.end()
})

function validPushKeys() {
  const ecdh = createECDH('prime256v1')
  const pub = bufferToBase64Url(ecdh.generateKeys())
  return {
    p256dh: pub,
    auth: bufferToBase64Url(randomBytes(16)),
  }
}

function makeClashStub(overrides: Partial<ClashClient> = {}): ClashClient {
  return {
    getClan: async (tag: string) => ({
      tag,
      name: 'Blast',
      members: 45,
      warLeague: 'Master League I',
      badgeUrl: null,
      description: 'Home clan',
      leader: 'Ada',
      coLeaders: [],
    }),
    getClanMembers: async () => ({
      name: 'Blast',
      members: [{ tag: '#P0PYQ8R2', name: 'Ada', role: 'coLeader' }],
    }),
    getCurrentWar: async () => ({ state: 'notInWar', endTime: null }),
    getWarLog: async () => [],
    getPlayer: async (tag: string): Promise<PlayerInfo> => ({
      tag,
      name: 'Ada',
      townHall: 17,
      clanTag: HOME_CLAN,
      clanName: 'Blast',
      role: 'member',
    }),
    verifyPlayerToken: async () => true,
    ...overrides,
  }
}

async function createActor(options: {
  name: string
  role?: 'none' | 'rep' | 'admin' | 'owner'
  cwlTeam?: boolean
  gameRank?: 'member' | 'coLeader' | null
  loginTime?: Date
}) {
  const id = randomUUID()
  await pool.query(
    'INSERT INTO people (id, display_name, role, cwl_member) VALUES ($1, $2, $3, $4)',
    [id, options.name, options.role ?? 'none', options.cwlTeam ?? false],
  )
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'google', $2)",
    [id, `google-${id}`],
  )

  if (options.gameRank) {
    const tagSuffix = id.replace(/[^0-9A-F]/gi, '').slice(0, 6).toUpperCase()
      .replace(/1/g, '2')
      .replace(/3/g, '8')
      .replace(/4/g, '9')
      .replace(/5/g, 'P')
      .replace(/6/g, 'Y')
      .replace(/7/g, 'L')
      .replace(/A/g, 'Q')
      .replace(/B/g, 'G')
      .replace(/D/g, 'R')
      .replace(/E/g, 'J')
      .replace(/F/g, 'U')
    await pool.query(
      `INSERT INTO clash_accounts (
         tag, person_id, proven_at, name, town_hall, clan_tag, clan_name, rank,
         refreshed_at, primary_account, home_seen_at, home_rank
       )
       VALUES ($1, $2, $3, $4, 17, $5, 'Blast', $6, $3, true, $3, $6)`,
      [`#P0${tagSuffix}`, id, NOW, options.name, HOME_CLAN, options.gameRank],
    )
  }

  const token = await createSession(
    pool,
    id,
    'google',
    false,
    options.loginTime ?? NOW,
  )
  return { id, token, cookie: `__Host-tn_session=${token}` }
}

function makeApp(options: { clash?: ClashClient | null; botWrites?: boolean; now?: () => Date } = {}) {
  return createApp(pool, {
    servePages: false,
    config: {
      publicUrl: ORIGIN,
      homeClanTags: [HOME_CLAN, SECOND_HOME],
      botWrites: options.botWrites ?? false,
      clanWeightsLink: 'https://example.com/clan-weights',
      warWeightsLink: 'https://example.com/war-weights',
      resultsViewUrl: 'https://docs.google.com/spreadsheets/d/1/pubhtml',
    },
    clash: options.clash === undefined ? makeClashStub() : options.clash,
    now: options.now ?? (() => NOW),
  })
}

describe('anonymous requests to logged-in endpoints return 401', () => {
  test.each([
    ['GET', '/api/me/logins'],
    ['DELETE', '/api/me/logins/discord'],
    ['GET', '/api/me/accounts'],
    ['POST', '/api/me/accounts'],
    ['DELETE', '/api/me/accounts/%23P0PYQ8R2'],
    ['PUT', '/api/me/accounts/%23P0PYQ8R2/primary'],
    ['DELETE', '/api/me'],
    ['POST', '/api/auth/logout-everywhere'],
    ['GET', '/api/notifications'],
    ['POST', '/api/notifications/read'],
    ['GET', '/api/notifications/settings'],
    ['PUT', '/api/notifications/settings'],
    ['GET', '/api/push/key'],
    ['POST', '/api/push/subscriptions'],
    ['DELETE', '/api/push/subscriptions'],
    ['GET', '/api/help/posts'],
    ['POST', '/api/help/posts'],
    ['GET', '/api/help/posts/1'],
    ['PUT', '/api/help/posts/1'],
    ['POST', '/api/help/posts/1/comments'],
    ['PUT', '/api/help/comments/comment-1'],
    ['GET', '/api/me/villages'],
    ['POST', '/api/me/villages'],
    ['DELETE', '/api/me/villages/v1'],
    ['PUT', '/api/me/villages/v1/items/barb/1'],
    ['GET', '/api/me/villages/v1/plan'],
    ['PUT', '/api/me/villages/v1/plan'],
  ] as const)('anonymous %s %s -> 401', async (method, path) => {
    const app = makeApp()
    const headers: Record<string, string> = { Origin: ORIGIN }
    let body: string | undefined
    if (method === 'POST' || method === 'PUT') {
      headers['Content-Type'] = 'application/json'
      body = '{}'
    }

    const res = await app.request(path, { method, headers, body })
    expect(res.status).toBe(401)
  })
})

describe('cross-user isolation: user B cannot read, modify, or delete user A personal resources', () => {
  test('logins, Clash accounts, notifications, Help Desk posts/comments, and sessions stay isolated', async () => {
    const app = makeApp()
    const userA = await createActor({ name: 'Alice' })
    const userB = await createActor({ name: 'Bob' })
    const coLeader = await createActor({ name: 'Carl', gameRank: 'coLeader' })
    const rep = await createActor({ name: 'Dana', role: 'rep', cwlTeam: true })
    const admin = await createActor({ name: 'Eve', role: 'admin' })

    // Give User A an extra Discord login, two Clash tags, a notification, and a Help Desk thread with a comment
    await pool.query(
      "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'discord', 'disc-a')",
      [userA.id],
    )
    // Give User B a second login (band) so User B passes the >1 login count check when trying to delete discord
    await pool.query(
      "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'band-b')",
      [userB.id],
    )

    await pool.query(
      `INSERT INTO clash_accounts (tag, person_id, proven_at, name, town_hall, primary_account)
       VALUES ('#P0PYQ8R2', $1, $2, 'Alice Main', 17, true),
              ('#Y0QL2G8V', $1, $2, 'Alice Mini', 15, false)`,
      [userA.id, NOW],
    )

    await pool.query(
      `INSERT INTO notifications (id, person_id, kind, body, link, read)
       VALUES ('notif-a', $1, 'help', 'Private help update', '/app/help/1', false)`,
      [userA.id],
    )

    const postRes = await app.request('/api/help/posts', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userA.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: 'Alice private Help Desk ticket' }),
    })
    expect(postRes.status).toBe(201)
    const { post } = (await postRes.json()) as { post: { id: string; number: number } }

    const commentRes = await app.request(`/api/help/posts/${post.number}/comments`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userA.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: 'Alice follow-up comment' }),
    })
    expect(commentRes.status).toBe(201)
    const { comment } = (await commentRes.json()) as { comment: { id: string } }

    // 1. Linked OAuth logins isolation
    const bLogins = await app.request('/api/me/logins', { headers: { Cookie: userB.cookie } })
    expect(bLogins.status).toBe(200)
    expect(
      ((await bLogins.json()) as { logins: { provider: string }[] }).logins.map((l) => l.provider),
    ).toEqual(['google', 'band'])

    const bDelDiscord = await app.request('/api/me/logins/discord', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: userB.cookie },
    })
    expect(bDelDiscord.status).toBe(404)
    expect(
      (
        await pool.query(
          "SELECT 1 FROM logins WHERE person_id = $1 AND provider = 'discord'",
          [userA.id],
        )
      ).rowCount,
    ).toBe(1)

    // 2. Linked Clash accounts isolation
    const bAccounts = await app.request('/api/me/accounts', { headers: { Cookie: userB.cookie } })
    expect(await bAccounts.json()).toEqual({ accounts: [] })

    expect(
      (
        await app.request('/api/me/accounts/%23P0PYQ8R2', {
          method: 'DELETE',
          headers: { Origin: ORIGIN, Cookie: userB.cookie },
        })
      ).status,
    ).toBe(404)

    expect(
      (
        await app.request('/api/me/accounts/%23Y0QL2G8V/primary', {
          method: 'PUT',
          headers: { Origin: ORIGIN, Cookie: userB.cookie },
        })
      ).status,
    ).toBe(404)

    const bClaimA = await app.request('/api/me/accounts', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userB.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tag: '#P0PYQ8R2', token: 'valid-token' }),
    })
    expect(bClaimA.status).toBe(409)
    expect(
      (await pool.query("SELECT person_id FROM clash_accounts WHERE tag = '#P0PYQ8R2'")).rows[0]
        .person_id,
    ).toBe(userA.id)

    // 3. Notifications & settings isolation
    const bNotifs = await app.request('/api/notifications', { headers: { Cookie: userB.cookie } })
    expect(((await bNotifs.json()) as { items: unknown[] }).items).toEqual([])

    await app.request('/api/notifications/read', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userB.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ids: ['notif-a'] }),
    })
    await app.request('/api/notifications/read', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userB.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ all: true }),
    })
    expect(
      (await pool.query<{ read: boolean }>("SELECT read FROM notifications WHERE id = 'notif-a'"))
        .rows[0].read,
    ).toBe(false)

    await app.request('/api/notifications/settings', {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userB.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ kind: 'help', on: false }),
    })
    const aSettings = await app.request('/api/notifications/settings', {
      headers: { Cookie: userA.cookie },
    })
    expect(((await aSettings.json()) as { settings: Record<string, boolean> }).settings.help).toBe(
      true,
    )

    // 4. Help Desk isolation (User B, Co-Leader, and Rep all receive 404; even Admin gets 404 on editing User A's text)
    const bHelpList = await app.request('/api/help/posts', { headers: { Cookie: userB.cookie } })
    expect(((await bHelpList.json()) as { items: unknown[] }).items).toEqual([])

    for (const outsider of [userB, coLeader, rep]) {
      expect(
        (
          await app.request(`/api/help/posts/${post.number}`, {
            headers: { Cookie: outsider.cookie },
          })
        ).status,
      ).toBe(404)

      expect(
        (
          await app.request(`/api/help/posts/${post.number}/comments`, {
            method: 'POST',
            headers: {
              Origin: ORIGIN,
              Cookie: outsider.cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ body: 'Unauthorized reply' }),
          })
        ).status,
      ).toBe(404)
    }

    for (const nonAuthor of [userB, coLeader, rep, admin]) {
      expect(
        (
          await app.request(`/api/help/posts/${post.number}`, {
            method: 'PUT',
            headers: {
              Origin: ORIGIN,
              Cookie: nonAuthor.cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ body: 'Tampered post body' }),
          })
        ).status,
      ).toBe(404)

      expect(
        (
          await app.request(`/api/help/comments/${comment.id}`, {
            method: 'PUT',
            headers: {
              Origin: ORIGIN,
              Cookie: nonAuthor.cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ body: 'Tampered comment body' }),
          })
        ).status,
      ).toBe(404)
    }

    // 5. Logout-everywhere isolation
    const bLogoutAll = await app.request('/api/auth/logout-everywhere', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: userB.cookie },
    })
    expect(bLogoutAll.status).toBe(200)
    const aStillIn = await app.request('/api/me', { headers: { Cookie: userA.cookie } })
    expect(await aStillIn.json()).toMatchObject({ loggedIn: true })
  })
})

describe('role-gated endpoints enforce exact access levels across all HTTP methods', () => {
  test.each([
    '/api/members/board',
    '/api/members/bases',
    '/api/members/which-clan',
    '/api/members/commands',
  ])('member endpoint %s returns 401 to anonymous and 403 members-only to guest', async (path) => {
    const app = makeApp({ clash: null })
    const guest = await createActor({ name: 'Guest' })

    expect((await app.request(path)).status).toBe(401)
    const guestRes = await app.request(path, { headers: { Cookie: guest.cookie } })
    expect(guestRes.status).toBe(403)
    expect(await guestRes.json()).toMatchObject({ reason: 'members-only' })
  })

  test.each([
    ['POST', '/api/leaders/announcements', { title: 'Hi', text: 'Body' }],
    ['PUT', '/api/leaders/announcements/ann-1', { title: 'Hi', text: 'Body' }],
    ['DELETE', '/api/leaders/announcements/ann-1', undefined],
    ['GET', '/api/leaders/players', undefined],
    ['POST', '/api/leaders/rosters/%23QPGPQ0RP/lock', undefined],
    ['POST', '/api/leaders/rosters/lock-all', undefined],
    ['PUT', '/api/leaders/players/%23QPGPQ0RP/%23P0PYQ8R2/flagged', { note: 'Check' }],
    ['DELETE', '/api/leaders/players/%23QPGPQ0RP/%23P0PYQ8R2/flagged', undefined],
  ] as const)('leader endpoint %s %s returns 404 to anon, guest, and member', async (method, path, payload) => {
    const app = makeApp({ clash: null })
    const guest = await createActor({ name: 'Guest' })
    const member = await createActor({ name: 'Member', gameRank: 'member' })

    for (const cookie of [undefined, guest.cookie, member.cookie]) {
      const headers: Record<string, string> = { Origin: ORIGIN }
      if (cookie) headers.Cookie = cookie
      if (payload) headers['Content-Type'] = 'application/json'
      const res = await app.request(path, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
      })
      expect(res.status).toBe(404)
    }
  })

  test('leader player endpoints refuse non-home clan tags with 404', async () => {
    const app = makeApp()
    const leader = await createActor({ name: 'CoLeader', gameRank: 'coLeader' })

    expect(
      (
        await app.request(`/api/leaders/players?clan=${encodeURIComponent(OUTSIDE_CLAN)}`, {
          headers: { Cookie: leader.cookie },
        })
      ).status,
    ).toBe(404)

    expect(
      (
        await app.request(
          `/api/leaders/players/${encodeURIComponent(OUTSIDE_CLAN)}/%23P0PYQ8R2/flagged`,
          {
            method: 'PUT',
            headers: {
              Origin: ORIGIN,
              Cookie: leader.cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ note: 'Outside clan' }),
          },
        )
      ).status,
    ).toBe(404)
  })

  test.each(['/api/reps/clan-weights-link', '/api/reps/wars'])(
    'rep endpoint %s returns 404 to anon, guest, member, and co-leader',
    async (path) => {
      const app = makeApp({ clash: null })
      const guest = await createActor({ name: 'Guest' })
      const member = await createActor({ name: 'Member', gameRank: 'member' })
      const coLeader = await createActor({ name: 'CoLeader', gameRank: 'coLeader' })

      for (const cookie of [undefined, guest.cookie, member.cookie, coLeader.cookie]) {
        const res = await app.request(path, {
          headers: cookie ? { Cookie: cookie } : undefined,
        })
        expect(res.status).toBe(404)
      }
    },
  )

  test.each([
    ['GET', '/api/cwl-team/results', undefined],
    ['GET', '/api/cwl-team/weights-link', undefined],
    ['GET', '/api/cwl-team/which-clan', undefined],
    ['PUT', '/api/cwl-team/which-clan', { rule: [] }],
    ['GET', '/api/cwl-team/bot', undefined],
    ['PUT', '/api/cwl-team/bot/texts/help', { text: 'Hi' }],
    ['DELETE', '/api/cwl-team/bot/texts/help', undefined],
    ['PUT', '/api/cwl-team/bot/links/18', { url: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18' }],
    ['DELETE', '/api/cwl-team/bot/links/18', undefined],
    ['POST', '/api/cwl-team/bot/commands', { name: 'custom', reply: 'Hi' }],
    ['PUT', '/api/cwl-team/bot/commands/custom', { reply: 'Hi' }],
    ['DELETE', '/api/cwl-team/bot/commands/custom', undefined],
  ] as const)(
    'cwl-team endpoint %s %s returns 404 to anon, guest-with-cwlTeam, and non-cwlTeam roles',
    async (method, path, payload) => {
      const app = makeApp({ clash: null, botWrites: false })
      const guestWithMark = await createActor({ name: 'GuestMark', cwlTeam: true })
      const repWithoutMark = await createActor({ name: 'RepNoMark', role: 'rep', cwlTeam: false })

      for (const cookie of [undefined, guestWithMark.cookie, repWithoutMark.cookie]) {
        const headers: Record<string, string> = { Origin: ORIGIN }
        if (cookie) headers.Cookie = cookie
        if (payload) headers['Content-Type'] = 'application/json'
        const res = await app.request(path, {
          method,
          headers,
          body: payload ? JSON.stringify(payload) : undefined,
        })
        expect(res.status).toBe(404)
      }
    },
  )

  test('cwl-team bot commands reject audience=admins with 400 and reject writes with 403 when BOT_WRITES is off', async () => {
    const app = makeApp({ clash: null, botWrites: false })
    const admin = await createActor({ name: 'Admin', role: 'admin' })

    const adminAudience = await app.request('/api/cwl-team/bot/commands', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: admin.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'secretcmd', reply: 'Secret', audience: 'admins' }),
    })
    expect(adminAudience.status).toBe(400)

    const writesOff = await app.request('/api/cwl-team/bot/commands', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: admin.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'publiccmd', reply: 'Hello' }),
    })
    expect(writesOff.status).toBe(403)
    expect(await writesOff.json()).toMatchObject({ reason: 'bot-writes-off' })
  })

  test.each([
    ['GET', '/api/admin/users', undefined],
    ['GET', '/api/admin/roles', undefined],
    ['PUT', '/api/admin/roles/target-1', { role: 'rep', currentRole: 'none' }],
    ['PUT', '/api/admin/roles/target-1/cwl-team', { mark: true, currentMark: false }],
    ['POST', '/api/admin/users/target-1/end-sessions', undefined],
    ['POST', '/api/admin/users/target-1/end-access', undefined],
    ['GET', '/api/admin/help/posts', undefined],
    ['POST', '/api/admin/help/posts/1/close', { state: 'open' }],
    ['POST', '/api/admin/help/posts/1/reopen', { state: 'closed' }],
    ['DELETE', '/api/admin/help/posts/1', undefined],
    ['DELETE', '/api/admin/help/comments/c-1', undefined],
    ['GET', '/api/admin/record', undefined],
    ['GET', '/api/admin/health', undefined],
  ] as const)('admin endpoint %s %s returns 404 to anon, guest, member, co-leader, and rep', async (method, path, payload) => {
    const app = makeApp({ clash: null })
    const guest = await createActor({ name: 'Guest' })
    const coLeader = await createActor({ name: 'CoLeader', gameRank: 'coLeader' })
    const rep = await createActor({ name: 'Rep', role: 'rep', cwlTeam: true })

    for (const cookie of [undefined, guest.cookie, coLeader.cookie, rep.cookie]) {
      const headers: Record<string, string> = { Origin: ORIGIN }
      if (cookie) headers.Cookie = cookie
      if (payload) headers['Content-Type'] = 'application/json'
      const res = await app.request(path, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined,
      })
      expect(res.status).toBe(404)
    }
  })
})

describe('owner vs admin role hierarchy, step-up login, and departed clan access revocation', () => {
  test('only owner can grant/revoke admin, nobody can grant owner or edit peers/self, and demotion ends sessions', async () => {
    const app = makeApp({ clash: null })
    const owner = await createActor({ name: 'Owner', role: 'owner' })
    const admin1 = await createActor({ name: 'Admin1', role: 'admin' })
    const admin2 = await createActor({ name: 'Admin2', role: 'admin' })
    const staleAdmin = await createActor({
      name: 'StaleAdmin',
      role: 'admin',
      loginTime: new Date(NOW.getTime() - 15 * 60 * 1000),
    })
    const target = await createActor({ name: 'MemberTarget' })

    // Stale login -> 401 recent-login
    const staleRes = await app.request(`/api/admin/roles/${target.id}`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: staleAdmin.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'rep', currentRole: 'none' }),
    })
    expect(staleRes.status).toBe(401)
    expect(await staleRes.json()).toMatchObject({ reason: 'recent-login' })

    // Admin cannot promote target to admin -> 403
    const adminPromoteAdmin = await app.request(`/api/admin/roles/${target.id}`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: admin1.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin', currentRole: 'none' }),
    })
    expect(adminPromoteAdmin.status).toBe(403)

    // Owner cannot assign role 'owner' via API -> 400
    const grantOwner = await app.request(`/api/admin/roles/${target.id}`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: owner.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'owner', currentRole: 'none' }),
    })
    expect(grantOwner.status).toBe(400)

    // Owner CAN promote target to admin -> 200
    const ownerPromote = await app.request(`/api/admin/roles/${target.id}`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: owner.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin', currentRole: 'none' }),
    })
    expect(ownerPromote.status).toBe(200)

    // Admin1 cannot modify, end-sessions, or end-access of Admin2 or Owner -> 403
    for (const peer of [admin2, owner]) {
      expect(
        (
          await app.request(`/api/admin/roles/${peer.id}/cwl-team`, {
            method: 'PUT',
            headers: {
              Origin: ORIGIN,
              Cookie: admin1.cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ mark: true, currentMark: false }),
          })
        ).status,
      ).toBe(403)

      expect(
        (
          await app.request(`/api/admin/users/${peer.id}/end-sessions`, {
            method: 'POST',
            headers: { Origin: ORIGIN, Cookie: admin1.cookie },
          })
        ).status,
      ).toBe(403)

      expect(
        (
          await app.request(`/api/admin/users/${peer.id}/end-access`, {
            method: 'POST',
            headers: { Origin: ORIGIN, Cookie: admin1.cookie },
          })
        ).status,
      ).toBe(403)
    }

    // Self-role change -> 400
    const selfChange = await app.request(`/api/admin/roles/${owner.id}`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: owner.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin', currentRole: 'admin' }),
    })
    expect(selfChange.status).toBe(400)

    // Owner demotes target from admin -> none, which revokes target's active sessions
    const demote = await app.request(`/api/admin/roles/${target.id}`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: owner.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'none', currentRole: 'admin' }),
    })
    expect(demote.status).toBe(200)
    const targetMe = await app.request('/api/me', { headers: { Cookie: target.cookie } })
    expect(await targetMe.json()).toMatchObject({ loggedIn: false })
  })

  test('end-access refreshes live Clash clan membership and immediately revokes departed co-leader access', async () => {
    let departed = false
    const clash = makeClashStub({
      getPlayer: async (tag: string) => ({
        tag,
        name: 'FormerCoLeader',
        townHall: 17,
        clanTag: departed ? OUTSIDE_CLAN : HOME_CLAN,
        clanName: departed ? 'Elsewhere' : 'Blast',
        role: departed ? 'member' : 'coLeader',
      }),
    })

    const app = makeApp({ clash })
    const admin = await createActor({ name: 'Admin', role: 'admin' })
    const former = await createActor({ name: 'Former', gameRank: 'coLeader' })

    // Initially co-leader can view /api/leaders/players -> 200
    expect(
      (await app.request('/api/leaders/players', { headers: { Cookie: former.cookie } })).status,
    ).toBe(200)

    // Player leaves the home clan in-game, then admin runs end-access
    departed = true
    const ended = await app.request(`/api/admin/users/${former.id}/end-access`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: admin.cookie },
    })
    expect(ended.status).toBe(200)

    // Former co-leader immediately drops to guest -> 404 on /api/leaders/players
    const meAfter = await app.request('/api/me', { headers: { Cookie: former.cookie } })
    expect(await meAfter.json()).toMatchObject({ level: 'guest' })
    expect(
      (await app.request('/api/leaders/players', { headers: { Cookie: former.cookie } })).status,
    ).toBe(404)
  })
})

describe('mass-assignment unknown fields (400), CSRF Origin checks (403), upstream failures, job runner, and log redaction', () => {
  test('mutating endpoints reject uninvited privilege fields with 400 and reject bad/missing Origin headers with 403', async () => {
    const app = makeApp()
    const owner = await createActor({ name: 'Owner', role: 'owner' })
    const pushKeys = validPushKeys()

    const cases: Array<[string, string, Record<string, unknown>]> = [
      ['POST', '/api/me/accounts', { tag: '#P0PYQ8R2', token: 'tok', role: 'owner' }],
      ['DELETE', '/api/me', { confirm: 'DELETE', role: 'owner' }],
      ['POST', '/api/notifications/read', { all: true, personId: 'other' }],
      ['PUT', '/api/notifications/settings', { kind: 'help', on: false, role: 'admin' }],
      [
        'POST',
        '/api/push/subscriptions',
        { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: pushKeys, personId: 'other' },
      ],
      [
        'DELETE',
        '/api/push/subscriptions',
        { endpoint: 'https://fcm.googleapis.com/fcm/send/a', personId: 'other' },
      ],
      ['POST', '/api/help/posts', { body: 'Need help', byAdmin: true }],
      ['PUT', '/api/help/posts/1', { body: 'Edited', state: 'closed' }],
      ['POST', '/api/help/posts/1/comments', { body: 'Reply', byAdmin: true }],
      ['POST', '/api/leaders/announcements', { title: 'Hi', text: 'Body', authorId: 'other' }],
      [
        'PUT',
        '/api/leaders/players/%23QPGPQ0RP/%23P0PYQ8R2/flagged',
        { note: 'Check', byPerson: 'other' },
      ],
      ['PUT', '/api/cwl-team/which-clan', { rule: [], extra: true }],
      ['PUT', '/api/admin/roles/some-id', { role: 'rep', currentRole: 'none', cwlTeam: true }],
    ]

    for (const [method, path, body] of cases) {
      const res = await app.request(path, {
        method,
        headers: {
          Origin: ORIGIN,
          Cookie: owner.cookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      expect(res.status).toBe(400)
    }

    // CSRF Origin checks: missing, null, HTTP downgrade, and prefix/subdomain tricks all return 403
    for (const badOrigin of [
      undefined,
      'null',
      'http://thenations.test',
      'https://thenations.test.evil.com',
      'https://sub.thenations.test',
    ]) {
      const headers: Record<string, string> = {
        Cookie: owner.cookie,
        'Content-Type': 'application/json',
      }
      if (badOrigin !== undefined) headers.Origin = badOrigin

      const res = await app.request('/api/notifications/read', {
        method: 'POST',
        headers,
        body: JSON.stringify({ all: true }),
      })
      expect(res.status).toBe(403)
    }
  })

  test('Clash outage during POST /api/me/accounts returns 503 game-unavailable instead of 500', async () => {
    const downClash = makeClashStub({
      verifyPlayerToken: async () => {
        throw new ClashUnavailable('The game did not answer in time.')
      },
    })
    const app = makeApp({ clash: downClash })
    const user = await createActor({ name: 'User' })

    const res = await app.request('/api/me/accounts', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: user.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tag: '#P0PYQ8R2', token: 'tok' }),
    })
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ reason: 'game-unavailable' })
  })

  test('scheduled job refreshes stale Clash accounts and survives board read errors without crashing', async () => {
    const member = await createActor({ name: 'ActiveMember', gameRank: 'member' })
    // Set refreshed_at and home_seen_at to 2 days ago
    const twoDaysAgo = new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000)
    await pool.query(
      'UPDATE clash_accounts SET refreshed_at = $2, home_seen_at = $2 WHERE person_id = $1',
      [member.id, twoDaysAgo],
    )

    let refreshedTag = ''
    const clash = makeClashStub({
      getPlayer: async (tag: string) => {
        refreshedTag = tag
        return {
          tag,
          name: 'ActiveMember',
          townHall: 18,
          clanTag: HOME_CLAN,
          clanName: 'Blast',
          role: 'coLeader',
        }
      },
    })

    const stop = startJob(pool, {
      intervalMs: 60_000,
      clash,
      homeClanTags: [HOME_CLAN],
      board: async () => {
        throw new Error('bot schema offline at postgres://nations_site:supersecret@db:5432/nations')
      },
      now: () => NOW,
    })

    try {
      await new Promise((resolve) => setTimeout(resolve, 120))
    } finally {
      stop()
    }

    expect(refreshedTag).toMatch(/^#P0/)
    const row = await pool.query<{ home_rank: string; town_hall: number }>(
      'SELECT home_rank, town_hall FROM clash_accounts WHERE person_id = $1',
      [member.id],
    )
    expect(row.rows[0]).toEqual({ home_rank: 'coLeader', town_hall: 18 })
  })

  test('structured log helpers strip control characters and redact Postgres DSNs, Bearer tokens, and capability URLs', () => {
    const dirty =
      'failed on postgres://nations_site:topsecret@db:5432/nations with Bearer secret.jwt.token and https://fcm.googleapis.com/fcm/send/secret-device\r\n{"level":"info","forged":true}'
    const cleaned = sanitizeLogText(dirty)

    expect(cleaned).not.toContain('topsecret')
    expect(cleaned).not.toContain('secret.jwt.token')
    expect(cleaned).not.toContain('secret-device')
    expect(cleaned).not.toContain('\r')
    expect(cleaned).not.toContain('\n')
    expect(cleaned).toContain('postgres://[REDACTED]')
    expect(cleaned).toContain('Bearer [REDACTED]')
    expect(cleaned).toContain('https://fcm.googleapis.com/[REDACTED]')

    const err = Object.assign(new Error(dirty), { code: '23505\r\n' })
    const info = safeErrorInfo(err)
    expect(info.errorCode).toBe('23505')
    expect(info.message).not.toContain('topsecret')
  })
})
