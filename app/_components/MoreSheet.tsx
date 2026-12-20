'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { BAR_SIZE } from '@/lib/shortcuts'

// The slide-up "More" sheet for phones. Holds the tabs that don't fit on the
// bottom bar, so every section stays reachable on a phone, plus "Edit
// shortcuts", where the owner picks the three that sit on the bar.
// Closes on a backdrop tap, on a link tap, or via the Close button.
export type MoreTab = { href: string; label: string; short?: string; ico: React.ReactNode }

export default function MoreSheet({ tabs, all, bar, onSaved, onClose }: {
  tabs: MoreTab[]
  all: MoreTab[]
  bar: string[]
  onSaved: (bar: string[]) => void
  onClose: () => void
}) {
  const path = usePathname()
  const [pick, setPick] = useState<string[] | null>(null) // null = not editing
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const toggle = (href: string) => {
    if (!pick) return
    if (pick.includes(href)) { setMsg(''); setPick(pick.filter(h => h !== href)) }
    else if (pick.length >= BAR_SIZE) setMsg('Your bar is full. Tap one of the numbered ones to take it out first.')
    else { setMsg(''); setPick([...pick, href]) }
  }
  const save = async () => {
    if (!pick) return
    setBusy(true); setMsg('')
    try {
      const r = await fetch('/api/shortcuts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bar: pick }) })
      const j = (await r.json()) as { ok: boolean; message?: string }
      if (j.ok) { onSaved(pick); onClose(); return }
      setMsg(j.message ?? 'Could not save. Please try again.')
    } catch { setMsg('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  const left = pick ? BAR_SIZE - pick.length : 0

  return (
    <div className="ms-backdrop" onClick={onClose} role="presentation">
      <div
        className="ms-panel"
        role="dialog"
        aria-modal="true"
        aria-label={pick ? 'Edit shortcuts' : 'More sections'}
        onClick={e => e.stopPropagation()}
      >
        <div className="ms-handle" aria-hidden="true" />
        <div className="ms-head">
          <p className="ms-title">{pick ? 'Your lower bar' : 'More'}</p>
          {!pick && <button type="button" className="ms-edit" onClick={() => setPick(bar)}>Edit shortcuts</button>}
        </div>
        {pick ? (
          <>
            <p className="ms-hint" role="status">{msg || (left > 0 ? `Tap ${left} more. The numbers show their order.` : 'Tap a numbered one to take it out, then tap a new one.')}</p>
            <div className="ms-grid">
              {all.map(t => {
                const n = pick.indexOf(t.href)
                return (
                  <button key={t.href} type="button" aria-pressed={n >= 0} onClick={() => toggle(t.href)}>
                    {n >= 0 && <b className="ms-num">{n + 1}</b>}
                    <span className="ms-ico" aria-hidden="true">{t.ico}</span>
                    <span>{t.label}</span>
                  </button>
                )
              })}
            </div>
            <div className="ms-foot">
              <button type="button" className="ms-close" onClick={() => { setPick(null); setMsg('') }} disabled={busy}>Cancel</button>
              <button type="button" className="btn" onClick={save} disabled={busy || left > 0}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </>
        ) : (
          <>
            <div className="ms-grid">
              {tabs.map(t => (
                <Link key={t.href} href={t.href} className={path === t.href ? 'active' : ''} onClick={onClose}>
                  <span className="ms-ico" aria-hidden="true">{t.ico}</span>
                  <span>{t.label}</span>
                </Link>
              ))}
            </div>
            <button type="button" className="ms-close" onClick={onClose}>Close</button>
          </>
        )}
      </div>
    </div>
  )
}
