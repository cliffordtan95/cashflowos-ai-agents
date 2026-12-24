'use client'
// 🌍 Crew globe — a spinning 3D globe that plays both rosters: each crew member
// flies their real legs (curved arcs), waits at layovers, and comes home to Doha,
// where Ginger (the AI agent, a husky) sits at HQ minding your tasks.
// Plain canvas + maths (orthographic projection), no 3D library needed.
// Uniforms are drawn in cabin-crew style (his dark grey, hers burgundy); no airline logos.
import { useEffect, useMemo, useRef, useState } from 'react'
import { LAND_DOTS } from '@/lib/land-dots'
import { LEAVE_HOME_BEFORE_MS, HOME_AFTER_LANDING_MS } from '@/lib/commute'
import FullDays from './FullDays'

export type P2 = [number, number]
type Person = { name: string; label: string; look: 'male' | 'female'; color: string }
type Leg = { person: string; from: P2; to: P2; fromCode: string; toCode: string; start: number; end: number; flight: string | null; about?: boolean; leaveHome?: number; pickup?: number | null; wake?: number | null }
type Stay = { person: string; at: P2; code: string; city: string; start: number; end: number; tz: string; about?: boolean; flightBack?: string | null }
type Duty = { person: string; signOn: number; end: number; estimated: boolean; where: string; tz: string; flight: string | null; route: string; pickup?: number | null; wake?: number | null }
export type CrewGlobeData = {
  people: Person[]
  legs: Leg[]
  stays: Stay[]
  duties: Duty[]
  standby: { person: string; date: string; code: string; start?: string; pickup?: number }[]
  together: { start: number; end: number }[]
  // 🛬🛬 both on a layover in the same city at once (lib/globe.ts layoverOverlaps)
  overlaps?: { code: string; city: string; at: P2; tz: string; start: number; end: number; people: string[] }[]
  range: [number, number]
  now: number // server time when the page was made
  ginger: string[]
  fullDays: string[]
}

const DOHA: P2 = [25.273, 51.608]
const DEG = Math.PI / 180

