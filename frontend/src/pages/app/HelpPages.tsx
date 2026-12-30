import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Lock, MessageSquare, Plus, Unlock } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireSession } from '../../components/gates'
import { MarkdownEditor } from '../../components/MarkdownEditor'
import { ErrorState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDateTime, timeAgo } from '../../lib/format'
import { firstLine, renderMarkdown } from '../../lib/markdown'
import type { HelpComment, HelpEvent, HelpPost, HelpPostSummary } from '../../lib/types'

type HelpList = { items: HelpPostSummary[]; page: number; hasMore: boolean }

type ThreadEntry =
  | { kind: 'comment'; at: string; comment: HelpComment }
  | { kind: 'event'; at: string; event: HelpEvent }

function StateBadge({ state }: { state: 'open' | 'closed' }) {
  return state === 'open' ? <Pill tone="green">Open</Pill> : <Pill tone="muted">Closed</Pill>
}

function clashTag(tag: string): string {
  return tag.startsWith('#') ? tag : `#${tag}`
}

function initials(name: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join('')
}

// The picture has no shared class yet, so its circle is built from tokens only.
export function WriterAvatar({ name, pictureUrl }: { name: string | null; pictureUrl: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const shape: React.CSSProperties = {
    width: 'var(--space-10)',
    height: 'var(--space-10)',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    border: '1px solid var(--color-border-strong)',
    background: 'var(--color-page-2)',
  }

  if (pictureUrl && pictureUrl !== failedUrl) {
    return (
      <img
        src={pictureUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(pictureUrl)}
        style={{ ...shape, objectFit: 'cover' }}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      style={{
        ...shape,
        display: 'grid',
        placeItems: 'center',
        color: 'var(--color-muted)',
        fontSize: 'var(--text-label)',
        fontWeight: 600,
      }}
    >
      {initials(name)}
    </span>
  )
}

const headerStrip: React.CSSProperties = {
  margin: 'calc(var(--space-6) * -1) calc(var(--space-6) * -1) var(--space-4)',
  padding: 'var(--space-3) var(--space-6)',
  borderBottom: '1px solid var(--color-border)',
  borderRadius: 'calc(var(--radius-card) - 1px) calc(var(--radius-card) - 1px) 0 0',
  background: 'var(--color-page-2)',
  alignItems: 'flex-start',
}

function WriterHeader({
  name,
  pictureUrl,
  createdAt,
  editedAt,
  admin = false,
  action,
  children,
}: {
  name: string | null
  pictureUrl: string | null
  createdAt: string
  editedAt: string | null
  admin?: boolean
  action?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header className="row row--between" style={headerStrip}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 'var(--space-3)' }}>
        <WriterAvatar name={name} pictureUrl={pictureUrl} />
        <div className="stack" style={{ gap: 'var(--space-1)' }}>
          <div className="row" style={{ gap: 'var(--space-2)' }}>
            <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 600 }}>{name ?? 'A member'}</span>
            {admin ? <Pill tone="accent">Admin</Pill> : null}
          </div>
          <span className="hint" title={formatDateTime(createdAt)}>
            <time dateTime={createdAt}>{timeAgo(createdAt)}</time>
            {editedAt ? <> · edited</> : null}
          </span>
          {children}
        </div>
      </div>
      {action}
    </header>
  )
}

function EventLine({ event }: { event: HelpEvent }) {
  const Icon = event.kind === 'closed' ? Lock : Unlock

  return (
    <p className="row hint" style={{ gap: 'var(--space-2)', margin: 0, padding: '0 var(--space-2)' }}>
      <Icon size={14} aria-hidden="true" />
      <span>
        <strong style={{ color: 'var(--color-text)' }}>{event.actorName ?? 'An admin'}</strong>{' '}
        {event.kind === 'closed' ? 'closed' : 'reopened'} this ·{' '}
        <span title={formatDateTime(event.createdAt)}>{timeAgo(event.createdAt)}</span>
      </span>
    </p>
  )
}

export function HelpListPage() {
  return (
    <RequireSession>
      <HelpListInner />
    </RequireSession>
  )
}

