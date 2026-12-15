import 'server-only'
import { type Rec, rm } from '@/lib/records'
import { rosterPeople, upcomingTogether, planWindow, fmtWhen, fmtHours, fmtDay } from '@/lib/layover-weather'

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
}
export type GlobeStay = { person: string; at: [number, number]; code: string; city: string; start: number; end: number }
export type GlobeData = {
  people: GlobePerson[]
  legs: GlobeLeg[]
  stays: GlobeStay[]
  together: { start: number; end: number }[]
  range: [number, number]
  ginger: string[]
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

export function globeData(rows: Rec[]): GlobeData {
  const ppl = rosterPeople(rows)
  const people: GlobePerson[] = ppl.map((p, i) => ({
    name: p.person,
    label: p.role ? `${p.person} (${p.role})` : i === 0 ? `${p.person} (you)` : p.person,
    look: p.role && FEMALE.test(p.role) ? 'female' : 'male',
    color: COLOURS[i % COLOURS.length],
  }))
  const range: [number, number] = ppl.length
    ? [Math.min(...ppl.map(p => dohaMs(`${p.start}T00:00`))), Math.max(...ppl.map(p => dohaMs(`${p.end}T23:59`)))]
    : [Date.now(), Date.now() + 30 * 86_400_000]

  const legs: GlobeLeg[] = []
  const stays: GlobeStay[] = []
  for (const t of rows) {
    const m = t.meta ?? {}
    if (t.category !== 'trip' || !m.person || !(m.leave_doh || m.return_doh)) continue
    const lat = Number(m.lat), lon = Number(m.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const at: [number, number] = [lat, lon]
    const dur = flightMs(DOHA, at)
    const person = String(m.person)
    const code = String(m.iata ?? '')
    const leave = m.leave_doh ? dohaMs(m.leave_doh) : null
    const back = m.return_doh ? dohaMs(m.return_doh) : null
    const landed = leave !== null ? leave + dur : range[0]
    const takeoff = back !== null ? back - dur : range[1]
    if (leave !== null)
      legs.push({ person, from: DOHA, to: at, fromCode: 'DOH', toCode: code, start: leave, end: landed, flight: m.flight_out ? `QR${String(m.flight_out).replace(/^QR/i, '')}` : null })
    if (back !== null)
      legs.push({ person, from: at, to: DOHA, fromCode: code, toCode: 'DOH', start: takeoff, end: back, flight: m.flight_back ? `QR${String(m.flight_back).replace(/^QR/i, '')}` : null })
    if (takeoff > landed) stays.push({ person, at, code, city: String(m.city ?? code), start: landed, end: takeoff })
  }
  legs.sort((a, b) => a.start - b.start)

  const tg = upcomingTogether(rows)
  return {
    people,
    legs,
    stays,
    together: tg.windows.map(w => ({ start: w.start, end: w.end })),
    range,
    ginger: gingerLines(rows, tg),
  }
}

function gingerLines(rows: Rec[], tg: ReturnType<typeof upcomingTogether>): string[] {
  const out: string[] = []
  const now = Date.now()
  const best = tg.windows.find(w => w.end > now)
  if (best) {
    const p = planWindow(best, rows)
    const full = p.fullDays.length ? ` · ❤️ ${p.fullDays.map(fmtDay).join(', ')}` : ''
    out.push(`${best.start <= now ? 'Together now' : 'Next together'}: ${fmtWhen(best.start)} · ${fmtHours(best.hours)}${full}`)
  }
  const today = new Date(now + 3 * HOUR).toISOString().slice(0, 10)
  const soon = new Date(now + 3 * HOUR + 7 * 86_400_000).toISOString().slice(0, 10)
  const done = /^(done|closed|paid|filed|cancelled|canceled)$/i
  const tasks = rows
    .filter(r => r.category === 'task' && !done.test(r.status || ''))
    .sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')))
    .slice(0, 3)
  for (const t of tasks) out.push(`☑️ ${t.title}${t.due_date ? ` · ${fmtDay(t.due_date)}` : ''}`)
  const bills = rows
    .filter(r => r.category === 'cash_out' && !done.test(r.status || '') && r.due_date && r.due_date >= today && r.due_date <= soon)
    .slice(0, 2)
  for (const b of bills) out.push(`💳 ${b.title} ${rm(Number(b.amount || 0))} · ${fmtDay(String(b.due_date))}`)
  if (!out.length) out.push('All clear. Nothing needs you today ✨')
  return out.slice(0, 5)
}
