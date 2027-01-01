import 'server-only'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { rosterPeople } from '@/lib/layover-weather'
import { getSetting, saveSetting } from '@/lib/settings'
import { whoOf, isDone, type Role } from '@/lib/tasks'
import { addDays, atLocal, clock, localDate, placeAt } from '@/lib/trainer-plan'
import { getTrainer } from '@/lib/trainer'
import { outsOf, type Busy } from '@/lib/trainer-plan'
import { DOHA, dutyItems, readIcs, writeIcs, type Item } from '@/lib/calendar-plan'

// 📅 Calendar, both ways. No AI and no API credit.
//   Ginger → phone: /api/feed/<secret>.ics, which the iPhone subscribes to. Only that
//     person's own roster and the tasks they are on. The secret can be replaced.
//   phone → Ginger: up to 3 calendar links the person pasted. Read when a page or the
//     brief needs them, never stored. Each person only ever gets their own.
// Kept in the settings row (getRecords() leaves it out): meta.cal.owner / meta.cal.crew.
const DAY = 86_400_000
const MAX_LINKS = 3
type Link = { url: string; name: string }
type Cal = { token?: string; links?: Link[]; three?: boolean } // three: this phone's alarm shortcut can take 3 times (lib/alarm.ts)
type Result = { ok: boolean; message?: string }
const key = (role: Role) => (role === 'crew' ? 'crew' : 'owner')

export async function getCal(role: Role): Promise<Cal> {
  return ((await getSetting('cal')) as Record<string, Cal> | undefined)?.[key(role)] ?? {}
}
async function saveCal(role: Role, cal: Cal): Promise<Result> {
  const all = ((await getSetting('cal')) ?? {}) as Record<string, Cal>
  return (await saveSetting('cal', { ...all, [key(role)]: cal })) ? { ok: true } : { ok: false, message: 'Could not save. Please try again.' }
}

// Only real calendar services, so this can never be used to reach anything else.
function cleanLink(v: unknown): string | null {
  try {
    const u = new URL(String(v ?? '').trim().replace(/^webcals?:/i, 'https:'))
    const good = ['calendar.google.com', 'outlook.live.com', 'outlook.office365.com'].includes(u.hostname) || /^[\w-]+\.icloud\.com$/.test(u.hostname)
    return good && u.protocol === 'https:' && !u.port && !u.username && u.href.length < 600 ? u.href : null
  } catch { return null }
}
// The last read is kept in the server's memory for 5 minutes (never saved), so opening
// a few pages in a row doesn't wait for the phone calendar each time.
const recent = new Map<string, { at: number; text: Promise<string | null> }>()
function readRecent(url: string): Promise<string | null> {
  const old = recent.get(url)
  if (old && Date.now() - old.at < 5 * 60_000) return old.text
  const text = read(url)
  if (recent.size > 20) recent.clear()
  recent.set(url, { at: Date.now(), text })
  text.then(t => { if (!t) recent.delete(url) }, () => recent.delete(url))
  return text
}
// Start reading before the rest of the page is ready.
export function warmCalendar(role: Role) { getCal(role).then(c => c.links?.forEach(l => void readRecent(l.url))).catch(() => {}) }

async function read(url: string): Promise<string | null> {
  try {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(7000) })
      if (r.status >= 300 && r.status < 400) {
        const next = cleanLink(new URL(r.headers.get('location') ?? '', url).href)
        if (!next) return null
        url = next
        continue
      }
      if (!r.ok || Number(r.headers.get('content-length') ?? 0) > 5_000_000) return null
      const text = await r.text()
      return text.length < 5_000_000 && text.includes('BEGIN:VCALENDAR') ? text : null
    }
  } catch { /* slow or offline: shown as "could not be read" */ }
  return null
}

export async function calendarWrite(role: Role, b: any): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const cal = await getCal(role), links = cal.links ?? []
  switch (b?.op) {
    case 'feed': // switch on, or a new secret address (the old one stops working)
      return saveCal(role, { ...cal, token: randomBytes(24).toString('hex') })
    case 'feedOff':
      return saveCal(role, { links, three: cal.three })
    case 'three': // 3 alarms, 2 minutes apart: switched on once the shortcut on that phone is ready for it
      return saveCal(role, { ...cal, three: b.on === true })
    case 'link': {
      const url = cleanLink(b.url)
      if (!url) return { ok: false, message: 'That is not a calendar link I can use. It should start with webcal:// (iPhone) or https://calendar.google.com.' }
      if (links.some(l => l.url === url)) return { ok: false, message: 'That calendar is already connected.' }
      if (links.length >= MAX_LINKS) return { ok: false, message: `That's ${MAX_LINKS} calendars already. Remove one first.` }
      const text = await read(url)
      if (!text) return { ok: false, message: 'I could not open that calendar. Check that Public Calendar is on, then copy the link again.' }
      return saveCal(role, { ...cal, links: [...links, { url, name: readIcs(text, 0, 0, DOHA).name || 'Phone calendar' }] })
    }
    case 'unlink':
      return saveCal(role, { ...cal, links: links.filter((_, i) => i !== Number(b.index)) })
    default:
      return { ok: false, message: 'Unknown action.' }
  }
}

