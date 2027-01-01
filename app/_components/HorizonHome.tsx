'use client'
// 🌅 The home screen: a dusk "horizon" sky, a slowly swaying globe showing where
// each of you is RIGHT NOW (live, no timelapse), floating "moons" that open each
// section, small chips with local times and duty countdowns, and an Ask Ginger bar
// (same brain and memory as the Telegram bot). Crew logins get the Trips moon only.
import Snow from './Snow'
import Taipei from './Taipei'
import type { Season } from '@/lib/season'
import Link from 'next/link'
import Icon from './Icons'
import type { NextDuty } from '@/lib/next-duty'
import { useEffect, useRef, useState } from 'react'
import { LAND_DOTS } from '@/lib/land-dots'
import { LEAVE_HOME_BEFORE_MS, HOME_AFTER_LANDING_MS } from '@/lib/commute'
import { type CrewGlobeData, type P2, slerp, whereIs, workText, clock, countdown, dohaDate, male, female, ginger, gingerSrc, toImg, airliner, planeColor, SKY, drawOcean, landColour } from './CrewGlobe'

export type Moon = { href: string; label: string; icon: React.ReactNode; color: string; badge?: number }
export type Pin = { lat: number; lon: number; city: string }

// 📞 Is now a good time to call? Rules of thumb from the roster: flying or on duty
// → no; signing on within 2h → getting ready; landed in the last 2h → resting;
// 02:00–10:00 (their usual night) where they are → probably asleep; otherwise a good time.
const localHour = (t: number, tz: string) => Number(new Date(t).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: tz })) % 24
function callStatus(o: { w: ReturnType<typeof whereIs>; name: string }, data: CrewGlobeData, now: number): { icon: string; text: string; ok: boolean } {
  if (o.w.mode === 'fly') return { icon: '✈️', text: 'flying, on duty', ok: false }
  const mine = data.duties.filter(d => d.person === o.name)
  if (mine.some(d => now >= d.signOn && now < d.end)) return { icon: '🧳', text: 'on duty', ok: false }
  if (mine.some(d => d.signOn > now && d.signOn - now < 2 * HOUR)) return { icon: '🧳', text: 'getting ready for duty', ok: false }
  if (mine.some(d => d.end <= now && now - d.end < 2 * HOUR)) return { icon: '😮‍💨', text: 'just landed, resting', ok: false }
  const h = localHour(now, o.w.mode === 'away' ? o.w.stay.tz : 'Asia/Qatar')
  if (h >= 2 && h < 10) return { icon: '😴', text: 'probably asleep', ok: false }
  return { icon: '📞', text: 'good time to call', ok: true }
}

const DOHA: P2 = [25.273, 51.608]
const D = Math.PI / 180
const HOUR = 3_600_000
const PIN = ['#5B8FD6', '#E07FA6', '#9C8BD0', '#E0B26A']

const LAND: P2[] = LAND_DOTS.split(';').flatMap(row => {
  const [lat, lons] = row.split(':')
  return lons ? lons.split(',').map(lo => [Number(lat), Number(lo)] as P2) : []
})

const longCountdown = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000))
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  return d ? `${d}d ${h}h ${String(mm).padStart(2, '0')}m` : `${h}h ${String(mm).padStart(2, '0')}m`
}

