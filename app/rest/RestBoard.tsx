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
const READY = [0, 5, 10, 15, 20, 25, 30, 45, 60], SECOND = [60, 75, 90, 105, 120, 135, 150, 165, 180], GAP = [0, 5, 10, 15, 20, 30]

export default function RestBoard({ rest: r, canSave, crew }: { rest: RestCheck | null; canSave: boolean; crew: boolean }) {
  const router = useRouter()
  const key = `rest:${crew ? 'c' : 'o'}:${r ? `${r.trip}:${r.dir}` : 'any'}`
  const [typed, setTyped] = useState<Partial<RestIn>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [own, setOwn] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  // What they typed for this flight comes back when the app is opened again (kept for a day).
  useEffect(() => {
    let was: Partial<RestIn> = {}
    try { const s = JSON.parse(localStorage.getItem(key) ?? 'null'); if (s && Date.now() - s.at < 24 * 60 * MIN) was = s.typed } catch {}
    setTyped(was)
  }, [key])
  const set = (x: Partial<RestIn>) => {
    const next = { ...typed, ...x }
    setTyped(next); setMsg(null)
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), typed: next })) } catch {}
  }
  const clear = () => { setTyped({}); setMsg(null); try { localStorage.removeItem(key) } catch {} }

  // Until they type the real times: from the roster (first service over about 2h 40m after take-off).
  const five = (ms: number) => Math.round(ms / (5 * MIN)) * 5 * MIN
  const start: RestIn = { ...DEFAULTS, done: r ? doha(five(r.dep + 160 * MIN)) : '', tod: r ? doha(five(r.land - TOD_TO_LAND * MIN)) : '' }
  const v = { ...start, ...typed }, out = splitRest(v), sum = out && !('error' in out) ? out : null
  const real = !!typed.tod // the TOD from the captain is in, so these are more than a guess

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
  const mine = sum && (r?.set === 'A' ? sum.a : r?.set === 'B' ? sum.b : null)
  const range = (x: [number, number]) => `${clockOf(x[0])}–${clockOf(x[1])}`
  const saved = r?.actual ? `${doha(r.actual[0])}–${doha(r.actual[1])}` : ''
  const chips: [RestSet | 'none', string][] = [['A', 'Rest A'], ['B', 'Rest B'], ...(r && !r.sure ? [['none', 'No rest'] as ['none', string]] : [])]

  return (
    <div className={crew ? 'tr tr-blue' : 'tr'}>
      <header className="tr-head">
        <div>
          <h1 className="ph">Crew rest</h1>
          <p className="tr-sub">{r ? <>{r.flight} · take-off <b>{doha(r.dep)}</b>, landing about <b>{doha(r.land)}</b></> : 'For any flight. Type the times below.'}</p>
          <p className="tr-sub">All times are Doha time</p>
        </div>
      </header>

      <section className="tr-card">
        <h2>Work out the rest</h2>
        <div className="cr-form">
          <label>First main service finished<input id="cr-done" type="time" value={v.done} onChange={e => set({ done: e.target.value })} /></label>
          <label>TOD, from the captain<input id="cr-tod" type="time" value={v.tod} onChange={e => set({ tod: e.target.value })} /></label>
          <label>Rest A eats and gets ready<select id="cr-ready" value={v.ready} onChange={e => set({ ready: Number(e.target.value) })}>{READY.map(x => <option key={x} value={x}>{x ? spanOf(x) : 'No time'}</option>)}</select></label>
          <label>Second main service<select id="cr-second" value={v.second} onChange={e => set({ second: Number(e.target.value) })}>{SECOND.map(x => <option key={x} value={x}>{spanOf(x)} before TOD</option>)}</select></label>
        </div>
        <p className="cr-label" id="cr-gap">Gap between the rests, for sandwich service or handover</p>
        <div className="cr-gap" role="group" aria-labelledby="cr-gap">
          {GAP.map(x => <button type="button" key={x} aria-pressed={v.gap === x} onClick={() => set({ gap: x })}>{x ? `${x} min` : 'No gap'}</button>)}
        </div>
        <p className="cr-acts">
          <button type="button" className="tr-link" onClick={() => set({ done: doha(Date.now()) })}>First service finishes now</button>
          {Object.keys(typed).length > 0 && <button type="button" className="tr-link" onClick={clear}>Start again</button>}
        </p>
      </section>

      <section className="tr-card cr-out" aria-live="polite">
        {sum ? (
          <>
            <div className="cr-two">
              <div><span>Rest A</span><strong>{range(sum.a)}</strong><span>{spanOf(sum.half)}</span></div>
              <div><span>Rest B</span><strong>{range(sum.b)}</strong><span>{spanOf(sum.half)}</span></div>
            </div>
            <ul className="cr-steps">
              {v.gap > 0 && <li><time>{clockOf(sum.a[1])}</time><span>{v.gap >= 15 ? 'Everyone together' : 'Change of crew'}, {v.gap} minutes</span></li>}
              <li><time>{clockOf(sum.service)}</time><span>Second main service, {spanOf(v.second)} before TOD{sum.spare > 0 && ` (${sum.spare} minutes after Rest B)`}</span></li>
              <li><time>{clockOf(sum.tod)}</time><span>TOD</span></li>
              <li><time>{clockOf(sum.land)}</time><span>Touch down, {TOD_TO_LAND} minutes after TOD</span></li>
            </ul>
            {!real && <p className="tr-note">This is an estimate from your roster. Put in the captain’s TOD for the real times.</p>}
          </>
        ) : <p className="tr-note" style={{ marginTop: 0 }}>{out && 'error' in out ? out.error : 'Put in when the first main service finishes and the TOD, and both rests show here.'}</p>}
      </section>

      {r && canSave && (
        <section className="tr-card cr-mine">
          <h2>Which rest are you?</h2>
          <div className="tr-feel" role="group" aria-label="Your crew rest">
            {chips.map(([x, t]) => <button type="button" key={x} disabled={busy} aria-pressed={r.set === x} onClick={() => send({ op: 'rest', set: x })}>{t}</button>)}
          </div>
          {r.derived && <p className="tr-note">You had {r.set === 'A' ? 'Rest B' : 'Rest A'} on the way out, so this way it is {r.set === 'A' ? 'Rest A' : 'Rest B'}. Tap to change it.</p>}
          {r.set === 'none' ? <p className="tr-note">No rest on this flight. Your naps stay as planned.</p> : (
            <>
              {saved ? <p className="tr-note"><b>Your saved rest: {saved}</b> ({spanOf(Math.round((r.actual![1] - r.actual![0]) / MIN))}). Your nap after landing is planned from this.</p>
                : <p className="tr-note">{r.set ? 'Your naps before pick-up and after landing are planned around it.' : 'Choose one, and your naps before pick-up and after landing are planned around it.'}</p>}
              {mine && real && range(mine) !== saved && <button type="button" className="btn cr-save" disabled={busy} onClick={() => send({ op: 'restAt', set: r.set, from: clockOf(mine[0]), to: clockOf(mine[1]) }, 'Saved.')}>Save {range(mine)} as my rest</button>}
              {own ? (
                <form className="tr-eat tr-rest-at" onSubmit={async e => { e.preventDefault(); if (await send({ op: 'restAt', from, to }, 'Saved.')) setOwn(false) }}>
                  <label>My rest from<input type="time" value={from} onChange={e => setFrom(e.target.value)} /></label>
                  <label>to<input type="time" value={to} onChange={e => setTo(e.target.value)} /></label>
                  <button className="btn" disabled={busy || !from || !to}>Save</button>
                </form>
              ) : <p className="cr-acts"><button type="button" className="tr-link" onClick={() => { setFrom(r.actual ? doha(r.actual[0]) : ''); setTo(r.actual ? doha(r.actual[1]) : ''); setOwn(true) }}>{saved ? 'Change my saved rest' : 'The purser gave me my times'}</button></p>}
            </>
          )}
          {msg && <p className={msg.ok ? 'tr-note' : 'tr-note cr-bad'} role="status">{msg.text}</p>}
        </section>
      )}
      {r && !canSave && <p className="tr-note">Want naps planned around your rest? Set up <Link href="/trainer">Trainer</Link> first.</p>}
    </div>
  )
}
