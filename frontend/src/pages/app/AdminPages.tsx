import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Shield, Users } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDateTime } from '../../lib/format'
import type { HelpPostSummary, RolePage } from '../../lib/types'

type UsersPayload = {
  users: {
    id: string
    displayName: string
    role: string
    cwlTeam: boolean
    level: string
    providers: string[]
    accounts: string[]
    lastSeenAt: string | null
  }[]
  page: number
  hasMore: boolean
}

export function AdminUsersPage() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const query = new URLSearchParams({ page: String(page) })
  if (q.trim()) query.set('q', q.trim())
  const { data, loading, error, reload } = useApi<UsersPayload>(`/api/admin/users?${query.toString()}`, [page])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmUser, setConfirmUser] = useState<{ id: string; displayName: string } | null>(null)

  async function endSessions(id: string) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/admin/users/${encodeURIComponent(id)}/end-sessions`, { method: 'POST' })
      setMessage('All sessions ended.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <RequireLevel level="admin">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Admin" title="Users" lede="Everyone with an account, their logins, Clash accounts and last visit.">
            <form className="row" onSubmit={(event) => { event.preventDefault(); setPage(1); reload() }}>
              <input className="input" style={{ maxWidth: '20rem' }} value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search by name or tag" aria-label="Search users" />
              <button type="submit" className="button">Search</button>
            </form>
          </PageHeader>

          {message ? <p className="hint" role="status">{message}</p> : null}
          {loading && !data ? <p className="hint">Loading users.</p> : null}
          {error ? <p className="state state--error">{error.message}</p> : null}
          {data && data.users.length === 0 ? <EmptyState title="No users match." /> : null}

          <div className="stack">
            {(data?.users ?? []).map((user) => (
              <article key={user.id} className="card">
                <div className="row row--between">
                  <div>
                    <strong>{user.displayName}</strong>
                    <p className="hint">
                      {user.level} · role {user.role}
                      {user.cwlTeam ? ' · CWL team' : ''} · {user.providers.join(', ') || 'no login'}
                      {user.lastSeenAt ? ` · last seen ${formatDateTime(user.lastSeenAt)}` : ''}
                    </p>
                    {user.accounts.length > 0 ? <p className="tag">{user.accounts.join(' · ')}</p> : null}
                  </div>
                  <button
                    type="button"
                    className="button button--small"
                    onClick={() => setConfirmUser({ id: user.id, displayName: user.displayName })}
                    disabled={busy}
                  >
                    End all sessions
                  </button>
                </div>
              </article>
            ))}
          </div>

          {data ? (
            <div className="row row--between" style={{ marginTop: 'var(--space-6)' }}>
              <button type="button" className="button button--small" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page === 1}>Newer</button>
              <span className="hint">Page {page}</span>
              <button type="button" className="button button--small" onClick={() => setPage((value) => value + 1)} disabled={!data.hasMore}>Older</button>
            </div>
          ) : null}
        </div>

        <ConfirmDialog
          open={confirmUser !== null}
          title={confirmUser ? `End all sessions for ${confirmUser.displayName}?` : ''}
          message="They will be signed out on every device right away."
          confirmLabel="End all sessions"
          tone="danger"
          busy={busy}
          onConfirm={() => {
            if (!confirmUser) return
            const target = confirmUser
            void endSessions(target.id).finally(() => setConfirmUser(null))
          }}
          onCancel={() => setConfirmUser(null)}
        />
      </AppLayout>
    </RequireLevel>
  )
}

export function AdminRolesPage() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const query = new URLSearchParams({ page: String(page) })
  if (q.trim()) query.set('q', q.trim())
  const { data, loading, error, reload } = useApi<RolePage>(`/api/admin/roles?${query.toString()}`, [page])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function changeRole(person: RolePage['people'][number], role: string) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/admin/roles/${encodeURIComponent(person.id)}`, {
        method: 'PUT',
        body: { role, currentRole: person.role },
      })
      setMessage('Role changed.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function changeMark(person: RolePage['people'][number], mark: boolean) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/admin/roles/${encodeURIComponent(person.id)}/cwl-team`, {
        method: 'PUT',
        body: { mark, currentMark: person.cwlTeam },
      })
      setMessage('CWL team mark changed.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <RequireLevel level="admin">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Admin" title="Roles" lede="The role and CWL team mark, with the level the game gives each person.">
            <form className="row" onSubmit={(event) => { event.preventDefault(); setPage(1); reload() }}>
              <input className="input" style={{ maxWidth: '20rem' }} value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search by name or tag" aria-label="Search people" />
              <button type="submit" className="button">Search</button>
            </form>
          </PageHeader>

          {message ? <p className="hint" role="status">{message}</p> : null}
          {loading && !data ? <p className="hint">Loading people.</p> : null}
          {error ? <p className="state state--error">{error.message}</p> : null}

          <div className="stack">
            {(data?.people ?? []).map((person) => (
              <article key={person.id} className="card">
                <div className="row row--between">
                  <div>
                    <strong>{person.displayName}</strong>
                    <p className="hint">Game level: {person.level} · role: {person.role}</p>
                    {person.accounts.map((account) => (
                      <p key={account.tag} className="tag">{account.tag} · {account.clanName ?? 'no clan'} · {account.rank ?? 'member'}</p>
                    ))}
                  </div>
                  <div className="row">
                    <select
                      className="select"
                      style={{ width: 'auto' }}
                      value={person.role}
                      disabled={busy}
                      onChange={(event) => void changeRole(person, event.target.value)}
                      aria-label={`Role for ${person.displayName}`}
                    >
                      <option value="none">None</option>
                      <option value="rep">Rep</option>
                      <option value="admin">Admin</option>
                    </select>
                    <label className="button button--small" style={{ cursor: 'pointer' }}>
                      <input type="checkbox" checked={person.cwlTeam} disabled={busy} onChange={(event) => void changeMark(person, event.target.checked)} style={{ marginRight: '0.4rem' }} />
                      CWL team
                    </label>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {data ? (
            <div className="row row--between" style={{ marginTop: 'var(--space-6)' }}>
              <button type="button" className="button button--small" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page === 1}>Newer</button>
              <span className="hint">Page {page}</span>
              <button type="button" className="button button--small" onClick={() => setPage((value) => value + 1)} disabled={!data.hasMore}>Older</button>
            </div>
          ) : null}
        </div>
      </AppLayout>
    </RequireLevel>
  )
}

export function AdminHelpPage() {
  const [state, setState] = useState<'open' | 'closed' | 'all'>('all')
  const [page, setPage] = useState(1)
  const { data, loading, error } = useApi<{ items: HelpPostSummary[]; page: number; hasMore: boolean }>(`/api/admin/help/posts?state=${state}&page=${page}`, [state, page])

  return (
    <RequireLevel level="admin">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Admin" title="Help Desk posts" lede="Every post, with its writer and state." />
          <div className="row" style={{ marginBottom: 'var(--space-4)' }}>
            {(['all', 'open', 'closed'] as const).map((value) => (
              <button key={value} type="button" className={`button button--small${state === value ? ' button--primary' : ''}`} onClick={() => { setState(value); setPage(1) }}>
                {value}
              </button>
            ))}
          </div>
          {loading && !data ? <p className="hint">Loading posts.</p> : null}
          {error ? <p className="state state--error">{error.message}</p> : null}
          {data && data.items.length === 0 ? <EmptyState title="Nothing here yet." /> : null}
          <div className="stack">
            {(data?.items ?? []).map((post) => (
              <Link key={post.id} to={`/app/help/${post.number}`} className="card card--interactive">
                <div className="row row--between">
                  <strong>#{post.number}</strong>
                  <Pill tone={post.state === 'open' ? 'green' : 'muted'}>{post.state}</Pill>
                </div>
                <p className="card-text" style={{ marginTop: 'var(--space-2)' }}>{post.body.slice(0, 120)}</p>
                <p className="hint">{formatDateTime(post.createdAt)}</p>
              </Link>
            ))}
          </div>
        </div>
      </AppLayout>
    </RequireLevel>
  )
}

type RecordPayload = { rows: { at: string; actorId: string; action: string; target: string | null; fields: string[] }[]; page: number; hasMore: boolean }

export function AdminRecordPage() {
  const [page] = useState(1)
  const { data, loading, error } = useApi<RecordPayload>(`/api/admin/record?page=${page}`, [page])

  return (
    <RequireLevel level="admin">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Admin" title="Change record" lede="Who changed what, for the last 12 months. Never secrets or the text itself." />
          {loading && !data ? <p className="hint">Loading the record.</p> : null}
          {error ? <p className="state state--error">{error.message}</p> : null}
          {data && data.rows.length === 0 ? <EmptyState title="No changes recorded yet." /> : null}
          <div className="card" style={{ overflowX: 'auto' }} role="region" aria-label="Change record" tabIndex={0}>
            <table className="prose" style={{ width: '100%' }}>
              <thead>
                <tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Fields</th></tr>
              </thead>
              <tbody>
                {(data?.rows ?? []).map((row, index) => (
                  <tr key={`${row.at}-${index}`}>
                    <td>{formatDateTime(row.at)}</td>
                    <td className="tag">{row.actorId.slice(0, 8)}</td>
                    <td>{row.action}</td>
                    <td>{row.target ?? '-'}</td>
                    <td>{row.fields.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </AppLayout>
    </RequireLevel>
  )
}

type HealthPayload = {
  database: boolean
  services: { name: string; lastSuccess: string | null; lastError: string | null }[]
}

export function AdminHealthPage() {
  const { data, loading, error, reload } = useApi<HealthPayload>('/api/admin/health')

  return (
    <RequireLevel level="admin">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Admin" title="Health" lede="Each outside service's last success and last error.">
            <button type="button" className="button button--small" onClick={reload}>Refresh</button>
          </PageHeader>
          {loading && !data ? <p className="hint">Checking services.</p> : null}
          {error ? <p className="state state--error">{error.message}</p> : null}
          {data ? (
            <div className="stack">
              <div className="card row row--between">
                <span className="row"><Activity size={16} aria-hidden="true" />The site&apos;s database</span>
                <Pill tone={data.database ? 'green' : 'red'}>{data.database ? 'Answers' : 'Does not answer'}</Pill>
              </div>
              {data.services.map((service) => (
                <div key={service.name} className="card">
                  <div className="row row--between">
                    <strong>{service.name}</strong>
                    <Pill tone={service.lastError ? 'red' : 'green'}>{service.lastError ? 'Last attempt failed' : 'OK'}</Pill>
                  </div>
                  <p className="hint">Last success: {service.lastSuccess ? formatDateTime(service.lastSuccess) : 'never'}</p>
                  <p className="hint">Last error: {service.lastError ?? 'none'}</p>
                </div>
              ))}
            </div>
          ) : null}
          <div className="card" style={{ marginTop: 'var(--space-6)' }}>
            <h2 className="card-title"><Shield size={16} aria-hidden="true" />Owner command</h2>
            <p className="card-text">
              The Owner is set once per setup by a database command, run by the owner. No page can
              make or remove the Owner.
            </p>
            <p className="card-text"><Users size={14} aria-hidden="true" /> Exactly one Owner is allowed.</p>
          </div>
        </div>
      </AppLayout>
    </RequireLevel>
  )
}
