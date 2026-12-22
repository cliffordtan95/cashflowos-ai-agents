'use client'
import { useEffect, useState } from 'react'
import { startAuthentication } from '@simplewebauthn/browser'

// The lock screen. One passcode field, friendly copy. On success the server sets
// the session cookie and we send you to your HQ. This page is EXCLUDED from the
// passcode gate in proxy.ts (you can't log in through a locked login page).
export default function Login() {
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [face, setFace] = useState(false)
  useEffect(() => { setFace(!!window.PublicKeyCredential) }, [])

  async function enter(home: unknown) {
    // Just signed in: don't lock straight away, and refresh the offline copies for this login.
    try { localStorage.setItem('ginger-active', String(Date.now())); localStorage.removeItem('ginger-saved-at') } catch {}
    try { await caches.delete('ginger-pages-v1') } catch {} // saved pages may belong to the other login
    window.location.href = typeof home === 'string' && home.startsWith('/') ? home : '/'
  }

  async function faceId() {
    setBusy(true)
    setError('')
    const post = (body: object) => fetch('/api/login/passkey', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json())
    try {
      const o = await post({ op: 'options' })
      if (!o.ok) throw new Error('unavailable')
      const r = await post({ op: 'verify', response: await startAuthentication({ optionsJSON: o.options }) })
      if (r.ok) return enter(r.home)
      setError("That Face ID isn't set up for Ginger. Use your passcode, then turn it on in Settings.")
    } catch {
      setError("Face ID didn't finish. Try again, or use your passcode. New here? Use your passcode first, then turn on Face ID in Settings.")
    }
    setBusy(false)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.ok) {
        enter(body.home)
        return
      }
      if (body.reason === 'no_passcode_set') {
        setError("No passcode is set yet, so there's nothing to unlock — just open the app.")
      } else {
        setError("That code didn't match. Try again.")
      }
    } catch {
      setError('Something went wrong reaching the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      {/* Nothing to navigate to until you're in. */}
      <style>{`.side,.bottomnav{display:none!important}.app{display:block}.main{max-width:none;margin:0;padding:0}`}</style>
      <form className="login-card" onSubmit={submit}>
        <div className="brand" style={{ marginBottom: 8 }}>
          <span className="logo" aria-hidden="true">🐺</span> Ginger
        </div>
        <h1 className="ph" style={{ fontSize: 18 }}>Enter your passcode</h1>
        <p className="cap" style={{ margin: '4px 0 16px' }}>
          A lock on the door, not bank-grade security — just enough to keep your numbers private.
        </p>
        <input
          className="login-input"
          type="password"
          inputMode="text"
          autoComplete="current-password"
          placeholder="Passcode"
          value={passcode}
          onChange={e => setPasscode(e.target.value)}
          autoFocus
        />
        {error ? <p className="login-error">{error}</p> : null}
        <button className="btn" type="submit" disabled={busy || !passcode} style={{ width: '100%', marginTop: 12 }}>
          {busy ? 'Checking…' : 'Unlock'}
        </button>
        {face ? (
          <button className="btn ghost" type="button" disabled={busy} onClick={faceId} style={{ width: '100%', marginTop: 10 }}>
            Sign in with Face ID
          </button>
        ) : null}
      </form>
    </div>
  )
}
