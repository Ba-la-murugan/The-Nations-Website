import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Fingerprint, KeyRound, LogOut, Plus, ShieldCheck, Star, Trash2, UserRound } from 'lucide-react'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { InlineSpinner, PageHeader, Pill } from '../../components/ui'
import { useSession } from '../../lib/session'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatDate, levelLabel, normaliseTag } from '../../lib/format'

type AccountsPayload = {
  accounts: {
    tag: string
    name: string | null
    townHall: number | null
    clanName: string | null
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
          eyebrow="Your account"
          title="Profile"
          lede="Your logins, your proven Clash accounts and the level they give you."
        >
          <div className="row">
            <Pill tone="accent">Level: {levelLabel(viewer?.level ?? 'guest')}</Pill>
            {viewer?.recentLogin ? <Pill tone="green">Recent login</Pill> : <Pill tone="muted">Log in again for changes</Pill>}
          </div>
        </PageHeader>

        {message ? (
          <div className={message.tone === 'error' ? 'state state--error' : 'card'} role={message.tone === 'error' ? 'alert' : 'status'} style={{ marginBottom: 'var(--space-6)' }}>
            <p>{message.text}</p>
            {message.requestId ? <p className="hint">Request ID: {message.requestId}</p> : null}
          </div>
        ) : null}

        <section className="section">
          <h2 className="card-title">
            <KeyRound size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Logins
          </h2>
          {logins.loading && !logins.data ? <InlineSpinner label="Loading logins" /> : null}
          <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
            {(logins.data?.logins ?? []).map((login) => (
              <div key={login.provider} className="card row row--between">
                <div>
                  <strong style={{ textTransform: 'capitalize' }}>{login.provider}</strong>
                  <p className="hint">Linked {formatDate(login.createdAt)}</p>
                </div>
                <button
                  type="button"
                  className="button button--danger button--small"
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
                  Unlink
                </button>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 'var(--space-4)' }}>
            <Link to={`/login?link=1&return=${encodeURIComponent('/app/profile')}`} className="button">
              <Plus size={16} aria-hidden="true" />
              Link another login
            </Link>
            <button
              type="button"
              className="button"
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
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
            <button
              type="button"
              className="button"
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
              <LogOut size={16} aria-hidden="true" />
              Log out from all devices
            </button>
          </div>
        </section>

        <section className="section">
          <h2 className="card-title">
            <Fingerprint size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Passkeys
          </h2>
          <p className="hint">
            Add a device passkey (Windows Hello, Face ID, Touch ID, or a password manager) as a backup login with no password or email.
          </p>

          {passkeys.loading && !passkeys.data ? <InlineSpinner label="Loading passkeys" /> : null}

          <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
            {(passkeys.data?.passkeys ?? []).map((item) => (
              <div key={item.id} className="card row row--between">
                <div>
                  <strong>{item.label}</strong>
                  <p className="hint">
                    Added {formatDate(item.createdAt)}
                    {item.lastUsedAt ? ` · last used ${formatDate(item.lastUsedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="button button--danger button--small"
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
                  <Trash2 size={14} aria-hidden="true" />
                  Remove
                </button>
              </div>
            ))}
          </div>

          {supportsPasskeys ? (
            <form className="card stack" style={{ marginTop: 'var(--space-4)' }} onSubmit={addPasskey}>
              <h3 className="card-title">
                <Plus size={16} aria-hidden="true" />
                Add a passkey
              </h3>
              <div className="field">
                <label htmlFor="passkey-label">Device name (optional)</label>
                <input
                  id="passkey-label"
                  className="input"
                  value={passkeyLabel}
                  onChange={(event) => setPasskeyLabel(event.target.value)}
                  placeholder="Windows laptop or iPhone"
                  autoComplete="off"
                  maxLength={80}
                />
              </div>
              <div className="row">
                <button
                  type="submit"
                  className="button button--primary"
                  disabled={busy || !viewer?.recentLogin}
                >
                  <Fingerprint size={16} aria-hidden="true" />
                  {busy ? 'Waiting for passkey…' : 'Add a passkey'}
                </button>
                {!viewer?.recentLogin ? (
                  <span className="hint">
                    <Link to={`/login?return=${encodeURIComponent('/app/profile')}`}>Log in again</Link> to add a passkey.
                  </span>
                ) : null}
              </div>
            </form>
          ) : (
            <p className="hint" style={{ marginTop: 'var(--space-4)' }}>
              This browser does not support passkeys.
            </p>
          )}
        </section>

        <section className="section">
          <h2 className="card-title">
            <ShieldCheck size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Clash accounts
          </h2>
          <p className="hint">
            Get the in-game token from the game&apos;s settings. It is used once and never stored.
          </p>

          {accounts.loading && !accounts.data ? <InlineSpinner label="Loading accounts" /> : null}

          <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
            {(accounts.data?.accounts ?? []).map((account) => (
              <div key={account.tag} className="card">
                <div className="row row--between">
                  <div>
                    <strong>{account.name ?? 'Unnamed account'}</strong>{' '}
                    <span className="tag">{account.tag}</span>
                    {account.primary ? <Pill tone="accent">Primary</Pill> : null}
                  </div>
                  <div className="row">
                    {!account.primary ? (
                      <button type="button" className="button button--small" onClick={() => void makePrimary(account.tag)} disabled={busy}>
                        <Star size={14} aria-hidden="true" />
                        Make primary
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="button button--danger button--small"
                      onClick={() =>
                        setPendingAction({
                          title: `Unlink ${account.name ?? account.tag}?`,
                          message: `Unlinking ${account.tag} may change your member level until you link it again.`,
                          confirmLabel: 'Unlink account',
                          tone: 'danger',
                          run: () => removeAccount(account.tag),
                        })
                      }
                      disabled={busy}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Unlink
                    </button>
                  </div>
                </div>
                <p className="hint" style={{ marginTop: 'var(--space-2)' }}>
                  {account.townHall ? `Town Hall ${account.townHall}` : 'Town Hall unknown'}
                  {account.clanName ? ` · ${account.clanName}` : ''}
                  {account.rank ? ` · ${account.rank}` : ''} · proven {formatDate(account.provenAt)}
                </p>
              </div>
            ))}
          </div>

          <form className="card stack" style={{ marginTop: 'var(--space-4)' }} onSubmit={addAccount}>
            <h3 className="card-title">
              <Plus size={16} aria-hidden="true" />
              Link a Clash account
            </h3>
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
                autoComplete="off"
                maxLength={200}
                required
              />
            </div>
            <div className="row">
              <button type="submit" className="button button--primary" disabled={busy}>
                {busy ? 'Checking with the game' : 'Link account'}
              </button>
              <span className="hint">The site asks the game whether the token matches.</span>
            </div>
          </form>
        </section>

        <section className="section">
          <h2 className="card-title">
            <UserRound size={18} aria-hidden="true" style={{ color: 'var(--color-red-text)' }} />
            Delete your account
          </h2>
          <div className="card card--red">
            <p className="card-text">
              This removes your logins, Clash accounts, villages, notifications and Help Desk posts.
              It cannot be undone, and it needs a login from the last ten minutes.
            </p>
            {confirmDelete ? (
              <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
                <div className="field">
                  <label htmlFor="delete-confirm">Type DELETE to confirm</label>
                  <input id="delete-confirm" className="input" value={deleteText} onChange={(event) => setDeleteText(event.target.value)} />
                </div>
                <div className="row">
                  <button type="button" className="button button--danger" disabled={deleteText !== 'DELETE' || busy} onClick={() => void deleteAccount()}>
                    Delete my account
                  </button>
                  <button type="button" className="button" onClick={() => { setConfirmDelete(false); setDeleteText('') }}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="button button--danger" style={{ marginTop: 'var(--space-4)' }} onClick={() => setConfirmDelete(true)}>
                <AlertTriangle size={15} aria-hidden="true" />
                Delete my account
              </button>
            )}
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
