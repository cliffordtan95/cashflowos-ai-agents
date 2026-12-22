'use client'
// 🛏️ The Crew rest page. The sums run on the phone (lib/crew-rest.ts), so they work
// with no internet, and what was typed stays on this phone for that flight.
// Only "Save as my rest" needs internet.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DEFAULTS, TOD_TO_LAND, clockOf, spanOf, splitRest, type RestIn } from '@/lib/crew-rest'
import type { RestCheck, RestSet } from '@/lib/trainer-plan'

const MIN = 60_000
const doha = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })
const minsOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' })

// One number they can change with a tap; the rests follow at once.
function Step({ id, label, value, text, by, min, max, onChange }: { id: string; label: string; value: number; text: string; by: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="cr-step" id={id} role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" aria-label={`${label}: ${by} minutes less`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - by))}>−</button>
      <b aria-live="polite">{text}</b>
      <button type="button" aria-label={`${label}: ${by} minutes more`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + by))}>+</button>
    </div>
  )
}

export default function RestBoard({ rest: r, canSave, crew }: { rest: RestCheck | null; canSave: boolean; crew: boolean }) {
  const router = useRouter()
  const key = `rest:${crew ? 'c' : 'o'}:${r ? `${r.trip}:${r.dir}` : 'any'}`
  const [typed, setTyped] = useState<Partial<RestIn>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [own, setOwn] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  // What they typed for this flight comes back when the app is opened again (kept for 3 days).
  useEffect(() => {
    let was: Partial<RestIn> = {}
    try { const s = JSON.parse(localStorage.getItem(key) ?? 'null'); if (s && Date.now() - s.at < 72 * 60 * MIN) was = s.typed } catch {}
    setTyped(was)
  }, [key])
  // Newer flight times when the app is opened again, and every 5 minutes. What they typed stays.
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible' && navigator.onLine) router.refresh() }
    document.addEventListener('visibilitychange', fresh)
    const t = setInterval(fresh, 5 * MIN)
    return () => { document.removeEventListener('visibilitychange', fresh); clearInterval(t) }
  }, [router])
  const set = (x: Partial<RestIn>) => {
    // undefined = back to the estimate
    const next = Object.fromEntries(Object.entries({ ...typed, ...x }).filter(e => e[1] !== undefined)) as Partial<RestIn>
    setTyped(next); setMsg(null)
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), typed: next })) } catch {}
  }
  const clear = () => { setTyped({}); setMsg(null); try { localStorage.removeItem(key) } catch {} }

  // Until they type the real times: from the roster (first service over about 2h 40m after take-off).
  const five = (ms: number) => Math.round(ms / (5 * MIN)) * 5 * MIN
  const start: RestIn = { ...DEFAULTS, done: r ? doha(five(r.dep + 160 * MIN)) : '', tod: r ? doha(five(r.land - TOD_TO_LAND * MIN)) : '' }
  const v = { ...start, ...typed }, out = splitRest(v), sum = out && !('error' in out) ? out : null
  // More than a guess once they changed something, or FlightAware has it in the air.
  const real = Object.keys(typed).length > 0 || !!r?.off
  const source = !r ? '' : r.from === 'live' ? 'FlightAware landing' : r.from === 'roster' ? 'roster landing' : 'flying distance, landing about'

  async function send(body: Record<string, unknown>, text = '') {
    if (!r) return false
    setBusy(true); setMsg(null)
    let a: { ok: boolean; message?: string }
    try {
      a = await fetch('/api/trainer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Qatar' }), trip: r.trip, dir: r.dir, dep: r.dep, ...body }) }).then(x => x.json())
    } catch { a = { ok: false, message: 'No internet, so this was not saved. The times above stay on this phone. Try again after landing.' } }
    setBusy(false)
    setMsg(a.ok ? (text ? { ok: true, text } : null) : { ok: false, text: a.message ?? 'Could not save.' })
    if (a.ok) router.refresh()
    return a.ok
  }
  // The same minute on the clock at the layover, when that is not Doha's.
  const there = (ms: number) => (r && !Number.isNaN(ms) ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: r.tz }) : '')
  const ahead = r ? minsOf(there(r.land)) - minsOf(doha(r.land)) : 0, two = !!ahead
  const local = (m: number) => clockOf(m + ahead)
  const under = (hhmm: string) => (two && /^\d\d:\d\d$/.test(hhmm) ? <p className="cr-src">{local(minsOf(hhmm))} {r!.city} time</p> : null)
  const both = (m: number) => <time>{clockOf(m)}{two && <small>{local(m)}</small>}</time>
  const mine = sum && (r?.set === 'A' ? sum.a : r?.set === 'B' ? sum.b : null)
  const range = (x: [number, number]) => `${clockOf(x[0])}–${clockOf(x[1])}`
  const saved = r?.actual ? `${doha(r.actual[0])}–${doha(r.actual[1])}` : ''
  const chips: [RestSet | 'none', string][] = [['A', 'Rest A'], ['B', 'Rest B'], ...(r && !r.sure ? [['none', 'No rest'] as ['none', string]] : [])]

  return (
    <div className={crew ? 'tr tr-blue' : 'tr'}>
      <header className="tr-head">
        <div>
          <h1 className="ph">Crew rest</h1>
          <p className="tr-sub">{r ? <>{r.flight} · {dayOf(r.dep)} · take-off <b>{doha(r.dep)}</b>, landing about <b>{doha(r.land)}</b>{two && ` (${there(r.dep)} and ${there(r.land)} ${r.city} time)`}</> : 'For any flight. Type the times below.'}</p>
          <p className="tr-sub">{two ? `Doha time first, ${r!.city} time under it.` : 'All times are Doha time'}</p>
        </div>
      </header>

      <section className="tr-card cr-out" aria-live="polite">
        {sum ? (
          <div className="cr-two">
            <div><span>Rest A</span><strong>{range(sum.a)}</strong>{two && <span className="cr-local">{local(sum.a[0])}–{local(sum.a[1])} {r!.city}</span>}<span>{spanOf(sum.half)}</span></div>
            <div><span>Rest B</span><strong>{range(sum.b)}</strong>{two && <span className="cr-local">{local(sum.b[0])}–{local(sum.b[1])} {r!.city}</span>}<span>{spanOf(sum.half)}</span></div>
          </div>
        ) : <p className="tr-note" style={{ marginTop: 0 }}>{out && 'error' in out ? out.error : 'Put in when the first main service finishes and the TOD, and both rests show here.'}</p>}
      </section>

      <section className="tr-card">
        <div className="cr-form">
          <div>
            <label>First service finished<input id="cr-done" type="time" value={v.done} onChange={e => set({ done: e.target.value })} /></label>
            {under(v.done)}
            {r && <p className="cr-src">{typed.done !== undefined ? <button type="button" className="tr-link" onClick={() => set({ done: undefined })}>Back to estimate, {start.done}</button> : 'Estimate, 2h 40m after take-off'}</p>}
          </div>
          <div>
            <label>TOD<input id="cr-tod" type="time" value={v.tod} onChange={e => set({ tod: e.target.value })} /></label>
            {under(v.tod)}
            {r && <p className="cr-src">{typed.tod !== undefined ? <button type="button" className="tr-link" onClick={() => set({ tod: undefined })}>Back to estimate, {start.tod}</button> : `Estimate from ${source} ${doha(r.land)}`}</p>}
          </div>
        </div>
        <button type="button" className="tr-link" onClick={() => set({ done: doha(Date.now()) })}>First service finishes now</button>
        <Step id="cr-ready" label="Rest A gets ready" value={v.ready} text={v.ready ? spanOf(v.ready) : 'No time'} by={5} min={0} max={60} onChange={x => set({ ready: x })} />
        <Step id="cr-gap" label="Gap for sandwich service or handover" value={v.gap} text={v.gap ? spanOf(v.gap) : 'No gap'} by={5} min={0} max={90} onChange={x => set({ gap: x })} />
        <Step id="cr-second" label="Second service before TOD" value={v.second} text={spanOf(v.second)} by={5} min={30} max={240} onChange={x => set({ second: x })} />
        {Object.keys(typed).length > 0 && <button type="button" className="tr-link" onClick={clear}>Start again</button>}
      </section>

      {sum && (
        <section className="tr-card">
          <h2>The whole flight</h2>
          <ul className="cr-steps">
            <li>{both(minsOf(v.done))}<span>First main service finished</span></li>
            <li>{both(sum.a[0])}<span>Rest A starts</span></li>
            <li>{both(sum.a[1])}<span>{v.gap ? `Rest A ends, ${v.gap >= 15 ? 'everyone together' : 'change of crew'} for ${spanOf(v.gap)}` : 'Rest A ends, Rest B starts'}</span></li>
            {v.gap > 0 && <li>{both(sum.b[0])}<span>Rest B starts</span></li>}
            <li>{both(sum.b[1])}<span>Rest B ends</span></li>
            <li>{both(sum.service)}<span>Second main service</span></li>
            <li>{both(sum.tod)}<span>TOD</span></li>
            <li>{both(sum.land)}<span>Touch down, {TOD_TO_LAND} minutes after TOD</span></li>
          </ul>
        </section>
      )}

      {r && canSave && (
        <section className="tr-card cr-mine">
          <h2>Which rest are you?</h2>
          <div className="tr-feel" role="group" aria-label="Your crew rest">
            {chips.map(([x, t]) => <button type="button" key={x} disabled={busy} aria-pressed={r.set === x} onClick={() => send({ op: 'rest', set: x })}>{t}</button>)}
          </div>
          {r.derived && <p className="tr-note">You had {r.set === 'A' ? 'Rest B' : 'Rest A'} on the way out, so this way it is {r.set === 'A' ? 'Rest A' : 'Rest B'}. Tap to change it.</p>}
          {r.set === 'none' ? <p className="tr-note">No rest on this flight. Your naps stay as planned.</p> : (
            <>
              {saved ? <p className="tr-note"><b>Your saved rest: {saved}</b>{two && `, ${there(r.actual![0])}–${there(r.actual![1])} ${r.city} time`} ({spanOf(Math.round((r.actual![1] - r.actual![0]) / MIN))}). Your nap after landing is planned from this.</p>
                : <p className="tr-note">{r.set ? 'Your naps before pick-up and after landing are planned around it.' : 'Choose one, and your naps before pick-up and after landing are planned around it.'}</p>}
              {mine && real && r.soon && range(mine) !== saved && <button type="button" className="btn cr-save" disabled={busy} onClick={() => send({ op: 'restAt', set: r.set, from: clockOf(mine[0]), to: clockOf(mine[1]) }, 'Saved.')}>Save {range(mine)} as my rest</button>}
              {own ? (
                <form className="tr-eat tr-rest-at" onSubmit={async e => { e.preventDefault(); if (await send({ op: 'restAt', from, to }, 'Saved.')) setOwn(false) }}>
                  <label>My rest from (Doha time)<input type="time" value={from} onChange={e => setFrom(e.target.value)} /></label>
                  <label>to<input type="time" value={to} onChange={e => setTo(e.target.value)} /></label>
                  <button className="btn" disabled={busy || !from || !to}>Save</button>
                </form>
              ) : r.soon && <p className="cr-acts"><button type="button" className="tr-link" onClick={() => { setFrom(r.actual ? doha(r.actual[0]) : ''); setTo(r.actual ? doha(r.actual[1]) : ''); setOwn(true) }}>{saved ? 'Change my saved rest' : 'The purser gave me my times'}</button></p>}
            </>
          )}
          {msg && <p className={msg.ok ? 'tr-note' : 'tr-note cr-bad'} role="status">{msg.text}</p>}
        </section>
      )}
      {r && !canSave && <p className="tr-note">Want naps planned around your rest? Set up <Link href="/trainer">Trainer</Link> first.</p>}
    </div>
  )
}
