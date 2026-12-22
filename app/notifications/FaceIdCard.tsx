'use client'
// 🙂 Turn on Face ID for this phone, and the 15-minute privacy lock.
import { useEffect, useState } from 'react'
import { startRegistration } from '@simplewebauthn/browser'

const post = (body: object) => fetch('/api/passkey', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))

export default function FaceIdCard() {
  const [can, setCan] = useState<'checking' | 'yes' | 'no'>('checking')
  const [safari, setSafari] = useState(false)
  const [key, setKey] = useState<string | null>(null) // this phone's key, '1' = already there from iCloud
  const [lock, setLock] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    (async () => {
      setSafari(/iPhone|iPad/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches && (navigator as any).standalone !== true)
      const ok = !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
      const s = ok ? await post({ op: 'state' }) : null
      // Turned off from another phone: nothing is saved any more, so show "Turn on" again.
      if (s?.ok && !s.count) localStorage.removeItem('ginger-faceid')
      setKey(localStorage.getItem('ginger-faceid'))
      setLock(!!localStorage.getItem('ginger-lock'))
      setCan(ok ? 'yes' : 'no')
    })().catch(() => setCan('no'))
  }, [])

  function putLock(on: boolean, k: string | null) {
    if (on) { localStorage.setItem('ginger-active', String(Date.now())); localStorage.setItem('ginger-lock', k ?? '1') } else localStorage.removeItem('ginger-lock')
    setLock(on)
  }
  function done(k: string) {
    localStorage.setItem('ginger-faceid', k); setKey(k); putLock(true, k)
    setMsg({ ok: true, text: 'Face ID is on. Ginger will lock after 15 minutes away.' })
  }
  async function turnOn() {
    setBusy(true); setMsg(null)
    try {
      const o = await post({ op: 'options' })
      if (!o.ok) { setMsg({ ok: false, text: o.message }); return }
      const response = await startRegistration({ optionsJSON: o.options })
      const r = await post({ op: 'add', response })
      if (r.ok) done(response.id); else setMsg({ ok: false, text: r.message })
    } catch (e: any) {
      if (e?.name === 'InvalidStateError') done('1') // this phone already has one (new iPhone, same iCloud)
      else setMsg({ ok: false, text: 'Face ID was not turned on. Please try again.' })
    } finally { setBusy(false) }
  }
  async function turnOff() {
    if (!window.confirm('Turn off Face ID sign-in on all your devices? Your passcode still works.')) return
    setBusy(true); setMsg(null)
    const r = await post({ op: 'remove' })
    if (r.ok) { localStorage.removeItem('ginger-faceid'); setKey(null); putLock(false, null) }
    setBusy(false); setMsg({ ok: !!r.ok, text: r.ok ? 'Face ID is off. You can also delete the Ginger passkey in the iPhone Passwords app.' : r.message })
  }

  return (
    <div className="nt">
      <section className="nt-card">
        <h2>Face ID</h2>
        {can === 'checking' && <p>Checking…</p>}
        {can === 'no' && <p>Face ID isn’t available here. On iPhone, open Ginger from its Home Screen icon.</p>}
        {can === 'yes' && !key && (<>
          <p style={{ marginBottom: 12 }}>Sign in with your face, and lock Ginger when it has been away for 15 minutes. Your passcode still works.</p>
          {safari && <p style={{ marginBottom: 12 }}><b>Open Ginger from its Home Screen icon first.</b> The lock only covers the place where you turn it on.</p>}
          <button className="btn nt-main" disabled={busy} onClick={turnOn}>{busy ? 'Turning on…' : 'Turn on Face ID'}</button>
        </>)}
        {can === 'yes' && key && (<>
          <div className="nt-row"><span className="nt-on">✅ Face ID is on</span><button className="nt-link" disabled={busy} onClick={turnOff}>Turn off</button></div>
          <div className="nt-row" style={{ marginTop: 8 }}>
            <span className="nt-on">{lock ? '✅ Locks after 15 minutes away' : 'Lock is off'}</span>
            <span>
              {lock && <><button className="nt-link" onClick={() => window.dispatchEvent(new Event('ginger-lock-now'))}>Lock now</button> · </>}
              <button className="nt-link" onClick={() => { putLock(!lock, key); setMsg(null) }}>{lock ? 'Turn off' : 'Turn on'}</button>
            </span>
          </div>
        </>)}
        {msg && <p className={`nt-msg${msg.ok ? '' : ' bad'}`} role="status" style={{ marginTop: 10 }}>{msg.text}</p>}
      </section>
    </div>
  )
}