// ---------- artwork (SVG → images) ----------
const SKIN = '#F2CBA8'
const HAIR = '#2A1A12'
const BURGUNDY = '#5E0B2E'
const BURGUNDY_LIGHT = '#7D1A44'
const CREAM = '#EFE3CF'
// His uniform is dark grey, hers burgundy.
const CHARCOAL = '#34373E'
const CHARCOAL_LIGHT = '#4B4F58'
export const male = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 84">
<ellipse cx="32" cy="81" rx="16" ry="3" fill="rgba(0,0,0,.35)"/>
<path d="M12 80 L14 56 Q16 48 32 47 Q48 48 50 56 L52 80 Z" fill="${CHARCOAL}"/>
<path d="M24 48 L32 62 L40 48 Z" fill="#fff"/>
<path d="M30.5 51 L33.5 51 L34.5 66 L32 69 L29.5 66 Z" fill="${CHARCOAL_LIGHT}"/>
<path d="M24 48 L32 62 L28 64 L20 52 Z M40 48 L32 62 L36 64 L44 52 Z" fill="${CHARCOAL_LIGHT}"/>
<rect x="38" y="58" width="7" height="2" rx="1" fill="#D9B45A"/>
<rect x="28" y="40" width="8" height="8" fill="${SKIN}"/>
<circle cx="32" cy="29" r="14" fill="${SKIN}"/>
<path d="M18 27 Q18 13 32 13 Q46 13 46 26 Q42 19 34 20 Q26 21 21 25 Z" fill="${HAIR}"/>
<circle cx="27" cy="30" r="1.6" fill="#2b2b2b"/><circle cx="37" cy="30" r="1.6" fill="#2b2b2b"/>
<path d="M28 35 Q32 38 36 35" stroke="#9a5a3c" stroke-width="1.4" fill="none" stroke-linecap="round"/>
</svg>`
export const female = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 84">
<ellipse cx="32" cy="81" rx="16" ry="3" fill="rgba(0,0,0,.35)"/>
<circle cx="44" cy="24" r="6" fill="${HAIR}"/>
<path d="M13 80 L15 57 Q17 48 32 47 Q47 48 49 57 L51 80 Z" fill="${BURGUNDY}"/>
<path d="M25 48 Q32 55 39 48 L36 54 Q32 57 28 54 Z" fill="${CREAM}"/>
<path d="M32 56 L32 80" stroke="${BURGUNDY_LIGHT}" stroke-width="1.5"/>
<circle cx="32" cy="63" r="1.2" fill="#D9B45A"/><circle cx="32" cy="70" r="1.2" fill="#D9B45A"/>
<rect x="28" y="40" width="8" height="8" fill="${SKIN}"/>
<path d="M24.5 44.5 Q32 50 39.5 44.5 L40 48.5 Q32 54.5 24 48.5 Z" fill="#D9B45A"/>
<path d="M24.3 46.6 Q32 52.2 39.7 46.6 L39.8 47.8 Q32 53.5 24.2 47.8 Z" fill="#E07FA6"/>
<path d="M38 46 Q45 46.5 50.5 52 Q49 55.5 45.5 56 Q44 50.5 38.5 50 Z" fill="#E07FA6"/>
<path d="M39 48.6 Q45.5 49.5 48.8 54.6" stroke="#D9B45A" stroke-width="1.3" fill="none"/>
<path d="M40 50 Q46 52 47 58.5 Q44 59.5 42 58 Q42.5 53.5 39 51.5 Z" fill="#6FA8B5"/>
<path d="M40.6 52 Q44.5 54 45.3 58.2" stroke="${CREAM}" stroke-width="1" fill="none"/>
<circle cx="39" cy="48.6" r="2.4" fill="${BURGUNDY_LIGHT}"/><circle cx="39" cy="48.6" r="1.1" fill="#D9B45A"/>
<circle cx="32" cy="30" r="13.5" fill="${SKIN}"/>
<path d="M18.5 31 Q18 16 32 16 Q46 16 45.5 31 Q44 22 32 22 Q22 22 18.5 31 Z" fill="${HAIR}"/>
<path d="M17 18 Q32 9 47 15 L46 20 Q32 15 18 22 Z" fill="${BURGUNDY}"/>
<path d="M19 14 Q31 4 45 10 L47 15 Q32 9 17 18 Z" fill="${BURGUNDY_LIGHT}"/>
<circle cx="27" cy="31" r="1.5" fill="#2b2b2b"/><circle cx="37" cy="31" r="1.5" fill="#2b2b2b"/>
<path d="M29 36 Q32 38.5 35 36" stroke="#C2566A" stroke-width="1.6" fill="none" stroke-linecap="round"/>
<circle cx="24.5" cy="34" r="1.8" fill="#F3A9A9" opacity=".6"/><circle cx="39.5" cy="34" r="1.8" fill="#F3A9A9" opacity=".6"/>
</svg>`
// Ginger, the AI agent at Doha HQ: a husky face with blue eyes and a headset.
export const ginger = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<ellipse cx="32" cy="61" rx="15" ry="2.5" fill="rgba(0,0,0,.35)"/>
<path d="M13 28 L15 5 L28 17 Z M51 28 L49 5 L36 17 Z" fill="#4A505B"/>
<path d="M17 22 L18 11 L25 18 Z M47 22 L46 11 L39 18 Z" fill="#EADCD3"/>
<ellipse cx="32" cy="34" rx="21" ry="19" fill="#5A616D"/>
<path d="M13 35 Q13 23 23 24 Q29 25 32 32 Q35 25 41 24 Q51 23 51 35 Q51 51 32 53 Q13 51 13 35 Z" fill="#F5F2ED"/>
<path d="M29 16 Q32 22 32 30 Q32 22 35 16 Q32 14 29 16 Z" fill="#454B55"/>
<circle cx="24" cy="23" r="2.2" fill="#F5F2ED"/><circle cx="40" cy="23" r="2.2" fill="#F5F2ED"/>
<circle cx="24.5" cy="32" r="3.4" fill="#6FB9E8"/><circle cx="39.5" cy="32" r="3.4" fill="#6FB9E8"/>
<circle cx="24.5" cy="32" r="1.5" fill="#1d1d22"/><circle cx="39.5" cy="32" r="1.5" fill="#1d1d22"/>
<circle cx="25.4" cy="31" r=".7" fill="#fff"/><circle cx="40.4" cy="31" r=".7" fill="#fff"/>
<ellipse cx="32" cy="41" rx="4" ry="2.8" fill="#1d1d22"/>
<path d="M32 43.5 L32 46 M27.5 46 Q32 50 36.5 46" stroke="#1d1d22" stroke-width="1.4" fill="none" stroke-linecap="round"/>
<path d="M30 47.5 Q32 52 34 47.5 Z" fill="#E86B7A"/>
<path d="M11 33 Q11 10 32 10 Q53 10 53 33" stroke="#2E2E38" stroke-width="3" fill="none"/>
<rect x="7" y="30" width="7" height="11" rx="3" fill="#2E2E38"/><rect x="50" y="30" width="7" height="11" rx="3" fill="#2E2E38"/>
<path d="M10 41 Q11 50 22 50" stroke="#2E2E38" stroke-width="2" fill="none"/><circle cx="23" cy="50" r="2.2" fill="#D97757"/>
</svg>`
// Ready-to-use image address for <img> tags (the Ask Ginger bar, panels).
export const gingerSrc = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ginger)
export const toImg = (svg: string) => {
  const i = new Image()
  i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  return i
}

// ---------- geometry ----------
type V3 = [number, number, number]
const vec = ([lat, lon]: P2): V3 => [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)]
const toLL = ([x, y, z]: V3): P2 => [Math.asin(Math.max(-1, Math.min(1, z))) / DEG, Math.atan2(y, x) / DEG]
export function slerp(a: P2, b: P2, f: number): P2 {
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

export type Where =
  | { mode: 'fly'; leg: Leg; f: number }
  | { mode: 'away'; stay: Stay }
  | { mode: 'home'; work?: { out: boolean; leg: Leg } } // in Doha; work = out of the house for a flight
export function whereIs(d: CrewGlobeData, person: string, t: number): Where {
  for (const leg of d.legs) if (leg.person === person && t >= leg.start && t < leg.end) return { mode: 'fly', leg, f: (t - leg.start) / (leg.end - leg.start) }
  for (const s of d.stays) if (s.person === person && t >= s.start && t < s.end) return { mode: 'away', stay: s }
  // In Doha but not at home: left for the pick-up (or the 3h estimate) and not airborne yet,
  // or landed and still on the way home (1h30 after landing).
  for (const leg of d.legs) {
    if (leg.person !== person) continue
    if (leg.fromCode === 'DOH' && t >= (leg.leaveHome ?? leg.start - LEAVE_HOME_BEFORE_MS) && t < leg.start) return { mode: 'home', work: { out: true, leg } }
    if (leg.toCode === 'DOH' && t >= leg.end && t < leg.end + HOME_AFTER_LANDING_MS) return { mode: 'home', work: { out: false, leg } }
  }
  return { mode: 'home' }
}
// Everyone in one place away from home: the same layover city, or the same flight.
export function sharedSpot(ws: Where[]): string | null {
  if (ws.length < 2) return null
  const legOf = (w: Where) => (w.mode === 'fly' ? w.leg : w.mode === 'home' ? w.work?.leg : undefined)
  const [a] = ws
  if (a.mode === 'away') return ws.every(w => w.mode === 'away' && w.stay.city === a.stay.city) ? `Together in ${a.stay.city}` : null
  const leg = legOf(a)
  if (!leg || !ws.every(w => { const l = legOf(w); return w.mode === a.mode && l?.start === leg.start && l.toCode === leg.toCode && l.flight === leg.flight })) return null
  return a.mode === 'fly' ? 'Flying together' : 'Together'
}
// "at work · QR648 to KTM 01:20" / "on the way home" for someone in Doha but not at home.
export const workText = (w: Where) =>
  w.mode !== 'home' || !w.work ? null
    : w.work.out ? `at work · ${w.work.leg.flight ?? 'flight'} to ${w.work.leg.toCode} ${clock(w.work.leg.start, 'Asia/Qatar').split(' ')[1]}`
      : `on the way home from the airport`
const fmt = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })
// 24-hour clock in any time zone, e.g. "Tue 21:25".
export const clock = (ms: number, tz: string) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
export const dohaDate = (ms: number) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10)
// "in 29h 05m" — always in hours, as crew count rest.
export const countdown = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000))
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

// 🌅 One look for both globes (Home and Trips): the sunset sky, the ocean and the land dots.
export const SKY = 'linear-gradient(180deg,#0C172C 0%,#1E3258 28%,#4D5F88 52%,#B5785E 74%,#D39762 86%,#DDB585 100%)'
export function drawOcean(x: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
  // Ocean, with a warm sunset glow around and under it.
  x.save()
  x.shadowColor = 'rgba(240,170,110,.45)'
  x.shadowBlur = R * 0.18
  const g = x.createRadialGradient(cx - R * 0.3, cy - R * 0.4, R * 0.08, cx, cy, R)
  g.addColorStop(0, '#4A6FA6'); g.addColorStop(0.7, '#223F6E'); g.addColorStop(1, '#13274A')
  x.fillStyle = g
  x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill()
  x.restore()
  const rim = x.createLinearGradient(0, cy + R, 0, cy - R)
  rim.addColorStop(0, 'rgba(235,160,95,.5)'); rim.addColorStop(0.35, 'rgba(235,160,95,0)')
  x.fillStyle = rim
  x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill()
}
// Land dots, brighter toward the middle of the globe (z = 1).
export const landColour = (z: number) => `rgba(255,${226 + Math.round(20 * z)},${190 + Math.round(40 * z)},${0.3 + 0.65 * z})`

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
  // Live only: the globe always shows the real current moment (Doha time) and
  // moves as real time passes. No timelapse.
  const [now, setNow] = useState(data.now)
  const view = useRef({ lon: DOHA[1], lat: 18, dragAt: 0 })
  const imgs = useMemo(
    () => (typeof window === 'undefined' ? null : { male: toImg(male), female: toImg(female), ginger: toImg(ginger) }),
    [],
  )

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

      const t = Date.now()
      if (ts - lastUi > 1000) {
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

      // Space: the sky itself is the card's background (SKY), so it runs behind the words too.
      ctx.clearRect(0, 0, W, H)
      for (const [sx, sy, sr] of stars) {
        ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * Math.abs(Math.sin(ts / 1500 + sx * 20))})`
        ctx.fillRect(sx * W, sy * H * 0.5, sr, sr) // stars only in the dark half of the sky
      }
      drawOcean(ctx, cx, cy, R)

      const dot = Math.max(1.2, R / 120)
      for (const d of landDots) {
        const q = proj(d)
        if (q.z <= 0) continue
        ctx.fillStyle = landColour(q.z)
        ctx.beginPath(); ctx.arc(q.x, q.y, dot, 0, 7); ctx.fill()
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

      // Doha HQ: pulse + Ginger. Labels of everyone in Doha are stacked so they never overlap.
      const atHome = places.filter(x => x.w.mode === 'home')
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
        tag(ctx, 'Ginger · Doha HQ', dq.x, dq.y + (atHome.length > 1 ? atHome.length * 20 - 4 : 16), '#D97757')
      }

      // Crew
      places.forEach(x => {
        const img = x.p.look === 'female' ? imgs.female : imgs.male
        let q, label
        if (x.w.mode === 'home') {
          const i = atHome.indexOf(x)
          const off = (i - (atHome.length - 1) / 2) * 58 + (atHome.length === 1 ? 44 : 0)
          q = { ...dq, x: dq.x + off, y: dq.y - 4 }
          label = `${x.p.name} · ${x.w.work ? (x.w.work.out ? 'at work' : 'heading home') : 'home'}`
        } else {
          const { ll, alt } = pos(x.w)
          q = proj(ll, alt)
          label = x.w.mode === 'fly' ? `${x.p.name} · ${x.w.leg.flight ?? ''} ${x.w.leg.fromCode}→${x.w.leg.toCode}` : `${x.p.name} · ${x.w.stay.city}`
        }
        if (!q.vis) return
        if (x.w.mode === 'fly') {
          const ahead = proj(slerp(x.w.leg.from, x.w.leg.to, Math.min(1, x.w.f + 0.01)), 0.14 * Math.sin(Math.PI * Math.min(1, x.w.f + 0.01)))
          const bobP = Math.sin(ts / 300) * 1.5
          airliner(ctx, q.x, q.y - 18 + bobP, 40, ahead.x < q.x, planeColor(x.p.look, x.p.color))
        }
        const bob = x.w.mode === 'fly' ? Math.sin(ts / 300) * 1.5 : 0
        ctx.save()
        ctx.beginPath(); ctx.arc(q.x, q.y - 40 + bob, 25, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(11,18,34,.55)'; ctx.fill()
        ctx.lineWidth = 2; ctx.strokeStyle = x.p.color; ctx.stroke()
        ctx.clip()
        ctx.drawImage(img, q.x - 25, q.y - 68 + bob, 50, 65)
        ctx.restore()
        if (x.w.mode === 'home' && atHome.length > 1) tag(ctx, label, dq.x, dq.y - 6 + atHome.indexOf(x) * 20, x.p.color)
        else tag(ctx, label, q.x, q.y + (x.w.mode === 'fly' ? 6 : -6) + bob, x.p.color)
      })
      if (atHome.length >= 2 && atHome.every(x => x.w.mode === 'home' && !x.w.work) && dq.vis) {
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
      w.mode === 'fly' && w.leg.about
        ? `❓ ${w.leg.flight ?? 'Flight home'} from ${w.leg.fromCode}: departure time not saved · lands ${clock(w.leg.end, 'Asia/Qatar')} Doha`
        : w.mode === 'fly'
        ? `✈️ ${w.leg.flight ?? ''} ${w.leg.fromCode}→${w.leg.toCode} · lands ${clock(w.leg.end, 'Asia/Qatar')} Doha`
        : w.mode === 'away'
          ? `🏨 ${w.stay.city} · 🕘 ${clock(now, w.stay.tz)} local`
          : w.work ? `🧳 Doha, ${workText(w)}` : `🏠 Doha · 🕘 ${clock(now, 'Asia/Qatar')}`
    // Next duty: on duty now (signed on, not landed yet), or the countdown to the next sign-on.
    const mine = data.duties.filter(d => d.person === p.name)
    const current = mine.find(d => now >= d.signOn && now < d.end)
    const next = mine.find(d => d.signOn > now)
    const today = dohaDate(now)
    const sbToday = data.standby.find(s => s.person === p.name && s.date === today)
    const sbNext = data.standby.find(s => s.person === p.name && s.date > today && (!next || s.date < dohaDate(next.signOn)))
    let duty: string
    if (current) duty = `🧑‍✈️ On duty now · ${current.flight ?? ''} ${current.route}`.replace('  ', ' ')
    else if (next)
      duty =
        `⏱️ Duty in ${countdown(next.signOn - now)} · ${next.where === 'Doha' ? 'report' : '🚐 pick-up'} ${clock(next.signOn, next.tz)}` +
        `${next.tz === 'Asia/Qatar' ? '' : ` ${next.where}`}${next.estimated ? ' (est.)' : ''} · ${next.flight ?? ''} ${next.route.replace(' → ', '→')}` +
        (next.pickup && next.where === 'Doha' ? ` · 🚐 pick-up ${clock(next.pickup, 'Asia/Qatar')}` : '') +
        (next.wake && next.wake > now ? ` · ⏰ wake ${clock(next.wake, next.tz)}` : '')
    else duty = '⏱️ No more duties on the saved roster'
    if (w.mode === 'away' && w.stay.about) duty = `❓ ${w.stay.flightBack ?? 'Flight home'}: departure time not saved`
    if (sbToday) duty = `🟡 On standby today (${sbToday.code}${sbToday.start ? `, report ${sbToday.start}` : ''}) · ` + duty
    else if (sbNext) duty += ` · 🟡 standby ${sbNext.date.slice(8)}/${sbNext.date.slice(5, 7)} first`
    return { p, text, duty }
  })
  const together = data.together.some(w => now >= w.start && now < w.end)
  const same = sharedSpot(data.people.map(p => whereIs(data, p.name, now)))

  return (
    <div ref={wrapRef} className={wide ? 'cg-wide' : 'cg-narrow'} style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', marginBottom: 20, background: SKY, color: '#F4EDE2' }}>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: wide ? height : 400, display: 'block', touchAction: 'none', cursor: 'grab' }}
        aria-label="3D globe showing where each crew member is on their roster"
        role="img"
      />
      <style>{`
        .cg-top { position: absolute; top: 10px; left: 12px; right: 12px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; pointer-events: none; }
        .cg-bar { position: absolute; left: 12px; right: 12px; bottom: 10px; }
        .cg-info { font-size: 11.5px; line-height: 1.45; max-width: 380px; text-shadow: 0 1px 3px #000; background: rgba(11,18,34,.45); border-radius: 10px; padding: 7px 9px; }
        .cg-info .cg-head { font-weight: 700; font-size: 12.5px; }
        .cg-info .cg-duty { font-size: 10.5px; opacity: .8; }
        .cg-ginger { background: rgba(11,18,34,.6); border: 1px solid rgba(217,119,87,.45); border-radius: 10px; padding: 7px 9px; max-width: 260px; font-size: 11px; line-height: 1.45; }
        .cg-live { font-size: 10.5px; font-weight: 600; color: #3E2A1E; }
        .cg-gname { font-weight: 700; color: #F9B98A; }
        /* Phones: globe first and big; the words go underneath in small print. */
        .cg-narrow .cg-top { position: static; flex-direction: column; gap: 6px; padding: 8px 12px 0; pointer-events: auto; }
        .cg-narrow .cg-info, .cg-narrow .cg-ginger { background: rgba(255,246,236,.9); color: #3E3431; text-shadow: none; border: 0; border-radius: 14px; }
        .cg-narrow .cg-gname { color: #9A4A1C; }
        .cg-narrow .cg-info { max-width: none; padding: 9px 12px; font-size: 11px; }
        .cg-narrow .cg-info .cg-head { font-size: 11.5px; }
        .cg-narrow .cg-info .cg-duty { font-size: 10px; }
        .cg-narrow .cg-info, .cg-narrow .cg-ginger { width: 100%; }
        .cg-narrow .cg-ginger { max-width: none; padding: 8px 12px; font-size: 10.5px; }
        .cg-ginger .fd { pointer-events: auto; }
        .cg-narrow .cg-bar { position: static; padding: 6px 12px 10px; }
      `}</style>
      <div className="cg-top">
        <div className="cg-info">
          <div className="cg-head">{fmt(now)} <span style={{ opacity: 0.7, fontWeight: 400 }}>Doha</span>
            {data.people.length >= 2 && (
              <span style={{ fontWeight: 400, opacity: 0.8 }}> · {together ? '❤️ Together' : same ? `❤️ ${same}` : 'Apart'}</span>
            )}
          </div>
          {statuses.map(({ p, text, duty }) => (
            <div key={p.name} style={{ marginTop: 3 }}>
              <div><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: p.color, marginRight: 5 }} /><b>{p.label}</b> {text}</div>
              <div className="cg-duty">{duty}</div>
            </div>
          ))}
          {data.people.length === 0 && <div>Send a roster to Ginger with the caption &quot;roster&quot; to see your flights here.</div>}
        </div>
        <div className="cg-ginger">
          <span className="cg-gname"><img src={gingerSrc} alt="" width={14} height={14} style={{ verticalAlign: -2 }} /> Ginger · Doha HQ</span>
          {data.ginger.map((l, i) => (
            <div key={i}>{l}{i === 0 && <FullDays days={data.fullDays} />}</div>
          ))}
        </div>
      </div>
      <div className="cg-bar">
        <span className="cg-live"><span style={{ color: '#1F7A45' }}>●</span> Live · drag to spin</span>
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

