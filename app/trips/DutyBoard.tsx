'use client'
// 🧾 Duty times — each upcoming flight out of Doha as a little timeline:
// ⏰ wake-up → 🚐 pick-up → 🧾 report → ✈️ departs. Pick-up is keyed in here (or
// told to Ginger on Telegram); both of you see the same times, and the other
// person gets a Telegram message when it changes.
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export type DutyItem = {
  id: number
  person: string
  label: string
  color: string
  flight: string
  city: string
  iata: string
  dep: number
  report: number
  reportFrom: 'roster' | 'wide' | 'narrow'
  guessed: boolean
  body: 'wide' | 'narrow' | null
  aircraft: string | null
  pickup: number | null
  wake: number | null
  wakeLeadH: number
  // A flight home from a layover: times in tz (the layover), landing in Doha time.
  // Standby: dep is its start and land its end. at: at the airport, so with a pick-up.
  kind?: 'back' | 'standby'; at?: 'airport' | 'home'; date?: string; tz?: string; land?: number; keyed?: boolean; depLive?: boolean; noDep?: boolean // noDep: the take-off time is not saved, so dep holds the landing (for the order only)
}

const TZ = 'Asia/Qatar'
const t = (ms: number, tz = TZ) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
const day = (ms: number, tz = TZ) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })
const sameDay = (a: number, b: number, ta = TZ, tb = TZ) => day(a, ta) === day(b, tb)
const inWords = (ms: number) => {
  const h = Math.round(ms / 3_600_000)
  return h < 1 ? 'within the hour' : h < 36 ? `in ${h}h` : `in ${Math.round(h / 24)} days`
}

async function post(body: object) {
  const r = await fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return (await r.json().catch(() => ({ ok: false, message: 'Something went wrong.' }))) as { ok: boolean; message: string }
}

export default function DutyBoard({ items, now }: { items: DutyItem[]; now: number }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, 4)
  if (!items.length) return null
  return (
    <section className="dt">
      <style>{CSS}</style>
      <h2 className="ph dt-h">Duty times</h2>
      <p className="dt-cap">
        Report is the <b>RPT</b> on the roster (else 110 min before a wide-body, 120 min before a narrow-body). Key in each
        pick-up: wake-up is set {[...new Map(items.map(i => [i.person, i])).values()].map(i => `${i.wakeLeadH}h before it for ${i.person}`).join(' and ')},
        and the other person gets a Telegram message. You can also just tell Ginger, e.g. “pick up 21:30 for Kathmandu”.
        At a layover, times are local there: the wake-up call is about 3h and pick-up 2h before take-off until you key in
        the real wake-up call (pick-up is then 1h after it). A flight home with no saved departure time shows “—” and is never guessed, e.g. “my wake-up call is 17:10”. Airport standby has a pick-up
        like a flight. Home standby has none: wake-up is 15 min before it starts.
      </p>
      <div className="dt-list">
        {shown.map(it => <Card key={`${it.kind ?? 'out'}-${it.person}-${it.date ?? it.id}`} it={it} now={now} />)}
      </div>
      {items.length > 4 && (
        <button className="dt-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${items.length} duties`}
        </button>
      )}
    </section>
  )
}