const greet = (t: number) => {
  const h = Number(new Date(t).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Qatar' }))
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

// Ginger's replies use Telegram-style <b>/<i>/<code>. Escape everything, then allow only those.
// "3h 20m", "45m", "2d 4h" until something.
const until = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d >= 1 ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m` }
const safeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/&lt;(\/?)(b|i|code)&gt;/g, '<$1$2>')
    .replace(/\n/g, '<br>')

export default function HorizonHome({
  data, me, next, need, check, moons, crew, scene, words, pins = [], wants = [],
}: { data: CrewGlobeData; me: string; next?: NextDuty | null; need?: { flight: string; city: string } | null; scene?: Season; words?: string; check?: boolean; moons: Moon[]; crew: boolean; pins?: Pin[]; wants?: Pin[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(data.now) // the server's time first, so the first paint matches; live from then on
  const [narrow, setNarrow] = useState(false)
  const [big, setBig] = useState(false) // New Year on a phone: a small globe over the street, a tap makes it big
  const [q, setQ] = useState('')
  const [chat, setChat] = useState<{ q: string; a: string | null }[]>([])
  const [install, setInstall] = useState<null | 'ios' | 'android'>(null)
  const installEvt = useRef<any>(null)
  const pinsRef = useRef(pins)
  pinsRef.current = pins
  const wantsRef = useRef(wants)
  wantsRef.current = wants
  const overlapsRef = useRef(data.overlaps ?? [])
  overlapsRef.current = data.overlaps ?? []
  const drag = useRef({ on: false, x: 0, y: 0, at: 0, dl: 0, dt: 0 })

  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    const el = wrapRef.current
    const ro = el ? new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 640 || matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)').matches)) : null
    if (el && ro) ro.observe(el)
    // 📲 "Install Ginger" hint on phones that aren't running it as an app yet.
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone
    const dismissed = localStorage.getItem('ginger-install-hint') === 'no'
    const phone = /iphone|ipad|android/i.test(navigator.userAgent)
    if (!standalone && !dismissed && phone && /iphone|ipad/i.test(navigator.userAgent)) setInstall('ios')
    const onPrompt = (e: Event) => { e.preventDefault(); installEvt.current = e; if (!standalone && !dismissed) setInstall('android') }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => { clearInterval(t); ro?.disconnect(); window.removeEventListener('beforeinstallprompt', onPrompt) }
  }, [])

  useEffect(() => {
    if (!big) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [big])

  // Where is everyone right now?
  const places = data.people.map((p, i) => {
    const w = whereIs(data, p.name, now)
    const ll: P2 = w.mode === 'fly' ? slerp(w.leg.from, w.leg.to, w.f) : w.mode === 'away' ? w.stay.at : DOHA
    return { p, w, ll, color: PIN[i % PIN.length] }
  })
  const placesRef = useRef(places)
  placesRef.current = places

  // The globe: drawn every frame, gently swaying around whoever is away.
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const x = c.getContext('2d')!
    const avatars = { male: toImg(male), female: toImg(female), ginger: toImg(ginger) }
    let raf = 0
    const view = { lon: DOHA[1] + 25, lat: 22 }
    const frame = (ts: number) => {
      const W = c.clientWidth
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(W * dpr) }
      x.setTransform(dpr, 0, 0, dpr, 0, 0)
      const C = W / 2, R = W * 0.42, mini = W < 140 // too small for hearts and the husky
      const pl = placesRef.current

      // Aim between Doha and everyone away, with a slow sway; dragging takes over for a few seconds.
      const pts = [DOHA, ...pl.map(p => p.ll)]
      const tLon = pts.reduce((s, p) => s + p[1], 0) / pts.length
      const tLat = Math.max(-10, Math.min(40, pts.reduce((s, p) => s + p[0], 0) / pts.length))
      const d = drag.current
      if (!d.on && performance.now() - d.at > 4000) {
        const goal = tLon + 14 * Math.sin(ts / 9000)
        view.lon += (((goal - view.lon + 540) % 360) - 180) * 0.02
        view.lat += (tLat - view.lat) * 0.02
      }
      if (d.on || d.dl || d.dt) { view.lon -= d.dl; view.lat = Math.max(-60, Math.min(60, view.lat + d.dt)); d.dl = 0; d.dt = 0 }

      const P = ([la, lo]: P2) => {
        const l = (lo - view.lon) * D, p = la * D, p0 = view.lat * D
        return {
          x: C + R * Math.cos(p) * Math.sin(l),
          y: C - R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)),
          z: Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l),
        }
      }

      x.clearRect(0, 0, W, W)
      drawOcean(x, C, C, R)

      // Land dots, brighter toward the middle of the globe.
      const dot = mini ? 0.7 : Math.max(1.2, R / 120)
      for (const ll of LAND) {
        const p = P(ll)
        if (p.z <= 0) continue
        x.fillStyle = landColour(p.z)
        x.beginPath(); x.arc(p.x, p.y, dot, 0, 7); x.fill()
      }

      // A warm dotted line from Doha to everyone who's away.
      x.strokeStyle = 'rgba(255,196,140,.95)'
      x.lineWidth = Math.max(1.5, R / 130)
      x.setLineDash([R / 50, R / 50])
      for (const pl1 of pl) {
        if (pl1.w.mode === 'home') continue
        // Flying: the whole route of this flight; on a layover: Doha → there.
        const [a, b] = pl1.w.mode === 'fly' ? [pl1.w.leg.from, pl1.w.leg.to] : [DOHA, pl1.ll]
        x.beginPath()
        let on = false
        for (let i = 0; i <= 48; i++) {
          const p = P(slerp(a, b, i / 48))
          if (p.z > 0) { if (on) x.lineTo(p.x, p.y); else x.moveTo(p.x, p.y); on = true } else on = false
        }
        x.stroke()
      }
      x.setLineDash([])

      // ❤️ Places you've been together (from the Us page's travel map).
      x.textAlign = 'center'
      for (const m of mini ? [] : pinsRef.current) {
        const p = P([m.lat, m.lon])
        if (p.z <= 0.05) continue
        const s = Math.max(10, R * 0.055)
        x.globalAlpha = 0.55 + 0.45 * p.z
        x.font = `${s}px system-ui`
        x.fillText('❤️', p.x, p.y + s * 0.35)
        x.globalAlpha = 1
      }

      // 🤍 Bucket-list places (not been yet) and 💞 a layover you'll share.
      for (const m of mini ? [] : wantsRef.current) {
        const p = P([m.lat, m.lon])
        if (p.z <= 0.05) continue
        const s = Math.max(9, R * 0.048)
        x.globalAlpha = 0.45 + 0.45 * p.z
        x.font = `${s}px system-ui`
        x.fillText('🤍', p.x, p.y + s * 0.35)
        x.globalAlpha = 1
      }
      for (const o of mini ? [] : overlapsRef.current) {
        if (o.end < Date.now()) continue
        const p = P(o.at)
        if (p.z <= 0.05) continue
        const s = Math.max(12, R * 0.07) * (1 + 0.12 * Math.sin(ts / 250))
        x.font = `${s}px system-ui`
        x.fillText('💞', p.x, p.y + s * 0.35)
      }

      // Ginger glowing at Doha HQ.
      const dh = P(DOHA)
      if (dh.z > 0 && !mini) {
        x.fillStyle = 'rgba(243,176,122,.35)'
        x.beginPath(); x.arc(dh.x, dh.y, R * 0.07 + R * 0.015 * Math.sin(ts / 500), 0, 7); x.fill()
        // Ginger the husky sits just above-left of Doha, on a soft light disc.
        const gs = R * 0.24, gx = dh.x - R * 0.2, gy = dh.y - R * 0.17
        x.fillStyle = 'rgba(235,242,250,.9)'
        x.beginPath(); x.arc(gx, gy, gs * 0.55, 0, 7); x.fill()
        if (avatars.ginger.complete) x.drawImage(avatars.ginger, gx - gs / 2, gy - gs / 2, gs, gs)
      }

      // One pin per person; people both at home sit side by side.
      const homeCount = pl.filter(p => p.w.mode === 'home').length
      let homeIdx = 0
      for (const pl1 of pl) {
        let p = P(pl1.ll)
        if (p.z <= 0) continue
        if (pl1.w.mode === 'home' && homeCount > 1) p = { ...p, x: p.x + (homeIdx++ - (homeCount - 1) / 2) * (mini ? 17 : R * 0.22) }
        // Round portrait in uniform (his dark grey, hers burgundy), ringed in their colour.
        const r = mini ? 10 : Math.max(16, R * 0.095)
        if (pl1.w.mode === 'fly') {
          // Flying: they sit on top of their aircraft, which points the way it's going.
          const lg = pl1.w.leg
          const ahead = P(slerp(lg.from, lg.to, Math.min(1, pl1.w.f + 0.01)))
          const bob = Math.sin(ts / 300) * r * 0.06
          p = { ...p, y: p.y - r * 0.55 + bob }
          airliner(x, p.x, p.y + r * 0.95, r * 1.7, ahead.x < P(pl1.ll).x, planeColor(pl1.p.look, pl1.color))
        }
        x.fillStyle = pl1.color
        x.beginPath(); x.arc(p.x, p.y, r + (mini ? 1.5 : 3), 0, 7); x.fill()
        x.save()
        x.beginPath(); x.arc(p.x, p.y, r, 0, 7); x.clip()
        x.fillStyle = '#F4E6D6'
        x.fillRect(p.x - r, p.y - r, 2 * r, 2 * r)
        const img = pl1.p.look === 'female' ? avatars.female : avatars.male
        if (img.complete) x.drawImage(img, p.x - 1.05 * r, p.y - 0.95 * r, 2.1 * r, 2.76 * r)
        x.restore()
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    const down = (e: PointerEvent) => { drag.current = { ...drag.current, on: true, x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      const d = drag.current
      if (!d.on) return
      d.dl += (e.clientX - d.x) * 0.35; d.dt += (e.clientY - d.y) * 0.35
      d.x = e.clientX; d.y = e.clientY; d.at = performance.now()
    }
    const up = () => { drag.current.on = false; drag.current.at = performance.now() }
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    return () => {
      cancelAnimationFrame(raf)
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up)
    }
  }, [])

  // The small print: where each person is, their local time, and their next duty.
  const chips = places.map(({ p, w, color }) => {
    const first = p.name
    // Door to door: out at the pick-up time (3h before departure until one is keyed in), home 1h30 after landing.
    const outHome = (l: { start: number; leaveHome?: number }) => l.leaveHome ?? l.start - LEAVE_HOME_BEFORE_MS
    const outbound = data.legs.find(l => l.person === p.name && l.fromCode === 'DOH' && l.start > now && outHome(l) - now < 18 * HOUR)
    const inbound = data.legs.find(l => l.person === p.name && l.toCode === 'DOH' && now >= l.start && now < l.end + HOME_AFTER_LANDING_MS)
    const where =
      w.mode === 'fly' ? `✈️ ${w.leg.flight ?? ''} → ${w.leg.toCode} · lands in ${countdown(w.leg.end - now)}${w.leg.toCode === 'DOH' ? ` · 🏠 home by ${clock(w.leg.end + HOME_AFTER_LANDING_MS, 'Asia/Qatar').split(' ')[1]}` : ''}`
        : w.mode === 'away' ? `${w.stay.city} ${clock(now, w.stay.tz).split(' ')[1]}`
          : inbound ? `🚗 on the way home · home by ${clock(inbound.end + HOME_AFTER_LANDING_MS, 'Asia/Qatar').split(' ')[1]}`
            : outbound && now >= outHome(outbound) ? `🚗 heading to the airport · ${outbound.flight ?? ''} departs ${clock(outbound.start, 'Asia/Qatar').split(' ')[1]}`
              : outbound?.pickup ? `Doha ${clock(now, 'Asia/Qatar').split(' ')[1]} · ${outbound.wake && outbound.wake > now ? `⏰ wake ${clock(outbound.wake, 'Asia/Qatar').split(' ')[1]} · ` : ''}🚐 pick-up ${clock(outbound.pickup, 'Asia/Qatar').split(' ')[1]}`
              : outbound ? `Doha ${clock(now, 'Asia/Qatar').split(' ')[1]} · 🚪 leaves home ~${clock(outHome(outbound), 'Asia/Qatar').split(' ')[1]}`
                : `Doha ${clock(now, 'Asia/Qatar').split(' ')[1]}`
    const mine = data.duties.filter(d => d.person === p.name)
    const current = mine.find(d => now >= d.signOn && now < d.end)
    const next = mine.find(d => d.signOn > now)
    const sb = data.standby.find(s => s.person === p.name && s.date === dohaDate(now))
    // A standby that comes before the next flight is the next duty.
    const sbNext = data.standby.filter(s => s.person === p.name && s.date > dohaDate(now) && (!next || s.date < dohaDate(next.signOn))).sort((a, b) => a.date.localeCompare(b.date))[0]
    const sbDay = sbNext && new Date(`${sbNext.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    const duty = current ? 'on duty now' : sb ? `standby today (${sb.code}${sb.pickup ? `, pick-up ${clock(sb.pickup, 'Asia/Qatar')}` : ''}${sb.start ? `, report ${sb.start}` : ''})` : sbNext ? `standby ${sbDay}${sbNext.pickup ? `, pick-up ${clock(sbNext.pickup, 'Asia/Qatar')}` : ''}${sbNext.start ? `, report ${sbNext.start}` : ''}` : next && next.where !== 'Doha' ? `${next.wake && next.wake > now ? `wake-up call ${next.estimated ? 'about ' : ''}${clock(next.wake, next.tz)}, ` : ''}pick-up ${next.estimated ? 'about ' : ''}${next.wake && next.wake > now ? clock(next.signOn, next.tz).split(' ')[1] : clock(next.signOn, next.tz)} ${next.where} time, in ${countdown(next.signOn - now)}` : next ? `reports ${next.estimated ? 'about ' : ''}${clock(next.signOn, next.tz)}, in ${countdown(next.signOn - now)}` : 'no duties saved'
    return { key: p.name, color, first, where, duty }
  })
  const tg = data.together.find(w => w.end > now)
  // The big "next time you're both home" countdown under the greeting.
  const together = tg
    ? tg.start <= now
      ? { lead: '❤️ Both home now', big: longCountdown(tg.end - now), tail: 'left together' }
      : { lead: '❤️ Both home in', big: longCountdown(tg.start - now), tail: `${clock(tg.start, 'Asia/Qatar')} · ${Math.round(((tg.end - tg.start) / HOUR) * 2) / 2}h together` }
    : null

  // 📞 The other person's local time and whether it's a good moment to call. Not when you are both at home.
  const bothHome = places.length > 1 && places.every(p => p.w.mode === 'home' && !p.w.work)
  const calls = (bothHome ? [] : places)
    .filter(p => p.p.name !== me && places.length > 1)
    .map(o => {
      const st = callStatus({ w: o.w, name: o.p.name }, data, now)
      const where = o.w.mode === 'away' ? `${o.w.stay.city} ${clock(now, o.w.stay.tz).split(' ')[1]}` : o.w.mode === 'fly' ? `lands ${o.w.leg.toCode} in ${countdown(o.w.leg.end - now)}` : `Doha ${clock(now, 'Asia/Qatar').split(' ')[1]}`
      return { key: o.p.name, color: o.color, line: `${o.p.name} · ${where}`, ...st }
    })
  // 🛬🛬 The next layover you'll share, if the rosters show one.
  const shared = (data.overlaps ?? []).find(o => o.end > now)

  const away = places.filter(p => p.w.mode !== 'home')
  const others = places.filter(p => p.p.name !== me)
  const meNow = places.find(p => p.p.name === me)
  const sub = [
    meNow ? (meNow.w.mode === 'home' ? (meNow.w.work ? `You're ${workText(meNow.w)}` : "You're home in Doha") : meNow.w.mode === 'fly' ? "You're flying" : `You're in ${meNow.w.mode === 'away' ? meNow.w.stay.city : ''}`) : null,
    ...others.map(o => `${o.p.name} ${o.w.mode === 'home' ? (o.w.work ? `is ${workText(o.w)}` : 'is home in Doha') : o.w.mode === 'fly' ? 'is flying' : `is in ${o.w.mode === 'away' ? o.w.stay.city : ''}`}`),
  ].filter(Boolean).join(' · ')

  const thinking = chat.length > 0 && chat[chat.length - 1].a === null
  const threadRef = useRef<HTMLDivElement>(null)
  useEffect(() => { threadRef.current?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [chat])

  async function ask(e: React.FormEvent) {
    e.preventDefault()
    const text = q.trim()
    if (!text || thinking) return
    const done = (a: string) => setChat(c => c.map((t, i) => (i === c.length - 1 ? { ...t, a } : t)))
    setChat(c => [...c.slice(-5), { q: text, a: null }])
    setQ('')
    try {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
      const j = await r.json().catch(() => ({}))
      done(String(j.answer || 'Sorry, something went wrong. Try again.'))
    } catch {
      done('I could not reach the server. Check your connection and try again.')
    }
  }

  const small = narrow && scene === 'cny'
  return (
    <div ref={wrapRef} className={`hz${narrow ? ' hz-narrow' : ''}`}>
      <style>{CSS}</style>
      <div className="hz-glow" />
      <div className="hz-stars" />
      {scene === 'xmas' && <Snow />}
      {scene === 'cny' && <Taipei />}
      <Link href="/brief" className="hz-brief"><Icon name="sun" size={18} />Today&apos;s brief</Link>
      <div className="hz-top">
        <Link href="/notifications" className="hz-brief hz-bell" aria-label="Notifications"><Icon name="bell" size={20} /></Link>
        <span>Doha {clock(now, 'Asia/Qatar').split(' ')[1]}</span>
        {!narrow && bothHome ? <span>❤️ Both home</span> : null}
      </div>
      <div className="hz-hello">
        <h1>{greet(now)}{me ? `, ${me}` : ''}</h1>
        {sub && <p>{sub}</p>}
        {scene === 'cny' && <div className="hz-lane" />}
        {need && (
          <Link href="/trips#ask" className="hz-next">
            ❓ <b>What time does {need.flight} leave {need.city}?</b>
            <span>Tap to add it. Ginger won&apos;t guess.</span>
          </Link>
        )}
        {!need && check && (
          <Link href="/trips#check" className="hz-next">
            📋 <b>Check your roster</b>
            <span>Tap to compare the saved times.</span>
          </Link>
        )}
        {next && next.at > now && (
          <Link href="/trips" className="hz-next">
            ⏭️ <b>{next.label} {next.about ? 'about ' : ''}{new Date(next.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: next.tz })}</b>
            <span>{next.place === 'Doha' ? 'Doha time' : `${next.place} time`} · in {until(next.at - now)}</span>
          </Link>
        )}
        {words && (
          <Link href="/farm#malay" className="hz-next">
            🎁 <b>5 Malay words today</b>
            <span lang="ms">{words}</span>
          </Link>
        )}
        {together && (
          <Link href="/us" className="hz-count">
            <span>{together.lead}</span> <b>{together.big}</b> <span>{together.tail}</span>
          </Link>
        )}
        {calls.map(c => (
          <div key={c.key} className={`hz-call${c.ok ? ' ok' : ''}`}>
            <i style={{ background: c.color }} />{c.icon} <b>{c.line}</b> · {c.text}
          </div>
        ))}
        {shared && (
          <Link href="/us" className="hz-call hz-shared">
            💞 <b>Both in {shared.city}</b> · {new Date(shared.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: shared.tz })} · {Math.round((shared.end - shared.start) / HOUR)}h together
          </Link>
        )}
      </div>
      {install && (
        <div className="hz-install">
          {install === 'ios'
            ? <>📲 Install Ginger: tap <b>Share</b> <span aria-hidden="true">⬆️</span> then <b>Add to Home Screen</b></>
            : <button className="hz-install-go" onClick={async () => { await installEvt.current?.prompt?.(); setInstall(null) }}>📲 Install Ginger on this phone</button>}
          <button className="hz-x" aria-label="Hide" onClick={() => { localStorage.setItem('ginger-install-hint', 'no'); setInstall(null) }}>×</button>
        </div>
      )}
      <div className="hz-shadow" />
      {small && big && <div className="hz-dim" onClick={() => setBig(false)} />}
      <canvas ref={canvasRef} className={`hz-globe${small ? (big ? ' hz-big' : ' hz-mini') : ''}`} aria-label="Globe showing where each of you is right now" role="img" />
      {small && !big && <button type="button" className="hz-open" aria-label="Open the globe" onClick={() => setBig(true)} />}
      {small && big && <><p className="hz-where">{sub}</p><button type="button" className="hz-shut" autoFocus onClick={() => setBig(false)}>Close</button></>}

      <nav className={`hz-moons hz-n${moons.length}`}>
        {moons.map((m, i) => (
          <Link key={m.href} href={m.href} className={`hz-moon hz-m${i}`} style={{ animationDelay: `${-i * 1.7}s` }}>
            <span className="hz-ball" style={{ ['--c' as string]: m.color }}>
              {m.icon}
              {m.badge ? <span className="hz-badge">{m.badge}</span> : null}
            </span>
            <span className="hz-label">{m.label}</span>
          </Link>
        ))}
      </nav>

      <div className="hz-chips">
        {chips.map(ch => (
          <span key={ch.key} className="hz-chip">
            <i style={{ background: ch.color }} /><b>{ch.first}</b> · {ch.where} · {ch.duty}
          </span>
        ))}
        {data.people.length === 0 && <span className="hz-chip">Send your roster to Ginger on Telegram with the caption &quot;roster&quot;</span>}
      </div>

      {chat.length > 0 && (
        <div className="hz-answer" role="log" ref={threadRef}>
          <button className="hz-x" onClick={() => setChat([])} aria-label="Close">×</button>
          {chat.map((t, i) => (
            <div key={i} className="hz-turn">
              <div className="hz-q">{t.q}</div>
              {t.a === null
                ? <div className="hz-a"><img src={gingerSrc} alt="" width={16} height={16} style={{ verticalAlign: -3 }} /> Ginger is thinking…</div>
                : <div className="hz-a" dangerouslySetInnerHTML={{ __html: safeHtml(t.a) }} />}
            </div>
          ))}
        </div>
      )}
      <form className="hz-ask" onSubmit={ask}>
        <span className="hz-cat"><img src={gingerSrc} alt="Ginger" width={26} height={26} /></span>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={crew ? 'Ask Ginger: roster, weather, who owes who…' : 'Ask Ginger…'}
          aria-label="Ask Ginger"
          maxLength={1000}
        />
        <button type="submit" aria-label="Send" disabled={!q.trim() || thinking}>↑</button>
      </form>
    </div>
  )
}

