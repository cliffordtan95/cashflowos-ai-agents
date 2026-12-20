'use client'
// 💸 Cash In / Cash Out in the app: add an entry, mark money returned (in full or
// part), undo, delete. Saves through /api/money (owner only).
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export type MoneyItem = {
  id: number; title: string; who: string | null; amount: number; owed: boolean
  date: string | null; label: string | null; auto: boolean
}

const LABELS = ['Food', 'Transport', 'Shopping', 'Bills', 'Travel', 'Other']

async function post(body: object) {
  const r = await fetch('/api/money', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return (await r.json().catch(() => ({ ok: false, message: 'Something went wrong.' }))) as { ok: boolean; message: string }
}
const qar = (n: number) => 'QAR ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
const fmtDate = (d: string | null) =>
  d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : ''
const fmtMonth = (d: string) => new Date(d + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default function MoneyBoard({ kind, items, today }: { kind: 'cash_in' | 'cash_out'; items: MoneyItem[]; today: string }) {
  const router = useRouter()
  const isIn = kind === 'cash_in'
  const [mode, setMode] = useState<'owed' | 'got'>('owed')
  const [who, setWho] = useState('')
  const [what, setWhat] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [part, setPart] = useState('')

  async function run(body: object, after?: () => void) {
    setBusy(true)
    const res = await post(body)
    setBusy(false)
    setNote({ ok: res.ok, text: res.message })
    if (res.ok) { after?.(); setOpen(null); setPart(''); router.refresh() }
  }

  function save(e: React.FormEvent) {
    e.preventDefault()
    run({ op: 'add', kind, who, what, amount, date, label, received: isIn ? mode === 'got' : true }, () => {
      setWho(''); setWhat(''); setAmount(''); setLabel(''); setDate(today)
    })
  }

  const owed = items.filter(i => isIn && i.owed)
  const done = items.filter(i => !isIn || !i.owed)
  const byMonth = new Map<string, MoneyItem[]>()
  for (const i of done) {
    const k = (i.date || '').slice(0, 7) || 'Undated'
    byMonth.set(k, [...(byMonth.get(k) ?? []), i])
  }

  const row = (i: MoneyItem) => (
    <li className="mb-row" key={i.id}>
      <div className="mb-main">
        <p className="mb-t">
          {i.who && i.who !== i.title ? <>{i.who} <span className="mb-sub">· {i.title}</span></> : i.title}
          {i.auto ? <span className="mb-chip">auto-filed</span> : null}
        </p>
        <p className="mb-s">{[fmtDate(i.date), i.label].filter(Boolean).join(' · ')}</p>
      </div>
      <p className={`mb-amt${isIn && !i.owed ? ' in' : ''}`}>{isIn && !i.owed ? '+' : ''}{qar(i.amount)}</p>
      <div className="mb-acts">
        {i.owed ? (
          <button className="mb-btn primary" disabled={busy} onClick={() => run({ op: 'returned', id: i.id })}>Paid back</button>
        ) : null}
        <button className="mb-btn icon" aria-label="More" onClick={() => { setOpen(open === i.id ? null : i.id); setPart('') }}>⋯</button>
      </div>
      {open === i.id ? (
        <div className="mb-more">
          {i.owed ? (
            <form className="mb-part" onSubmit={e => { e.preventDefault(); run({ op: 'returned', id: i.id, part }) }}>
              <input inputMode="decimal" placeholder="Part paid, e.g. 20" value={part} onChange={e => setPart(e.target.value)} />
              <button className="mb-btn" disabled={busy || !part}>Save part</button>
            </form>
          ) : isIn ? (
            <button className="mb-btn" disabled={busy} onClick={() => run({ op: 'unreturn', id: i.id })}>Move back to owed</button>
          ) : null}
          <button className="mb-btn danger" disabled={busy} onClick={() => { if (confirm(`Delete "${i.title}" (${qar(i.amount)})?`)) run({ op: 'remove', id: i.id }) }}>Delete</button>
        </div>
      ) : null}
    </li>
  )

  return (
    <div className="mb">
      <style>{CSS}</style>
      <form className="mb-card mb-form" onSubmit={save}>
        {isIn ? (
          <div className="mb-seg" role="tablist">
            <button type="button" className={mode === 'owed' ? 'on' : ''} onClick={() => setMode('owed')}>Someone owes me</button>
            <button type="button" className={mode === 'got' ? 'on' : ''} onClick={() => setMode('got')}>I received money</button>
          </div>
        ) : null}
        <div className="mb-fields">
          {isIn ? <input placeholder="Who" value={who} onChange={e => setWho(e.target.value)} /> : null}
          <input placeholder={isIn ? 'What for (optional)' : 'What was it for'} value={what} onChange={e => setWhat(e.target.value)} />
          <input inputMode="decimal" placeholder="Amount (QAR)" value={amount} onChange={e => setAmount(e.target.value)} />
          <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Date" />
        </div>
        {!isIn ? (
          <div className="mb-labels">
            {LABELS.map(l => (
              <button type="button" key={l} className={label === l ? 'on' : ''} onClick={() => setLabel(label === l ? '' : l)}>{l}</button>
            ))}
          </div>
        ) : null}
        <div className="mb-foot">
          {note ? <span className={`mb-note${note.ok ? '' : ' err'}`}>{note.text}</span> : <span />}
          <button className="mb-btn primary lg" disabled={busy || !amount}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>

      {isIn ? (
        <section>
          <h2 className="mb-h">Still owed to you <span>{owed.length}</span></h2>
          {owed.length ? <ul className="mb-card mb-list">{owed.map(row)}</ul> : <p className="mb-empty">Nobody owes you anything right now.</p>}
        </section>
      ) : null}

      {[...byMonth.entries()].map(([k, rows]) => (
        <section key={k}>
          <h2 className="mb-h">
            {k === 'Undated' ? k : fmtMonth(k)}
            <span>{qar(rows.reduce((s, r) => s + r.amount, 0))}</span>
          </h2>
          <ul className="mb-card mb-list">{rows.map(i => row(i))}</ul>
        </section>
      ))}
      {!done.length && !isIn ? <p className="mb-empty">No spending logged yet.</p> : null}
    </div>
  )
}

const CSS = `
.mb{display:flex;flex-direction:column;gap:28px;max-width:760px}
.mb-card{background:var(--card);border:1px solid var(--line);border-radius:16px}
.mb-form{padding:16px;display:flex;flex-direction:column;gap:12px}
.mb-seg{display:inline-flex;background:var(--paper-2);border-radius:10px;padding:3px;align-self:flex-start}
.mb-seg button{border:0;background:none;padding:7px 12px;border-radius:8px;font:inherit;font-size:13px;color:var(--ink-soft);cursor:pointer}
.mb-seg button.on{background:var(--card);color:var(--ink);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.mb-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.mb input{font:inherit;font-size:15px;padding:10px 12px;border:1px solid var(--line-2);border-radius:10px;background:var(--paper);color:var(--ink);min-width:0}
.mb input:focus{outline:none;border-color:var(--clay);box-shadow:0 0 0 3px var(--clay-tint)}
.mb-labels{display:flex;flex-wrap:wrap;gap:6px}
.mb-labels button{font:inherit;font-size:13px;padding:5px 11px;border-radius:999px;border:1px solid var(--line-2);background:none;color:var(--ink-soft);cursor:pointer}
.mb-labels button.on{background:var(--btn);border-color:var(--btn);color:var(--card)}
.mb-foot{display:flex;align-items:center;justify-content:space-between;gap:12px}
.mb-note{font-size:13px;color:var(--sage)}
.mb-note.err{color:var(--rust)}
.mb-btn{font:inherit;font-size:13px;font-weight:500;padding:7px 12px;border-radius:9px;border:1px solid var(--line-2);background:var(--card);color:var(--ink);cursor:pointer;white-space:nowrap}
.mb-btn:hover:not(:disabled){background:var(--paper-2)}
.mb-btn:disabled{opacity:.5;cursor:default}
.mb-btn.primary{background:var(--btn);border-color:var(--btn);color:var(--card)}
.mb-btn.primary:hover:not(:disabled){background:var(--clay-deep);border-color:var(--clay-deep)}
.mb-btn.lg{padding:10px 22px;font-size:14px}
.mb-btn.danger{color:var(--rust)}
.mb-btn.icon{border-color:transparent;background:none;color:var(--ink-faint);font-size:16px;padding:4px 8px}
.mb-h{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;font-weight:600;color:var(--ink-soft);margin:0 2px 8px;letter-spacing:.01em}
.mb-h span{font-weight:500;color:var(--ink-faint);font-variant-numeric:tabular-nums}
.mb-list{list-style:none;margin:0;padding:0}
.mb-row{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid var(--line)}
.mb-row:last-child{border-bottom:0}
.mb-main{min-width:0}
.mb-t{margin:0;font-size:15px;color:var(--ink);overflow:hidden;text-overflow:ellipsis}
.mb-sub{color:var(--ink-soft)}
.mb-s{margin:2px 0 0;font-size:12px;color:var(--ink-faint)}
.mb-amt{margin:0;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--ink)}
.mb-amt.in{color:var(--sage)}
.mb-acts{display:flex;align-items:center;gap:2px}
.mb-chip{margin-left:8px;font-size:11px;padding:1px 7px;border-radius:999px;background:var(--paper-2);color:var(--ink-soft)}
.mb-more{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.mb-part{display:flex;gap:6px;flex:1;min-width:220px}
.mb-part input{flex:1;padding:7px 10px;font-size:14px}
.mb-empty{margin:0;padding:18px;text-align:center;color:var(--ink-faint);font-size:14px;border:1px dashed var(--line-2);border-radius:16px}
@media (max-width:560px){
  .mb-row{grid-template-columns:1fr auto;row-gap:8px}
  .mb-acts{grid-column:1/-1;justify-content:flex-end}
}
`
