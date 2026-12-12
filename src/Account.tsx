// Optional learner accounts (#116): the Sign in with Google button, the signed in name
// with Sign out, and the question asked before switching to a Google account that already
// uses Surtrix. Used in the landing and Skills page headers, on My skills and on #expert.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { signInWithGoogle, signOutAccount, switchToGoogle, watchAccount, type GoogleSignIn } from './account.ts'
import { leftBehindText, type Account } from './accountState.ts'
import './Account.css'

export function useAccount(): Account {
  const [account, setAccount] = useState<Account>({ state: 'checking' })
  useEffect(() => watchAccount(setAccount), [])
  return account
}

type Existing = Extract<GoogleSignIn, { kind: 'existing' }>

// A button that signs in with Google. children: its label.
export function GoogleSignInButton({ className, children }: { className: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [existing, setExisting] = useState<Existing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  // Closing a dialog puts the keyboard back on the button that opened it.
  function closeExisting() {
    setExisting(null)
    button.current?.focus()
  }
  function closeError() {
    setError(null)
    button.current?.focus()
  }

  async function start() {
    setBusy(true)
    setError(null)
    try {
      const result = await signInWithGoogle()
      if (result.kind === 'existing') setExisting(result)
    } catch (e) {
      console.error('Google sign in failed', e)
      setError('Could not sign in with Google. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function switchAccount() {
    if (!existing) return
    setBusy(true)
    try {
      if (await switchToGoogle(existing.credential)) setExisting(null)
    } catch (e) {
      console.error('Switching to the Google account failed', e)
      setExisting(null)
      setError('Could not sign in with Google. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={start} disabled={busy} ref={button}>
        {children}
      </button>
      {existing && (
        <Dialog title="This Google account already uses Surtrix Tech" onClose={closeExisting}>
          <p>{leftBehindText(existing.skills, existing.questions)}</p>
          <div className="acct-btns">
            <button type="button" className="acct-btn acct-primary" onClick={switchAccount} disabled={busy} data-autofocus>
              Switch to my Google account
            </button>
            <button type="button" className="acct-btn" onClick={closeExisting} disabled={busy}>
              Stay as a guest
            </button>
          </div>
        </Dialog>
      )}
      {error && (
        <Dialog title="Not signed in" onClose={closeError}>
          <p>{error}</p>
          <div className="acct-btns">
            <button type="button" className="acct-btn" onClick={closeError} data-autofocus>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])
  // On the page itself, so no header's own layout can clip or move it.
  return createPortal(
    <div className="acct-overlay" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="acct-dialog" role="dialog" aria-modal="true" aria-labelledby="acct-dialog-title" ref={ref}>
        <h2 id="acct-dialog-title">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}

// The header's account: Sign in with Google for a guest, the name and Sign out once signed
// in, nothing while the account is still being read. pillClassName: the page's own pill.
export function AccountPill({ pillClassName }: { pillClassName: string }) {
  const account = useAccount()
  const [signOutFailed, setSignOutFailed] = useState(false)
  if (account.state === 'checking') return null
  if (account.state === 'guest') {
    return <GoogleSignInButton className={pillClassName}>Sign in with Google</GoogleSignInButton>
  }
  return (
    <span className="acct-who">
      <span className="acct-name" title={account.name}>
        {account.name}
      </span>
      <button
        type="button"
        className={pillClassName}
        onClick={() =>
          signOutAccount().catch((e) => {
            console.error('Sign out failed', e)
            setSignOutFailed(true)
          })
        }
      >
        Sign out
      </button>
      {signOutFailed && (
        <Dialog title="Still signed in" onClose={() => setSignOutFailed(false)}>
          <p>Could not sign out. Please try again.</p>
          <div className="acct-btns">
            <button type="button" className="acct-btn" onClick={() => setSignOutFailed(false)} data-autofocus>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </span>
  )
}