const personOf = (rows: Rec[], role: Role) => rosterPeople(rows).find(x => (role === 'crew') === !!x.role) ?? null
// Tasks with a date that this person is on: their own list and the shared one.
function taskItems(rows: Rec[], role: Role, tzOf: (date: string) => string): Item[] {
  const mine = role === 'crew' ? 'partner' : 'owner'
  return rows.filter(r => r.category === 'task' && r.due_date && (whoOf(r) === 'both' || whoOf(r) === mine)).map(r => {
    const date = String(r.due_date).slice(0, 10), tz = tzOf(date), t = /^(\d{2}):(\d{2})$/.exec(String(r.meta?.time ?? ''))
    const start = t ? atLocal(date, Number(t[1]) + Number(t[2]) / 60, tz) : undefined
    return { id: `task-${r.id}`, kind: 'task' as const, title: r.title, tz, date, task: r.id, done: isDone(r), ...(start === undefined ? { last: date } : { start, end: start + DAY / 48 }) }
  })
}

// The .ics file behind a secret address, or null when the secret is unknown.
export async function feedFor(token: string): Promise<string | null> {
  if (!/^[0-9a-f]{48}$/.test(token)) return null
  for (const role of ['owner', 'crew'] as const) {
    const real = (await getCal(role)).token
    if (!real || real.length !== token.length || !timingSafeEqual(Buffer.from(real), Buffer.from(token))) continue
    const rows = await getRecords(), me = personOf(rows, role), now = Date.now(), from = now - 31 * DAY
    const tasks = taskItems(rows, role, () => DOHA).filter(x => !x.done && x.date >= localDate(from, DOHA)).map(x => ({ ...x, note: 'Tick it off in Ginger, Tasks.' })) // a done one leaves the phone too
    const outs: Item[] = await getTrainer(role).then(t => outsOf(t?.log ?? {})).then(l => l.filter(x => x.end > from).map(x => ({ id: `out-${x.start}`, kind: 'event' as const, title: x.what || 'Going out', tz: DOHA, date: localDate(x.start, DOHA), start: x.start, end: x.end })))
    return writeIcs('Ginger', [...(me ? dutyItems(rows, me.person, from, now + 120 * DAY) : []), ...outs, ...tasks], now)
  }
  return null
}

export type AgendaDay = { date: string; items: Item[]; free: boolean }
export type Agenda = { today: string; tz: string; days: AgendaDay[]; links: { name: string; ok: boolean }[]; feed: string | null }
export async function agenda(role: Role, rows: Rec[], days: number, now = Date.now()): Promise<Agenda> {
  const me = personOf(rows, role), cal = await getCal(role)
  const where = placeAt(rows, me?.person ?? '', now, days + 2), tz = where(now).tz, today = localDate(now, tz)
  const tzOf = (date: string) => where(Date.parse(date + 'T09:00:00Z')).tz
  const from = now - 3 * DAY, to = now + (days + 1) * DAY
  const phone = await Promise.all((cal.links ?? []).map(async l => {
    const text = await readRecent(l.url)
    try { return { name: l.name, ok: !!text, items: text ? readIcs(text, from, to, tz).items.map(x => { // shown on the clock of where they are then
      if (x.start === undefined) return x
      const z = where(x.start).tz
      return { ...x, tz: z, date: localDate(x.start, z) }
    }) : [] } } catch { return { name: l.name, ok: false, items: [] as Item[] } }
  }))
  // Times they said they are going out (Trainer page). Only ever their own.
  const outs: Item[] = await getTrainer(key(role)).then(t => outsOf(t?.log ?? {})).catch(() => []).then(l => l.filter(x => x.end > from && x.start < to)
    .map(x => { const z = where(x.start).tz; return { id: `out-${x.start}`, kind: 'event' as const, title: x.what || 'Going out', tz: z, date: localDate(x.start, z), start: x.start, end: x.end } }))
  const all = [...(me ? dutyItems(rows, me.person, from, to) : []), ...outs, ...phone.flatMap(p => p.items), ...taskItems(rows, role, tzOf).filter(x => !x.done)]
  // A flight that lands on a later day also shows on that day, so it never looks empty.
  for (const x of [...all]) if (x.lands && localDate(x.end!, x.lands.tz) !== x.date)
    all.push({ id: `${x.id}-lands`, kind: 'duty', title: `🛬 Land in ${x.lands.city}`, date: localDate(x.end!, x.lands.tz), start: x.end, end: x.end, tz: x.lands.tz })
  const order = (x: Item) => (x.start === undefined ? '' : clock(x.start, x.tz))
  const list = Array.from({ length: days }, (_, i) => addDays(today, i)).map(date => {
    const items = all.filter(x => (x.start !== undefined ? x.date === date : x.date <= date && x.last! >= date) || (date === today && x.kind === 'task' && x.date < today)).sort((a, b) => order(a).localeCompare(order(b)))
    return { date, items, free: !items.length && where(Date.parse(date + 'T09:00:00Z')).home && (!me || date <= me.end) }
  })
  return { today, tz, days: list, links: phone.map(({ name, ok }) => ({ name, ok })), feed: cal.token ?? null }
}

