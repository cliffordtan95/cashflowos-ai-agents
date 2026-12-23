// 🗓️ One person's next 7 days: gym, sleep and what going out changes. The Trainer and the
// Calendar page both use this, so they can never show two different plans. No AI, no cost.
import type { Rec } from '@/lib/records'
import { rosterPeople } from '@/lib/layover-weather'
import type { Trainer, Role } from '@/lib/trainer'
import type { Item } from '@/lib/calendar-plan'
import { clock, schedule, sessionIds, type Busy, type Log, type Out } from '@/lib/trainer-plan'
import { outNotes } from '@/lib/trainer-coach'

const HOUR = 3_600_000
export function weekPlan(role: Role, rows: Rec[], t: Trainer, busy: Busy[], now: number) {
  const p = t.profile!, log = t.log, people = rosterPeople(rows)
  const me = people.find(x => (role === 'crew') === !!x.role)?.person ?? null, other = people.find(x => (role === 'crew') !== !!x.role)?.person ?? null
  const s = schedule(rows, me ?? '', p, log, now, 7, other, t.start?.after, busy)
  // The same plan with nothing on, to say in words what going out changes.
  const bare: Log = Object.fromEntries(Object.entries(log).map(([k, d]) => [k, { ...d, outs: [] }]))
  const notes = s.days.some(d => d.outs.length) ? outNotes(s.days, schedule(rows, me ?? '', p, bare, now, 7, other, t.start?.after).days) : []
  return { s, me, other, notes, ids: sessionIds(p, s.days, log, t.start) }
}

// Work never moves for a plan to go out, so say when the two touch.
export function dutyClash(out: Out, duties: Item[]): string | null {
  const d = duties.filter(x => x.kind === 'duty' && x.start !== undefined && x.end! > out.start && x.start < out.end + 3 * HOUR).sort((a, b) => a.start! - b.start!)[0]
  if (!d) return null
  const name = d.title.replace(/^[^\p{L}\d]+/u, ''), at = clock(d.start!, d.tz)
  if (/^Airport standby/.test(name)) return `You have airport standby from ${at}. Work doesn’t move, so change this time.`
  if (/^Standby/.test(name)) return `You are on standby from ${at}, so stay ready to leave.`
  return d.start! < out.end ? `This runs into work: ${name}, ${at}. Work doesn’t move, so change this time.` : `${name} is at ${at}, so leave enough time to get ready.`
}
