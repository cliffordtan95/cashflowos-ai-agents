import { createHash } from 'node:crypto'
import type { Rec } from '@/lib/records'
import { dohaMs, isDohaDateTime, standbyList } from '@/lib/duty'
import { flightMs } from '@/lib/trainer-plan'

// 📋 The safety check on every saved roster. It lists each time as it is SAVED (never a guess), says which
// ones do not make sense, and waits for the person to compare it with the real roster. The tick belongs
// to exactly these times: if one changes, or a new kind of time is saved, the check comes back.
export type CheckLine = { key: string; day: string; text: string[]; doubts: string[] }
export type RosterCheck = { id: number; sig: string; period: string; lines: CheckLine[]; doubts: number }

const HOUR = 3_600_000, DOHA = 'Asia/Qatar'
const qr = (f: unknown) => (f ? `QR${String(f).replace(/^QR/i, '')}` : 'Flight (number missing)')
const ms = (x: unknown) => (isDohaDateTime(x) ? dohaMs(x as string) : null)
const zone = (tz: unknown) => { try { new Intl.DateTimeFormat('en', { timeZone: String(tz) }); return tz ? String(tz) : null } catch { return null } }
const day = (t: number, tz = DOHA) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })
const at = (t: number | null, tz: string | null) => (t === null ? 'time missing' : new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz ?? DOHA }).replace(',', ''))
const hm = (t: number) => `${Math.floor(t / HOUR)}h ${String(Math.round((t % HOUR) / 60_000)).padStart(2, '0')}m`

export function rosterChecks(rows: Rec[], person: string | null, now: number): RosterCheck[] {
  if (!person) return []
  const mine = rows.filter(r => r.meta?.person === person), today = new Date(now + 3 * HOUR).toISOString().slice(0, 10)
  const trips = mine.filter(r => r.category === 'trip' && (r.meta.leave_doh || r.meta.return_doh))
    .sort((a, b) => String(a.meta.leave_doh ?? a.meta.return_doh).localeCompare(String(b.meta.leave_doh ?? b.meta.return_doh)))
  return mine.filter(r => r.category === 'roster' && r.meta.end >= today).sort((a, b) => String(a.meta.start).localeCompare(String(b.meta.start))).flatMap(ro => {
    const dateOf = (t: Rec) => String(t.due_date ?? t.meta.arrive_date ?? t.meta.leave_doh ?? t.meta.return_doh).slice(0, 10)
    const inside = trips.filter(t => dateOf(t) >= ro.meta.start && dateOf(t) <= ro.meta.end), sbs = standbyList(ro.meta)
    const raw = [...inside.map(t => [t.status, ...['iata', 'tz', 'flight_out', 'flight_back', 'leave_doh', 'land_out', 'depart_back', 'return_doh'].map(k => t.meta[k] ?? null)]), ...sbs.map(s => [s.date, s.code, s.start ?? null, s.end ?? null])]
    const sig = createHash('sha256').update(JSON.stringify(raw)).digest('hex').slice(0, 24)
    if (ro.meta.checked === sig) return []
    const lines: (CheckLine & { sort: number })[] = []
    for (const t of inside) {
      const m = t.meta, city = String(m.city ?? m.iata), tz = zone(m.tz), est = flightMs(m.lat, m.lon), turn = t.status === 'turnaround'
      const a = ms(m.leave_doh), b = ms(m.land_out), c = ms(m.depart_back), d = ms(m.return_doh), doubts: string[] = [], there = tz ? `${city} time` : 'Doha time'
      if ((d ?? (a === null ? 0 : a + 2 * est)) < now) continue
      const odd = (x: number | null, y: number | null, name: string) => {
        if (x !== null && y !== null && (y - x < 0.65 * est || y - x > 1.45 * est + HOUR)) doubts.push(`${name} would take ${hm(Math.max(0, y - x))}. That looks wrong for ${city}.`)
      }
      odd(a, b, qr(m.flight_out)); odd(c, d, qr(m.flight_back))
      if (b !== null && c !== null && c - b < 0.5 * HOUR) doubts.push(`It leaves ${city} ${c < b ? 'before it lands there' : 'under 30 minutes after landing'}.`)
      if (turn && a !== null && d !== null && (d - a < 1.3 * est + 0.5 * HOUR || d - a > 2.9 * est + 6 * HOUR)) doubts.push(`There and back would take ${hm(d - a)}. That looks wrong for ${city}.`)
      if (!turn && c === null && d !== null) doubts.push(`I don't have the time ${qr(m.flight_back)} leaves ${city}.`)
      if (!turn && b === null && a !== null) doubts.push(`I don't have the time ${qr(m.flight_out)} lands in ${city}.`)
      if (d === null) doubts.push('The flight back is not on this roster yet.')
      if (!tz) doubts.push(`I don't know the time zone of ${city}.`)
      const before = trips[trips.indexOf(t) - 1], home = before ? ms(before.meta.return_doh) : null
      if (a !== null && home !== null && a - home < 9 * HOUR) doubts.push(a < home ? 'It leaves before your last flight has landed.' : `It leaves only ${hm(a - home)} after you land from ${before.meta.city ?? before.meta.iata}.`)
      for (const s of sbs) { const x = s.start ? dohaMs(`${s.date}T${s.start}`) : null; if (x !== null && a !== null && d !== null && x > a && x < d) doubts.push(`It overlaps your standby on ${day(x)}.`) }
      lines.push({
        key: `t${t.id}`, sort: a ?? d ?? 0, day: day(a ?? d ?? 0), doubts,
        text: [
          ...(a !== null ? [`${qr(m.flight_out)}: leaves Doha ${at(a, DOHA)}${b !== null ? `, lands ${city} ${at(b, tz)} (${there})` : `, to ${city}`}`] : []),
          ...(d !== null ? [`${qr(m.flight_back)}: ${c !== null ? `leaves ${city} ${at(c, tz)} (${there}), ` : `from ${city}, `}lands Doha ${at(d, DOHA)}`] : []),
        ],
      })
    }
    for (const s of sbs) {
      if (s.date < today) continue
      lines.push({ key: `s${s.date}`, sort: dohaMs(`${s.date}T${s.start ?? '00:00'}`), day: day(dohaMs(`${s.date}T12:00`)), text: [`Standby ${s.code}: ${s.start ? `${s.start} to ${s.end ?? 'end time missing'}` : 'times missing'}`], doubts: s.start ? [] : ["I don't have the times of this standby."] })
    }
    if (!lines.length) return []
    lines.sort((x, y) => x.sort - y.sort)
    return [{ id: ro.id as number, sig, period: `${day(dohaMs(`${ro.meta.start}T12:00`))} to ${day(dohaMs(`${ro.meta.end}T12:00`))}`, lines: lines.map(({ sort: _s, ...l }) => l), doubts: lines.filter(l => l.doubts.length).length }]
  })
}
