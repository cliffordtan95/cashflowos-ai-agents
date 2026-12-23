// 🧾 Duty times for a flight out of Doha — one set of rules for the whole app
// (Trips page, home chips, globe, together windows, Telegram alerts, Ginger).
//
//  · REPORT (sign-on): the RPT time printed on the roster. If the roster doesn't
//    show one: 110 min before departure on a wide-body, 120 min on a narrow-body.
//    Standby days: the report time IS the standby start time.
//  · PICK-UP: not on the roster — keyed in by the crew member (app or Ginger).
//  · WAKE-UP: 2h before pick-up for the wife, 1h before pick-up for the owner.
//  · LEAVE HOME: the pick-up time; until one is keyed in, estimated at 1h before
//    the report time.
// Pure functions, no server imports, so the browser can use them too.

const MIN = 60_000
const HOUR = 60 * MIN

export const WIDE_REPORT_MIN = 110
export const NARROW_REPORT_MIN = 120
export const LEAVE_HOME_EST_MS = 3 * HOUR // old rule, kept only for old imports
export const PICKUP_EST_BEFORE_REPORT_MS = HOUR // estimate until a pick-up time is keyed in
export const HOME_AFTER_LANDING_MS = 1.5 * HOUR

export const dohaMs = (s: string) => Date.parse(`${s}:00+03:00`)
export const isDohaDateTime = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)

export type Body = 'wide' | 'narrow'
type Meta = Record<string, any>

// Aircraft type as printed on rosters (77W, 359, 388, 320, 738, 7M8…) → body.
export function bodyOf(aircraft: unknown): Body | null {
  const a = String(aircraft ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(BOEING|AIRBUS)/, '')
  if (!a) return null
  if (/^(B?73|7M|38M|B?757|75|A?31|A?32|32[0-9NQ]|21N|20N|E\d|CR)/.test(a)) return 'narrow'
  if (/^(B?7[4-8]|A?3[3-8]|77|78|35|38|33|34)/.test(a)) return 'wide'
  return null
}

export type Report = { ms: number; source: 'roster' | Body; guessed: boolean; body: Body | null }

// Sign-on in Doha for a trip's outbound flight. null when it doesn't leave Doha.
export function reportOf(meta: Meta, status?: string | null): Report | null {
  if (!isDohaDateTime(meta?.leave_doh)) return null
  const dep = dohaMs(meta.leave_doh)
  const chosen: Body | null = meta?.body === 'wide' || meta?.body === 'narrow' ? meta.body : bodyOf(meta?.aircraft)
  if (isDohaDateTime(meta?.report_doh)) return { ms: dohaMs(meta.report_doh), source: 'roster', guessed: false, body: chosen }
  // No aircraft known: long layovers are usually wide-bodies, turnarounds narrow.
  const body: Body = chosen ?? (status === 'turnaround' ? 'narrow' : 'wide')
  return { ms: dep - (body === 'wide' ? WIDE_REPORT_MIN : NARROW_REPORT_MIN) * MIN, source: body, guessed: !chosen, body }
}

export const wakeLeadMs = (meta: Meta) => (String(meta?.role ?? '').toLowerCase() === 'wife' ? 2 * HOUR : HOUR)

export const pickupOf = (meta: Meta): number | null => (isDohaDateTime(meta?.pickup) ? dohaMs(meta.pickup) : null)

export function wakeOf(meta: Meta): number | null {
  const p = pickupOf(meta)
  return p === null ? null : p - wakeLeadMs(meta)
}

// When they walk out of the door: the pick-up, else 1h before the report time.
export function leaveHomeOf(meta: Meta, status?: string | null): number | null {
  if (!isDohaDateTime(meta?.leave_doh)) return null
  return pickupOf(meta) ?? reportOf(meta, status)!.ms - PICKUP_EST_BEFORE_REPORT_MS
}

