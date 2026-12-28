'use client'
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react'
import { RIDE_HEARTS } from '@/lib/farm'
import Aurora from './Aurora'
import poster from './ride.webp'

// 🛷 The Norway ride: about half a minute behind the huskies, under the northern lights. Hearts drift
// towards her out of the snow; a tap (or a finger drawn over them) catches them. Nothing to lose.
const LONG = 32_000, EVERY = 1400, FLY = 3600
const END = [[14, 30], [80, 24], [48, 14], [88, 52], [10, 56], [66, 34], [30, 20], [84, 70], [18, 74], [54, 46]] // where each drifts to, in % of the screen

export default function Ride({ paid, onDone, onClose }: { paid: boolean; onDone: (hearts: number) => void; onClose: () => void }) {
  const [out, setOut] = useState(0), [got, setGot] = useState<number[]>([]), [over, setOver] = useState(false), [run, setRun] = useState(0)
  const had = useRef(new Set<number>()), done = useRef(onDone), wasPaid = useRef(paid), film = useRef<HTMLVideoElement>(null)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    had.current = new Set()
    film.current?.play().catch(() => {}) // battery saver: the picture stays, the hearts still fly
    const t = setInterval(() => setOut(n => Math.min(RIDE_HEARTS, n + 1)), EVERY)
    const e = setTimeout(() => { clearInterval(t); film.current?.pause(); setOver(true); done.current(had.current.size) }, LONG)
    return () => { clearInterval(t); clearTimeout(e) }
  }, [run])
  const take = (i: number) => { if (!had.current.has(i)) { had.current.add(i); setGot([...had.current]) } }
  const over1 = (e: React.PointerEvent) => { const h = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-heart]'); if (h) take(+h.dataset.heart!) }
  return (
    <div className={`fm-ride${over ? ' over' : ''}`} role="dialog" aria-modal="true" aria-label="Our Norway ride" onPointerDown={over1} onPointerMove={over1}>
      {over && <Aurora />}
      <video ref={film} src="/farm/ride.mp4" poster={poster.src} muted loop playsInline autoPlay preload="auto" aria-hidden="true" />
      {!over && Array.from({ length: out }, (_, i) => (
        <span key={`${run}-${i}`} data-heart={i} className={`fm-heart${got.includes(i) ? ' got' : ''}`} style={{ ['--x' as never]: `${END[i % 10][0]}vw`, ['--y' as never]: `${END[i % 10][1]}dvh`, animationDuration: `${FLY}ms` }} aria-hidden="true">
          <svg viewBox="0 0 48 44"><defs><radialGradient id="hrt" cx=".35" cy=".28" r=".8"><stop offset="0" stopColor="#FFC2CC" /><stop offset=".35" stopColor="#FF5B78" /><stop offset="1" stopColor="#C2183F" /></radialGradient></defs><path d="M24 42C8 30 2 22 2 13 2 6 7 2 13 2c5 0 9 3 11 7 2-4 6-7 11-7 6 0 11 4 11 11 0 9-6 17-22 29Z" fill="url(#hrt)" /><ellipse cx="14" cy="11" rx="5" ry="3.4" fill="#fff" opacity=".75" transform="rotate(-32 14 11)" /></svg>
        </span>))}
      <span className="fm-hearts" aria-live="off">{got.length} ♥</span>
      <button type="button" className="fm-out" onClick={onClose}>Back to the farm</button>
      {!over && out < 3 && <p className="fm-tip">Tap the hearts to catch them</p>}
      {over && <div className="fm-end"><img src="/api/farm/photo" alt="The two of us in Norway" onError={e => { e.currentTarget.style.display = 'none' }} /><h2>Remember this?</h2><p>The snow, the huskies, and us in Norway. You caught {got.length} heart{got.length === 1 ? '' : 's'}{!wasPaid.current && got.length ? `, worth ${got.length * 5} coins` : ''}.</p><button type="button" className="fm-go" onClick={() => { wasPaid.current = true; setOut(0); setGot([]); setOver(false); setRun(run + 1) }}>Ride again</button><button type="button" className="fm-shop" onClick={onClose}>Back to the farm</button></div>}
    </div>
  )
}