// The time zone they are in on a day: one, or one for each hour of a day with a flight.
export function zonesOf(rows: Rec[], role: Role, dates: string[], now = Date.now()): Record<string, string[]> {
  const where = placeAt(rows, personOf(rows, role)?.person ?? '', now, dates.length + 2)
  return Object.fromEntries(dates.map(d => {
    const noon = Date.parse(d + 'T12:00:00Z'), all = [...new Set([-24, -12, -6, 0, 6, 12, 24].map(h => where(noon + h * 3_600_000).tz))]
    return [d, all.length === 1 ? all : Array.from({ length: 24 }, (_, h) => all.find(z => where(atLocal(d, h, z)).tz === z) ?? where(noon).tz)]
  }))
}

// What the Trainer has to plan around: timed things from the phone calendar and tasks with a time.
// Sleep and gym entries are left out, or the plan would move away from itself. Never waits long.
export async function busyFor(role: Role, rows: Rec[], now = Date.now()): Promise<Busy[]> {
  const slow = new Promise<null>(r => setTimeout(() => r(null), 3000))
  const a = await Promise.race([agenda(role, rows, 8, now).catch(() => null), slow])
  return busyOf(a?.days ?? [], now)
}
// The same, from an agenda that is already there (it needs 8 days).
export function busyOf(days: AgendaDay[], now: number): Busy[] {
  const seen = new Set<string>()
  return days.flatMap(d => d.items).filter(x => (x.kind === 'event' || x.kind === 'task') && !x.id.startsWith('out-') && !x.done && x.start !== undefined && !/\b(sleep|nap|gym|workout|training|flight|standby|layover|QR ?\d{2,4})\b/i.test(x.title))
    .map(x => ({ start: x.start!, end: Math.max(x.end ?? 0, x.start! + 30 * 60_000), what: x.title, cal: true }))
    .filter(x => x.end - x.start <= 14 * 3_600_000 && x.end > now - DAY && !seen.has(`${x.start}${x.what}`) && !!seen.add(`${x.start}${x.what}`))
}

const dayName = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
export const timeOf = (x: Item, today: string) => (x.kind === 'task' && x.date < today ? 'Overdue' : x.start === undefined ? 'All day' : clock(x.start, x.tz))
// One small push to plan something, on the first empty day at home.
export function nudge(a: Agenda): string {
  const free = a.days.slice(0, 7).find(d => d.free)
  if (!free) return ''
  return free.date === a.today ? 'Nothing is planned today. What is one thing you want to get done?' : `${dayName(free.date)} is still empty. What is one thing you want to do that day?`
}
// For the Telegram morning brief.
export async function calendarBrief(role: Role, rows: Rec[]): Promise<string> {
  const a = await agenda(role, rows, 7), safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const line = (x: Item) => `• ${timeOf(x, a.today)}  ${safe(x.title)}${x.start !== undefined && x.tz !== DOHA ? ' (local time)' : ''}`
  const next = a.days.slice(1, 4).filter(d => d.items.length)
  const push = nudge(a)
  return [
    `📅 <b>Today, ${dayName(a.today)}</b>\n${a.days[0].items.slice(0, 12).map(line).join('\n') || '• Nothing planned'}`,
    next.length ? `<b>Coming up</b>\n${next.map(d => `${dayName(d.date)}\n${d.items.slice(0, 5).map(line).join('\n')}`).join('\n')}` : '',
    push ? `✍️ ${push} Add it in Ginger → Calendar.` : '',
    a.links.some(l => !l.ok) ? '⚠️ I could not read one of your phone calendars this morning.' : '',
  ].filter(Boolean).join('\n\n')
}
