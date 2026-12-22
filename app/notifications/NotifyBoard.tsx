'use client'
// 🔔 Turn on phone notifications for this phone, and choose where Ginger's messages go.
import { useEffect, useState } from 'react'

type Mode = 'app' | 'telegram' | 'both'
const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)) }
const post = (body: object) => fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))

export default function NotifyBoard({ publicKey, crew }: { publicKey: string; crew: boolean }) {
  const [support, setSupport] = useState<'checking' | 'ok' | 'install' | 'no'>('checking')
  const [on, setOn] = useState(false)
  const [denied, setDenied] = useState(false)
  const [mode, setMode] = useState<Mode>('both')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
      const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setSupport(ios && !installed ? 'install' : 'no'); return }
      setSupport('ok')
      setDenied(Notification.permission === 'denied')
      const reg = await navigator.serviceWorker.register('/sw.js')
      setOn(!!(await reg.pushManager.getSubscription()) && Notification.permission === 'granted')
      const s = await post({ op: 'state' })
      if (s.ok) setMode(s.mode)
    })().catch(() => setSupport('no'))
  }, [])

  async function turnOn() {
    setBusy(true); setMsg(null)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setDenied(perm === 'denied'); setMsg({ ok: false, text: 'Notifications were not allowed.' }); return }
      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) }))
      const r = await post({ op: 'add', sub: sub.toJSON() })
      setOn(!!r.ok); setMsg({ ok: !!r.ok, text: r.message })
    } catch { setMsg({ ok: false, text: 'Could not turn them on. Please try again.' }) } finally { setBusy(false) }
  }
  async function turnOff() {
    setBusy(true); setMsg(null)
    const reg = await navigator.serviceWorker.getRegistration('/sw.js')
    const sub = await reg?.pushManager.getSubscription()
    if (sub) { await post({ op: 'remove', endpoint: sub.endpoint }); await sub.unsubscribe().catch(() => {}) }
    setOn(false); setBusy(false); setMsg({ ok: true, text: 'Turned off on this phone.' })
  }
  async function choose(m: Mode) {
    setMode(m); setBusy(true)
    const r = await post({ op: 'mode', mode: m })
    setBusy(false); setMsg({ ok: !!r.ok, text: r.ok ? (m === 'app' ? 'Ginger will reach you in the app only.' : m === 'telegram' ? 'Ginger will reach you on Telegram only.' : 'Ginger will reach you in the app and on Telegram.') : r.message })
  }
  async function test() { setBusy(true); const r = await post({ op: 'test' }); setBusy(false); setMsg({ ok: !!r.ok, text: r.message }) }

  return (
    <div className={`nt${crew ? ' nt-blue' : ''}`}>
      <style>{CSS}</style>
      <h2 className="ph" style={{ fontSize: 18 }}>Notifications</h2>
      <p className="nt-sub">Pick-ups, wake-ups, landings, tasks, the morning brief and Us updates, straight to this phone. Free, no AI.</p>

      <section className="nt-card">
        <h2>This phone</h2>
        {support === 'checking' && <p>Checking…</p>}
        {support === 'install' && <p>First add Ginger to your Home Screen: in Safari tap <b>Share</b>, then <b>Add to Home Screen</b>. Then open Ginger from that icon and come back here.</p>}
        {support === 'no' && <p>This browser can’t show notifications. On iPhone, open Ginger from its Home Screen icon (iOS 16.4 or later).</p>}
        {support === 'ok' && (on
          ? <div className="nt-row"><span className="nt-on">✅ On for this phone</span><span><button className="nt-link" disabled={busy} onClick={test}>Send a test</button> · <button className="nt-link" disabled={busy} onClick={turnOff}>Turn off</button></span></div>
          : denied
            ? <p>Notifications are blocked for Ginger. On iPhone: Settings → Notifications → Ginger → Allow Notifications. Then come back here.</p>
            : <button className="btn nt-main" disabled={busy} onClick={turnOn}>{busy ? 'Turning on…' : '🔔 Allow notifications'}</button>)}
      </section>

      <section className="nt-card">
        <h2>Where Ginger reaches you</h2>
        <div className="nt-pick" role="radiogroup" aria-label="Where Ginger reaches you">
          {([['app', 'App only'], ['both', 'App + Telegram'], ['telegram', 'Telegram only']] as const).map(([m, t]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} disabled={busy} onClick={() => choose(m)}>{t}</button>
          ))}
        </div>
        <p className="nt-fine">If no phone has notifications on, messages still go to Telegram, so nothing is missed.</p>
      </section>
      {msg && <p className={`nt-msg${msg.ok ? '' : ' bad'}`} role="status">{msg.text}</p>}
    </div>
  )
}

const CSS = `
.nt{max-width:560px}
.nt-sub{color:var(--ink-soft);margin:4px 0 16px}
.nt-card{background:var(--card,#fff);border:1px solid var(--line,#eadfce);border-radius:18px;padding:16px;margin-bottom:14px}
.nt-card h2{font-size:15px;margin:0 0 10px}
.nt-card p{margin:0;font-size:14px;color:var(--ink-soft)}
.nt-main{width:100%;min-height:44px}
.nt-row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.nt-on{font-weight:600}
.nt-link{border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--clay-deep);cursor:pointer;min-height:32px}
.nt-pick{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.nt-pick button{min-height:44px;border-radius:12px;border:1px solid var(--line,#eadfce);background:transparent;font:inherit;font-size:14px;cursor:pointer;color:var(--ink)}
.nt-pick button.on{background:var(--ink,#1f2a44);color:#fff;border-color:transparent;font-weight:600}
.nt-blue .nt-pick button.on{background:#7FB5E0;color:#0C2A44}
.nt-fine{margin-top:10px!important;font-size:12.5px!important}
.nt-msg{font-size:14px;color:#1E7B34}.nt-msg.bad{color:#B3261E}
`
