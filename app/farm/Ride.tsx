'use client'
import { useEffect, useRef, useState } from 'react'
import { RIDE_HEARTS } from '@/lib/farm'
import { Team } from './art'

// 🛷 The Norway ride: about half a minute under the northern lights. Tap to hop and catch the hearts.
// Nothing to lose: the snow heaps only make the sled bounce.
const LONG = 32_000, SPEED = 0.17, X = 92 // px a ms; where the sled sits
const HEARTS = Array.from({ length: RIDE_HEARTS }, (_, i) => ({ x: 520 + i * 250, y: [70, 104, 62, 30][i % 4] })) // height over the snow
const HEAPS = Array.from({ length: 7 }, (_, i) => 900 + i * 730)

/* eslint-disable @next/next/no-img-element */
export default function Ride({ paid, onDone, onClose }: { paid: boolean; onDone: (hearts: number) => void; onClose: () => void }) {
  const [t, setT] = useState(0), [got, setGot] = useState<number[]>([]), [run, setRun] = useState(0)
  const y = useRef(0), v = useRef(0), had = useRef(new Set<number>()), done = useRef(onDone), wasPaid = useRef(paid)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    let id = 0, last = performance.now(), at = 0
    y.current = 0; v.current = 0; had.current = new Set()
    const step = (n: number) => {
      const dt = Math.min(40, n - last); last = n; at += dt
      v.current -= 0.0011 * dt; y.current = Math.max(0, y.current + v.current * dt); if (!y.current) v.current = 0
      const go = at * SPEED
      if (!y.current && HEAPS.some(h => Math.abs(h - go - (X + 60)) < 8)) v.current = 0.2
      HEARTS.forEach((h, i) => { const x = h.x - go; if (!had.current.has(i) && x > X - 10 && x < X + 215 && h.y > y.current - 8 && h.y < y.current + 66) { had.current.add(i); setGot([...had.current]) } })
      setT(at)
      if (at < LONG) id = requestAnimationFrame(step); else done.current(had.current.size)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [run])
  const hop = () => { if (y.current < 26) v.current = 0.42 }
  const go = t * SPEED, over = t >= LONG
  const hills = (k: number, w: number) => -((go * k) % w)
  return (
    <div className="fm-ride" role="dialog" aria-modal="true" aria-label="Our Norway ride" onPointerDown={over ? undefined : hop}>
      <svg viewBox="0 0 390 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><linearGradient id="nsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#050E24" /><stop offset=".6" stopColor="#123A5A" /><stop offset="1" stopColor="#2F6F83" /></linearGradient>
          <linearGradient id="nlit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7C5BD6" stopOpacity="0" /><stop offset=".45" stopColor="#5DF0B0" stopOpacity=".75" /><stop offset="1" stopColor="#46D6A0" stopOpacity="0" /></linearGradient></defs>
        <rect width="390" height="560" fill="url(#nsky)" />
        {Array.from({ length: 34 }, (_, i) => <circle key={i} cx={(i * 83) % 390} cy={(i * 47) % 260} r={i % 3 ? 1 : 1.7} fill="#fff" opacity=".8" />)}
        <g className="aurora"><path d="M-60 130Q40 20 140 110T330 60 480 120V250Q390 170 300 220T110 240-60 270Z" fill="url(#nlit)" /></g><g className="aurora two"><path d="M-60 60Q80 130 180 40T470 50V170Q330 120 220 170T-60 190Z" fill="url(#nlit)" /></g>
        <g transform={`translate(${hills(0.12, 520)} 0)`}>{[0, 520].map(o => <path key={o} transform={`translate(${o} 0)`} d="M0 380L80 262 130 320 210 236 300 330 370 280 520 380Z" fill="#234E6C" />)}{[0, 520].map(o => <path key={o} transform={`translate(${o} 0)`} d="M80 262l-20 30 18-8 14 12 10-8ZM210 236l-26 28 22-6 12 14 18-8Z" fill="#DCEAF3" />)}</g>
        <g transform={`translate(${hills(0.45, 480)} 0)`}>{[0, 480].map(o => <g key={o} transform={`translate(${o} 0)`}>{[20, 74, 190, 246, 330, 420].map((x, i) => <path key={x} transform={`translate(${x} ${392 - (i % 3) * 5}) scale(${1 + (i % 3) * 0.25})`} d="M0-62L14-38H8L20-18H10L24 0H-24L-10-18H-20L-8-38H-14Z" fill="#1B4A4A" />)}<g transform="translate(126 392)"><rect x="-20" y="-26" width="40" height="26" fill="#8E2F2A" /><path d="M-26-24L0-46 26-24Z" fill="#EAF3F9" /><rect x="-6" y="-17" width="12" height="11" fill="#FFD873" /></g></g>)}</g>
        <path d="M0 388q195-14 390 0v172H0Z" fill="#EAF3F9" /><g transform={`translate(${hills(1, 390)} 0)`}>{[0, 390].map(o => <path key={o} transform={`translate(${o} 0)`} d="M20 446h60M150 470h90M290 452h50M60 500h70M230 516h80" stroke="#C6DBE8" strokeWidth="4" strokeLinecap="round" />)}</g>
        {HEAPS.map(h => { const x = h - go; return x > -60 && x < 450 && <path key={h} d={`M${x - 26} 436q26-30 52 0Z`} fill="#fff" stroke="#C6DBE8" strokeWidth="2" /> })}
        {HEARTS.map((h, i) => { const x = h.x - go; return !got.includes(i) && x > -30 && x < 420 && <path key={i} transform={`translate(${x} ${434 - h.y})`} d="M0 11Q-14 1-12-6t12-1q10-7 12 1T0 11" fill="#FF6B87" stroke="#fff" strokeWidth="2" /> })}
        <g transform={`translate(${X} ${436 - y.current}) scale(.7)`}><Team /></g>
      </svg>
      <span className="fm-hearts" aria-live="off">{got.length} ♥</span>
      <button type="button" className="fm-out" onPointerDown={e => e.stopPropagation()} onClick={onClose}>Back to the farm</button>
      {t < 3500 && <p className="fm-tip">Tap to hop and catch the hearts</p>}
      {over && <div className="fm-end"><img src="/api/farm/photo" alt="The two of us in Norway" onError={e => { e.currentTarget.style.display = 'none' }} /><h2>Remember this?</h2><p>The snow, the huskies, and us in Norway. You caught {got.length} heart{got.length === 1 ? '' : 's'}{!wasPaid.current && got.length ? `, worth ${got.length * 5} coins` : ''}.</p><button type="button" className="fm-go" onClick={() => { wasPaid.current = true; setT(0); setGot([]); setRun(run + 1) }}>Ride again</button><button type="button" className="fm-shop" onClick={onClose}>Back to the farm</button></div>}
    </div>
  )
}
