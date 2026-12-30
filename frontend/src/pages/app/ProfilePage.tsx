import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Fingerprint, KeyRound, LogOut, Plus, Star, Trash2 } from 'lucide-react'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser'
import { AppLayout } from '../../components/AppLayout'
import { InlineClanBadge, LeagueIcon, ProviderIcon, TownHallBadge } from '../../components/BrandIcons'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireSession } from '../../components/gates'
import { InlineSpinner, PageHeader, Pill } from '../../components/ui'
import { useSession } from '../../lib/session'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDate, normaliseTag } from '../../lib/format'

type AccountsPayload = {
  accounts: {
    tag: string
    name: string | null
    townHall: number | null
    clanTag?: string | null
    clanName: string | null
    clanBadgeUrl?: string | null
    leagueName?: string | null
    leagueIconUrl?: string | null
    rank: string | null
    primary: boolean
    provenAt: string
  }[]
}

type LoginsPayload = {
  logins: { provider: 'discord' | 'google' | 'band'; createdAt: string }[]
}

type PasskeysPayload = {
  passkeys: {
    id: string
    label: string
    deviceType: string
    backedUp: boolean
    createdAt: string
    lastUsedAt: string | null
  }[]
}

export function ProfilePage() {
  return (
    <RequireSession>
      <ProfileInner />
    </RequireSession>
  )
}

