import 'server-only'
import type { Rec } from '@/lib/records'
import { agenda, timeOf } from '@/lib/calendar'
import { DOHA, dutyItems, type Item } from '@/lib/calendar-plan'
import { briefWeather, rosterPeople } from '@/lib/layover-weather'
import { nextDuty } from '@/lib/next-duty'
import { isDone, whoOf } from '@/lib/tasks'
import { getTrainer } from '@/lib/trainer'
import { atLocal, clock, localDate, placeAt, schedule } from '@/lib/trainer-plan'
import { describe } from '@/lib/weather'

// ☀️ The crew login's own morning message: her day, next duty, weather and tasks.
// Never any money, and never the owner's private tasks. No AI, so it costs nothing.
// lib/alerts.ts sends it once a day: 08:00 where she is, earlier for an early
// pick-up, later if she is still flying or asleep, and not at all after lunch.
const MIN = 60_000, HOUR = 60 * MIN
export type Morning = { key: string; due: number; until: number; text: () => Promise<string> }

// Pure clock rule, so it can be tested without any real data.
export function morningDue(duties: Item[], sleeps: { start: number; end: number }[], date: string, tz: string): number | null {
  const at = (h: number) => atLocal(date, h, tz)
  let due = at(8)
  for (const x of duties) if (/-pick(up|back)$/.test(x.id) && x.start! >= at(3) && x.start! < at(10)) due = Math.min(due, Math.max(at(4), x.start! - 90 * MIN))
  for (let i = 0; i < 4; i++) {
    const air = duties.find(x => /-(out|fly|back)$/.test(x.id) && x.start! - 30 * MIN <= due && x.end! + 30 * MIN > due)
    const bed = sleeps.find(b => b.start <= due && b.end > due)
    if (!air && !bed) break
    due = Math.max(air ? air.end! + 45 * MIN : 0, bed ? bed.end + 10 * MIN : 0)
  }
  return due <= at(13) ? due : null
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function weatherToday(rows: Rec[], person: string, now: number, tz: string, home: boolean): Promise<string> {
  const trip = home ? null : rows.filter(r => r.category === 'trip' && r.meta?.person === person && r.meta.tz === tz && Number.isFinite(Number(r.meta.lat)) && r.meta.leave_doh)
    .sort((a, b) => Math.abs(Date.parse(a.meta.leave_doh) - now) - Math.abs(Date.parse(b.meta.leave_doh) - now))[0]
  if (!home && !trip) return ''
  const [lat, lon, city] = trip ? [trip.meta.lat, trip.meta.lon, String(trip.meta.city ?? trip.meta.iata)] : [25.285, 51.531, 'Doha']
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=${encodeURIComponent(tz)}&forecast_days=1`, { signal: AbortSignal.timeout(4000) })
    const d = (await r.json())?.daily
    if (!Number.isFinite(d?.temperature_2m_max?.[0])) return ''
    const w = describe(Number(d.weather_code[0]))
    return `${w.icon} ${esc(city)} ${Math.round(d.temperature_2m_min[0])}–${Math.round(d.temperature_2m_max[0])}°C, ${w.text.toLowerCase()}`
  } catch { return '' }
}

export async function morningText(rows: Rec[], person: string, now: number): Promise<string> {
  const place = placeAt(rows, person, now, 2)(now)
  const [cal, today, trips] = await Promise.all([
    agenda('crew', rows, 1, now).catch(() => null),
    weatherToday(rows, person, now, place.tz, place.home),
    briefWeather().catch(() => ''),
  ])
  const day = new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: place.tz })
  const plan = (cal?.days[0].items ?? []).filter(x => x.kind !== 'task').slice(0, 8)
    .map(x => `• ${timeOf(x, cal!.today)}  ${esc(x.title)}${x.start !== undefined && x.tz !== DOHA ? ' (local time)' : ''}`)
  const n = nextDuty(rows, person, now)
  const nDay = n && localDate(n.at, n.tz) !== localDate(now, n.tz) ? `${new Date(n.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: n.tz })}, ` : ''
  const mine = rows.filter(r => r.category === 'task' && !isDone(r) && whoOf(r) !== 'owner').sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')))
  const d0 = localDate(now, place.tz)
  const task = (r: Rec) => `• ${esc(r.title)}${r.due_date ? (r.due_date < d0 ? ' (overdue)' : r.due_date === d0 ? ' (today)' : '') : ''}`
  return [
    // The first lines are what a phone notification has room for.
    `☀️ <b>Good morning, ${esc(person)}! ${day}</b>\n${cal ? plan.join('\n') || '• Nothing on your roster today' : '• Open Ginger to see your day'}`,
    n ? `⏭️ <b>Next:</b> ${esc(n.label)} ${nDay}${n.about ? 'about ' : ''}${clock(n.at, n.tz)}${n.tz === DOHA ? '' : ` (${esc(n.place)} time)`}` : '',
    today,
    mine.length ? `✅ <b>Tasks</b>\n${mine.slice(0, 5).map(task).join('\n')}${mine.length > 5 ? `\n…and ${mine.length - 5} more` : ''}` : '',
    trips.trim(),
  ].filter(Boolean).join('\n\n')
}

export async function morningFor(rows: Rec[], now: number): Promise<Morning | null> {
  const me = rosterPeople(rows).find(x => !!x.role)?.person
  if (!me) return null
  const { tz } = placeAt(rows, me, now, 2)(now), date = localDate(now, tz)
  if (now < atLocal(date, 3, tz) || now > atLocal(date, 17, tz)) return null
  let sleeps: { start: number; end: number }[] = []
  try {
    const t = await getTrainer('crew')
    if (t?.profile) sleeps = schedule(rows, me, t.profile, t.log, now, 2, null, t.start?.after).days.flatMap(d => d.sleeps)
  } catch { /* no plan to read: 08:00 is fine */ }
  const due = morningDue(dutyItems(rows, me, now - 24 * HOUR, now + 24 * HOUR).filter(x => x.start !== undefined), sleeps, date, tz)
  return due === null ? null : { key: `morning:crew:${date}`, due, until: due + 4 * HOUR, text: () => morningText(rows, me, now) }
}
