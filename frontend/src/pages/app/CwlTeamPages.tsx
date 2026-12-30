import { useState } from 'react'
import { ExternalLink, Plus, Save, Trash2 } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDateTime, safeHttpsUrl } from '../../lib/format'

type BotPayload = {
  writable: boolean
  texts: { name: string; saved: string | null; starting: string | null; changedAt: string | null }[]
  links: { level: number; saved: string | null; starting: string | null; changedAt: string | null }[]
  commands: { name: string; reply: string; audience: 'everyone' | 'admins'; changedAt: string | null }[]
}

function BotUnavailable({ error }: { error: ApiFailure }) {
  return (
    <div className="state">
      <h2>The bot&apos;s data is not available right now.</h2>
      <p>{error.status === 503 ? 'The Nations bot did not answer, or its data has the wrong version.' : error.message}</p>
      <p className="hint">Ask the CWL team to check the bot&apos;s database.</p>
    </div>
  )
}

export function CwlBotPage() {
  return (
    <RequireLevel level="cwl-team" notice="members">
      <CwlBotInner />
    </RequireLevel>
  )
}

function CwlBotInner() {
  const { data, error, loading, reload } = useApi<BotPayload>('/api/cwl-team/bot')
  const [tab, setTab] = useState<'texts' | 'links' | 'commands'>('texts')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [linkDrafts, setLinkDrafts] = useState<Record<number, string>>({})
  const [newCommand, setNewCommand] = useState({ name: '', reply: '' })
  const [pendingAction, setPendingAction] = useState<{
    title: string
    message: string
    confirmLabel: string
    run: () => Promise<void>
  } | null>(null)

  async function saveText(name: string) {
    const item = data?.texts.find((entry) => entry.name === name)
    const value = drafts[name] ?? item?.saved ?? item?.starting ?? ''
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/texts/${encodeURIComponent(name)}`, {
        method: 'PUT',
        body: { text: value },
      })
      setDrafts((current) => {
        const next = { ...current }
        delete next[name]
        return next
      })
      setMessage('Saved. The bot uses it within a minute.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function resetText(name: string) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/texts/${encodeURIComponent(name)}`, { method: 'DELETE' })
      setDrafts((current) => {
        const next = { ...current }
        delete next[name]
        return next
      })
      setMessage('Back to the starting text.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function saveLink(level: number) {
    const item = data?.links.find((entry) => entry.level === level)
    const value = linkDrafts[level] ?? item?.saved ?? item?.starting ?? ''
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/links/${level}`, {
        method: 'PUT',
        body: { url: value },
      })
      setLinkDrafts((current) => {
        const next = { ...current }
        delete next[level]
        return next
      })
      setMessage(`Saved Town Hall ${level} link. The bot uses it within a minute.`)
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function resetLink(level: number) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/links/${level}`, { method: 'DELETE' })
      setLinkDrafts((current) => {
        const next = { ...current }
        delete next[level]
        return next
      })
      setMessage(`Town Hall ${level} is back to the starting link.`)
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function addCommand(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await api('/api/cwl-team/bot/commands', {
        method: 'POST',
        body: { name: newCommand.name, reply: newCommand.reply },
      })
      setNewCommand({ name: '', reply: '' })
      setMessage('Command added.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function removeCommand(name: string) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/commands/${encodeURIComponent(name)}`, { method: 'DELETE' })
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
          title="Bot settings"
          lede="Edit bot announcements, Town Hall base links, and clan chat commands."
          action={
            data ? (
              <Pill tone={data.writable ? 'green' : 'muted'}>
                {data.writable ? 'Bot writes enabled' : 'Read-only mode'}
              </Pill>
            ) : undefined
          }
        />

        {message ? (
          <div className="ws-notice" role="status" style={{ marginBottom: '16px' }}>
            {message}
          </div>
        ) : null}
        {loading && !data ? <p className="hint">Loading the bot&apos;s data.</p> : null}
        {error ? <BotUnavailable error={error} /> : null}

        {data ? (
          <>
            <div className="ws-tabs" role="tablist" aria-label="Bot settings sections">
              <button
                type="button"
                role="tab"
                className="ws-tab"
                aria-selected={tab === 'texts'}
                onClick={() => setTab('texts')}
              >
                Bot texts ({data.texts.length})
              </button>
              <button
                type="button"
                role="tab"
                className="ws-tab"
                aria-selected={tab === 'links'}
                onClick={() => setTab('links')}
              >
                Base links ({data.links.length})
              </button>
              <button
                type="button"
                role="tab"
                className="ws-tab"
                aria-selected={tab === 'commands'}
                onClick={() => setTab('commands')}
              >
                Commands ({data.commands.length})
              </button>
            </div>

            {tab === 'texts' ? (
              <div className="stack">
                {data.texts.map((text) => (
                  <div key={text.name} className="workspace-panel stack">
                    <div className="row row--between">
                      <strong className="tag">!{text.name}</strong>
                      <Pill tone={text.saved ? 'accent' : 'muted'}>
                        {text.saved ? 'Saved' : 'Starting text'}
                      </Pill>
                    </div>
                    <textarea
                      className="textarea"
                      value={drafts[text.name] ?? text.saved ?? text.starting ?? ''}
                      onChange={(event) =>
                        setDrafts((value) => ({ ...value, [text.name]: event.target.value }))
                      }
                      maxLength={2000}
                      disabled={!data.writable}
                    />
                    <div className="row row--between">
                      {text.changedAt ? (
                        <span className="hint">Last changed {formatDateTime(text.changedAt)}</span>
                      ) : (
                        <span />
                      )}
                      {data.writable ? (
                        <div className="row" style={{ gap: '8px' }}>
                          <button
                            type="button"
                            className="button button--small"
                            onClick={() =>
                              setPendingAction({
                                title: `Reset !${text.name} to starting text?`,
                                message:
                                  'Your custom reply text will be removed and replaced with the bot default.',
                                confirmLabel: 'Reset text',
                                run: () => resetText(text.name),
                              })
                            }
                            disabled={busy || !text.saved}
                          >
                            Reset default
                          </button>
                          <button
                            type="button"
                            className="button button--small button--primary"
                            onClick={() => void saveText(text.name)}
                            disabled={busy}
                          >
                            <Save size={13} aria-hidden="true" /> Save text
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : tab === 'links' ? (
              <>
                {data.links.length === 0 ? <EmptyState title="No base links are set up yet." /> : null}
                <div className="stack">
                  {data.links.map((link) => (
                    <div key={link.level} className="workspace-panel stack">
                      <div className="row row--between">
                        <strong>Town Hall {link.level}</strong>
                        <Pill tone={link.saved ? 'accent' : 'muted'}>
                          {link.saved ? 'Saved' : 'Starting link'}
                        </Pill>
                      </div>
                      <input
                        className="input"
                        type="url"
                        aria-label={`Town Hall ${link.level} base link`}
                        value={linkDrafts[link.level] ?? link.saved ?? link.starting ?? ''}
                        onChange={(event) =>
                          setLinkDrafts((value) => ({ ...value, [link.level]: event.target.value }))
                        }
                        maxLength={300}
                        disabled={!data.writable}
                      />
                      <div className="row row--between">
                        {link.changedAt ? (
                          <span className="hint">Last changed {formatDateTime(link.changedAt)}</span>
                        ) : (
                          <span />
                        )}
                        {data.writable ? (
                          <div className="row" style={{ gap: '8px' }}>
                            <button
                              type="button"
                              className="button button--small"
                              onClick={() =>
                                setPendingAction({
                                  title: `Reset Town Hall ${link.level} base link?`,
                                  message:
                                    'Your custom base link will be removed and replaced with the starting link.',
                                  confirmLabel: 'Reset link',
                                  run: () => resetLink(link.level),
                                })
                              }
                              disabled={busy || !link.saved}
                            >
                              Reset default
                            </button>
                            <button
                              type="button"
                              className="button button--small button--primary"
                              onClick={() => void saveLink(link.level)}
                              disabled={busy}
                            >
                              <Save size={13} aria-hidden="true" /> Save link
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                {data.commands.length === 0 ? (
                  <EmptyState title="No text commands yet." />
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Command</th>
                          <th>Reply</th>
                          {data.writable ? <th style={{ textAlign: 'right' }}>Action</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {data.commands.map((command) => (
                          <tr key={command.name}>
                            <td className="tag">
                              <strong>!{command.name}</strong>
                            </td>
                            <td style={{ whiteSpace: 'pre-wrap' }}>{command.reply}</td>
                            {data.writable ? (
                              <td style={{ textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className="button button--ghost-danger button--small"
                                  onClick={() =>
                                    setPendingAction({
                                      title: `Remove command !${command.name}?`,
                                      message: 'The bot will stop answering this custom command.',
                                      confirmLabel: 'Remove command',
                                      run: () => removeCommand(command.name),
                                    })
                                  }
                                  disabled={busy}
                                >
                                  <Trash2 size={13} aria-hidden="true" /> Remove
                                </button>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {data.writable ? (
                  <form className="workspace-panel stack" onSubmit={addCommand} style={{ marginTop: '18px' }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 'var(--text-body)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <Plus size={15} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
                      Add a command
                    </div>
                    <div className="field">
                      <label htmlFor="command-name">Command name</label>
                      <input
                        id="command-name"
                        className="input"
                        placeholder="e.g. cwl"
                        value={newCommand.name}
                        onChange={(event) =>
                          setNewCommand((value) => ({ ...value, name: event.target.value }))
                        }
                        maxLength={32}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="command-reply">Reply (visible to all members)</label>
                      <textarea
                        id="command-reply"
                        className="textarea"
                        value={newCommand.reply}
                        onChange={(event) =>
                          setNewCommand((value) => ({ ...value, reply: event.target.value }))
                        }
                        maxLength={2000}
                        required
                      />
                    </div>
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button type="submit" className="button button--primary button--small" disabled={busy}>
                        Add command
                      </button>
                    </div>
                  </form>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction?.title ?? ''}
        message={pendingAction?.message ?? ''}
        confirmLabel={pendingAction?.confirmLabel ?? 'Confirm'}
        tone="danger"
        busy={busy}
        onConfirm={() => {
          if (!pendingAction) return
          const action = pendingAction
          void action.run().finally(() => setPendingAction(null))
        }}
        onCancel={() => setPendingAction(null)}
      />
    </AppLayout>
  )
}

type RulePayload = { rule: { league: string; levels: number[] }[]; leagues: string[] }

export function CwlRulePage() {
  return (
    <RequireLevel level="cwl-team" notice="members">
      <CwlRuleInner />
    </RequireLevel>
  )
}

function CwlRuleInner() {
  const { data, error, loading, reload } = useApi<RulePayload>('/api/cwl-team/which-clan')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, number[]>>({})

  async function save() {
    setBusy(true)
    setMessage(null)
    try {
      const rule = (data?.leagues ?? []).map((league) => ({
        league,
        levels: draft[league] ?? data?.rule.find((row) => row.league === league)?.levels ?? [],
      }))
      await api('/api/cwl-team/which-clan', { method: 'PUT', body: { rule } })
      setMessage('Saved.')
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
          title="Which-clan rule"
          lede="Choose which Town Hall levels each league accepts. A level may belong to more than one league."
          action={
            data ? (
              <button
                type="button"
                className="button button--primary button--small"
                onClick={() => void save()}
                disabled={busy}
              >
                Save rule
              </button>
            ) : undefined
          }
        />

        {message ? (
          <div className="ws-notice" role="status" style={{ marginBottom: '16px' }}>
            {message}
          </div>
        ) : null}
        {loading && !data ? <p className="hint">Loading the rule.</p> : null}
        {error ? <BotUnavailable error={error} /> : null}

        {data ? (
          <div className="stack">
            {data.leagues.map((league) => {
              const levels =
                draft[league] ?? data.rule.find((row) => row.league === league)?.levels ?? []
              return (
                <div key={league} className="workspace-panel">
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 'var(--text-body)',
                      marginBottom: '10px',
                    }}
                  >
                    {league}
                  </div>
                  <div className="row" style={{ gap: '6px' }}>
                    {Array.from({ length: 23 }, (_, index) => index + 8).map((level) => {
                      const on = levels.includes(level)
                      return (
                        <button
                          key={level}
                          type="button"
                          className={`button button--small tabular${on ? ' button--primary' : ''}`}
                          aria-pressed={on}
                          onClick={() =>
                            setDraft((value) => ({
                              ...value,
                              [league]: on
                                ? levels.filter((item) => item !== level)
                                : [...levels, level].sort((a, b) => a - b),
                            }))
                          }
                        >
                          TH{level}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}

export function CwlResultsPage() {
  return (
    <RequireLevel level="cwl-team" notice="members">
      <CwlResultsInner />
    </RequireLevel>
  )
}

function CwlResultsInner() {
  const { data, loading, error } = useApi<{ url: string | null }>('/api/cwl-team/results')
  const safeUrl = safeHttpsUrl(data?.url)

  return (
    <AppLayout>
      <div className="page page--wide">
        <PageHeader
          title="CWL results"
          lede="Monthly Clan War Leagues tracker sheet."
          action={
            safeUrl ? (
              <a
                className="button button--primary button--small"
                href={safeUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                Open in a new tab
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : undefined
          }
        />

        {loading ? <p className="hint">Loading the sheet.</p> : null}
        {error ? <BotUnavailable error={error} /> : null}
        {data && !safeUrl ? <EmptyState title="The CWL results are not set up yet." /> : null}
        {safeUrl ? (
          <iframe
            src={safeUrl}
            title="The Nations CWL tracker"
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer"
            loading="lazy"
            style={{
              width: '100%',
              minHeight: '70vh',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-card)',
            }}
          />
        ) : null}
      </div>
    </AppLayout>
  )
}