function Card({ it, now }: { it: DutyItem; now: number }) {
  const router = useRouter()
  // A flight home from a layover: the wake-up call is keyed in (local time there), pick-up is 1h after.
  const back = it.kind === 'back', sb = it.kind === 'standby', still = sb && it.at === 'home', z = it.tz ?? TZ
  const keyedAt = back ? (it.keyed ? it.wake : null) : it.pickup
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(keyedAt ? t(keyedAt, z) : '')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  // Before saving, preview what it gives: the wake-up from a pick-up, or the pick-up from a wake-up call.
  const preview = (() => {
    const m = val.match(/^(\d{2}):(\d{2})$/)
    if (!m) return null
    let mins = Number(m[1]) * 60 + Number(m[2]) + (back ? 60 : -it.wakeLeadH * 60)
    mins = (mins + 1440) % 1440
    return `${back ? '🚐 pick-up' : '⏰ wake'} ${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
  })()

  async function save(clear = false) {
    setBusy(true); setNote(null)
    const r = await post(sb ? { op: 'standby-pickup', person: it.person, date: it.date, time: clear ? '' : val } : { op: back ? 'wake' : 'pickup', id: it.id, time: clear ? '' : val })
    setBusy(false)
    setNote({ ok: r.ok, text: r.message })
    if (r.ok) { setEditing(false); if (clear) setVal(''); router.refresh() }
  }
  async function setBody(body: 'wide' | 'narrow') {
    setBusy(true)
    await post({ op: 'body', id: it.id, body })
    setBusy(false)
    router.refresh()
  }

  type Step = { key: string; icon: string; name: string; at: number | null; sub?: string; tz?: string }
  const ends: Step = { key: 'land', icon: '🏁', name: 'Ends', at: it.land ?? null }
  const steps: Step[] = still
    ? [{ key: 'wake', icon: '⏰', name: 'Wake up', at: it.wake, sub: '15 min before' }, { key: 'dep', icon: '📟', name: 'Starts', at: it.dep, sub: 'at home' }, ends]
    : sb
    ? [
        { key: 'wake', icon: '⏰', name: 'Wake up', at: it.pickup ? it.wake : null, sub: it.pickup ? `${it.wakeLeadH}h before pick-up` : 'after pick-up is set' },
        { key: 'pickup', icon: '🚐', name: 'Pick-up', at: it.pickup, sub: it.pickup ? 'keyed in' : 'tap to add' },
        { key: 'dep', icon: '📟', name: 'Starts', at: it.dep, sub: 'at the airport' }, ends,
      ]
    : back
    ? [
        { key: 'wake', icon: '⏰', name: 'Wake-up call', at: it.wake, sub: it.keyed ? 'keyed in' : it.noDep ? 'not known yet' : 'guide 3h before · tap to add' },
        { key: 'pickup', icon: '🚐', name: 'Pick-up', at: it.pickup, sub: it.keyed ? '1h after wake-up' : it.noDep ? 'not known yet' : 'guide 2h before take-off' },
        { key: 'dep', icon: '✈️', name: 'Departs', at: it.noDep ? null : it.dep, sub: it.noDep ? 'add it above' : it.depLive ? 'live' : 'roster' },
        { key: 'land', icon: '🛬', name: 'Lands Doha', at: it.land ?? null, sub: 'Doha time', tz: TZ },
      ]
    : [
        { key: 'wake', icon: '⏰', name: 'Wake up', at: it.wake, sub: it.wake ? `${it.wakeLeadH}h before pick-up` : 'after pick-up is set' },
        { key: 'pickup', icon: '🚐', name: 'Pick-up', at: it.pickup, sub: it.pickup ? 'keyed in' : 'tap to add' },
        { key: 'report', icon: '🧾', name: 'Report', at: it.report, sub: it.reportFrom === 'roster' ? 'RPT on roster' : `${it.reportFrom}-body${it.guessed ? ' · est.' : ''}` },
        { key: 'dep', icon: '✈️', name: 'Departs', at: it.dep, sub: it.aircraft || undefined },
      ]
  const next = steps.find(s => s.at && s.at > now)?.key ?? 'dep'
  const tapKey = it.noDep && !it.keyed ? '' : back ? 'wake' : 'pickup'
  const what = back ? 'wake-up call' : 'pick-up'

  return (
    <article className="dt-card" style={{ ['--who' as any]: it.color }}>
      <header className="dt-top">
        <span className="dt-who">{it.label}</span>
        <span className="dt-flt">{sb ? (still ? 'Home standby' : 'Airport standby') : back ? `${it.flight} ${it.city} → Doha` : `${it.flight} → ${it.city}`}</span>
        <span className="dt-when">{day(it.dep, z)} · {it.noDep ? 'lands ' : back ? `${it.city} time · ` : ''}{inWords((back ? it.wake ?? it.dep : it.report) - now)}</span>
      </header>

      <ol className="dt-steps">
        {steps.map(s => (
          <li
            key={s.key}
            className={`dt-step${s.at ? '' : ' dt-empty'}${s.key === next ? ' dt-next' : ''}${s.key === tapKey ? ' dt-tap' : ''}${s.key === tapKey && back && !it.keyed ? ' dt-est' : ''}`}
            onClick={s.key === tapKey && !editing ? () => setEditing(true) : undefined}
          >
            <span className="dt-ic">{s.icon}</span>
            <span className="dt-nm">{s.name}</span>
            <b className="dt-tm">{s.at ? t(s.at, s.tz ?? z) : '—'}</b>
            {s.at && !sameDay(s.at, it.dep, s.tz ?? z, z) && <span className="dt-day">{day(s.at, s.tz ?? z)}</span>}
            {s.sub && <span className="dt-sub">{s.sub}</span>}
          </li>
        ))}
      </ol>

      {still ? null : it.noDep && !it.keyed ? (
        <p className="dt-note">❓ <a href="#ask">Add the departure time</a> first. The wake-up call and pick-up follow from it.</p>
      ) : editing ? (
        <div className="dt-edit">
          <label>
            {back ? `⏰ Wake-up call (${it.city} time)` : '🚐 Pick-up'}
            <input type="time" value={val} onChange={e => setVal(e.target.value)} autoFocus aria-label={back ? 'Wake-up call time' : 'Pick-up time'} />
          </label>
          {preview && <span className="dt-prev">{preview}</span>}
          <button className="dt-save" disabled={busy || !val} onClick={() => save()}>{busy ? 'Saving…' : 'Save'}</button>
          {keyedAt && <button className="dt-ghost" disabled={busy} onClick={() => save(true)}>Clear</button>}
          <button className="dt-ghost" disabled={busy} onClick={() => { setEditing(false); setVal(keyedAt ? t(keyedAt, z) : '') }}>Cancel</button>
        </div>
      ) : (
        <div className="dt-foot">
          <button className="dt-link" onClick={() => setEditing(true)}>{keyedAt ? `✏️ Change ${what}` : `＋ Add ${what}`}</button>
          {!back && !sb && it.reportFrom !== 'roster' && (
            <span className="dt-body" role="group" aria-label="Aircraft">
              {(['wide', 'narrow'] as const).map(b => (
                <button key={b} className={it.body === b && !it.guessed ? 'on' : ''} disabled={busy} onClick={() => setBody(b)}>
                  {b === 'wide' ? 'Wide-body · 110m' : 'Narrow-body · 120m'}
                </button>
              ))}
            </span>
          )}
        </div>
      )}
      {note && <p className={`dt-note${note.ok ? '' : ' dt-err'}`}>{note.ok ? '✅ ' : '⚠️ '}{note.text}</p>}
    </article>
  )
}

const CSS = `
.dt-h{font-size:1.1rem;margin:1.75rem 0 .4rem}
.dt-cap{color:var(--ink-soft);font-size:13px;margin:0 0 .8rem}
.dt-list{display:grid;gap:12px}
.dt-card{background:var(--card);border:1px solid var(--line);border-left:5px solid var(--who);border-radius:13px;padding:12px 14px}
.dt-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin-bottom:10px}
.dt-who{font-weight:700;color:color-mix(in srgb,var(--who) 62%,var(--ink))}
.dt-flt{font-weight:600}
.dt-when{margin-left:auto;color:var(--ink-faint);font-size:12px}
.dt-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;position:relative}
.dt-step{background:rgba(33,28,22,.03);border:1px solid var(--line);border-radius:11px;padding:8px 8px 7px;display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:0}
.dt-step .dt-ic{font-size:17px;line-height:1.1}
.dt-nm{font-size:11px;color:var(--ink-soft);text-transform:uppercase;letter-spacing:.04em}
.dt-tm{font-size:20px;font-variant-numeric:tabular-nums;line-height:1.15}
.dt-day{font-size:11px;color:var(--ink-soft)}
.dt-sub{font-size:11px;color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.dt-empty .dt-tm{color:var(--ink-faint)}
.dt-next{border-color:var(--who);box-shadow:0 0 0 2px color-mix(in srgb,var(--who) 22%,transparent)}
.dt-tap{cursor:pointer}
.dt-tap.dt-empty{border-style:dashed;border-color:var(--who);background:color-mix(in srgb,var(--who) 6%,transparent)}
.dt-tap.dt-est{border-style:dashed;border-color:color-mix(in srgb,var(--who) 62%,var(--ink))}
.dt-tap:hover{background:color-mix(in srgb,var(--who) 10%,transparent)}
.dt-foot,.dt-edit{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px}
.dt-link{background:none;border:0;padding:6px 0;color:var(--clay-deep);font-weight:600;cursor:pointer;font-size:15px}
.dt-body{margin-left:auto;display:inline-flex;border:1px solid var(--line-2);border-radius:999px;overflow:hidden}
.dt-body button{border:0;background:transparent;padding:6px 10px;font-size:12px;color:var(--ink-soft);cursor:pointer}
.dt-body button.on{background:var(--who);color:#fff}
.dt-edit label{display:flex;align-items:center;gap:8px;font-weight:600}
.dt-edit input{font:inherit;font-size:17px;padding:6px 8px;border:1px solid var(--line-2);border-radius:9px;background:var(--card)}
.dt-prev{color:var(--ink-soft);font-size:13px}
.dt-save{background:var(--btn);color:var(--btn-ink);border:0;border-radius:var(--r-13);min-height:40px;padding:8px 16px;font-weight:600;cursor:pointer}
.dt-save:disabled{opacity:.5}
.dt-ghost{background:none;border:1px solid var(--line-2);border-radius:9px;padding:7px 12px;cursor:pointer;color:var(--ink-soft)}
.dt-note{margin:8px 0 0;font-size:13px;color:#2F6B3A}
.dt-err{color:#A33}
.dt-more{margin-top:10px;background:none;border:1px solid var(--line-2);border-radius:9px;padding:8px 14px;cursor:pointer;color:var(--ink-soft)}
@media (max-width:560px){
  .dt-steps{grid-template-columns:repeat(2,1fr)}
  .dt-when{margin-left:0;width:100%}
  .dt-body{margin-left:0}
}
`
