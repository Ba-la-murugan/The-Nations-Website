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
  return (
    <RequireLevel level="admin">
      <AdminUsersInner />
    </RequireLevel>
  )
}

function AdminUsersInner() {
  const [draftQuery, setDraftQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [page, setPage] = useState(1)
  const query = new URLSearchParams({ page: String(page) })
  if (submittedQuery) query.set('q', submittedQuery)
  const { data, loading, error, reload } = useApi<UsersPayload>(
    `/api/admin/users?${query.toString()}`,
    [page, submittedQuery],
  )
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<{
    id: string
    displayName: string
    kind: 'sessions' | 'access'
  } | null>(null)

  async function runUserAction(id: string, kind: 'sessions' | 'access') {
    setBusy(true)
    setMessage(null)
    try {
      await api(
        `/api/admin/users/${encodeURIComponent(id)}/${kind === 'sessions' ? 'end-sessions' : 'end-access'}`,
        { method: 'POST' },
      )
      setMessage(kind === 'sessions' ? 'All sessions ended.' : 'Departed clan access ended.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Users"
          lede="Everyone with an account, their logins, linked Clash tags, and last visit."
        />

        <form
          className="row"
          style={{ marginBottom: '16px', gap: '8px' }}
          onSubmit={(event) => {
            event.preventDefault()
            const next = draftQuery.trim()
            if (next === submittedQuery && page === 1) {
              reload()
            } else {
              setPage(1)
              setSubmittedQuery(next)
            }
          }}
        >
          <input
            className="input"
            style={{ maxWidth: '280px' }}
            value={draftQuery}
            onChange={(event) => setDraftQuery(event.target.value)}
            maxLength={100}
            placeholder="Search by name or tag..."
            aria-label="Search users"
          />
          <button type="submit" className="button button--small">
            Search
          </button>
          {draftQuery || submittedQuery ? (
            <button
              type="button"
              className="button button--small"
              onClick={() => {
                setDraftQuery('')
                setSubmittedQuery('')
                setPage(1)
              }}
            >
              Clear
            </button>
          ) : null}
        </form>

        {message ? (
          <div className="ws-notice" role="status" style={{ marginBottom: '16px' }}>
            {message}
          </div>
        ) : null}
        {loading && !data ? <p className="hint">Loading users.</p> : null}
        {error ? (
          <div className="ws-notice ws-notice--error" role="alert" style={{ marginBottom: '16px' }}>
            {error.message}
          </div>
        ) : null}
        {data && data.users.length === 0 ? <EmptyState title="No users match." /> : null}

        {(data?.users ?? []).length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Level &amp; Role</th>
                  <th>Logins</th>
                  <th>Linked tags</th>
                  <th>Last seen</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.users ?? []).map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.displayName}</strong>
                    </td>
                    <td>
                      {user.level} · {user.role}
                      {user.cwlTeam ? ' · CWL team' : ''}
                    </td>
                    <td>{user.providers.join(', ') || 'None'}</td>
                    <td className="tag">{user.accounts.join(', ') || '-'}</td>
                    <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                      {user.lastSeenAt ? formatDateTime(user.lastSeenAt) : '-'}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="row" style={{ justifyContent: 'flex-end', gap: '6px' }}>
                        <button
                          type="button"
                          className="button button--small"
                          onClick={() =>
                            setConfirmAction({
                              id: user.id,
                              displayName: user.displayName,
                              kind: 'access',
                            })
                          }
                          disabled={busy}
                        >
                          End access
                        </button>
                        <button
                          type="button"
                          className="button button--small"
                          onClick={() =>
                            setConfirmAction({
                              id: user.id,
                              displayName: user.displayName,
                              kind: 'sessions',
                            })
                          }
                          disabled={busy}
                        >
                          End sessions
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {data && (page > 1 || data.hasMore) ? (
          <div className="row row--between" style={{ marginTop: '16px' }}>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              disabled={page === 1}
            >
              Previous
            </button>
            <span className="hint">Page {page}</span>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => value + 1)}
              disabled={!data.hasMore}
            >
              Next
            </button>
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction
            ? confirmAction.kind === 'sessions'
              ? `End all sessions for ${confirmAction.displayName}?`
              : `End 7-day clan access for ${confirmAction.displayName}?`
            : ''
        }
        message={
          confirmAction?.kind === 'sessions'
            ? 'They will be signed out on every device right away.'
            : 'Any linked Clash accounts no longer in a home clan will lose member access immediately.'
        }
        confirmLabel={confirmAction?.kind === 'sessions' ? 'End all sessions' : 'End access now'}
        tone="danger"
        busy={busy}
        onConfirm={() => {
          if (!confirmAction) return
          const target = confirmAction
          void runUserAction(target.id, target.kind).finally(() => setConfirmAction(null))
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </AppLayout>
  )
}

export function AdminRolesPage() {
  return (
    <RequireLevel level="admin">
      <AdminRolesInner />
    </RequireLevel>
  )
}

function AdminRolesInner() {
  const [draftQuery, setDraftQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [page, setPage] = useState(1)
  const query = new URLSearchParams({ page: String(page) })
  if (submittedQuery) query.set('q', submittedQuery)
  const { data, loading, error, reload } = useApi<RolePage>(
    `/api/admin/roles?${query.toString()}`,
    [page, submittedQuery],
  )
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
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Roles"
          lede="Manage site roles and CWL team flags alongside each player's game-derived level."
        />

        <form
          className="row"
          style={{ marginBottom: '16px', gap: '8px' }}
          onSubmit={(event) => {
            event.preventDefault()
            const next = draftQuery.trim()
            if (next === submittedQuery && page === 1) {
              reload()
            } else {
              setPage(1)
              setSubmittedQuery(next)
            }
          }}
        >
          <input
            className="input"
            style={{ maxWidth: '280px' }}
            value={draftQuery}
            onChange={(event) => setDraftQuery(event.target.value)}
            maxLength={100}
            placeholder="Search by name or tag..."
            aria-label="Search people"
          />
          <button type="submit" className="button button--small">
            Search
          </button>
          {draftQuery || submittedQuery ? (
            <button
              type="button"
              className="button button--small"
              onClick={() => {
                setDraftQuery('')
                setSubmittedQuery('')
                setPage(1)
              }}
            >
              Clear
            </button>
          ) : null}
        </form>

        {message ? (
          <div className="ws-notice" role="status" style={{ marginBottom: '16px' }}>
            {message}
          </div>
        ) : null}
        {loading && !data ? <p className="hint">Loading people.</p> : null}
        {error ? (
          <div className="ws-notice ws-notice--error" role="alert" style={{ marginBottom: '16px' }}>
            {error.message}
          </div>
        ) : null}

        {(data?.people ?? []).length > 0 ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Game level</th>
                  <th>Site role</th>
                  <th style={{ textAlign: 'right' }}>CWL Team</th>
                </tr>
              </thead>
              <tbody>
                {(data?.people ?? []).map((person) => (
                  <tr key={person.id}>
                    <td>
                      <strong>{person.displayName}</strong>
                      {person.accounts.map((account) => (
                        <div
                          key={account.tag}
                          className="tag"
                          style={{ fontSize: 'var(--text-label)' }}
                        >
                          {account.tag} · {account.clanName ?? 'no clan'} · {account.rank ?? 'member'}
                        </div>
                      ))}
                    </td>
                    <td>
                      <Pill tone="muted">{person.level}</Pill>
                    </td>
                    <td>
                      {person.role === 'owner' ? (
                        <Pill tone="accent">Owner</Pill>
                      ) : (
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '5px 10px' }}
                          value={person.role}
                          disabled={busy}
                          onChange={(event) => void changeRole(person, event.target.value)}
                          aria-label={`Role for ${person.displayName}`}
                        >
                          <option value="none">None</option>
                          <option value="rep">Rep</option>
                          <option value="admin">Admin</option>
                        </select>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        role="switch"
                        className="ws-switch"
                        aria-checked={person.role === 'owner' ? true : person.cwlTeam}
                        aria-label={`CWL team for ${person.displayName}`}
                        disabled={busy || person.role === 'owner'}
                        onClick={() => void changeMark(person, !person.cwlTeam)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {data && (page > 1 || data.hasMore) ? (
          <div className="row row--between" style={{ marginTop: '16px' }}>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              disabled={page === 1}
            >
              Previous
            </button>
            <span className="hint">Page {page}</span>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => value + 1)}
              disabled={!data.hasMore}
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}

export function AdminHelpPage() {
  return (
    <RequireLevel level="admin">
      <AdminHelpInner />
    </RequireLevel>
  )
}

function AdminHelpInner() {
  const [state, setState] = useState<'open' | 'closed' | 'all'>('all')
  const [page, setPage] = useState(1)
  const { data, loading, error } = useApi<{
    items: HelpPostSummary[]
    page: number
    hasMore: boolean
  }>(`/api/admin/help/posts?state=${state}&page=${page}`, [state, page])

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Help Desk posts"
          lede="Every Help Desk thread, with its state and timestamp."
        />
        <div className="ws-tabs" role="tablist" aria-label="Filter Help Desk posts">
          {(['all', 'open', 'closed'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              className="ws-tab"
              aria-selected={state === value}
              onClick={() => {
                setState(value)
                setPage(1)
              }}
            >
              {value === 'all' ? 'All' : value === 'open' ? 'Open' : 'Closed'}
            </button>
          ))}
        </div>
        {loading && !data ? <p className="hint">Loading posts.</p> : null}
        {error ? (
          <div className="ws-notice ws-notice--error" role="alert">
            {error.message}
          </div>
        ) : null}
        {data && data.items.length === 0 ? <EmptyState title="Nothing here yet." /> : null}
        {(data?.items ?? []).length > 0 ? (
          <div className="hairline-list">
            {(data?.items ?? []).map((post) => (
              <Link key={post.id} to={`/app/help/${post.number}`} className="hairline-row-link">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                    #{post.number} {post.body.split('\n')[0]?.slice(0, 100) || 'Empty post'}
                  </div>
                  <div className="hint tabular" style={{ marginTop: '2px', fontSize: 'var(--text-label)' }}>
                    {formatDateTime(post.createdAt)}
                  </div>
                </div>
                <Pill tone={post.state === 'open' ? 'green' : 'muted'}>
                  {post.state === 'open' ? 'Open' : 'Closed'}
                </Pill>
              </Link>
            ))}
          </div>
        ) : null}
        {data && (page > 1 || data.hasMore) ? (
          <div className="row row--between" style={{ marginTop: '16px' }}>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              disabled={page === 1}
            >
              Newer
            </button>
            <span className="hint">Page {page}</span>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => value + 1)}
              disabled={!data.hasMore}
            >
              Older
            </button>
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}

type RecordPayload = {
  rows: {
    at: string
    actorId: string
    action: string
    target: string | null
    fields: string[]
  }[]
  page: number
  hasMore: boolean
}

export function AdminRecordPage() {
  return (
    <RequireLevel level="admin">
      <AdminRecordInner />
    </RequireLevel>
  )
}

function AdminRecordInner() {
  const [page, setPage] = useState(1)
  const { data, loading, error } = useApi<RecordPayload>(`/api/admin/record?page=${page}`, [page])

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Change record"
          lede="Who changed what, for the last 12 months. Never stores secrets or message text."
        />
        {loading && !data ? <p className="hint">Loading the record.</p> : null}
        {error ? (
          <div className="ws-notice ws-notice--error" role="alert">
            {error.message}
          </div>
        ) : null}
        {data && data.rows.length === 0 ? <EmptyState title="No changes recorded yet." /> : null}
        {(data?.rows ?? []).length > 0 ? (
          <div className="table-wrap" role="region" aria-label="Change record" tabIndex={0}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Fields</th>
                </tr>
              </thead>
              <tbody>
                {(data?.rows ?? []).map((row, index) => (
                  <tr key={`${row.at}-${index}`}>
                    <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(row.at)}
                    </td>
                    <td className="tag">{row.actorId.slice(0, 8)}</td>
                    <td>{row.action}</td>
                    <td>{row.target ?? '-'}</td>
                    <td>{row.fields.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {data && (page > 1 || data.hasMore) ? (
          <div className="row row--between" style={{ marginTop: '16px' }}>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              disabled={page === 1}
            >
              Newer
            </button>
            <span className="hint">Page {page}</span>
            <button
              type="button"
              className="button button--small"
              onClick={() => setPage((value) => value + 1)}
              disabled={!data.hasMore}
            >
              Older
            </button>
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}

type HealthPayload = {
  database: boolean
  services: { name: string; lastSuccess: string | null; lastError: string | null }[]
}

export function AdminHealthPage() {
  return (
    <RequireLevel level="admin">
      <AdminHealthInner />
    </RequireLevel>
  )
}

function AdminHealthInner() {
  const { data, loading, error, reload } = useApi<HealthPayload>('/api/admin/health')

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="System health"
          lede="Database status and each outside service's last success and last error."
          action={
            <button type="button" className="button button--small" onClick={reload}>
              Refresh
            </button>
          }
        />
        {loading && !data ? <p className="hint">Checking services.</p> : null}
        {error ? (
          <div className="ws-notice ws-notice--error" role="alert">
            {error.message}
          </div>
        ) : null}
        {data ? (
          <div className="hairline-list">
            <div className="hairline-row row row--between">
              <div className="row" style={{ gap: '10px' }}>
                <Activity
                  size={15}
                  aria-hidden="true"
                  style={{ color: 'var(--color-accent-strong)' }}
                />
                <div>
                  <strong>PostgreSQL (site schema)</strong>
                  <div className="hint" style={{ marginTop: '2px' }}>
                    Primary application database
                  </div>
                </div>
              </div>
              <Pill tone={data.database ? 'green' : 'red'}>
                {data.database ? 'Healthy' : 'Unreachable'}
              </Pill>
            </div>
            {data.services.map((service) => (
              <div key={service.name} className="hairline-row row row--between">
                <div>
                  <strong>{service.name}</strong>
                  <div className="hint" style={{ marginTop: '2px' }}>
                    Last success: {service.lastSuccess ? formatDateTime(service.lastSuccess) : 'never'}
                    {service.lastError ? ` · Last error: ${service.lastError}` : ''}
                  </div>
                </div>
                <Pill tone={service.lastError ? 'red' : 'green'}>
                  {service.lastError ? 'Last attempt failed' : 'Healthy'}
                </Pill>
              </div>
            ))}
          </div>
        ) : null}
        <div className="workspace-panel" style={{ marginTop: '24px' }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: 'var(--text-body)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '6px',
            }}
          >
            <Shield size={15} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Owner command
          </div>
          <p className="hint" style={{ margin: '0 0 6px' }}>
            The Owner is set once per setup by a database command, run by the owner. No page can make
            or remove the Owner.
          </p>
          <p className="hint" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Users size={13} aria-hidden="true" /> Exactly one Owner is allowed.
          </p>
        </div>
      </div>
    </AppLayout>
  )
}
