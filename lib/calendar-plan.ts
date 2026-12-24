// 📅 Calendar rules (no database code, no AI): the roster as calendar events, reading
// a phone calendar's link (iCalendar text), and writing Ginger's own calendar.
import type { Rec } from '@/lib/records'
import { dohaMs, isDohaDateTime, leaveHomeOf, pickupOf, reportOf, standbyList, standbyTimes } from '@/lib/duty'
import { liveOf, outLand } from '@/lib/live-times'
import { addDays, atLocal, backDuty, clock, flightMs, localDate } from '@/lib/trainer-plan'

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
export const DOHA = 'Asia/Qatar'

// start/end in ms. All-day: date + last (both included), in no time zone.
export type Item = { id: string; kind: 'duty' | 'stay' | 'event' | 'task'; title: string; note?: string; date: string; last?: string; start?: number; end?: number; tz: string; task?: number; done?: boolean; lands?: { city: string; tz: string } }

// ------------------------------------------------------------ the roster
const span = (ms: number) => { const m = Math.round(ms / MIN / 5) * 5; return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` }
const qr = (f: unknown) => (f ? `QR${String(f).replace(/^QR/i, '')}` : 'Flight')
export function dutyItems(rows: Rec[], person: string, from: number, to: number): Item[] {
  const out: Item[] = []
  const timed = (id: string, title: string, start: number, end: number, tz: string, note?: string, lands?: Item['lands']) =>
    out.push({ id, kind: 'duty', title, note, lands, start, end, tz, date: localDate(start, tz) })
  for (const t of rows.filter(r => r.category === 'trip' && r.meta?.person === person)) {
    const m = t.meta, live = liveOf(m), dur = flightMs(m.lat, m.lon), city = String(m.city ?? m.iata ?? 'Layover'), tz = zone(m.tz) ?? DOHA
    const key = `${m.person}-${m.leave_doh ?? m.return_doh}-${m.iata ?? city}`.replace(/[^\w-]/g, '')
    const dep = isDohaDateTime(m.leave_doh) ? live.out?.off ?? live.out?.eoff ?? dohaMs(m.leave_doh) : null
    const home = isDohaDateTime(m.return_doh) ? live.back?.on ?? live.back?.eon ?? dohaMs(m.return_doh) : null
    if (dep !== null) {
      const pick = pickupOf(m), leave = leaveHomeOf(m, t.status), rep = reportOf(m, t.status)
      if (leave !== null) timed(`${key}-pickup`, `🚐 Pick-up for ${city}${pick ? '' : ' (estimate)'}`, leave, leave + 30 * MIN, DOHA, pick ? undefined : 'Put your real pick-up time in Ginger, Trips.')
      const report = rep ? `Report ${clock(rep.ms, DOHA)}${rep.source === 'roster' ? '' : ' (estimate)'}, Doha time.` : ''
      if (t.status === 'turnaround') {
        const back = home ?? dep + 2 * dur + 75 * MIN
        timed(`${key}-fly`, `✈️ ${qr(m.flight_out)} ${city} and back`, dep, back, DOHA, `${report}${home === null ? ' The return time is not on the roster yet, so the end shown here is only rough.' : ''}`.trim(), { city: 'Doha', tz: DOHA })
        continue
      }
      const known = outLand(m), land = known ?? dep + dur
      timed(`${key}-out`, `✈️ ${qr(m.flight_out)} Doha to ${city}`, dep, land, DOHA, `${report} Lands ${known ? '' : 'about '}${clock(land, tz)}, ${city} time. ${known ? '' : 'About '}${span(land - dep)} flying.`.trim(), { city, tz })
    }
    if (t.status === 'turnaround') { if (home !== null) timed(`${key}-back`, `✈️ ${city} to Doha`, home - dur, home, DOHA); continue }
    const bd = backDuty(m), off = home === null ? null : bd?.dep ?? null
    if (bd && bd.wake !== null && bd.pickup !== null && home !== null) timed(`${key}-pickback`, `🚐 Pick-up in ${city}${bd.keyed ? '' : ' (estimate)'}`, bd.pickup, bd.pickup + 30 * MIN, tz, `Wake-up call ${clock(bd.wake, tz)}, ${city} time.${bd.keyed ? '' : ' Put the real one in Ginger, Trips.'}`)
    if (home !== null && off !== null) timed(`${key}-back`, `✈️ ${qr(m.flight_back)} ${city} to Doha`, off, home, tz, `Lands ${clock(home, DOHA)}, Doha time. ${span(home - off)} flying.`, { city: 'Doha', tz: DOHA })
    // No take-off time: said so, never guessed.
    if (home !== null && off === null) { const d = localDate(home, DOHA); out.push({ id: `${key}-back`, kind: 'duty', title: `❓ ${qr(m.flight_back)} ${city} to Doha`, date: d, last: d, tz: DOHA, note: `The departure time is not saved. Add it in Ginger, Trips. Lands ${clock(home, DOHA)}, Doha time.` }) }
    if (dep !== null && home !== null) {
      const a = localDate(outLand(m) ?? dep + dur, tz), b = off !== null ? localDate(off, tz) : isDay(m.depart_date) ? m.depart_date : a
      out.push({ id: `${key}-stay`, kind: 'stay', title: `Layover in ${city}`, date: a, last: b < a ? a : b, tz })
    }
  }
  for (const r of rows.filter(r => r.category === 'roster' && r.meta?.person === person)) for (const s of standbyList(r.meta)) {
    const t = standbyTimes(s, r.meta), name = t.airport ? '📟 Airport standby' : '📟 Standby', id = `standby-${person}-${s.date}`
    if (t.start !== null) {
      timed(id, name, t.start, t.end ?? t.start + HOUR, DOHA, [t.wake !== null && (!t.airport || t.keyed) ? `Wake-up ${clock(t.wake, DOHA)}.` : '', t.end === null ? 'End time is not on the roster.' : ''].filter(Boolean).join(' ') || undefined)
      if (t.airport) timed(`${id}-pickup`, `🚐 Pick-up for airport standby${t.keyed ? '' : ' (estimate)'}`, t.leave!, t.leave! + 30 * MIN, DOHA, t.keyed ? undefined : 'Put your real pick-up time in Ginger, Trips.')
    } else out.push({ id, kind: 'duty', title: name, date: s.date, last: s.date, tz: DOHA })
  }
  // Two saved rosters can hold the same trip.
  const seen = new Set<string>()
  return out.filter(x => !seen.has(x.id) && !!seen.add(x.id) && inRange(x, from, to))
}
const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
const inRange = (x: Item, from: number, to: number) => (x.start !== undefined ? x.end! >= from && x.start <= to : x.last! >= localDate(from, x.tz) && x.date <= localDate(to, x.tz))
const zone = (tz: unknown): string | null => { try { new Intl.DateTimeFormat('en', { timeZone: String(tz) }); return tz ? String(tz) : null } catch { return null } }

// ------------------------------------------------ reading a phone calendar
type Prop = { params: Record<string, string>; value: string }
type When = { date: string; hour: number | null; tz: string } // hour null = all day
const unescape = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\s+/g, ' ').trim()

export function readIcs(text: string, from: number, to: number, here: string): { name: string; items: Item[] } {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
  const events: Map<string, Prop[]>[] = []
  let cur: Map<string, Prop[]> | null = null, inner = 0, name = '', calTz: string | null = null
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = new Map(); inner = 0; continue }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue }
    if (cur && line.startsWith('BEGIN:')) { inner++; continue } // an alarm inside the event
    if (cur && line.startsWith('END:')) { inner--; continue }
    const m = line.match(/^([\w-]+)((?:;[^=:;]+=(?:"[^"]*"|[^";:])*)*):(.*)$/)
    if (!m) continue
    if (!cur) {
      if (m[1] === 'X-WR-CALNAME') name = unescape(m[3]).slice(0, 40)
      if (m[1] === 'X-WR-TIMEZONE') calTz = zone(m[3])
      continue
    }
    if (inner) continue
    const params = Object.fromEntries(m[2].split(';').filter(Boolean).map(p => { const i = p.indexOf('='); return [p.slice(0, i).toUpperCase(), p.slice(i + 1).replace(/"/g, '')] }))
    cur.set(m[1].toUpperCase(), [...(cur.get(m[1].toUpperCase()) ?? []), { params, value: m[3].trim() }])
  }
  const when = (p: Prop | undefined, v = p?.value): When | null => {
    const m = v?.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/)
    if (!m) return null
    return { date: `${m[1]}-${m[2]}-${m[3]}`, hour: m[4] === undefined ? null : Number(m[4]) + Number(m[5]) / 60, tz: m[7] ? 'UTC' : zone(p?.params.TZID) ?? (p?.params.TZID ? calTz ?? DOHA : here) }
  }
  const ms = (w: When) => atLocal(w.date, w.hour ?? 0, w.tz)
  // Single changed days of a repeating event replace the original day.
  const changed = new Set<string>()
  for (const e of events) { const r = when(e.get('RECURRENCE-ID')?.[0]); if (r) changed.add(`${e.get('UID')?.[0].value}|${ms(r)}`) }

  const items: Item[] = []
  for (const e of events) {
    const uid = e.get('UID')?.[0].value ?? '', start = when(e.get('DTSTART')?.[0])
    if (!start || /^CANCELLED$/i.test(e.get('STATUS')?.[0].value ?? '') || uid.endsWith('@ginger')) continue
    const end = when(e.get('DTEND')?.[0]), d = e.get('DURATION')?.[0].value.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/)
    const length = end ? Math.max(0, ms(end) - ms(start)) : d ? (Number(d[1] ?? 0) * 7 + Number(d[2] ?? 0)) * DAY + Number(d[3] ?? 0) * HOUR + Number(d[4] ?? 0) * MIN : start.hour === null ? DAY : 0
    const title = unescape(e.get('SUMMARY')?.[0].value ?? '').slice(0, 120) || 'Busy', place = unescape(e.get('LOCATION')?.[0].value ?? '').slice(0, 80)
    const skip = new Set((e.get('EXDATE') ?? []).flatMap(p => p.value.split(',').map(v => when(p, v))).flatMap(w => (w ? [ms(w)] : [])))
    const rule = e.get('RECURRENCE-ID') ? undefined : e.get('RRULE')?.[0].value
    for (const date of rule ? repeat(rule, start, length, from, to) : [start.date]) {
      const at = ms({ ...start, date })
      if (skip.has(at) || (!e.get('RECURRENCE-ID') && changed.has(`${uid}|${at}`))) continue
      const base = { id: `${uid}|${at}`, kind: 'event' as const, title, note: place || undefined, tz: here }
      const item: Item = start.hour === null
        ? { ...base, date, last: addDays(date, Math.max(1, Math.round(length / DAY)) - 1) }
        : { ...base, date: localDate(at, here), start: at, end: at + length }
      if (inRange(item, from, to)) items.push(item)
    }
  }
  return { name, items }
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const dow = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay()
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
const monday = (d: string) => addDays(d, -((dow(d) + 6) % 7))
// The days a repeating event falls on (daily, weekly, monthly, yearly rules).
function repeat(rule: string, start: When, length: number, from: number, to: number): string[] {
  const r = Object.fromEntries(rule.split(';').map(x => x.split('=')).map(([k, v]) => [k.toUpperCase(), v ?? '']))
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(r.FREQ ?? '')) return [start.date]
  const every = Math.max(1, Number(r.INTERVAL) || 1), count = Number(r.COUNT) || Infinity
  const until = r.UNTIL?.match(/^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})\d*Z?)?/)
  const stop = until ? (until[4] ? Date.parse(`${until[1]}-${until[2]}-${until[3]}T${until[5]}:${until[6]}:59Z`) : atLocal(`${until[1]}-${until[2]}-${until[3]}`, 24, start.tz) - 1) : Infinity
  const nums = (v?: string) => (v ? v.split(',').map(Number).filter(Number.isFinite) : [])
  const by = (r.BYDAY ? r.BYDAY.split(',') : []).flatMap(x => { const m = x.match(/^([+-]?\d+)?(\w\w)$/); return m && DAYS.includes(m[2]) ? [{ n: Number(m[1] ?? 0), d: DAYS.indexOf(m[2]) }] : [] })
  const byMonth = nums(r.BYMONTH), byDate = nums(r.BYMONTHDAY), pos = nums(r.BYSETPOS), day0 = Number(start.date.slice(8))
  const months = new Map<string, Set<string>>()
  const inMonth = (m: string): Set<string> => { // every matching day of one month
    const known = months.get(m)
    if (known) return known
    const total = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate()
    let list = Array.from({ length: total }, (_, i) => i + 1).filter(n => {
      const w = dow(`${m}-${String(n).padStart(2, '0')}`)
      if (byDate.length && !byDate.some(x => x === n || x === n - total - 1)) return false
      if (by.length) return by.some(b => b.d === w && (!b.n || b.n === Math.ceil(n / 7) || b.n === -Math.ceil((total - n + 1) / 7)))
      return byDate.length ? true : n === day0
    })
    if (pos.length) list = list.filter((_, i) => pos.some(x => x === i + 1 || x === i - list.length))
    const set = new Set(list.map(n => `${m}-${String(n).padStart(2, '0')}`))
    months.set(m, set)
    return set
  }
  const hits = (d: string) => {
    const m = Number(d.slice(5, 7)), m0 = Number(start.date.slice(5, 7)), y = Number(d.slice(0, 4)) - Number(start.date.slice(0, 4))
    if (byMonth.length && !byMonth.includes(m)) return false
    if (r.FREQ === 'DAILY') return gap(start.date, d) % every === 0 && (!by.length || by.some(b => b.d === dow(d)))
    if (r.FREQ === 'WEEKLY') return (gap(monday(start.date), monday(d)) / 7) % every === 0 && (by.length ? by.some(b => b.d === dow(d)) : dow(d) === dow(start.date))
    if (r.FREQ === 'MONTHLY') return (y * 12 + m - m0) % every === 0 && inMonth(d.slice(0, 7)).has(d)
    return y % every === 0 && (byMonth.length > 0 || m === m0) && inMonth(d.slice(0, 7)).has(d)
  }
  const last = addDays(localDate(to, start.tz), 1), first = addDays(localDate(from - length, start.tz), -1), out: string[] = []
  let n = 0
  // With a fixed number of repeats the count has to start at the beginning.
  for (let d = count === Infinity && first > start.date ? first : start.date, i = 0; d <= last && n < count && i < 20_000; d = addDays(d, 1), i++) {
    if (d !== start.date && !hits(d)) continue
    if (atLocal(d, start.hour ?? 0, start.tz) > stop) break
    n++
    if (d >= first) out.push(d)
  }
  return out
}

// ------------------------------------------------- writing Ginger's calendar
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n')
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
const fold = (line: string) => { // at most 75 bytes a line, never inside a letter
  const out: string[] = []
  let cur = '', size = 0
  for (const ch of line) {
    const n = Buffer.byteLength(ch)
    if (size + n > 73) { out.push(cur); cur = ' '; size = 1 }
    cur += ch; size += n
  }
  return [...out, cur].join('\r\n')
}
export function writeIcs(name: string, items: Item[], now: number): string {
  const day = (d: string) => d.replace(/-/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ginger//Roster//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H']
  for (const x of items) {
    lines.push('BEGIN:VEVENT', `UID:${esc(x.id)}@ginger`, `DTSTAMP:${stamp(now)}`, `SUMMARY:${esc(x.title)}`)
    if (x.kind === 'task' && x.start !== undefined) { // a to-do keeps its clock time wherever the phone is
      const local = (ms: number) => `${day(localDate(ms, x.tz))}T${clock(ms, x.tz).replace(':', '')}00`
      lines.push(`DTSTART:${local(x.start)}`, `DTEND:${local(x.end!)}`)
    } else if (x.start !== undefined) lines.push(`DTSTART:${stamp(x.start)}`, `DTEND:${stamp(x.end!)}`)
    else lines.push(`DTSTART;VALUE=DATE:${day(x.date)}`, `DTEND;VALUE=DATE:${day(addDays(x.last!, 1))}`)
    if (x.note) lines.push(`DESCRIPTION:${esc(x.note)}`)
    lines.push(`TRANSP:${x.kind === 'duty' ? 'OPAQUE' : 'TRANSPARENT'}`, 'END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
