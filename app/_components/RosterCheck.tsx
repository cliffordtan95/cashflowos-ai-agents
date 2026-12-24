'use client'
// 📋 Compare what is saved with the real roster, then tick it (lib/roster-check.ts).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { RosterCheck as Check } from '@/lib/roster-check'

export default function RosterCheck({ checks }: { checks: Check[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  async function ok(c: Check) {
    setBusy(true); setNote('')
    const r = await fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'roster-checked', id: c.id, sig: c.sig }) })
      .then(x => x.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))
    setBusy(false); if (!r.ok) setNote(r.message ?? 'Could not save.')
    router.refresh()
  }
  return checks.map((c, i) => (
    <section key={c.id} className="ask" id={i ? undefined : 'check'}>
      <h2>📋 Check your roster</h2>
      <div className="ask-row"><span>This is what I saved for {c.period}. Compare each time with your real roster.{c.doubts > 0 && <b> Look twice at the ones marked ⚠️.</b>}</span></div>
      <ul className="rk">
        {c.lines.map(l => (
          <li key={l.key}>
            <b>{l.day}</b>
            {l.text.map(t => <span key={t}>{t}</span>)}
            {l.doubts.map(t => <em key={t}>⚠️ {t}</em>)}
          </li>
        ))}
      </ul>
      <div className="ask-row">
        <div className="ask-in"><button type="button" className="btn" disabled={busy} onClick={() => ok(c)}>{busy ? 'Saving…' : 'All correct'}</button></div>
        <span>Something wrong? Don&apos;t tap it. Upload the whole roster again below, then check it here. If a time changes later, I will ask you again.</span>
        {note && <p role="status">{note}</p>}
      </div>
    </section>
  ))
}
