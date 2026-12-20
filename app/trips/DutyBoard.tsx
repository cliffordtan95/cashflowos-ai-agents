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
}

const TZ = 'Asia/Qatar'
const t = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ })
const sameDay = (a: number, b: number) => day(a) === day(b)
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
      <h2 className="ph dt-h">Duty times 🧾</h2>
      <p className="dt-cap">
        Report is the <b>RPT</b> on the roster (else 110 min before a wide-body, 120 min before a narrow-body). Key in each
        pick-up: wake-up is set {[...new Map(items.map(i => [i.person, i])).values()].map(i => `${i.wakeLeadH}h before it for ${i.person}`).join(' and ')},
        and the other person gets a Telegram message. You can also just tell Ginger, e.g. “pick up 21:30 for Kathmandu”.
      </p>
      <div className="dt-list">
        {shown.map(it => <Card key={it.id} it={it} now={now} />)}
      </div>
      {items.length > 4 && (
        <button className="dt-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${items.length} flights`}
        </button>
      )}
    </section>
  )
}

function Card({ it, now }: { it: DutyItem; now: number }) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(it.pickup ? t(it.pickup) : '')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  // Before typing a pick-up, preview the wake-up it would give.
  const previewWake = (() => {
    const m = val.match(/^(\d{2}):(\d{2})$/)
    if (!m) return null
    let mins = Number(m[1]) * 60 + Number(m[2]) - it.wakeLeadH * 60
    if (mins < 0) mins += 1440
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
  })()

  async function save(clear = false) {
    setBusy(true); setNote(null)
    const r = await post({ op: 'pickup', id: it.id, time: clear ? '' : val })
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

  const next = it.wake && it.wake > now ? 'wake' : it.pickup && it.pickup > now ? 'pickup' : it.report > now ? 'report' : 'dep'
  const steps: { key: string; icon: string; name: string; at: number | null; sub?: string }[] = [
    { key: 'wake', icon: '⏰', name: 'Wake up', at: it.wake, sub: it.wake ? `${it.wakeLeadH}h before pick-up` : 'after pick-up is set' },
    { key: 'pickup', icon: '🚐', name: 'Pick-up', at: it.pickup, sub: it.pickup ? 'keyed in' : 'tap to add' },
    {
      key: 'report', icon: '🧾', name: 'Report', at: it.report,
      sub: it.reportFrom === 'roster' ? 'RPT on roster' : `${it.reportFrom}-body${it.guessed ? ' · est.' : ''}`,
    },
    { key: 'dep', icon: '✈️', name: 'Departs', at: it.dep, sub: it.aircraft || undefined },
  ]

  return (
    <article className="dt-card" style={{ ['--who' as any]: it.color }}>
      <header className="dt-top">
        <span className="dt-who">{it.label}</span>
        <span className="dt-flt">{it.flight} → {it.city}</span>
        <span className="dt-when">{day(it.dep)} · {inWords(it.report - now)}</span>
      </header>

      <ol className="dt-steps">
        {steps.map(s => (
          <li
            key={s.key}
            className={`dt-step${s.at ? '' : ' dt-empty'}${s.key === next ? ' dt-next' : ''}${s.key === 'pickup' ? ' dt-tap' : ''}`}
            onClick={s.key === 'pickup' && !editing ? () => setEditing(true) : undefined}
          >
            <span className="dt-ic">{s.icon}</span>
            <span className="dt-nm">{s.name}</span>
            <b className="dt-tm">{s.at ? t(s.at) : '—'}</b>
            {s.at && !sameDay(s.at, it.dep) && <span className="dt-day">{day(s.at)}</span>}
            {s.sub && <span className="dt-sub">{s.sub}</span>}
          </li>
        ))}
      </ol>

      {editing ? (
        <div className="dt-edit">
          <label>
            🚐 Pick-up
            <input type="time" value={val} onChange={e => setVal(e.target.value)} autoFocus aria-label="Pick-up time" />
          </label>
          {previewWake && <span className="dt-prev">⏰ wake {previewWake}</span>}
          <button className="dt-save" disabled={busy || !val} onClick={() => save()}>{busy ? 'Saving…' : 'Save'}</button>
          {it.pickup && <button className="dt-ghost" disabled={busy} onClick={() => save(true)}>Clear</button>}
          <button className="dt-ghost" disabled={busy} onClick={() => { setEditing(false); setVal(it.pickup ? t(it.pickup) : '') }}>Cancel</button>
        </div>
      ) : (
        <div className="dt-foot">
          <button className="dt-link" onClick={() => setEditing(true)}>{it.pickup ? '✏️ Change pick-up' : '＋ Add pick-up time'}</button>
          {it.reportFrom !== 'roster' && (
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
.dt-who{font-weight:700;color:var(--who)}
.dt-flt{font-weight:600}
.dt-when{margin-left:auto;color:var(--ink-faint);font-size:12px}
.dt-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;position:relative}
.dt-step{background:rgba(33,28,22,.03);border:1px solid var(--line);border-radius:11px;padding:8px 8px 7px;display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:0}
.dt-step .dt-ic{font-size:17px;line-height:1.1}
.dt-nm{font-size:11px;color:var(--ink-soft);text-transform:uppercase;letter-spacing:.04em}
.dt-tm{font-size:20px;font-variant-numeric:tabular-nums;line-height:1.15}
.dt-day{font-size:10.5px;color:var(--ink-soft)}
.dt-sub{font-size:10.5px;color:var(--ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.dt-empty .dt-tm{color:var(--ink-faint)}
.dt-next{border-color:var(--who);box-shadow:0 0 0 2px color-mix(in srgb,var(--who) 22%,transparent)}
.dt-tap{cursor:pointer}
.dt-tap.dt-empty{border-style:dashed;border-color:var(--who);background:color-mix(in srgb,var(--who) 6%,transparent)}
.dt-tap:hover{background:color-mix(in srgb,var(--who) 10%,transparent)}
.dt-foot,.dt-edit{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px}
.dt-link{background:none;border:0;padding:6px 0;color:var(--clay-deep);font-weight:600;cursor:pointer;font-size:14px}
.dt-body{margin-left:auto;display:inline-flex;border:1px solid var(--line-2);border-radius:999px;overflow:hidden}
.dt-body button{border:0;background:transparent;padding:6px 10px;font-size:12px;color:var(--ink-soft);cursor:pointer}
.dt-body button.on{background:var(--who);color:#fff}
.dt-edit label{display:flex;align-items:center;gap:8px;font-weight:600}
.dt-edit input{font:inherit;font-size:18px;padding:6px 8px;border:1px solid var(--line-2);border-radius:9px;background:var(--card)}
.dt-prev{color:var(--ink-soft);font-size:13px}
.dt-save{background:var(--clay);color:#fff;border:0;border-radius:9px;padding:8px 16px;font-weight:700;cursor:pointer}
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