// "21:30" typed for a flight departing 19 Dec 01:20 → 18 Dec 21:30 (the last
// time of day with that clock reading before departure). null if not HH:MM or
// more than 12h before departure.
export function pickupFromClock(leaveDoh: string, hhmm: string): string | null {
  const m = String(hhmm).trim().match(/^(\d{1,2})[:.h]?(\d{2})$/)
  if (!m || !isDohaDateTime(leaveDoh)) return null
  const h = Number(m[1]), mi = Number(m[2])
  if (h > 23 || mi > 59) return null
  const dep = dohaMs(leaveDoh)
  let day = leaveDoh.slice(0, 10)
  const at = (d: string) => `${d}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`
  if (dohaMs(at(day)) >= dep) day = new Date(Date.parse(day + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10)
  const iso = at(day)
  return dep - dohaMs(iso) <= 12 * HOUR ? iso : null
}

// Standby start "HH:MM" on a day → its report time.
export const standbyReport = (date: string, start: unknown): number | null =>
  typeof start === 'string' && /^\d{2}:\d{2}$/.test(start) ? dohaMs(`${date}T${start}`) : null

// 📟 One standby day, worked out the same way everywhere.
//  · AIRPORT standby (PASB, PABY, ASBY…): waits at the airport, so it has a pick-up, keyed in like a
//    flight's. Wake-up is 2h (wife) or 1h (owner) before it. Until then, leaving is estimated 1h before the start.
//  · HOME standby (PSBY, SBY…): no pick-up. Wake-up is 15 minutes before it starts.
export type StandbyDay = { date: string; code: string; start?: string; end?: string; pickup?: string }
export type StandbyTimes = { airport: boolean; start: number | null; end: number | null; pickup: number | null; leave: number | null; wake: number | null; keyed: boolean }
export const isAirportStandby = (code: unknown) => /^(PAS?B|ASBY?|ASB|APS|AIRPORT)/i.test(String(code ?? '').replace(/[^A-Za-z]/g, ''))
// Their usual night on a free day, as hours (26 = 02:00). "My details" in the Trainer can change it per person.
export const USUAL_NIGHT = { bed: 26, up: 10 }
// Before a flight with a pick-up in the afternoon or early evening, crew stay up late and sleep until it
// is nearly time to get ready: to bed up to 3h later than usual, up to 9h of sleep. null: no need to shift.
// wake: when they must be up; bed, up: their usual night.
export function lateNight(wake: number, bed: number, up: number): [number, number] | null {
  if (wake <= up || wake >= up + 8 * HOUR) return null
  const start = Math.max(bed, Math.min(bed + 3 * HOUR, wake - 8 * HOUR))
  return [start, Math.min(wake, start + 9 * HOUR)]
}
// Standby can turn into a 10 to 18 hour duty, called at any minute, so start it rested.
// wake: when they get up for it. up: their usual time to get up that day. Late enough → normal night,
// a meal, then a 2h nap that ends at the wake-up. Too close for a nap → sleep in, up to 2h more.
export function standbyRest(wake: number, up: number): { until: number; nap: [number, number] | null } {
  if (wake <= up) return { until: wake, nap: null }
  return wake - 2 * HOUR >= up + 4 * HOUR ? { until: up, nap: [wake - 2 * HOUR, wake] } : { until: Math.min(wake, up + 2 * HOUR), nap: null }
}
export const HOME_STANDBY_WAKE_MS = 15 * MIN
export function standbyTimes(sb: StandbyDay, meta: Meta): StandbyTimes {
  const airport = isAirportStandby(sb.code), start = standbyReport(sb.date, sb.start), e = standbyReport(sb.date, sb.end)
  const end = start === null || e === null ? null : e > start ? e : e + 24 * HOUR
  if (!airport) return { airport, start, end, pickup: null, leave: null, wake: start === null ? null : start - HOME_STANDBY_WAKE_MS, keyed: start !== null }
  const pickup = isDohaDateTime(sb.pickup) ? dohaMs(sb.pickup) : null, leave = pickup ?? (start === null ? null : start - PICKUP_EST_BEFORE_REPORT_MS)
  return { airport, start, end, pickup, leave, wake: leave === null ? null : leave - wakeLeadMs(meta), keyed: pickup !== null }
}
export const standbyList = (meta: Meta): StandbyDay[] => (Array.isArray(meta?.standby) ? meta.standby : []).filter((x: any) => /^\d{4}-\d{2}-\d{2}$/.test(x?.date))