function HelpListInner() {
  const [state, setState] = useState<'open' | 'closed'>('open')
  const [page, setPage] = useState(1)
  const [writing, setWriting] = useState(false)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiFailure | null>(null)
  const navigate = useNavigate()
  const list = useApi<HelpList>(`/api/help/posts?state=${state}&page=${page}`, [state, page])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const result = await api<{ post: { number: number } }>('/api/help/posts', { method: 'POST', body: { body } })
      navigate(`/app/help/${result.post.number}`)
    } catch (caught) {
      setError(caught instanceof ApiFailure ? caught : new ApiFailure('Something went wrong.', 0))
    } finally {
      setBusy(false)
    }
  }

  return (
      <AppLayout>
        <div className="page">
          <PageHeader
            title="Help Desk"
            lede="Private text-only threads between you and the admins."
            action={
              <button type="button" className="button button--primary" onClick={() => setWriting((value) => !value)}>
                <Plus size={14} aria-hidden="true" />
                {writing ? 'Cancel' : 'New post'}
              </button>
            }
          />

          {writing ? (
            <form className="workspace-panel stack" onSubmit={submit} style={{ marginBottom: '20px' }}>
              <div style={{ fontWeight: 600, fontSize: 'var(--text-body)' }}>New Help Desk post</div>
              <MarkdownEditor value={body} onChange={setBody} id="new-help-post" />
              {error ? <div className="ws-notice ws-notice--error" role="alert">{error.message}</div> : null}
              <div className="row" style={{ justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="button button--small" onClick={() => { setWriting(false); setBody('') }}>
                  Cancel
                </button>
                <button type="submit" className="button button--primary button--small" disabled={busy || body.trim().length === 0}>
                  {busy ? 'Posting…' : 'Submit post'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="ws-tabs" role="tablist" aria-label="Filter Help Desk posts">
            {(['open', 'closed'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                className="ws-tab"
                aria-selected={state === value}
                onClick={() => { setState(value); setPage(1) }}
              >
                {value === 'open' ? 'Open' : 'Closed'}
              </button>
            ))}
          </div>

          {list.loading && !list.data ? <LoadingBlock label="Loading your posts" rows={3} /> : null}
          {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
          {list.data && list.data.items.length === 0 ? (
            <div className="workspace-panel" style={{ textAlign: 'center', padding: '28px' }}>
              <div style={{ fontWeight: 600 }}>No {state} threads</div>
              <p className="hint" style={{ margin: '6px 0 0' }}>Start a new post above whenever you need a hand from the admins.</p>
            </div>
          ) : null}

          {(list.data?.items ?? []).length > 0 ? (
            <div className="hairline-list">
              {(list.data?.items ?? []).map((post) => (
                <Link key={post.id} to={`/app/help/${post.number}`} className="hairline-row-link">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                      #{post.number} {firstLine(post.body) || 'Empty post'}
                    </div>
                    <div style={{ fontSize: 'var(--text-small)', color: 'var(--color-muted)', marginTop: '2px' }}>
                      {post.commentCount} {post.commentCount === 1 ? 'reply' : 'replies'} · Opened {formatDateTime(post.createdAt)}
                    </div>
                  </div>
                  <StateBadge state={post.state} />
                </Link>
              ))}
            </div>
          ) : null}

          {list.data && (page > 1 || list.data.hasMore) ? (
            <div className="row row--between" style={{ marginTop: '16px' }}>
              <button type="button" className="button button--small" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page === 1}>Newer</button>
              <span className="hint">Page {page}</span>
              <button type="button" className="button button--small" onClick={() => setPage((value) => value + 1)} disabled={!list.data.hasMore}>Older</button>
            </div>
          ) : null}
        </div>
      </AppLayout>
  )
}

export function HelpThreadPage() {
  const { number = '' } = useParams()
  return (
    <RequireSession>
      <HelpThreadInner key={number} number={number} />
    </RequireSession>
  )
}

function HelpThreadInner({ number }: { number: string }) {
  const post = useApi<HelpPost>(`/api/help/posts/${encodeURIComponent(number)}`)
  const [comment, setComment] = useState('')
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [error, setError] = useState<ApiFailure | null>(null)

  async function addComment(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await api(`/api/help/posts/${encodeURIComponent(number)}/comments`, { method: 'POST', body: { body: comment } })
      setComment('')
      post.reload()
    } catch (caught) {
      setError(caught instanceof ApiFailure ? caught : new ApiFailure('Something went wrong.', 0))
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit() {
    setError(null)
    setBusy(true)
    try {
      await api(`/api/help/posts/${encodeURIComponent(number)}`, { method: 'PUT', body: { body } })
      setEditing(false)
      post.reload()
    } catch (caught) {
      setError(caught instanceof ApiFailure ? caught : new ApiFailure('Something went wrong.', 0))
    } finally {
      setBusy(false)
    }
  }

  async function setState(next: 'open' | 'closed') {
    setError(null)
    setBusy(true)
    try {
      const action = next === 'closed' ? 'close' : 'reopen'
      await api(`/api/admin/help/posts/${encodeURIComponent(number)}/${action}`, {
        method: 'POST',
        body: { state: post.data?.state },
      })
      post.reload()
    } catch (caught) {
      setError(caught instanceof ApiFailure ? caught : new ApiFailure('Something went wrong.', 0))
    } finally {
      setBusy(false)
    }
  }

  if (post.loading && !post.data) {
    return <AppLayout><div className="page"><LoadingBlock label="Loading the post" rows={4} /></div></AppLayout>
  }

  if (post.error) {
    return (
      <AppLayout>
        <div className="page">
          <Link to="/app/help" className="button button--ghost button--small"><ArrowLeft size={15} aria-hidden="true" />Your posts</Link>
          <div style={{ marginTop: 'var(--space-4)' }}>
            <ErrorState error={post.error} onRetry={post.reload} />
          </div>
        </div>
      </AppLayout>
    )
  }

  if (!post.data) return null
  const data = post.data
  const isAdmin = data.level === 'admin' || data.level === 'owner'

  // S25: one thread, oldest first, with the events in their place between the comments.
  const thread: ThreadEntry[] = [
    ...data.comments.map((item) => ({ kind: 'comment' as const, at: item.createdAt, comment: item })),
    ...data.events.map((item) => ({ kind: 'event' as const, at: item.createdAt, event: item })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

  return (
    <AppLayout>
      <div className="page">
        <div style={{ marginBottom: '12px' }}>
          <Link to="/app/help" className="button button--ghost button--small"><ArrowLeft size={14} aria-hidden="true" />Back to Help Desk</Link>
        </div>

        <PageHeader
          title={`#${data.number} ${firstLine(data.body) || 'Help thread'}`}
          lede={`Private thread · Visible only to you and the admins · Opened ${formatDateTime(data.createdAt)}`}
          action={
            <div className="row" style={{ gap: '8px' }}>
              <StateBadge state={data.state} />
              {isAdmin ? (
                data.state === 'open' ? (
                  <button type="button" className="button button--small" onClick={() => setConfirmClose(true)} disabled={busy}>
                    <Lock size={13} aria-hidden="true" /> Close thread
                  </button>
                ) : (
                  <button type="button" className="button button--small" onClick={() => void setState('open')} disabled={busy}>
                    <Unlock size={13} aria-hidden="true" /> Reopen thread
                  </button>
                )
              ) : null}
            </div>
          }
        />

        {error ? <div className="ws-notice ws-notice--error" role="alert" style={{ marginBottom: '16px' }}>{error.message}</div> : null}

        <div className="stack">
          <article className="card">
            <WriterHeader
              name={data.writer.name}
              pictureUrl={data.writer.pictureUrl}
              createdAt={data.createdAt}
              editedAt={data.editedAt}
              action={!editing && data.canEdit !== false ? (
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => { setEditing(true); setBody(data.body) }}
                >
                  Edit
                </button>
              ) : undefined}
            >
              {isAdmin ? (
                // S25 wants the writer's level too, but the API sends the viewer's level, so only the accounts show.
                <div className="row" style={{ gap: 'var(--space-1)' }}>
                  {data.accounts && data.accounts.length > 0 ? (
                    data.accounts.map((account) => (
                      <Pill key={account.tag} tone="muted">
                        {account.name ? `${account.name} · ${clashTag(account.tag)}` : clashTag(account.tag)}
                      </Pill>
                    ))
                  ) : (
                    <span className="hint">No linked Clash accounts</span>
                  )}
                </div>
              ) : null}
            </WriterHeader>

            {editing ? (
              <div className="stack">
                <MarkdownEditor value={body} onChange={setBody} id="edit-help-post" />
                <div className="row">
                  <button type="button" className="button button--primary" onClick={() => void saveEdit()} disabled={busy || body.trim().length === 0}>Save</button>
                  <button type="button" className="button" onClick={() => setEditing(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="prose">{renderMarkdown(data.body)}</div>
            )}
          </article>

          {thread.map((entry) =>
            entry.kind === 'comment' ? (
              <article key={entry.comment.id} className="card">
                <WriterHeader
                  name={entry.comment.writer.name}
                  pictureUrl={entry.comment.writer.pictureUrl}
                  createdAt={entry.comment.createdAt}
                  editedAt={entry.comment.editedAt}
                  admin={entry.comment.byAdmin}
                />
                <div className="prose">{renderMarkdown(entry.comment.body)}</div>
              </article>
            ) : (
              <EventLine key={entry.event.id} event={entry.event} />
            ),
          )}
        </div>

        <form className="workspace-panel stack" style={{ marginTop: '20px' }} onSubmit={addComment}>
          <div style={{ fontWeight: 600, fontSize: 'var(--text-body)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={15} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Add a reply
          </div>
          <MarkdownEditor value={comment} onChange={setComment} id="new-help-comment" minHeight="8rem" label="Your comment" />
          <div className="row row--between">
            {data.state === 'closed' ? <span className="hint">A closed post still takes comments.</span> : <span />}
            <button type="submit" className="button button--primary button--small" disabled={busy || comment.trim().length === 0}>Send reply</button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmClose}
        title={`Close Help Desk post #${data.number}?`}
        message="The post will be marked closed. Admins can reopen it later if needed."
        confirmLabel="Close post"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          void setState('closed').finally(() => setConfirmClose(false))
        }}
        onCancel={() => setConfirmClose(false)}
      />
    </AppLayout>
  )
}