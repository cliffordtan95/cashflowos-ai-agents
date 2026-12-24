import type { Rec } from '@/lib/records'

// ✈️ Live flight times saved on a trip (meta.live), filled in by lib/flight-live.ts
// from FlightAware. All times are epoch ms. Anything missing → use the roster.
//   off / on   = actual take-off / landing
//   eoff / eon = FlightAware's latest estimate (delays, early arrivals)
export type LiveLeg = { off?: number; eoff?: number; on?: number; eon?: number; at?: number; miss?: number }
export type Live = { out?: LiveLeg; back?: LiveLeg }

export function liveOf(meta: unknown): Live {
  const l = (meta as { live?: unknown } | null)?.live
  return l && typeof l === 'object' ? (l as Live) : {}
}

// The landing at the layover: live, else as printed on the roster (meta.land_out, Doha time).
// null = not known. Anything shown from the distance instead must say "about".
export function outLand(meta: any): number | null {
  const o = liveOf(meta).out
  return o?.on ?? o?.eon ?? (typeof meta?.land_out === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(meta.land_out) ? Date.parse(meta.land_out + ':00+03:00') : null)
}

const HOUR = 3_600_000
const dohaStr = (ms: number) => new Date(ms + 3 * HOUR).toISOString().slice(0, 16)

// Rows with each trip's Doha arrival moved to the live landing time (actual, else
// FlightAware's estimate), so "home together" maths uses the real landing.
export function withLiveLandings(rows: Rec[]): Rec[] {
  return rows.map(r => {
    if (r.category !== 'trip' || !r.meta?.return_doh) return r
    const b = liveOf(r.meta).back
    const land = b?.on ?? b?.eon
    return land ? { ...r, meta: { ...r.meta, return_doh: dohaStr(land) } } : r
  })
}
