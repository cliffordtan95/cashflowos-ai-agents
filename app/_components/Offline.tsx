'use client'
// 📴 Starts the offline helper (public/sw.js), refreshes the saved pages when
// online, and shows a small bar when there's no internet. When the page came from the
// phone's saved copy (a quick start), it is updated from the server straight away.
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

const when = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

export default function Offline() {
  const [off, setOff] = useState(false)
  const [saved, setSaved] = useState<number | null>(null)
  const router = useRouter()
  const [updating, update] = useTransition()
  useEffect(() => {
    const h = document.documentElement // marked by public/sw.js
    if (!h.hasAttribute('data-saved')) return
    h.removeAttribute('data-saved')
    if (navigator.onLine) update(() => router.refresh())
  }, [router])
  useEffect(() => {
    const sync = () => setOff(!navigator.onLine)
    sync()
    setSaved(Number(localStorage.getItem('ginger-saved-at')) || null)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(async () => {
        const reg = await navigator.serviceWorker.ready
        await reg.update().catch(() => {})
        if (!navigator.onLine) return
        // Refresh the offline copies at most every 10 minutes.
        const last = Number(localStorage.getItem('ginger-saved-at')) || 0
        if (Date.now() - last > 10 * 60_000) setTimeout(() => { reg.active?.postMessage('warm'); localStorage.setItem('ginger-saved-at', String(Date.now())) }, 5000) // after this page is done
      }).catch(() => {})
    }
    addEventListener('online', sync); addEventListener('offline', sync)
    return () => { removeEventListener('online', sync); removeEventListener('offline', sync) }
  }, [])
  if (!off) return updating ? <div role="status" className="updating">Updating…</div> : null
  return (
    <div role="status" style={{ position: 'sticky', top: 0, zIndex: 50, background: '#2B2A33', color: '#FBEFE3', fontSize: 13, padding: '8px 14px', textAlign: 'center' }}>
      📴 No internet. Showing your last saved times{saved ? ` (${when(saved)})` : ''}. Changes need internet.
    </div>
  )
}