const CSS = `
.hz { position: relative; overflow: hidden; border-radius: 24px; min-height: 640px; height: calc(100dvh - 60px);
  background: ${SKY};
  color: #F4EAE0; font-family: -apple-system, system-ui, sans-serif; }
.hz-glow { position: absolute; left: -10%; right: -10%; bottom: 0; height: 34%; pointer-events: none;
  background: radial-gradient(ellipse at 50% 100%, rgba(240,186,120,.6), rgba(220,140,95,.2) 45%, transparent 70%); }
.hz-stars { position: absolute; inset: 0 0 55% 0; pointer-events: none;
  background-image: radial-gradient(1px 1px at 12% 20%,#fff9,transparent),radial-gradient(1px 1px at 30% 8%,#fff8,transparent),
  radial-gradient(1.5px 1.5px at 72% 14%,#fffa,transparent),radial-gradient(1px 1px at 88% 30%,#fff7,transparent),
  radial-gradient(1px 1px at 55% 24%,#fff6,transparent),radial-gradient(1px 1px at 8% 42%,#fff5,transparent),radial-gradient(1px 1px at 93% 6%,#fff8,transparent); }
.hz-brief { position: absolute; top: 12px; left: 16px; z-index: 2; padding: 5px 12px; border-radius: 999px; font-size: 13px; text-decoration: none;
  background: rgba(244,230,214,.14); border: 1px solid rgba(255,220,190,.28); color: #FBE9DA; backdrop-filter: blur(4px); }
.hz-brief { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 44px; }
.hz-bell { position: static; padding: 0; width: 44px; }
.hz-brief:hover { background: rgba(244,230,214,.24); }
.hz-top { position: absolute; top: 12px; right: 16px; z-index: 2; display: flex; align-items: center; gap: 10px; font-size: 13px; color: #D8CFC8; }
.hz-hello { position: absolute; top: 62px; left: 0; right: 0; text-align: center; padding: 0 16px; }
.hz-hello h1 { font-weight: 650; letter-spacing: -.02em; font-size: clamp(24px, 3.2vw, 36px); color: #FBF3EA; margin: 0; }
.hz-hello p { margin: 6px 0 0; font-size: 13px; color: #C9C3CF; }
.hz-globe { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); width: min(48%, 62vh); aspect-ratio: 1; touch-action: none; cursor: grab; }
.hz-shadow { position: absolute; left: 50%; top: calc(50% + min(24%, 31vh)); width: min(24%, 30vh); height: 14px; transform: translateX(-50%);
  background: radial-gradient(ellipse, rgba(60,30,20,.35), transparent 70%); }
.hz-moons { position: absolute; inset: 0; pointer-events: none; }
.hz-moon { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 6px; text-decoration: none;
  pointer-events: auto; animation: hz-bob 6s ease-in-out infinite; }
.hz-m0 { left: 13%; top: 27%; } .hz-m1 { left: 10%; top: 57%; } .hz-m2 { right: 13%; top: 26%; } .hz-m3 { right: 10%; top: 56%; }
.hz-n1 .hz-m0 { left: 14%; top: 40%; }
.hz-n2 .hz-m0 { left: 13%; top: 36%; } .hz-n2 .hz-m1 { right: 13%; left: auto; top: 36%; }
.hz-n3 .hz-m0 { left: 13%; top: 30%; } .hz-n3 .hz-m1 { right: 13%; left: auto; top: 30%; } .hz-n3 .hz-m2 { left: 12%; top: 60%; }
.hz-n5 .hz-m0 { left: 13%; top: 24%; } .hz-n5 .hz-m1 { left: 8%; top: 47%; } .hz-n5 .hz-m2 { left: 14%; top: 68%; }
.hz-n5 .hz-m3 { right: 13%; top: 26%; } .hz-n5 .hz-m4 { right: 8%; top: 52%; }
.hz-count { display: inline-flex; align-items: baseline; gap: 6px; margin-top: 10px; padding: 6px 14px; border-radius: 999px; text-decoration: none;
  background: rgba(244,230,214,.14); border: 1px solid rgba(255,220,190,.25); color: #FBE9DA; font-size: 13px; backdrop-filter: blur(4px); }
.hz-call { display: table; margin: 8px auto 0; padding: 5px 12px; border-radius: 999px; font-size: 12px; text-decoration: none;
  background: rgba(12,23,44,.35); border: 1px solid rgba(255,220,190,.18); color: #E9DFD6; }
.hz-call.ok { background: rgba(120,190,140,.22); border-color: rgba(150,220,170,.35); color: #F1FBF3; }
.hz-call i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
.hz-call b { font-weight: 600; }
.hz-shared { background: rgba(255,214,107,.2); border-color: rgba(255,214,107,.4); color: #FFF6DE; }
.hz-count b { font-weight: 650; letter-spacing: -.02em; font-size: 20px; color: #fff; font-variant-numeric: tabular-nums; }
.hz-install { position: absolute; bottom: 16px; left: 16px; width: max-content; max-width: calc(50% - 140px); z-index: 3; display: flex; align-items: center; gap: 8px; justify-content: center;
  background: rgba(250,242,232,.96); color: #3E3431; border-radius: 14px; padding: 8px 34px 8px 12px; font-size: 13px; box-shadow: 0 6px 18px rgba(0,0,0,.25); }
.hz-install .hz-x { top: 3px; }
.hz-install { padding-right: 34px !important; }
.hz-next { display: flex; width: max-content; max-width: calc(100% - 16px); flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 2px 8px; margin: 10px auto 0; padding: 6px 14px; border-radius: 999px; text-decoration: none; background: rgba(244,230,214,.14); color: #FBF3EA; font-size: 13px; }
.hz-next b { font-weight: 600; font-variant-numeric: tabular-nums; }
.hz-next span { color: #C9C3CF; font-size: 12px; }
.hz-install-go { border: 0; background: #C9703F; color: #fff; border-radius: 999px; padding: 6px 14px; font-size: 13px; cursor: pointer; }
.hz-turn + .hz-turn { margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(62,52,49,.1); }
.hz-ball { position: relative; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 28px;
  background: radial-gradient(circle at 35% 30%, #FFF4E6 0%, var(--c) 75%); box-shadow: 0 10px 24px rgba(10,10,30,.3), 0 0 0 1px rgba(255,255,255,.15);
  transition: transform .2s; }
.hz-moon:hover .hz-ball { transform: scale(1.08); }
.hz-label { font-size: 12px; color: #FBF3EA; background: rgba(12,23,44,.4); padding: 2px 10px; border-radius: 999px; }
.hz-badge { position: absolute; top: -3px; right: -3px; background: #C9603F; color: #fff; font-size: 11px; font-weight: 600; border-radius: 999px; padding: 1px 6px; }
@keyframes hz-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
@media (prefers-reduced-motion: reduce) { .hz-moon { animation: none } }
.hz-chips { position: absolute; left: 16px; right: 16px; bottom: 84px; display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
.hz-chip { background: rgba(244,230,214,.82); color: #3E3431; border-radius: 999px; padding: 6px 12px; font-size: 12px; white-space: nowrap; }
.hz-chip i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 0; }
.hz-chip b { font-weight: 600; }
.hz-ask { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); width: min(460px, calc(100% - 32px)); display: flex; align-items: center; gap: 10px;
  background: rgba(244,232,218,.94); border-radius: 999px; padding: 4px 4px 4px 12px; box-shadow: 0 6px 18px rgba(80,40,20,.25); }
.hz-cat { width: 30px; height: 30px; flex: none; border-radius: 50%; background: #DCE6F2; display: grid; place-items: center; font-size: 16px; }
.hz-ask input { flex: 1; min-width: 0; border: 0; background: transparent; font-size: 15px; color: #3E3431; outline: none; }
.hz-ask button { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: #A9532A; color: #fff; font-size: 15px; cursor: pointer; }
.hz-ask button:disabled { background: rgba(62,52,49,.12); color: #5E504B; cursor: default; }
.hz-answer { position: absolute; left: 50%; bottom: 76px; transform: translateX(-50%); width: min(520px, calc(100% - 32px)); max-height: 46%; overflow: auto;
  background: rgba(250,242,232,.97); color: #3E3431; border-radius: 16px; padding: 12px 34px 12px 14px; font-size: 13px; line-height: 1.5;
  box-shadow: 0 10px 30px rgba(20,10,10,.35); z-index: 2; }
.hz-q { font-size: 12px; color: #8A7D77; margin-bottom: 6px; }
.hz-x { position: absolute; top: 6px; right: 8px; border: 0; background: none; font-size: 20px; color: #8A7D77; cursor: pointer; }
/* Phones: one column that flows top to bottom (greeting, countdown, globe,
   moons, chips), so a longer greeting can never slide under the globe. */
.hz-narrow { height: auto; min-height: calc(100dvh - 120px); display: flex; flex-direction: column; align-items: center; padding: 72px 0 92px; }
.hz-narrow .hz-hello { position: relative; top: auto; order: 1; width: 100%; }
.hz-narrow .hz-hello h1 { font-size: 22px; }
.hz-narrow .hz-next, .hz-narrow .hz-count { max-width: 100%; border-radius: 20px; }
.hz-narrow .hz-count { flex-wrap: wrap; justify-content: center; gap: 0 6px; }
.hz-narrow .hz-count b { font-size: 17px; }
.hz-narrow .hz-call { font-size: 12px; padding: 7px 14px; }
.hz-narrow a.hz-call { min-height: 44px; display: flex; width: max-content; max-width: 100%; align-items: center; flex-wrap: wrap; gap: 0 4px; }
.hz-narrow .hz-globe { position: relative; left: auto; top: auto; transform: none; width: min(86%, 30dvh); order: 2; margin-top: 10px; }
.hz-narrow .hz-shadow { position: relative; left: auto; top: auto; transform: none; width: 46%; order: 3; margin-top: -4px; }
.hz-narrow .hz-moons { position: relative; inset: auto; order: 4; display: flex; justify-content: center; gap: 10px; padding: 0 8px; margin-top: 12px; }
.hz-narrow .hz-moon { position: static; gap: 4px; }
.hz-narrow .hz-ball { width: 48px; height: 48px; font-size: 20px; }
.hz-narrow .hz-label { font-size: 12px; padding: 1px 8px; }
.hz-narrow .hz-chips { position: relative; left: auto; right: auto; bottom: auto; order: 5; margin: 16px 16px 0; flex-direction: column; align-items: center; gap: 5px; }
.hz-narrow .hz-install { position: relative; bottom: auto; left: auto; transform: none; order: 6; margin: 16px 12px 0; }
.hz-narrow .hz-chip { font-size: 12px; padding: 5px 10px; white-space: normal; text-align: center; }
/* Phone on its side: words on the left, the globe on the right. */
@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse) {
  .hz-narrow { display: grid; grid-template-columns: 1fr minmax(0, 300px); align-content: center; column-gap: 16px; min-height: calc(100dvh - 40px); padding: 64px 20px 76px; }
  .hz-narrow :is(.hz-hello, .hz-moons, .hz-chips) { grid-column: 1; margin-left: 0; margin-right: 0; padding-left: 0; padding-right: 0; }
  .hz-narrow .hz-globe { grid-column: 2; grid-row: 1 / span 4; width: 100%; align-self: center; margin: 0; }
  .hz-narrow .hz-shadow { display: none; }
}
/* New Year on a phone: the small globe, and the same globe opened in the middle of the screen. */
.hz-narrow .hz-globe.hz-mini, .hz-open { position: absolute; top: 130px; right: 12px; left: auto; width: 90px; height: 90px; margin: 0; z-index: 2; }
.hz-narrow .hz-globe.hz-mini { pointer-events: none; filter: drop-shadow(0 4px 12px rgba(0,0,0,.55)); }
.hz-open { z-index: 3; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; -webkit-tap-highlight-color: transparent; } .hz-open:active { background: rgba(255,255,255,.14); }
.hz-narrow:has(.hz-mini, .hz-big) .hz-shadow { display: none; }
.hz-dim { position: fixed; inset: 0; z-index: 80; background: rgba(8,11,26,.86); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); touch-action: none; animation: hz-in .25s ease-out; }
.hz-narrow .hz-globe.hz-big { position: fixed; z-index: 81; left: 50%; top: 46%; width: min(94vw, 62dvh); margin: 0; transform: translate(-50%, -50%); animation: hz-grow .35s cubic-bezier(.2,.8,.3,1); }
.hz-where, .hz-shut { position: fixed; z-index: 81; left: 50%; transform: translateX(-50%); animation: hz-in .35s ease-out; }
.hz-where { top: calc(46% + min(47vw, 31dvh) + 4px); width: 88vw; margin: 0; text-align: center; font-size: 15px; color: #F4EAE0; }
.hz-shut { bottom: calc(28px + env(safe-area-inset-bottom)); min-height: 48px; padding: 0 30px; border: 0; border-radius: 999px; background: #F4EAE0; color: #4A1216; font-size: 17px; font-weight: 600; cursor: pointer; }
@keyframes hz-in { from { opacity: 0; } } @keyframes hz-grow { from { opacity: .3; transform: translate(-50%, -50%) scale(.25); } }
@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse) { .hz-narrow .hz-globe.hz-mini, .hz-open { top: 66px; } .hz-narrow .hz-globe.hz-big { left: 38%; top: 50%; width: 88dvh; } .hz-where { left: 78%; top: 40%; width: 34vw; } .hz-shut { left: 78%; bottom: 26%; } }
@media (prefers-reduced-motion: reduce) { .hz-dim, .hz-globe.hz-big, .hz-where, .hz-shut { animation: none !important; } }
`
