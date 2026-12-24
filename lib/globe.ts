import 'server-only'
import { type Rec, rm } from '@/lib/records'
import { rosterPeople, upcomingTogether, planWindow, fmtWhen, fmtHours, fmtDay } from '@/lib/layover-weather'
import { isDohaDateTime, reportOf, pickupOf, wakeOf, leaveHomeOf, standbyTimes } from '@/lib/duty'
import { liveOf, outLand } from '@/lib/live-times'
import { backDuty } from '@/lib/trainer-plan'

// 🌍 Data for the crew globe (app/_components/CrewGlobe.tsx). Pure reshaping of
// the saved rosters: flight legs (with estimated airborne times), layover stays,
// times together, plus a few lines for Ginger's Doha panel. No AI, no writes.

export const DOHA: [number, number] = [25.273, 51.608]
const HOUR = 3_600_000
const dohaMs = (s: string) => Date.parse(`${s}:00+03:00`)

export type GlobePerson = { name: string; label: string; look: 'male' | 'female'; color: string }
export type GlobeLeg = {
  person: string
  from: [number, number]
  to: [number, number]
  fromCode: string
  toCode: string
  start: number
  end: number
  flight: string | null
  about?: boolean            // no real take-off time: never show start
  leaveHome?: number         // out of Doha: pick-up, else the 3h estimate
  pickup?: number | null     // keyed-in pick-up time
  wake?: number | null       // wake-up from the pick-up
}
export type GlobeStay = { person: string; at: [number, number]; code: string; city: string; start: number; end: number; tz: string; about?: boolean; flightBack?: string | null }
// A duty = one flight's working day: from sign-on until the plane lands.
export type GlobeDuty = {
  person: string
  signOn: number
  end: number
  estimated: boolean // no report time on the roster → estimated sign-on
  where: string // city where you sign on
  tz: string // that city's time zone, so the sign-on shows in local time
  pickup?: number | null // out of Doha only: keyed-in pick-up and the wake-up from it
  wake?: number | null
  flight: string | null
  route: string // e.g. "DOH → HND"
}
export type GlobeData = {
  people: GlobePerson[]
  legs: GlobeLeg[]
  stays: GlobeStay[]
  duties: GlobeDuty[]
  standby: { person: string; date: string; code: string; start?: string; pickup?: number }[]
  together: { start: number; end: number }[]
  overlaps: Overlap[]
  range: [number, number]
  now: number
  ginger: string[]
  fullDays: string[] // full days in the next time together
}

// 🛬🛬 Both on a layover in the same city at the same time (estimated landing to
// estimated take-off, from the roster's Doha times). Times are ms; tz is the city's zone.
export type Overlap = { code: string; city: string; at: [number, number]; tz: string; start: number; end: number; people: string[] }
export function layoverOverlaps(stays: GlobeStay[], minHours = 2): Overlap[] {
  const out: Overlap[] = []
  for (let i = 0; i < stays.length; i++) for (let j = i + 1; j < stays.length; j++) {
    const a = stays[i], b = stays[j]
    if (a.person === b.person || a.about || b.about) continue // no real take-off time: no claim about hours together
    const same = a.code === b.code || a.city.toLowerCase() === b.city.toLowerCase()
    const start = Math.max(a.start, b.start), end = Math.min(a.end, b.end)
    if (same && end - start >= minHours * HOUR) out.push({ code: a.code, city: a.city, at: a.at, tz: a.tz, start, end, people: [a.person, b.person] })
  }
  return out.sort((x, y) => x.start - y.start)
}

const COLOURS = ['#7FB2E5', '#E59AC0', '#B49AE5', '#E5C07F']
const FEMALE = /wife|girlfriend|partner|spouse/i

function km(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180
  const d =
    Math.sin(((b[0] - a[0]) * r) / 2) ** 2 +
    Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(d))
}
// Block time estimate: cruise ~830 km/h plus ~40 min for taxi, climb and descent.
const flightMs = (a: [number, number], b: [number, number]) => (km(a, b) / 830 + 0.66) * HOUR

// "Clifford (you)" / "Chiung-Yi (wife)" for the owner; flipped for a crew login,
// so his wife sees "Chiung-Yi (you)" / "Clifford (husband)".
const OTHER_SIDE: Record<string, string> = { wife: 'husband', husband: 'wife', girlfriend: 'boyfriend', boyfriend: 'girlfriend' }
export function personLabel(p: { person: string; role: string | null }, i: number, crew = false, all: { role: string | null }[] = []): string {
  if (!crew) return p.role ? `${p.person} (${p.role})` : i === 0 ? `${p.person} (you)` : p.person
  if (p.role) return `${p.person} (you)`
  if (i !== 0) return p.person
  const partnerRole = all.find(x => x.role)?.role ?? ''
  return `${p.person} (${OTHER_SIDE[partnerRole] ?? partnerRole ?? 'partner'})`.replace(' ()', '')
}

