import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Lock, MessageSquare, Plus, Unlock } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { RequireSession } from '../../components/gates'
import { MarkdownEditor } from '../../components/MarkdownEditor'
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDateTime, timeAgo } from '../../lib/format'
import { firstLine, renderMarkdown } from '../../lib/markdown'
import type { HelpPost, HelpPostSummary } from '../../lib/types'

type HelpList = { items: HelpPostSummary[]; page: number; hasMore: boolean }

function StateBadge({ state }: { state: 'open' | 'closed' }) {
  return state === 'open' ? <Pill tone="green">Open</Pill> : <Pill tone="muted">Closed</Pill>
}

export function HelpListPage() {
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
    <RequireSession>
      <AppLayout>
        <div className="page" style={{ maxWidth: '52rem' }}>
          <PageHeader eyebrow="Help Desk" title="Your posts" lede="Ask the leaders a question. Only you and the admins can read a thread.">
            <div className="row">
              <button type="button" className="button button--primary" onClick={() => setWriting((value) => !value)}>
                <Plus size={16} aria-hidden="true" />
                New post
              </button>
            </div>
          </PageHeader>

          {writing ? (
            <form className="card stack" onSubmit={submit} style={{ marginBottom: 'var(--space-6)' }}>
              <h2 className="card-title">New post</h2>
              <MarkdownEditor value={body} onChange={setBody} id="new-help-post" />
              {error ? <p className="hint" role="alert" style={{ color: 'var(--color-red-text)' }}>{error.message}</p> : null}
              <div className="row">
                <button type="submit" className="button button--primary" disabled={busy || body.trim().length === 0}>
                  {busy ? 'Posting' : 'Post'}
                </button>
                <button type="button" className="button" onClick={() => { setWriting(false); setBody('') }}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          <div className="row" style={{ marginBottom: 'var(--space-4)' }}>
            {(['open', 'closed'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`button button--small${state === value ? ' button--primary' : ''}`}
                onClick={() => { setState(value); setPage(1) }}
              >
                {value === 'open' ? 'Open' : 'Closed'}
              </button>
            ))}
          </div>

          {list.loading && !list.data ? <LoadingBlock label="Loading your posts" rows={3} /> : null}
          {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
          {list.data && list.data.items.length === 0 ? (
            <EmptyState title="Nothing here yet.">Write a post when you need help.</EmptyState>
          ) : null}

          <div className="stack">
            {(list.data?.items ?? []).map((post) => (
              <Link key={post.id} to={`/app/help/${post.number}`} className="card card--interactive">
                <div className="row row--between" style={{ alignItems: 'baseline' }}>
                  <strong>#{post.number}</strong>
                  <StateBadge state={post.state} />
                </div>
                <p className="card-text" style={{ marginTop: 'var(--space-2)' }}>
                  {firstLine(post.body) || 'Empty post'}
                </p>
                <p className="hint" style={{ marginTop: 'var(--space-2)' }}>
                  {timeAgo(post.createdAt)} · {post.commentCount} comment{post.commentCount === 1 ? '' : 's'}
                </p>
              </Link>
            ))}
          </div>

          {list.data ? (
            <div className="row row--between" style={{ marginTop: 'var(--space-6)' }}>
              <button type="button" className="button button--small" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page === 1}>Newer</button>
              <span className="hint">Page {page}</span>
              <button type="button" className="button button--small" onClick={() => setPage((value) => value + 1)} disabled={!list.data.hasMore}>Older</button>
            </div>
          ) : null}
        </div>
      </AppLayout>
    </RequireSession>
  )
}

export function HelpThreadPage() {
  const { number = '' } = useParams()
  const post = useApi<HelpPost>(`/api/help/posts/${encodeURIComponent(number)}`)
  const [comment, setComment] = useState('')
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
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
        <div className="page" style={{ maxWidth: '52rem' }}>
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

  return (
    <AppLayout>
      <div className="page" style={{ maxWidth: '52rem' }}>
        <Link to="/app/help" className="button button--ghost button--small"><ArrowLeft size={15} aria-hidden="true" />Your posts</Link>

        <div className="row row--between" style={{ margin: 'var(--space-4) 0' }}>
          <h1 style={{ fontSize: '1.5rem' }}>Post #{data.number}</h1>
          <div className="row">
            <StateBadge state={data.state} />
            {isAdmin ? (
              data.state === 'open' ? (
                <button type="button" className="button button--small" onClick={() => void setState('closed')} disabled={busy}>
                  <Lock size={14} aria-hidden="true" /> Close
                </button>
              ) : (
                <button type="button" className="button button--small" onClick={() => void setState('open')} disabled={busy}>
                  <Unlock size={14} aria-hidden="true" /> Reopen
                </button>
              )
            ) : null}
          </div>
        </div>

        {error ? <p className="hint" role="alert" style={{ color: 'var(--color-red-text)', marginBottom: 'var(--space-3)' }}>{error.message}</p> : null}

        <div className="stack">
          <article className="card">
            <div className="row row--between" style={{ marginBottom: 'var(--space-3)' }}>
              <div className="row">
                <strong>{data.writer.name ?? 'A member'}</strong>
                <span className="hint">{formatDateTime(data.createdAt)}</span>
                {data.editedAt ? <span className="hint">edited</span> : null}
              </div>
              {isAdmin ? <Pill tone="accent">Admin view</Pill> : null}
            </div>

            {editing ? (
              <div className="stack">
                <MarkdownEditor value={body} onChange={setBody} id="edit-help-post" />
                <div className="row">
                  <button type="button" className="button button--primary" onClick={() => void saveEdit()} disabled={busy || body.trim().length === 0}>Save</button>
                  <button type="button" className="button" onClick={() => setEditing(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <div className="prose">{renderMarkdown(data.body)}</div>
                <button
                  type="button"
                  className="button button--small"
                  style={{ marginTop: 'var(--space-3)' }}
                  onClick={() => { setEditing(true); setBody(data.body) }}
                >
                  Edit
                </button>
              </>
            )}
          </article>

          {data.events.map((event) => (
            <p key={event.id} className="hint" style={{ textAlign: 'center' }}>
              {event.kind === 'closed' ? <Lock size={12} aria-hidden="true" /> : <Unlock size={12} aria-hidden="true" />}{' '}
              {event.actorName ?? 'An admin'} {event.kind === 'closed' ? 'closed' : 'reopened'} this · {timeAgo(event.createdAt)}
            </p>
          ))}

          {data.comments.map((item) => (
            <article key={item.id} className="card">
              <div className="row row--between" style={{ marginBottom: 'var(--space-2)' }}>
                <div className="row">
                  <strong>{item.writer.name ?? 'A member'}</strong>
                  {item.byAdmin ? <Pill tone="accent">Admin</Pill> : null}
                  <span className="hint">{formatDateTime(item.createdAt)}</span>
                </div>
              </div>
              <div className="prose">{renderMarkdown(item.body)}</div>
            </article>
          ))}
        </div>

        <form className="card stack" style={{ marginTop: 'var(--space-6)' }} onSubmit={addComment}>
          <h2 className="card-title"><MessageSquare size={16} aria-hidden="true" />Add a comment</h2>
          <MarkdownEditor value={comment} onChange={setComment} id="new-help-comment" minHeight="8rem" label="Your comment" />
          <div className="row">
            <button type="submit" className="button button--primary" disabled={busy || comment.trim().length === 0}>Comment</button>
            {data.state === 'closed' ? <span className="hint">A closed post still takes comments.</span> : null}
          </div>
        </form>
      </div>
    </AppLayout>
  )
}
