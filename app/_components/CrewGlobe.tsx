'use client'
// 🌍 Crew globe — a spinning 3D globe that plays both rosters: each crew member
// flies their real legs (curved arcs), waits at layovers, and comes home to Doha,
// where Ginger (the AI agent) sits at HQ minding your tasks.
// Plain canvas + maths (orthographic projection), no 3D library needed.
// Uniforms are drawn in a burgundy cabin-crew style; no airline logos.
import { useEffect, useMemo, useRef, useState } from 'react'
import { LAND_DOTS } from '@/lib/land-dots'

type P2 = [number, number]
type Person = { name: string; label: string; look: 'male' | 'female'; color: string }
type Leg = { person: string; from: P2; to: P2; fromCode: string; toCode: string; start: number; end: number; flight: string | null }
type Stay = { person: string; at: P2; code: string; city: string; start: number; end: number }
export type CrewGlobeData = {
  people: Person[]
  legs: Leg[]
  stays: Stay[]
  together: { start: number; end: number }[]
  range: [number, number]
  ginger: string[]
}

const DOHA: P2 = [25.273, 51.608]
const DEG = Math.PI / 180
const DAY = 86_400_000
const SPEEDS = [
  { label: '1 day / 4s', perSec: DAY / 4 },
  { label: '1 day / 1s', perSec: DAY },
  { label: 'Real time', perSec: 1000 },
]