// Each station's time zone (e.g. HND → Asia/Tokyo), from Open-Meteo's free
// lookup, cached for a week. If the lookup fails we fall back to a whole-hour
// zone from the longitude, which is right for most places.
const tzCache = new Map<string, string>()
async function stationTz(lat: number, lon: number): Promise<string> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`
  const hit = tzCache.get(key)
  if (hit) return hit
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=1`,
      { next: { revalidate: 7 * 86_400 }, signal: AbortSignal.timeout(4000) },
    )
    const tz = r.ok ? String((await r.json()).timezone || '') : ''
    if (tz && tz !== 'GMT') { tzCache.set(key, tz); return tz }
  } catch {}
  const off = Math.round(lon / 15)
  return off === 0 ? 'UTC' : `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}` // Etc/ signs are reversed
}

// A flight home from a layover has no report time of its own: the hotel pick-up is the report time.
// Wake-up call 3h before departure (or the one keyed in), pick-up 1h after it. See backDuty.
const qr = (f: unknown) => (f ? `QR${String(f).replace(/^QR/i, '')}` : null)

export async function globeData(rows: Rec[], opts: { crew?: boolean } = {}): Promise<GlobeData> {
  const ppl = rosterPeople(rows)
  const people: GlobePerson[] = ppl.map((p, i) => ({
    name: p.person,
    label: personLabel(p, i, !!opts.crew, ppl),
    look: p.role && FEMALE.test(p.role) ? 'female' : 'male',
    color: COLOURS[i % COLOURS.length],
  }))
  const range: [number, number] = ppl.length
    ? [Math.min(...ppl.map(p => dohaMs(`${p.start}T00:00`))), Math.max(...ppl.map(p => dohaMs(`${p.end}T23:59`)))]
    : [Date.now(), Date.now() + 30 * 86_400_000]

  const legs: GlobeLeg[] = []
  const stays: GlobeStay[] = []
  const duties: GlobeDuty[] = []
  const tripRows = rows.filter(t => t.category === 'trip' && t.meta?.person && (t.meta.leave_doh || t.meta.return_doh))
  const tzOf = new Map<string, string>()
  // Time zones are saved on each trip when the roster is read (meta.tz); only
  // older trips without one are looked up online (slow on a cold server).
  await Promise.all(
    tripRows.map(async t => {
      const lat = Number(t.meta.lat), lon = Number(t.meta.lon)
      const saved = typeof t.meta.tz === 'string' && t.meta.tz.includes('/') ? t.meta.tz : null
      if (saved) tzOf.set(String(t.meta.iata ?? ''), saved)
      else if (Number.isFinite(lat) && Number.isFinite(lon)) tzOf.set(String(t.meta.iata ?? ''), await stationTz(lat, lon))
    }),
  )
  for (const t of tripRows) {
    const m = t.meta ?? {}
    if (t.category !== 'trip' || !m.person || !(m.leave_doh || m.return_doh)) continue
    const lat = Number(m.lat), lon = Number(m.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const at: [number, number] = [lat, lon]
    const dur = flightMs(DOHA, at)
    const person = String(m.person)
    const code = String(m.iata ?? '')
    // Live FlightAware times when we have them (actual, else its estimate), else the roster.
    const lv = liveOf(m), o = lv.out ?? {}, b = lv.back ?? {}
    const leave0 = m.leave_doh ? dohaMs(m.leave_doh) : null
    const leave = leave0 === null ? null : o.off ?? Math.max(leave0, o.eoff ?? 0)
    const back = m.return_doh ? b.on ?? b.eon ?? dohaMs(m.return_doh) : null
    const landed = leave !== null ? outLand(m) ?? leave + dur : range[0]
    // The take-off home: live or the roster's own time. Without one the globe still needs a point to
    // move the figure, but it is marked "about" and its time is never shown.
    const bd = backDuty(m), about = t.status !== 'turnaround' && !!bd && bd.dep === null
    const takeoff = back !== null ? bd?.dep ?? back - dur : range[1]
    const tz = tzOf.get(code) ?? 'UTC'
    const city = String(m.city ?? code)
    if (leave !== null) {
      legs.push({ person, from: DOHA, to: at, fromCode: 'DOH', toCode: code, start: leave, end: landed, flight: qr(m.flight_out), leaveHome: leaveHomeOf(m, t.status)!, pickup: pickupOf(m), wake: wakeOf(m) })
      const rep = reportOf(m, t.status)!
      duties.push({
        person, signOn: rep.ms, end: landed, estimated: rep.source !== 'roster',
        where: 'Doha', tz: 'Asia/Qatar', flight: qr(m.flight_out), route: `DOH → ${code}`,
        pickup: pickupOf(m), wake: wakeOf(m),
      })
    }
    if (back !== null) {
      legs.push({ person, from: at, to: DOHA, fromCode: code, toCode: 'DOH', start: takeoff, end: back, flight: qr(m.flight_back), about })
      // A turnaround (no layover) is one duty that started in Doha; only a real layover gets its own sign-on.
      if (leave === null || takeoff - landed > 3 * HOUR) {
        if (bd && bd.wake !== null && bd.pickup !== null) duties.push({ person, signOn: bd.pickup, end: back, estimated: !bd.keyed, where: city, tz, flight: qr(m.flight_back), route: `${code} → DOH`, pickup: bd.pickup, wake: bd.wake })
      } else if (duties.length && duties[duties.length - 1].person === person) duties[duties.length - 1].end = back
    }
    if (takeoff > landed) stays.push({ person, at, code, city, start: landed, end: takeoff, tz, about, flightBack: qr(m.flight_back) })
  }
  legs.sort((a, b) => a.start - b.start)
  duties.sort((a, b) => a.signOn - b.signOn)
  const standby = rows
    .filter(r => r.category === 'roster' && r.meta?.person)
    .flatMap(r => (Array.isArray(r.meta.standby) ? r.meta.standby : []).map((s: any) => ({ person: String(r.meta.person), date: String(s.date), code: String(s.code ?? 'SBY'), start: typeof s.start === 'string' ? s.start : undefined, pickup: standbyTimes(s, r.meta).pickup ?? undefined })))

  const tg = upcomingTogether(rows)
  const best = tg.windows.find(w => w.end > Date.now())
  return {
    people,
    legs,
    stays,
    duties,
    standby,
    together: tg.windows.map(w => ({ start: w.start, end: w.end })),
    overlaps: layoverOverlaps(stays),
    range,
    now: Date.now(),
    ginger: gingerLines(best, rows, !!opts.crew),
    fullDays: best ? planWindow(best, rows).fullDays : [],
  }
}

// crew = a spouse's login: only the together line, never tasks or money.
function gingerLines(best: ReturnType<typeof upcomingTogether>['windows'][number] | undefined, rows: Rec[], crew: boolean): string[] {
  const out: string[] = []
  const now = Date.now()
  if (best) out.push(`${best.start <= now ? 'Together now' : 'Next together'}: ${fmtWhen(best.start)} · ${fmtHours(best.hours)}`)
  const done = /^(done|closed|paid|filed|cancelled|canceled)$/i
  const listOf = (r: Rec) => (r.meta?.for === 'both' || r.meta?.for === 'partner' ? r.meta.for : 'owner')
  const myTasks = rows
    .filter(r => r.category === 'task' && !done.test(r.status || '') && (crew ? listOf(r) !== 'owner' : listOf(r) !== 'partner'))
    .sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')))
    .slice(0, 3)
  if (crew) {
    for (const t of myTasks) out.push(`☑️ ${t.title}${t.due_date ? ` · ${fmtDay(t.due_date)}` : ''}`)
    return out.length ? out.slice(0, 5) : ['No time together found in the saved rosters yet.']
  }
  const today = new Date(now + 3 * HOUR).toISOString().slice(0, 10)
  const soon = new Date(now + 3 * HOUR + 7 * 86_400_000).toISOString().slice(0, 10)
  for (const t of myTasks) out.push(`☑️ ${t.title}${t.due_date ? ` · ${fmtDay(t.due_date)}` : ''}`)
  const bills = rows
    .filter(r => r.category === 'cash_out' && !done.test(r.status || '') && r.due_date && r.due_date >= today && r.due_date <= soon)
    .slice(0, 2)
  for (const b of bills) out.push(`💳 ${b.title} ${rm(Number(b.amount || 0))} · ${fmtDay(String(b.due_date))}`)
  if (!out.length) out.push('All clear. Nothing needs you today ✨')
  return out.slice(0, 5)
}