// Her aircraft is blue (her ring stays pink); everyone else's plane uses their colour.
export const planeColor = (look: string, color: string) => (look === 'female' ? '#3F86D6' : color)

// A side-view airliner, drawn under a crew portrait so they "ride" it.
// faceLeft flips it to fly right-to-left; s = half its length in pixels.
export function airliner(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, faceLeft: boolean, color: string) {
  ctx.save()
  ctx.translate(x, y)
  if (faceLeft) ctx.scale(-1, 1)
  ctx.fillStyle = 'rgba(60,62,74,.9)' // far wing
  ctx.beginPath(); ctx.moveTo(-0.05 * s, 0.05 * s); ctx.lineTo(-0.42 * s, 0.45 * s); ctx.lineTo(-0.25 * s, 0.45 * s); ctx.lineTo(0.25 * s, 0.05 * s); ctx.fill()
  ctx.fillStyle = color // tail fin
  ctx.beginPath(); ctx.moveTo(-0.92 * s, -0.1 * s); ctx.lineTo(-1.04 * s, -0.62 * s); ctx.lineTo(-0.82 * s, -0.62 * s); ctx.lineTo(-0.5 * s, -0.1 * s); ctx.fill()
  ctx.fillStyle = '#F8F5F0' // fuselage
  ctx.beginPath()
  ctx.moveTo(-1.0 * s, -0.12 * s); ctx.lineTo(0.72 * s, -0.15 * s)
  ctx.quadraticCurveTo(1.08 * s, -0.12 * s, 1.08 * s, 0.02 * s)
  ctx.quadraticCurveTo(1.02 * s, 0.15 * s, 0.72 * s, 0.15 * s)
  ctx.lineTo(-0.82 * s, 0.13 * s); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgba(20,20,40,.25)'; ctx.lineWidth = 1; ctx.stroke()
  ctx.fillStyle = color // cheatline + windows
  ctx.fillRect(-0.85 * s, 0.05 * s, 1.6 * s, 0.035 * s)
  for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.arc(i * 0.11 * s, -0.03 * s, Math.max(0.8, 0.022 * s), 0, 7); ctx.fill() }
  ctx.fillStyle = '#2E3448' // cockpit window
  ctx.beginPath(); ctx.moveTo(0.86 * s, -0.08 * s); ctx.lineTo(0.98 * s, -0.06 * s); ctx.lineTo(0.95 * s, -0.01 * s); ctx.lineTo(0.85 * s, -0.02 * s); ctx.fill()
  ctx.fillStyle = 'rgba(60,62,74,.95)' // near engine
  ctx.beginPath(); ctx.ellipse(0.05 * s, 0.26 * s, 0.16 * s, 0.07 * s, 0, 0, 7); ctx.fill()
  ctx.restore()
}

