import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { getRecords, type Rec } from '@/lib/records'
import { getSetting, saveSetting } from '@/lib/settings'
import { rosterPeople } from '@/lib/layover-weather'
import { dohaMs, standbyList, standbyTimes, wakeOf } from '@/lib/duty'
import { backDuty, clock, placeAt } from '@/lib/trainer-plan'
import type { Role } from '@/lib/tasks'

// ⏰ The next wake-up for work, for the iPhone's own Clock app. A shortcut on the phone asks
// /api/feed/<secret>/alarm, and each wake-up is given once, so the phone never gets it twice.
// Only real times: a keyed-in pick-up or wake-up call, or a home standby. Estimates never ring.
// 3 alarms (the wake-up, then 2 and 4 minutes later) go out as one time a line, but only after that person says
// their shortcut is ready: an older one can only set a single time, and a missed alarm is worse than one alarm.
const DOHA = 'Asia/Qatar', HOUR = 3_600_000
export type Wake = { at: number; tz: string; why: string }
export type AlarmInfo = { next: (Wake & { sent: boolean }) | null; token: string | null; three: boolean }
type Cals = Record<string, { token?: string; three?: boolean }> | undefined

export function nextWake(rows: Rec[], person: string, now: number): Wake | null {
  const all: Wake[] = []
  for (const { category, status, meta: m } of rows) {
    if (m?.person !== person) continue
    if (category === 'roster') for (const sb of standbyList(m)) {
      const t = standbyTimes(sb, m)
      if (t.keyed && t.wake !== null) all.push({ at: t.wake, tz: DOHA, why: t.airport ? 'airport standby' : 'standby' })
    }
    if (category !== 'trip') continue
    const w = wakeOf(m), city = String(m.city ?? m.iata ?? 'your flight')
    if (w !== null && m.leave_doh) all.push({ at: w, tz: DOHA, why: `your flight to ${city}` })
    const bd = status === 'turnaround' ? null : backDuty(m)
    if (bd?.keyed && bd.wake !== null && dohaMs(m.return_doh) > now) all.push({ at: bd.wake, tz: placeAt(rows, person, bd.wake, 7)(bd.wake).tz, why: 'your flight home' })
  }
  return all.filter(x => x.at > now + 2 * 60_000).sort((a, b) => a.at - b.at)[0] ?? null
}

const key = (role: Role) => (role === 'crew' ? 'crew' : 'owner')
const personOf = (rows: Rec[], role: Role) => rosterPeople(rows).find(x => (role === 'crew') === !!x.role)?.person ?? null
type Sent = Record<string, number>

export async function alarmInfo(role: Role, rows: Rec[], person: string | null, now: number): Promise<AlarmInfo> {
  const [cal, sent] = await Promise.all([getSetting('cal'), getSetting('alarm')]).catch(() => [undefined, undefined])
  const next = person ? nextWake(rows, person, now) : null
  return { token: (cal as Cals)?.[key(role)]?.token ?? null, three: !!(cal as Cals)?.[key(role)]?.three, next: next && { ...next, sent: (sent as Sent | undefined)?.[key(role)] === next.at } }
}

// Whose secret this is. null: unknown.
export async function roleOfToken(token: string): Promise<Role | null> {
  if (!/^[0-9a-f]{48}$/.test(token)) return null
  const cal = (await getSetting('cal')) as Record<string, { token?: string }> | undefined
  const same = (a?: string) => !!a && a.length === token.length && timingSafeEqual(Buffer.from(a), Buffer.from(token))
  return same(cal?.owner?.token) ? 'owner' : same(cal?.crew?.token) ? 'crew' : null
}

// What the phone gets: "03:45" (or three lines of it), or "none". null: the secret is unknown.
export async function alarmFor(token: string, now = Date.now()): Promise<string | null> {
  const role = await roleOfToken(token)
  if (!role) return null
  const rows = await getRecords(), person = personOf(rows, role), w = person ? nextWake(rows, person, now) : null
  // An alarm is only a time of day, so give it within 23 hours, and only once the phone's clock is on that time.
  if (!w || w.at > now + 23 * HOUR || clock(w.at, w.tz) !== clock(w.at, placeAt(rows, person!, now, 3)(now).tz)) return 'none'
  const sent = ((await getSetting('alarm')) ?? {}) as Sent
  if (sent[key(role)] === w.at) return 'none'
  const three = !!((await getSetting('cal')) as Cals)?.[key(role)]?.three
  if (!(await saveSetting('alarm', { ...sent, [key(role)]: w.at }))) throw new Error('not saved')
  return (three ? [0, 2, 4] : [0]).map(m => clock(w.at + m * 60_000, w.tz)).join('\n')
}
