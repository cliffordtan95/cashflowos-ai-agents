'use client'
// ❓ A flight time Ginger does not have. It is never guessed: this asks for it.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Missing } from '@/lib/trainer-plan'

const day = (ms: number, tz: string) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })

function Ask({ it }: { it: Missing }) {
  const router = useRouter()
  const [val, setVal] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const q = it.what === 'dep' ? `What time does ${it.flight} leave ${it.city}?` : `What time does ${it.flight} land in ${it.city}?`
  async function save() {
    setBusy(true); setNote('')
    const r = await fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'flight-time', id: it.id, what: it.what, time: val }) })
      .then(x => x.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))
    setBusy(false); setNote(r.message ?? '')
    if (r.ok) router.refresh()
  }
  return (
    <div className="ask-row">
      <b>{it.who ? `${it.who}: ` : ''}{q}</b>
      <span>{it.what === 'dep'
        ? `It lands in Doha ${day(it.near, 'Asia/Qatar')}. The wake-up call and pick-up stay empty until you add this.`
        : 'Until you add this, the landing time shown is only worked out from the distance.'}</span>
      <div className="ask-in">
        <input type="time" value={val} onChange={e => setVal(e.target.value)} aria-label={q} />
        <span>{it.city} time</span>
        <button type="button" className="btn" disabled={busy || !val} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      {note && <p role="status">{note}</p>}
    </div>
  )
}

export default function AskTimes({ items }: { items: Missing[] }) {
  if (!items.length) return null
  return (
    <section className="ask" id="ask">
      <h2>❓ I need this from you</h2>
      {items.map(it => <Ask key={`${it.id}-${it.what}`} it={it} />)}
    </section>
  )
}
