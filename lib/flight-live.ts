import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import type { Rec } from '@/lib/records'
import { liveOf, type LiveLeg } from '@/lib/live-times'

// 🛰️ Live take-off / landing times from FlightAware AeroAPI (no AI, no Anthropic
// credit). Run from the trip alerts (every ~10 min). Each lookup costs US$0.005
// of FlightAware's free US$5 a month, so we only look up a flight while it is
// actually happening, and never more than CAP lookups a month:
//   • from 30 min before departure until it takes off: every ~15 min
//   • in the air: nothing, until 45 min before the expected landing
//   • then every ~10 min until it shows as landed
// Without FLIGHTAWARE_API_KEY this does nothing and the roster times are used.

const HOUR = 3_600_000
const MIN = 60_000
const CAP = 800 // lookups a month = US$4, under the free US$5
const USAGE_ID = -44 // bot_memory row that counts FlightAware lookups per month (-42 alerts, -43 date ideas)
const DOHA: [number, number] = [25.273, 51.608]
const dohaMs = (s: string) => Date.parse(`${s}:00+03:00`)
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const t = (s: unknown) => (typeof s === 'string' && s ? Date.parse(s) || undefined : undefined)

function flightMs(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180
  const d = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return ((2 * 6371 * Math.asin(Math.sqrt(d))) / 830 + 0.66) * HOUR
}

type FaFlight = {
  cancelled?: boolean
  origin?: { code_iata?: string } | null
  destination?: { code_iata?: string } | null
  scheduled_out?: string; scheduled_off?: string
  actual_off?: string; estimated_off?: string
  actual_on?: string; estimated_on?: string
}

async function lookup(key: string, num: string, from: string, to: string, dep: number): Promise<FaFlight | null | 'error'> {
  const url = `https://aeroapi.flightaware.com/aeroapi/flights/QTR${encodeURIComponent(num)}?ident_type=designator&start=${iso(dep - 8 * HOUR)}&end=${iso(dep + 8 * HOUR)}`
  try {
    const r = await fetch(url, { headers: { 'x-apikey': key }, signal: AbortSignal.timeout(8000), cache: 'no-store' })
    if (!r.ok) return 'error'
    const flights = ((await r.json())?.flights ?? []) as FaFlight[]
    const match = flights
      .filter(f => !f.cancelled && f.origin?.code_iata === from && f.destination?.code_iata === to)
      .sort((a, b) => Math.abs((t(a.scheduled_out ?? a.scheduled_off) ?? 0) - dep) - Math.abs((t(b.scheduled_out ?? b.scheduled_off) ?? 0) - dep))
    return match[0] ?? null
  } catch {
    return 'error'
  }
}

// Updates trip rows in place (meta.live) and saves them. Returns how many lookups ran.
export async function refreshLive(rows: Rec[], now = Date.now()): Promise<number> {
  const key = process.env.FLIGHTAWARE_API_KEY?.trim()
  if (!key || !supabaseConfigured) return 0
  const month = new Date(now + 3 * HOUR).toISOString().slice(0, 7)
  const { data: usage } = await supabase.from('bot_memory').select('counters').eq('chat_id', USAGE_ID).maybeSingle()
  const counters = (usage?.counters ?? {}) as Record<string, number>
  let used = counters[month] ?? 0
  const startUsed = used

  for (const r of rows) {
    const m = r.meta
    if (r.category !== 'trip' || !m?.person || !m.iata) continue
    const lat = Number(m.lat), lon = Number(m.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const dur = flightMs(DOHA, [lat, lon])
    const live = liveOf(m)
    let changed = false
    for (const dir of ['out', 'back'] as const) {
      const flight = dir === 'out' ? m.flight_out : m.flight_back
      const time = dir === 'out' ? m.leave_doh : m.return_doh
      if (!flight || !time) continue
      const num = String(flight).replace(/^QR/i, '').trim()
      if (!/^\d{1,4}[A-Z]?$/i.test(num)) continue
      const depS = dir === 'out' ? dohaMs(time) : typeof m.depart_back === 'string' ? dohaMs(m.depart_back) : dohaMs(time) - dur
      const landS = dir === 'out' ? depS + dur : dohaMs(time)
      const L: LiveLeg = { ...(live[dir] ?? {}) }
      if (L.on || (L.miss ?? 0) >= 3) continue // landed, or FlightAware doesn't know this flight
      if (now < depS - 30 * MIN || now > landS + 6 * HOUR) continue // not happening now
      const expect = L.eon ?? (L.off ?? L.eoff ?? depS) + dur
      const nearLanding = now >= expect - 45 * MIN
      if (L.off && !nearLanding) continue // cruising: wait until close to landing
      const gap = nearLanding ? 9 * MIN : 14 * MIN
      if (L.at && now - L.at < gap) continue
      if (used >= CAP) break
      used++
      const f = await lookup(key, num, dir === 'out' ? 'DOH' : String(m.iata), dir === 'out' ? String(m.iata) : 'DOH', depS)
      L.at = now
      if (f === 'error') { /* try again next round */ }
      else if (!f) L.miss = (L.miss ?? 0) + 1
      else Object.assign(L, { off: t(f.actual_off), eoff: t(f.estimated_off), on: t(f.actual_on), eon: t(f.estimated_on), miss: 0 })
      live[dir] = L
      changed = true
    }
    if (changed) {
      r.meta = { ...m, live }
      await supabase.from('records').update({ meta: r.meta }).eq('id', r.id)
    }
  }
  if (used !== startUsed) {
    // Keep only this month and last month.
    const keep = Object.fromEntries(Object.entries({ ...counters, [month]: used }).sort().slice(-2))
    await supabase.from('bot_memory').upsert({ chat_id: USAGE_ID, counters: keep, updated_at: new Date().toISOString() })
  }
  return used - startUsed
}
