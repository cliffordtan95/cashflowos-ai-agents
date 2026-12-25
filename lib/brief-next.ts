// ⏭️ What Today's brief puts at the top: the next thing on this person's roster, standby
// included, and what follows it. Only times that are known, or clearly marked as an estimate.
import type { Rec } from '@/lib/records'
import { nextDuty, type NextDuty } from '@/lib/next-duty'
import { standbyList, standbyTimes } from '@/lib/duty'

export type BriefNext = NextDuty & { over?: boolean } // over: it is happening now, and "at" is when it ends
const DOHA = 'Asia/Qatar'
function standbys(rows: Rec[], person: string): { start: number; end: number | null; airport: boolean; leave: number | null; keyed: boolean }[] {
  return rows.filter(r => r.category === 'roster' && r.meta?.person === person).flatMap(r => standbyList(r.meta).map(s => standbyTimes(s, r.meta)))
    .flatMap(t => (t.start === null ? [] : [{ start: t.start, end: t.end, airport: t.airport, leave: t.leave ?? null, keyed: !!t.keyed }]))
}
export function briefNext(rows: Rec[], person: string, now: number): BriefNext | null {
  if (!person) return null
  const all: BriefNext[] = [], base = { tz: DOHA, place: 'Doha' }
  const flight = nextDuty(rows, person, now)
  if (flight) all.push(flight)
  for (const s of standbys(rows, person)) {
    const name = s.airport ? 'Airport standby' : 'Home standby'
    if (s.start <= now && s.end !== null && s.end > now) all.push({ ...base, label: `${name} until`, at: s.end, about: false, over: true })
    if (s.start > now) all.push({ ...base, label: name, at: s.start, about: false })
    if (s.airport && s.leave !== null && s.leave > now) all.push({ ...base, label: s.keyed ? 'Pick-up for airport standby' : 'Leave home for airport standby', at: s.leave, about: !s.keyed })
  }
  return all.sort((a, b) => a.at - b.at)[0] ?? null
}
