'use client'
// 📟 One standby day in a person's roster: its times, or a way to type them in.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { isAirportStandby } from '@/lib/duty'

export type Standby = { date: string; code: string; start?: string; end?: string }

export default function StandbyCard({ s, person }: { s: Standby; person: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(s.start ?? '')
  const [to, setTo] = useState(s.end ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const day = new Date(`${s.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const r = await fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'standby', person, date: s.date, start: from, end: to }) }).then(x => x.json()).catch(() => ({ ok: false, message: 'Something went wrong.' }))
    setBusy(false)
    if (!r.ok) return setErr(r.message)
    setOpen(false); router.refresh()
  }
  return (
    <article className="tc-sb">
      <div className="tc-sbrow">
        <span><b>{isAirportStandby(s.code) ? 'Airport standby' : 'Standby'}</b><small>{day} · {s.code}</small></span>
        <span className="tc-sbt">{s.start ? <>{s.start}{s.end ? `–${s.end}` : ''}{s.end && s.end <= s.start && <small>next day</small>}</> : <small>No times yet</small>}</span>
        <button type="button" aria-expanded={open} aria-label={`${s.start ? 'Edit' : 'Add'} standby times for ${day}`} onClick={() => setOpen(!open)}>{open ? 'Cancel' : s.start ? 'Edit' : 'Add times'}</button>
      </div>
      {open && (
        <form onSubmit={save}>
          <label>Starts<input type="time" required value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label>Ends<input type="time" required value={to} onChange={e => setTo(e.target.value)} /></label>
          <button className="save" disabled={busy || !from || !to}>{busy ? 'Saving…' : 'Save'}</button>
          <p>{err || 'Doha time.'}</p>
        </form>
      )}
    </article>
  )
}
