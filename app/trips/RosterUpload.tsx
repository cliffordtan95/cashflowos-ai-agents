'use client'
// ✈️ Upload roster: pick the PDF or a screenshot; Ginger reads it and the whole app updates.
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

export const LIMIT = 4 * 1024 * 1024 // the server takes up to about 4.5 MB in one upload

// Phone photos can be large: shrink to 2400 px on the long side as a JPEG (still sharp enough to read).
export async function shrink(f: File): Promise<Blob> {
  if (f.type === 'application/pdf' || ((f.type === 'image/jpeg' || f.type === 'image/png') && f.size < 1.5 * 1024 * 1024)) return f // iPhone HEIC photos are turned into JPEG
  const img = await createImageBitmap(f)
  const k = Math.min(1, 2400 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return await new Promise<Blob>(ok => c.toBlob(b => ok(b ?? f), 'image/jpeg', 0.88))
}

export default function RosterUpload() {
  const router = useRouter()
  const pick = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  async function send(f: File) {
    setNote(null)
    const okType = ['application/pdf', 'image/jpeg', 'image/png'].includes(f.type) || /\.(heic|heif)$/i.test(f.name)
    if (!okType) return setNote({ ok: false, text: 'Use a PDF or a photo (JPG or PNG) of your roster.' })
    setBusy(true)
    try {
      const blob = await shrink(f)
      if (blob.size > LIMIT) { setNote({ ok: false, text: 'That file is too big. Use the PDF or a screenshot.' }); return }
      const fd = new FormData()
      fd.append('file', new File([blob], f.type === 'application/pdf' ? 'roster.pdf' : 'roster.jpg', { type: blob.type || f.type }))
      const r = await fetch('/api/roster', { method: 'POST', body: fd }).then(x => x.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))
      setNote({ ok: !!r.ok, text: r.message ?? 'Something went wrong.' })
      if (r.ok) router.refresh()
    } catch {
      setNote({ ok: false, text: 'That photo could not be opened. Try a screenshot or the PDF.' })
    } finally {
      setBusy(false)
      if (pick.current) pick.current.value = ''
    }
  }

  return (
    <section className="ru">
      <style>{CSS}</style>
      <div className="ru-row">
        <div>
          <b>✈️ New roster?</b>
          <span>Upload the PDF or a screenshot, or send it to Ginger on Telegram with the caption “roster”. Your trips, duty times, sleep and workouts update by themselves.</span>
        </div>
        <button type="button" className="btn ru-btn" disabled={busy} onClick={() => pick.current?.click()}>
          {busy ? 'Reading…' : 'Upload roster'}
        </button>
      </div>
      <input ref={pick} type="file" accept="application/pdf,image/jpeg,image/png,image/heic,image/heif" hidden onChange={e => { const f = e.target.files?.[0]; if (f) send(f) }} />
      {busy && <p className="ru-note">Reading your roster. This can take up to a minute, keep this page open.</p>}
      {note && <p className={`ru-note${note.ok ? ' ru-ok' : ' ru-bad'}`} role="status">{note.ok ? '✅ ' : '⚠️ '}{note.text}</p>}
    </section>
  )
}

const CSS = `
.ru{background:var(--card,#fff);border:1px solid var(--line,#eadfce);border-radius:var(--r-20);padding:14px 16px;margin:18px 0}
.ru-row{display:flex;align-items:center;gap:12px;justify-content:space-between;flex-wrap:wrap}
.ru-row>div{flex:1 1 200px;min-width:0;display:flex;flex-direction:column;gap:2px}
.ru-row span{font-size:13px;color:var(--ink-soft,#6b6257)}
.ru-btn{min-height:40px;white-space:nowrap}
.ru-note{font-size:13px;margin:10px 0 0;color:var(--ink-soft,#6b6257)}
.ru-ok{color:#1E7B34}.ru-bad{color:#B3261E}
`
