import { useState } from 'react'
import { ExternalLink, Plus, Save, Trash2 } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill, Section } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDateTime } from '../../lib/format'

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
  const { data, error, loading, reload } = useApi<BotPayload>('/api/cwl-team/bot')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [linkDrafts, setLinkDrafts] = useState<Record<number, string>>({})
  const [newCommand, setNewCommand] = useState({ name: '', reply: '', audience: 'everyone' as 'everyone' | 'admins' })
  const [pendingAction, setPendingAction] = useState<{
    title: string
    message: string
    confirmLabel: string
    run: () => Promise<void>
  } | null>(null)

  async function saveText(name: string) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/texts/${encodeURIComponent(name)}`, { method: 'PUT', body: { text: drafts[name] ?? '' } })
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
      setMessage('Back to the starting text.')
      reload()
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function saveLink(level: number) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/cwl-team/bot/links/${level}`, { method: 'PUT', body: { url: linkDrafts[level] ?? '' } })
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
      await api('/api/cwl-team/bot/commands', { method: 'POST', body: newCommand })
      setNewCommand({ name: '', reply: '', audience: 'everyone' })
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
    <RequireLevel level="cwl-team" notice="members">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="CWL team" title="Bot page" lede="The reply texts, base links and text commands the Nations bot uses.">
            <div className="row">
              {data ? <Pill tone={data.writable ? 'green' : 'muted'}>{data.writable ? 'Writing is on' : 'Writing is off'}</Pill> : null}
            </div>
          </PageHeader>

          {message ? <p className="hint" role="status" style={{ marginBottom: 'var(--space-4)' }}>{message}</p> : null}
          {loading && !data ? <p className="hint">Loading the bot&apos;s data.</p> : null}
          {error ? <BotUnavailable error={error} /> : null}

          {data ? (
            <>
              <Section title="Reply texts">
                <div className="stack">
                  {data.texts.map((text) => (
                    <div key={text.name} className="card stack">
                      <div className="row row--between">
                        <strong>!{text.name}</strong>
                        <Pill tone={text.saved ? 'accent' : 'muted'}>{text.saved ? 'Saved' : 'Starting text'}</Pill>
                      </div>
                      <textarea
                        className="textarea"
                        value={drafts[text.name] ?? text.saved ?? text.starting ?? ''}
                        onChange={(event) => setDrafts((value) => ({ ...value, [text.name]: event.target.value }))}
                        maxLength={2000}
                        disabled={!data.writable}
                      />
                      {text.changedAt ? <span className="hint">Last changed {formatDateTime(text.changedAt)}</span> : null}
                      {data.writable ? (
                        <div className="row">
                          <button type="button" className="button button--small button--primary" onClick={() => void saveText(text.name)} disabled={busy}>
                            <Save size={14} aria-hidden="true" /> Save
                          </button>
                          <button
                            type="button"
                            className="button button--small"
                            onClick={() =>
                              setPendingAction({
                                title: `Reset !${text.name} to starting text?`,
                                message: 'Your custom reply text will be removed and replaced with the bot default.',
                                confirmLabel: 'Reset text',
                                run: () => resetText(text.name),
                              })
                            }
                            disabled={busy || !text.saved}
                          >
                            <Trash2 size={14} aria-hidden="true" /> Back to starting text
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Base links">
                {data.links.length === 0 ? <EmptyState title="No base links are set up yet." /> : null}
                <div className="stack">
                  {data.links.map((link) => (
                    <div key={link.level} className="card stack">
                      <div className="row row--between">
                        <strong>Town Hall {link.level}</strong>
                        <Pill tone={link.saved ? 'accent' : 'muted'}>{link.saved ? 'Saved' : 'Starting link'}</Pill>
                      </div>
                      <input
                        className="input"
                        type="url"
                        aria-label={`Town Hall ${link.level} base link`}
                        value={linkDrafts[link.level] ?? link.saved ?? link.starting ?? ''}
                        onChange={(event) => setLinkDrafts((value) => ({ ...value, [link.level]: event.target.value }))}
                        maxLength={300}
                        disabled={!data.writable}
                      />
                      {link.changedAt ? <span className="hint">Last changed {formatDateTime(link.changedAt)}</span> : null}
                      {data.writable ? (
                        <div className="row">
                          <button type="button" className="button button--small button--primary" onClick={() => void saveLink(link.level)} disabled={busy}>
                            <Save size={14} aria-hidden="true" /> Save
                          </button>
                          <button
                            type="button"
                            className="button button--small"
                            onClick={() =>
                              setPendingAction({
                                title: `Reset Town Hall ${link.level} base link?`,
                                message: 'Your custom base link will be removed and replaced with the starting link.',
                                confirmLabel: 'Reset link',
                                run: () => resetLink(link.level),
                              })
                            }
                            disabled={busy || !link.saved}
                          >
                            <Trash2 size={14} aria-hidden="true" /> Back to starting link
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Text commands">
                {data.commands.length === 0 ? <EmptyState title="No text commands yet." /> : null}
                <div className="stack">
                  {data.commands.map((command) => (
                    <div key={command.name} className="card">
                      <div className="row row--between">
                        <strong>!{command.name}</strong>
                        <div className="row">
                          <Pill tone={command.audience === 'admins' ? 'red' : 'muted'}>{command.audience}</Pill>
                          {data.writable ? (
                            <button
                              type="button"
                              className="button button--danger button--small"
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
                              <Trash2 size={14} aria-hidden="true" /> Remove
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <p className="card-text" style={{ marginTop: 'var(--space-2)', whiteSpace: 'pre-wrap' }}>{command.reply}</p>
                    </div>
                  ))}
                </div>

                {data.writable ? (
                  <form className="card stack" onSubmit={addCommand} style={{ marginTop: 'var(--space-4)' }}>
                    <h3 className="card-title"><Plus size={16} aria-hidden="true" />Add a command</h3>
                    <div className="field">
                      <label htmlFor="command-name">Name</label>
                      <input id="command-name" className="input" value={newCommand.name} onChange={(event) => setNewCommand((value) => ({ ...value, name: event.target.value }))} maxLength={20} required />
                    </div>
                    <div className="field">
                      <label htmlFor="command-reply">Reply</label>
                      <textarea id="command-reply" className="textarea" value={newCommand.reply} onChange={(event) => setNewCommand((value) => ({ ...value, reply: event.target.value }))} maxLength={2000} required />
                    </div>
                    <div className="field">
                      <label htmlFor="command-audience">Audience</label>
                      <select id="command-audience" className="select" value={newCommand.audience} onChange={(event) => setNewCommand((value) => ({ ...value, audience: event.target.value as 'everyone' | 'admins' }))}>
                        <option value="everyone">Everyone</option>
                        <option value="admins">Admins</option>
                      </select>
                    </div>
                    <button type="submit" className="button button--primary" disabled={busy}>Add command</button>
                  </form>
                ) : null}
              </Section>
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
    </RequireLevel>
  )
}

type RulePayload = { rule: { league: string; levels: number[] }[]; leagues: string[] }

export function CwlRulePage() {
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
    <RequireLevel level="cwl-team" notice="members">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="CWL team" title="Which clan rule" lede="Which Town Hall levels each league accepts. A level may belong to more than one league." />

          {message ? <p className="hint" role="status">{message}</p> : null}
          {loading && !data ? <p className="hint">Loading the rule.</p> : null}
          {error ? <BotUnavailable error={error} /> : null}

          {data ? (
            <div className="stack">
              {data.leagues.map((league) => {
                const levels = draft[league] ?? data.rule.find((row) => row.league === league)?.levels ?? []
                return (
                  <div key={league} className="card">
                    <h2 style={{ fontSize: '1.125rem' }}>{league}</h2>
                    <div className="row" style={{ marginTop: 'var(--space-3)', gap: 'var(--space-2)' }}>
                      {Array.from({ length: 23 }, (_, index) => index + 8).map((level) => {
                        const on = levels.includes(level)
                        return (
                          <button
                            key={level}
                            type="button"
                            className={`button button--small${on ? ' button--primary' : ''}`}
                            aria-pressed={on}
                            onClick={() =>
                              setDraft((value) => ({
                                ...value,
                                [league]: on ? levels.filter((item) => item !== level) : [...levels, level].sort((a, b) => a - b),
                              }))
                            }
                          >
                            {level}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
              <button type="button" className="button button--primary" onClick={() => void save()} disabled={busy}>Save the rule</button>
            </div>
          ) : null}
        </div>
      </AppLayout>
    </RequireLevel>
  )
}

export function CwlResultsPage() {
  const { data, loading, error } = useApi<{ url: string | null }>('/api/cwl-team/results')

  return (
    <RequireLevel level="cwl-team" notice="members">
      <AppLayout>
        <div className="page page--wide">
          <PageHeader eyebrow="CWL team" title="Results" lede="The Nations CWL Tracker sheet.">
            {data?.url ? (
              <a className="button" href={data.url} rel="noopener noreferrer" target="_blank">
                Open in a new tab
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : null}
          </PageHeader>

          {loading ? <p className="hint">Loading the sheet.</p> : null}
          {error ? <BotUnavailable error={error} /> : null}
          {data && !data.url ? <EmptyState title="The CWL results are not set up yet." /> : null}
          {data?.url ? (
            <iframe
              src={data.url}
              title="The Nations CWL tracker"
              style={{ width: '100%', minHeight: '70vh', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)' }}
            />
          ) : null}
        </div>
      </AppLayout>
    </RequireLevel>
  )
}