function ProfileInner() {
  const navigate = useNavigate()
  const { viewer, reload: reloadSession } = useSession()
  const accounts = useApi<AccountsPayload>('/api/me/accounts')
  const logins = useApi<LoginsPayload>('/api/me/logins')
  const passkeys = useApi<PasskeysPayload>('/api/me/passkeys')

  const [tag, setTag] = useState('')
  const [token, setToken] = useState('')
  const [passkeyLabel, setPasskeyLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string; requestId?: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteText, setDeleteText] = useState('')
  const [pendingAction, setPendingAction] = useState<{
    title: string
    message: string
    confirmLabel: string
    tone?: 'danger' | 'primary'
    run: () => Promise<void>
  } | null>(null)
  const supportsPasskeys = browserSupportsWebAuthn()
  const totalLoginMethods = (logins.data?.logins.length ?? 0) + (passkeys.data?.passkeys.length ?? 0)

  async function addAccount(event: React.FormEvent) {
    event.preventDefault()
    setMessage(null)

    const cleanTag = normaliseTag(tag)
    if (!cleanTag) {
      setMessage({ tone: 'error', text: 'That clan tag is not valid. Tags use the characters 0289PYLQGRJCUV.' })
      return
    }

    setBusy(true)
    try {
      await api('/api/me/accounts', { method: 'POST', body: { tag: cleanTag, token: token.trim() } })
      setTag('')
      setToken('')
      setMessage({ tone: 'ok', text: 'Account linked.' })
      accounts.reload()
      reloadSession()
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function removeAccount(accountTag: string) {
    setMessage(null)
    setBusy(true)
    try {
      await api(`/api/me/accounts/${encodeURIComponent(accountTag)}`, { method: 'DELETE' })
      accounts.reload()
      reloadSession()
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function makePrimary(accountTag: string) {
    setMessage(null)
    setBusy(true)
    try {
      await api(`/api/me/accounts/${encodeURIComponent(accountTag)}/primary`, { method: 'PUT' })
      accounts.reload()
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function unlink(provider: 'discord' | 'google' | 'band') {
    setMessage(null)
    setBusy(true)
    try {
      await api(`/api/me/logins/${provider}`, { method: 'DELETE' })
      logins.reload()
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function addPasskey(event: React.FormEvent) {
    event.preventDefault()
    setMessage(null)
    setBusy(true)
    try {
      const started = await api<{ options: PublicKeyCredentialCreationOptionsJSON }>(
        '/api/me/passkeys/register/start',
        { method: 'POST', body: { label: passkeyLabel.trim() } },
      )
      const response = await startRegistration({ optionsJSON: started.options })
      await api('/api/me/passkeys/register/finish', {
        method: 'POST',
        body: { response },
      })
      setPasskeyLabel('')
      setMessage({ tone: 'ok', text: 'Passkey added.' })
      passkeys.reload()
    } catch (error) {
      if (error instanceof Error && error.name === 'NotAllowedError') {
        return
      }
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Could not add that passkey.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function removePasskey(id: string) {
    setMessage(null)
    setBusy(true)
    try {
      await api(`/api/me/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' })
      passkeys.reload()
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function logout(everywhere: boolean) {
    setMessage(null)
    setBusy(true)
    try {
      await api(everywhere ? '/api/auth/logout-everywhere' : '/api/auth/logout', { method: 'POST' })
      reloadSession()
      navigate('/')
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  async function deleteAccount() {
    setMessage(null)
    setBusy(true)
    try {
      await api('/api/me', { method: 'DELETE', body: { confirm: 'DELETE' } })
      window.location.assign('/')
    } catch (error) {
      const failure = error instanceof ApiFailure ? error : new ApiFailure('Something went wrong.', 0)
      setMessage({ tone: 'error', text: failure.message, requestId: failure.requestId })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Profile"
          lede="Manage your linked Clash of Clans accounts, sign-in methods, and passkeys."
          action={
            !viewer?.recentLogin ? (
              <Link to={`/login?return=${encodeURIComponent('/app/profile')}`} className="button button--small">
                Verify recent login
              </Link>
            ) : null
          }
        />

        {message ? (
          <div
            className={`ws-notice ${message.tone === 'error' ? 'ws-notice--error' : 'ws-notice--ok'}`}
            role={message.tone === 'error' ? 'alert' : 'status'}
            style={{ marginBottom: '24px' }}
          >
            <div>
              <p style={{ margin: 0 }}>{message.text}</p>
              {message.requestId ? <p className="hint" style={{ marginTop: '4px' }}>Request ID: {message.requestId}</p> : null}
            </div>
          </div>
        ) : null}

        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-head">
            <div>
              <h2>Linked Clash accounts</h2>
              <p className="hint" style={{ marginTop: '2px' }}>
                Your in-game API token is checked once to confirm ownership and is never stored.
              </p>
            </div>
          </div>

          {accounts.loading && !accounts.data ? <InlineSpinner label="Loading accounts" /> : null}

          <div className="table-wrap" style={{ marginBottom: '16px' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Tag</th>
                  <th>Town Hall</th>
                  <th>Clan &amp; Rank</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(accounts.data?.accounts ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--color-muted)', padding: '20px' }}>
                      No Clash accounts linked yet.
                    </td>
                  </tr>
                ) : (
                  (accounts.data?.accounts ?? []).map((account) => (
                    <tr key={account.tag}>
                      <td>
                        <div className="row" style={{ gap: '8px', alignItems: 'center' }}>
                          <LeagueIcon name={account.leagueName} iconUrl={account.leagueIconUrl} size={22} />
                          <div>
                            <strong>{account.name ?? 'Unnamed account'}</strong>{' '}
                            {account.primary ? <Pill tone="accent">Primary</Pill> : null}
                            {account.leagueName ? (
                              <div className="hint" style={{ fontSize: 'var(--text-label)', marginTop: '1px' }}>
                                {account.leagueName}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="tag">{account.tag}</td>
                      <td className="tabular">
                        <TownHallBadge level={account.townHall} />
                      </td>
                      <td>
                        <div className="row" style={{ gap: '7px', alignItems: 'center' }}>
                          <InlineClanBadge name={account.clanName} badgeUrl={account.clanBadgeUrl} size={22} />
                          <span>
                            {account.clanName ?? 'No clan'}
                            {account.rank ? ` · ${account.rank}` : ''}
                          </span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="row" style={{ justifyContent: 'flex-end', gap: '6px' }}>
                          {!account.primary ? (
                            <button
                              type="button"
                              className="button button--small"
                              onClick={() => void makePrimary(account.tag)}
                              disabled={busy}
                            >
                              <Star size={13} aria-hidden="true" />
                              Set primary
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="button button--ghost-danger button--small"
                            onClick={() =>
                              setPendingAction({
                                title: `Unlink ${account.name ?? account.tag}?`,
                                message: `Unlinking ${account.tag} may change your member access until you link it again.`,
                                confirmLabel: 'Unlink account',
                                tone: 'danger',
                                run: () => removeAccount(account.tag),
                              })
                            }
                            disabled={busy}
                          >
                            Unlink
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <form className="workspace-panel" onSubmit={addAccount}>
            <div style={{ fontWeight: 600, marginBottom: '12px', fontSize: 'var(--text-body)' }}>Link another account</div>
            <div className="field-row-2">
              <div className="field">
                <label htmlFor="account-tag">Player tag</label>
                <input
                  id="account-tag"
                  className="input"
                  value={tag}
                  onChange={(event) => setTag(event.target.value)}
                  placeholder="#2089PYQ0R"
                  autoComplete="off"
                  maxLength={16}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="account-token">In-game API token</label>
                <input
                  id="account-token"
                  className="input"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="Settings > More Settings > API Token"
                  autoComplete="off"
                  maxLength={200}
                  required
                />
              </div>
            </div>
            <div className="row row--between" style={{ marginTop: '14px' }}>
              <span className="hint">Verified directly against Clash of Clans.</span>
              <button type="submit" className="button button--primary button--small" disabled={busy}>
                <Plus size={14} aria-hidden="true" />
                {busy ? 'Checking with the game…' : 'Verify and link'}
              </button>
            </div>
          </form>
        </section>

        <section className="section">
          <div className="section-head">
            <div>
              <h2>Sign-in methods</h2>
              <p className="hint" style={{ marginTop: '2px' }}>
                Keep at least one login method connected so you never lose access.
              </p>
            </div>
            <Link
              to={
                viewer?.recentLogin
                  ? `/login?link=1&return=${encodeURIComponent('/app/profile')}`
                  : `/login?reason=recent-login&return=${encodeURIComponent(`/login?link=1&return=${encodeURIComponent('/app/profile')}`)}`
              }
              className="button button--small"
            >
              <Plus size={14} aria-hidden="true" />
              Link another login
            </Link>
          </div>
          {logins.loading && !logins.data ? <InlineSpinner label="Loading logins" /> : null}
          <div className="hairline-list">
            {(logins.data?.logins ?? []).map((login) => (
              <div key={login.provider} className="hairline-row row row--between">
                <div className="row" style={{ gap: '12px', alignItems: 'center' }}>
                  <ProviderIcon provider={login.provider} />
                  <div>
                    <strong style={{ textTransform: 'capitalize' }}>
                      {login.provider === 'band' ? 'BAND' : login.provider}
                    </strong>
                    <div className="hint" style={{ marginTop: '2px' }}>
                      Connected since {formatDate(login.createdAt)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() =>
                    setPendingAction({
                      title: `Unlink ${login.provider} login?`,
                      message: `You will no longer be able to sign in with ${login.provider} unless you link it again.`,
                      confirmLabel: 'Unlink',
                      tone: 'danger',
                      run: () => unlink(login.provider),
                    })
                  }
                  disabled={busy || totalLoginMethods <= 1}
                  title={totalLoginMethods <= 1 ? 'One login must stay' : undefined}
                >
                  Disconnect
                </button>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: '14px' }}>
            <button
              type="button"
              className="button button--small"
              onClick={() =>
                setPendingAction({
                  title: 'Log out?',
                  message: 'You will be signed out on this browser.',
                  confirmLabel: 'Log out',
                  tone: 'primary',
                  run: () => logout(false),
                })
              }
              disabled={busy}
            >
              <LogOut size={14} aria-hidden="true" />
              Log out
            </button>
            <button
              type="button"
              className="button button--small"
              onClick={() =>
                setPendingAction({
                  title: 'Log out from all devices?',
                  message: 'Every phone and computer signed into your account will be logged out right away.',
                  confirmLabel: 'Log out everywhere',
                  tone: 'danger',
                  run: () => logout(true),
                })
              }
              disabled={busy}
            >
              <LogOut size={14} aria-hidden="true" />
              Log out from all devices
            </button>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <div>
              <h2>Passkeys</h2>
              <p className="hint" style={{ marginTop: '2px' }}>
                Sign in quickly using your device biometrics (Windows Hello, Face ID, Touch ID) or a security key.
              </p>
            </div>
          </div>

          {passkeys.loading && !passkeys.data ? <InlineSpinner label="Loading passkeys" /> : null}

          {(passkeys.data?.passkeys ?? []).length > 0 ? (
            <div className="hairline-list" style={{ marginBottom: '14px' }}>
              {(passkeys.data?.passkeys ?? []).map((item) => (
                <div key={item.id} className="hairline-row row row--between">
                  <div className="row" style={{ gap: '10px' }}>
                    <KeyRound size={15} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
                    <div>
                      <strong>{item.label}</strong>
                      <div className="hint" style={{ marginTop: '2px' }}>
                        Added {formatDate(item.createdAt)}
                        {item.lastUsedAt ? ` · Last used ${formatDate(item.lastUsedAt)}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="button button--ghost-danger button--small"
                    onClick={() =>
                      setPendingAction({
                        title: `Remove passkey “${item.label}”?`,
                        message: 'You will no longer be able to sign in with this passkey.',
                        confirmLabel: 'Remove passkey',
                        tone: 'danger',
                        run: () => removePasskey(item.id),
                      })
                    }
                    disabled={busy || totalLoginMethods <= 1}
                    title={totalLoginMethods <= 1 ? 'One login must stay' : undefined}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {supportsPasskeys ? (
            <form className="row" style={{ flexWrap: 'wrap', gap: '8px' }} onSubmit={addPasskey}>
              <input
                id="passkey-label"
                className="input"
                style={{ maxWidth: '280px' }}
                value={passkeyLabel}
                onChange={(event) => setPasskeyLabel(event.target.value)}
                placeholder="Device name (e.g. Windows laptop)"
                aria-label="Passkey device name"
                autoComplete="off"
                maxLength={80}
              />
              <button
                type="submit"
                className="button button--small"
                disabled={busy || !viewer?.recentLogin}
              >
                <Fingerprint size={14} aria-hidden="true" />
                {busy ? 'Waiting for passkey…' : 'Add passkey'}
              </button>
              {!viewer?.recentLogin ? (
                <span className="hint">
                  <Link to={`/login?return=${encodeURIComponent('/app/profile')}`}>Log in again</Link> to add a passkey.
                </span>
              ) : null}
            </form>
          ) : (
            <p className="hint">This browser does not support passkeys.</p>
          )}
        </section>

        <section className="section">
          <div className="workspace-panel workspace-panel--danger">
            <div className="row row--between" style={{ alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--color-red-text)' }}>Delete account</div>
                <div className="hint" style={{ marginTop: '2px' }}>
                  Permanently removes your logins, passkeys, linked tags, notifications, and Help Desk threads. Needs a login from the last 10 minutes.
                </div>
              </div>
              <button
                type="button"
                className="button button--danger button--small"
                onClick={() => {
                  setConfirmDelete((value) => !value)
                  setDeleteText('')
                }}
              >
                <AlertTriangle size={14} aria-hidden="true" />
                {confirmDelete ? 'Cancel' : 'Delete account'}
              </button>
            </div>
            {confirmDelete ? (
              <div
                className="row"
                style={{
                  marginTop: '14px',
                  paddingTop: '14px',
                  borderTop: '1px solid var(--danger-border)',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <input
                  id="delete-confirm"
                  className="input"
                  style={{ maxWidth: '220px' }}
                  placeholder="Type DELETE to confirm"
                  aria-label="Type DELETE to confirm account deletion"
                  value={deleteText}
                  onChange={(event) => setDeleteText(event.target.value)}
                />
                <button
                  type="button"
                  className="button button--danger button--small"
                  disabled={deleteText !== 'DELETE' || busy}
                  onClick={() => void deleteAccount()}
                >
                  Confirm permanent deletion
                </button>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction?.title ?? ''}
        message={pendingAction?.message ?? ''}
        confirmLabel={pendingAction?.confirmLabel ?? 'Confirm'}
        tone={pendingAction?.tone ?? 'danger'}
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