// ---------- artwork (SVG → images) ----------
const SKIN = '#F2CBA8'
const HAIR = '#2A1A12'
const BURGUNDY = '#5E0B2E'
const BURGUNDY_LIGHT = '#7D1A44'
const CREAM = '#EFE3CF'
const male = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 84">
<ellipse cx="32" cy="81" rx="16" ry="3" fill="rgba(0,0,0,.35)"/>
<path d="M12 80 L14 56 Q16 48 32 47 Q48 48 50 56 L52 80 Z" fill="${BURGUNDY}"/>
<path d="M24 48 L32 62 L40 48 Z" fill="#fff"/>
<path d="M30.5 51 L33.5 51 L34.5 66 L32 69 L29.5 66 Z" fill="${BURGUNDY_LIGHT}"/>
<path d="M24 48 L32 62 L28 64 L20 52 Z M40 48 L32 62 L36 64 L44 52 Z" fill="${BURGUNDY_LIGHT}"/>
<rect x="38" y="58" width="7" height="2" rx="1" fill="#D9B45A"/>
<rect x="28" y="40" width="8" height="8" fill="${SKIN}"/>
<circle cx="32" cy="29" r="14" fill="${SKIN}"/>
<path d="M18 27 Q18 13 32 13 Q46 13 46 26 Q42 19 34 20 Q26 21 21 25 Z" fill="${HAIR}"/>
<circle cx="27" cy="30" r="1.6" fill="#2b2b2b"/><circle cx="37" cy="30" r="1.6" fill="#2b2b2b"/>
<path d="M28 35 Q32 38 36 35" stroke="#9a5a3c" stroke-width="1.4" fill="none" stroke-linecap="round"/>
</svg>`
const female = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 84">
<ellipse cx="32" cy="81" rx="16" ry="3" fill="rgba(0,0,0,.35)"/>
<circle cx="44" cy="24" r="6" fill="${HAIR}"/>
<path d="M13 80 L15 57 Q17 48 32 47 Q47 48 49 57 L51 80 Z" fill="${BURGUNDY}"/>
<path d="M25 48 Q32 55 39 48 L36 54 Q32 57 28 54 Z" fill="${CREAM}"/>
<path d="M32 56 L32 80" stroke="${BURGUNDY_LIGHT}" stroke-width="1.5"/>
<circle cx="32" cy="63" r="1.2" fill="#D9B45A"/><circle cx="32" cy="70" r="1.2" fill="#D9B45A"/>
<rect x="28" y="40" width="8" height="8" fill="${SKIN}"/>
<circle cx="32" cy="30" r="13.5" fill="${SKIN}"/>
<path d="M18.5 31 Q18 16 32 16 Q46 16 45.5 31 Q44 22 32 22 Q22 22 18.5 31 Z" fill="${HAIR}"/>
<path d="M17 18 Q32 9 47 15 L46 20 Q32 15 18 22 Z" fill="${BURGUNDY}"/>
<path d="M19 14 Q31 4 45 10 L47 15 Q32 9 17 18 Z" fill="${BURGUNDY_LIGHT}"/>
<path d="M45 13 Q54 22 50 40 Q48 46 44 47 Q47 36 44 22 Z" fill="${CREAM}" opacity=".95"/>
<circle cx="27" cy="31" r="1.5" fill="#2b2b2b"/><circle cx="37" cy="31" r="1.5" fill="#2b2b2b"/>
<path d="M29 36 Q32 38.5 35 36" stroke="#C2566A" stroke-width="1.6" fill="none" stroke-linecap="round"/>
<circle cx="24.5" cy="34" r="1.8" fill="#F3A9A9" opacity=".6"/><circle cx="39.5" cy="34" r="1.8" fill="#F3A9A9" opacity=".6"/>
</svg>`
const ginger = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<ellipse cx="32" cy="61" rx="15" ry="2.5" fill="rgba(0,0,0,.35)"/>
<path d="M14 24 L12 6 L26 16 Z M50 24 L52 6 L38 16 Z" fill="#E8893B"/>
<path d="M16 20 L15 10 L23 16 Z M48 20 L49 10 L41 16 Z" fill="#F6C9A3"/>
<ellipse cx="32" cy="34" rx="20" ry="18" fill="#F0974A"/>
<path d="M20 22 Q24 26 22 30 M32 17 L32 24 M44 22 Q40 26 42 30" stroke="#C96A24" stroke-width="2.5" fill="none" stroke-linecap="round"/>
<ellipse cx="32" cy="42" rx="10" ry="7" fill="#FFF3E6"/>
<ellipse cx="25" cy="34" rx="2.6" ry="3.2" fill="#2b2b2b"/><ellipse cx="39" cy="34" rx="2.6" ry="3.2" fill="#2b2b2b"/>
<circle cx="26" cy="33" r=".9" fill="#fff"/><circle cx="40" cy="33" r=".9" fill="#fff"/>
<path d="M30 39 L34 39 L32 41 Z" fill="#E86B7A"/>
<path d="M29 43 Q32 45 35 43" stroke="#7a4a2a" stroke-width="1.2" fill="none" stroke-linecap="round"/>
<path d="M12 32 Q12 12 32 12 Q52 12 52 32" stroke="#2E2E38" stroke-width="3" fill="none"/>
<rect x="8" y="29" width="7" height="11" rx="3" fill="#2E2E38"/><rect x="49" y="29" width="7" height="11" rx="3" fill="#2E2E38"/>
<path d="M11 40 Q12 50 24 49" stroke="#2E2E38" stroke-width="2" fill="none"/><circle cx="25" cy="49" r="2.2" fill="#D97757"/>
</svg>`
const toImg = (svg: string) => {
  const i = new Image()
  i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  return i
}

// ---------- geometry ----------
type V3 = [number, number, number]
const vec = ([lat, lon]: P2): V3 => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)]
const toLL = ([x, y, z]: V3): P2 => [Math.asin(Math.max(-1, Math.min(1, z))) / DEG, Math.atan2(y, x) / DEG]
function slerp(a: P2, b: P2, f: number): P2 {
  const A = vec(a), B = vec(b)
  const d = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])))
  if (d < 1e-6) return a
  const s1 = Math.sin((1 - f) * d) / Math.sin(d), s2 = Math.sin(f * d) / Math.sin(d)
  return toLL([A[0] * s1 + B[0] * s2, A[1] * s1 + B[1] * s2, A[2] * s1 + B[2] * s2])
}
const landDots: P2[] = LAND_DOTS.split(';').flatMap(row => {
  const [lat, lons] = row.split(':')
  return lons.split(',').map(l => [Number(lat), Number(l)] as P2)
})

type Where =
  | { mode: 'fly'; leg: Leg; f: number }
  | { mode: 'away'; stay: Stay }
  | { mode: 'home' }
function whereIs(d: CrewGlobeData, person: string, t: number): Where {
  for (const leg of d.legs) if (leg.person === person && t >= leg.start && t < leg.end) return { mode: 'fly', leg, f: (t - leg.start) / (leg.end - leg.start) }
  for (const s of d.stays) if (s.person === person && t >= s.start && t < s.end) return { mode: 'away', stay: s }
  return { mode: 'home' }
}
const fmt = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })

export default function CrewGlobe({ data, height = 440 }: { data: CrewGlobeData; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  // Overlay the panels on the globe only when there's room; otherwise stack them below.
  const [wide, setWide] = useState(true)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 860))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const clamp = (t: number) => Math.min(data.range[1], Math.max(data.range[0], t))
  const sim = useRef(clamp(Date.now()))
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(0)
  const [now, setNow] = useState(sim.current)
  const view = useRef({ lon: DOHA[1], lat: 18, dragAt: 0 })
  const imgs = useMemo(
    () => (typeof window === 'undefined' ? null : { male: toImg(male), female: toImg(female), ginger: toImg(ginger) }),
    [],
  )
  const playRef = useRef(playing)
  const speedRef = useRef(speed)
  playRef.current = playing
  speedRef.current = speed

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setPlaying(false)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !imgs) return
    const ctx = canvas.getContext('2d')!
    let raf = 0
    let last = performance.now()
    let lastUi = 0
    const stars = Array.from({ length: 90 }, () => [Math.random(), Math.random(), Math.random() * 1.2 + 0.2])

    const frame = (ts: number) => {
      const dt = Math.min(100, ts - last)
      last = ts
      const W = canvas.clientWidth, H = canvas.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr)
        canvas.height = Math.round(H * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      if (playRef.current) {
        sim.current += (dt / 1000) * SPEEDS[speedRef.current].perSec
        if (sim.current > data.range[1]) sim.current = data.range[0]
      }
      const t = sim.current
      if (ts - lastUi > 120) {
        lastUi = ts
        setNow(t)
      }

      // Where is everyone?
      const places = data.people.map(p => ({ p, w: whereIs(data, p.name, t) }))
      const pos = (w: Where): { ll: P2; alt: number } =>
        w.mode === 'fly' ? { ll: slerp(w.leg.from, w.leg.to, w.f), alt: 0.14 * Math.sin(Math.PI * w.f) } : w.mode === 'away' ? { ll: w.stay.at, alt: 0 } : { ll: DOHA, alt: 0 }

      // Camera: follow whoever is away (unless you've just dragged it).
      const v = view.current
      if (ts - v.dragAt > 3500) {
        const aways = places.filter(x => x.w.mode !== 'home').map(x => pos(x.w).ll)
        const focus = aways.length ? aways : [DOHA]
        const mid = toLL(focus.map(vec).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]] as V3, [0, 0, 0]).map(c => c / focus.length) as V3)
        const tl = Math.max(-35, Math.min(45, (mid[0] + DOHA[0]) / 2))
        let dl = ((mid[1] + (aways.length ? 0 : 6 * Math.sin(ts / 6000)) - v.lon + 540) % 360) - 180
        v.lon += dl * Math.min(1, dt / 900)
        v.lat += (tl - v.lat) * Math.min(1, dt / 900)
      }
      const l0 = v.lon * DEG, p0 = v.lat * DEG
      const sp0 = Math.sin(p0), cp0 = Math.cos(p0)
      const R = Math.min(W, H) * 0.4
      const cx = W / 2, cy = H / 2 + 6
      const proj = ([lat, lon]: P2, alt = 0) => {
        const la = lat * DEG, dl = lon * DEG - l0
        const cl = Math.cos(la), sl = Math.sin(la), cd = Math.cos(dl)
        const s = R * (1 + alt)
        const x = s * cl * Math.sin(dl)
        const y = s * (cp0 * sl - sp0 * cl * cd)
        const z = sp0 * sl + cp0 * cl * cd
        const vis = z > 0 || Math.hypot(x, y) > R
        return { x: cx + x, y: cy - y, z, vis }
      }

      // Space
      const bg = ctx.createLinearGradient(0, 0, 0, H)
      bg.addColorStop(0, '#0B1222')
      bg.addColorStop(1, '#1A1530')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, W, H)
      for (const [sx, sy, sr] of stars) {
        ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * Math.abs(Math.sin(ts / 1500 + sx * 20))})`
        ctx.fillRect(sx * W, sy * H, sr, sr)
      }
      // Atmosphere + ocean sphere
      const glow = ctx.createRadialGradient(cx, cy, R * 0.95, cx, cy, R * 1.22)
      glow.addColorStop(0, 'rgba(120,170,255,.35)')
      glow.addColorStop(1, 'rgba(120,170,255,0)')
      ctx.fillStyle = glow
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.22, 0, Math.PI * 2); ctx.fill()
      const sea = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R)
      sea.addColorStop(0, '#2C5C93')
      sea.addColorStop(0.7, '#14335E')
      sea.addColorStop(1, '#0A1B38')
      ctx.fillStyle = sea
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()

      // Land dots, shaded by depth
      for (const d of landDots) {
        const q = proj(d)
        if (q.z <= 0) continue
        ctx.fillStyle = `rgba(236,222,196,${0.18 + 0.7 * q.z})`
        const r = 0.6 + 1.3 * q.z
        ctx.fillRect(q.x - r / 2, q.y - r / 2, r, r)
      }

      // Routes: every leg faintly; the ones in the air brightly with progress.
      const colourOf = (name: string) => data.people.find(p => p.name === name)?.color ?? '#fff'
      const drawArc = (leg: Leg, upto: number, style: string, width: number) => {
        ctx.strokeStyle = style
        ctx.lineWidth = width
        ctx.beginPath()
        let pen = false
        const N = 48
        for (let i = 0; i <= N * upto; i++) {
          const f = i / N
          const q = proj(slerp(leg.from, leg.to, f), 0.14 * Math.sin(Math.PI * f))
          if (!q.vis) { pen = false; continue }
          if (pen) ctx.lineTo(q.x, q.y)
          else { ctx.moveTo(q.x, q.y); pen = true }
        }
        ctx.stroke()
      }
      const seen = new Set<string>()
      for (const leg of data.legs) {
        const k = leg.person + leg.fromCode + leg.toCode
        if (seen.has(k)) continue
        seen.add(k)
        drawArc(leg, 1, colourOf(leg.person) + '33', 1)
      }
      for (const x of places) {
        if (x.w.mode !== 'fly') continue
        ctx.setLineDash([4, 4])
        drawArc(x.w.leg, 1, colourOf(x.p.name) + '66', 1.4)
        ctx.setLineDash([])
        drawArc(x.w.leg, x.w.f, colourOf(x.p.name), 2.4)
      }
      // Station markers
      const stations = new Map<string, { at: P2; color: string }>()
      for (const s of data.stays) stations.set(s.code + s.person, { at: s.at, color: colourOf(s.person) })
      for (const { at, color } of stations.values()) {
        const q = proj(at)
        if (!q.vis) continue
        ctx.fillStyle = color
        ctx.beginPath(); ctx.arc(q.x, q.y, 2.2, 0, Math.PI * 2); ctx.fill()
      }

      // Doha HQ: pulse + Ginger
      const dq = proj(DOHA)
      if (dq.vis) {
        const pulse = (ts / 1600) % 1
        ctx.strokeStyle = `rgba(217,119,87,${1 - pulse})`
        ctx.lineWidth = 2
        ctx.beginPath(); ctx.arc(dq.x, dq.y, 4 + pulse * 18, 0, Math.PI * 2); ctx.stroke()
        ctx.fillStyle = '#D97757'
        ctx.beginPath(); ctx.arc(dq.x, dq.y, 3.5, 0, Math.PI * 2); ctx.fill()
        const bob = Math.sin(ts / 500) * 2
        ctx.drawImage(imgs.ginger, dq.x - 21, dq.y - 50 + bob, 42, 42)
        tag(ctx, 'Ginger · Doha HQ', dq.x, dq.y + 16, '#D97757')
      }

      // Crew
      const atHome = places.filter(x => x.w.mode === 'home')
      places.forEach(x => {
        const img = x.p.look === 'female' ? imgs.female : imgs.male
        let q, label
        if (x.w.mode === 'home') {
          const i = atHome.indexOf(x)
          const off = (i - (atHome.length - 1) / 2) * 58 + (atHome.length === 1 ? 44 : 0)
          q = { ...dq, x: dq.x + off, y: dq.y - 4 }
          label = `${x.p.name} · home`
        } else {
          const { ll, alt } = pos(x.w)
          q = proj(ll, alt)
          label = x.w.mode === 'fly' ? `${x.p.name} · ${x.w.leg.flight ?? ''} ${x.w.leg.fromCode}→${x.w.leg.toCode}` : `${x.p.name} · ${x.w.stay.city}`
        }
        if (!q.vis) return
        if (x.w.mode === 'fly') {
          const ahead = proj(slerp(x.w.leg.from, x.w.leg.to, Math.min(1, x.w.f + 0.01)), 0.14 * Math.sin(Math.PI * Math.min(1, x.w.f + 0.01)))
          plane(ctx, q.x, q.y, Math.atan2(ahead.y - q.y, ahead.x - q.x), x.p.color)
        }
        const bob = x.w.mode === 'fly' ? Math.sin(ts / 300) * 1.5 : 0
        ctx.save()
        ctx.beginPath(); ctx.arc(q.x, q.y - 40 + bob, 25, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(11,18,34,.55)'; ctx.fill()
        ctx.lineWidth = 2; ctx.strokeStyle = x.p.color; ctx.stroke()
        ctx.clip()
        ctx.drawImage(img, q.x - 25, q.y - 68 + bob, 50, 65)
        ctx.restore()
        tag(ctx, label, q.x, q.y - 6 + bob, x.p.color)
      })
      if (atHome.length >= 2 && dq.vis) {
        ctx.font = '16px system-ui'
        ctx.textAlign = 'center'
        ctx.fillText('❤️', dq.x, dq.y - 80 + Math.sin(ts / 400) * 2)
      }

      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [data, imgs])

  // Drag to spin
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    let drag: { x: number; y: number } | null = null
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const v = view.current
      v.lon -= (e.clientX - drag.x) * 0.35
      v.lat = Math.max(-60, Math.min(70, v.lat + (e.clientY - drag.y) * 0.35))
      v.dragAt = performance.now()
      drag = { x: e.clientX, y: e.clientY }
    }
    const up = () => { drag = null }
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    return () => {
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up)
    }
  }, [])

  const statuses = data.people.map(p => {
    const w = whereIs(data, p.name, now)
    const text =
      w.mode === 'fly'
        ? `✈️ flying ${w.leg.flight ?? ''} ${w.leg.fromCode} → ${w.leg.toCode}, lands ${fmt(w.leg.end)}`
        : w.mode === 'away'
          ? `🏨 layover in ${w.stay.city}, flies home ${fmt(w.stay.end)}`
          : '🏠 home in Doha'
    return { p, text }
  })
  const together = data.together.some(w => now >= w.start && now < w.end)
  const btn: React.CSSProperties = {
    background: 'rgba(255,255,255,.1)', color: '#F4EDE2', border: '1px solid rgba(255,255,255,.18)',
    borderRadius: 8, padding: '5px 10px', fontSize: 13, cursor: 'pointer',
  }

  return (
    <div ref={wrapRef} className={wide ? 'cg-wide' : 'cg-narrow'} style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', marginBottom: 20, background: '#0B1222', color: '#F4EDE2' }}>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: wide ? height : Math.min(height, 380), display: 'block', touchAction: 'none', cursor: 'grab' }}
        aria-label="3D globe showing where each crew member is on their roster"
        role="img"
      />
      <style>{`
        .cg-top { position: absolute; top: 12px; left: 14px; right: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; pointer-events: none; }
        .cg-bar { position: absolute; left: 14px; right: 14px; bottom: 12px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .cg-narrow .cg-top { position: static; flex-direction: column; padding: 12px 14px 4px; pointer-events: auto; }
        .cg-narrow .cg-bar { position: static; padding: 8px 14px 14px; }
      `}</style>
      <div className="cg-top">
        <div style={{ fontSize: 13, lineHeight: 1.5, maxWidth: 420, textShadow: '0 1px 3px #000' }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{fmt(now)} <span style={{ opacity: 0.7, fontWeight: 400 }}>Doha time</span></div>
          {statuses.map(({ p, text }) => (
            <div key={p.name}><span style={{ color: p.color, fontWeight: 700 }}>{p.label}</span> {text}</div>
          ))}
          {data.people.length >= 2 && (
            <div style={{ color: together ? '#FFB4C8' : '#B9B0A3' }}>{together ? '❤️ Together in Doha' : 'Apart right now'}</div>
          )}
          {data.people.length === 0 && <div>Send a roster to Ginger with the caption &quot;roster&quot; to see your flights here.</div>}
        </div>
        <div style={{ background: 'rgba(11,18,34,.72)', border: '1px solid rgba(217,119,87,.5)', borderRadius: 12, padding: '10px 12px', maxWidth: 300, fontSize: 12.5, lineHeight: 1.5, backdropFilter: 'blur(4px)' }}>
          <div style={{ fontWeight: 700, color: '#F0974A', marginBottom: 4 }}>🐱 Ginger · Doha HQ</div>
          {data.ginger.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      </div>
      <div className="cg-bar">
        <button style={btn} onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button style={btn} onClick={() => setSpeed(s => (s + 1) % SPEEDS.length)}>⏩ {SPEEDS[speed].label}</button>
        <button style={btn} onClick={() => { sim.current = clamp(Date.now()); setNow(sim.current) }}>Now</button>
        <input
          type="range"
          min={data.range[0]}
          max={data.range[1]}
          step={15 * 60_000}
          value={now}
          onChange={e => { sim.current = Number(e.target.value); setNow(sim.current) }}
          style={{ flex: 1, minWidth: 140, accentColor: '#D97757' }}
          aria-label="Move through the roster month"
        />
      </div>
    </div>
  )
}

function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  ctx.font = '600 11px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  const w = ctx.measureText(text).width + 12
  ctx.fillStyle = 'rgba(11,18,34,.78)'
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y + 2, w, 17, 8)
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#F4EDE2'
  ctx.fillText(text, x, y + 14)
}

function plane(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(9, 0)
  ctx.lineTo(-6, -2); ctx.lineTo(-2, -8); ctx.lineTo(-5, -8); ctx.lineTo(-10, -2)
  ctx.lineTo(-12, -2); ctx.lineTo(-11, 0); ctx.lineTo(-12, 2); ctx.lineTo(-10, 2)
  ctx.lineTo(-5, 8); ctx.lineTo(-2, 8); ctx.lineTo(-6, 2)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
