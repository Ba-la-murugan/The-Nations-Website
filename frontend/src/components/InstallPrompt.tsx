import { useEffect, useState } from 'react'
import { Download, Share } from 'lucide-react'

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// S22: iPhones and iPads get the Share steps instead of a button. Only Safari's
// browser offers the Home Screen install there.
export function iosDevice(userAgent: string): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) && !/CriOS|FxiOS/.test(userAgent)
}

// S22: the install prompt in the dashboard. It appears only when the browser
// offers it, hides once installed, and stays hidden for the visit after "Not
// now". iPhones and iPads get the Share steps instead of a button.
export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('nations.install.dismissed') === '1'
    } catch {
      return false
    }
  })

  const standalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true)

  const isIos = typeof navigator !== 'undefined' && iosDevice(navigator.userAgent)

  useEffect(() => {
    const onPrompt = (raw: Event) => {
      raw.preventDefault()
      setEvent(raw as InstallEvent)
    }

    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  if (standalone || dismissed) return null
  if (!event && !isIos) return null

  function notNow() {
    setDismissed(true)
    try {
      sessionStorage.setItem('nations.install.dismissed', '1')
    } catch {
      // Private mode: the choice lasts this visit only.
    }
  }

  return (
    <div className="card" style={{ marginTop: 'var(--space-6)' }}>
      <h2 className="card-title">
        <Download size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
        Install the app
      </h2>
      {isIos && !event ? (
        <p className="card-text">
          On iPhone and iPad: tap <Share size={14} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-0.15em' }} /> Share,
          then <strong>Add to Home Screen</strong>. The Nations then opens like an app.
        </p>
      ) : (
        <p className="card-text">
          Keep The Nations one tap away. The app opens full screen and still works with the same
          account.
        </p>
      )}
      <div className="row" style={{ marginTop: 'var(--space-4)' }}>
        {event ? (
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              void event.prompt().then(() => event.userChoice).then((choice) => {
                if (choice.outcome === 'accepted') setEvent(null)
                else notNow()
              })
            }}
          >
            <Download size={15} aria-hidden="true" />
            Install
          </button>
        ) : null}
        <button type="button" className="button" onClick={notNow}>
          Not now
        </button>
      </div>
    </div>
  )
}
