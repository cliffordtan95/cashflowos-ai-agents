// 🔄 Ginger → the owner's iPhone widget. Runs on the owner's Mac, not on the server:
//   npx -y tsx --conditions=react-server --env-file=.env scripts/widget-sync.ts <in.json> <out.json>
// in.json  = the widget's current data file ("food" = photos read in a Claude chat)
// out.json = the new data file: Ginger's plan, sleep and gym times, and food.
// It adds new chat food to Ginger first (each meal once), then writes out.json.
// No AI and no API credit. Free to run as often as you like.
import { readFileSync, writeFileSync } from 'node:fs'
import { getRecords } from '@/lib/records'
import { rosterPeople } from '@/lib/layover-weather'
import { busyFor } from '@/lib/calendar'
import { getTrainer, importChatFood } from '@/lib/trainer'
import { addDays, isStrength, localDate, localHour, schedule, sessionIds, sessionName, sessionRows, targets, workoutName, type Row } from '@/lib/trainer-plan'

const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {})
const r2 = (n: number) => Math.round(n * 100) / 100
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

async function main() {
  const [src, dst] = process.argv.slice(2)
  if (!src || !dst) throw new Error('usage: widget-sync.ts <in.json> <out.json>')
  const old = obj(JSON.parse(readFileSync(src, 'utf8')))
  const chat = obj(old.food)
  const added = await importChatFood('owner', chat)

  const t = await getTrainer('owner')
  if (!t?.profile) throw new Error('The Trainer setup is not filled in yet')
  const { profile: p, log, start } = t
  const rows = await getRecords()
  const people = rosterPeople(rows), me = people.find(x => !x.role)?.person ?? '', other = people.find(x => x.role)?.person
  const now = Date.now()
  const s = schedule(rows, me, p, log, now, 8, other, start?.after, await busyFor('owner', rows, now))
  const ids = sessionIds(p, s.days, log, start)
  const goal = targets(p, t.tune?.adj)

  // Hours on the local clock, counted from 00:00 of `date` (above 24 = after midnight).
  const at = (date: string, ms: number, tz: string) => r2(days(date, localDate(ms, tz)) * 24 + localHour(ms, tz))
  const dose = (r: Row) => {
    if (r.fixed) return r.fixed
    const kg = (v: number | null) => (r.weighted && v ? `, ${v} kg` : '')
    if (r.logged.length && r.next) return `${r.next.word}: ${r.sets} x ${r.next.reps}${kg(r.next.kg)}`
    return `${r.sets} x ${r.reps}${kg(r.kg)}${r.each && r.kg ? ' each' : ''}`
  }

  const sleeps = s.days.flatMap(d => d.sleeps).sort((a, b) => a.start - b.start)
  const roster: Record<string, object> = {}, work: Record<string, object> = {}
  const yesterday = addDays(s.today, -1)
  const before = obj(obj(old.roster)[yesterday])
  if (typeof before.bed === 'number') roster[yesterday] = before // last night's bedtime
  const weekday = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })
  for (const d of s.days.slice(0, 7)) {
    const h = (ms: number, tz = d.tz) => at(d.date, ms, tz)
    const blocks = d.blocks.filter(b => b.kind !== 'gym' && b.kind !== 'out').map(b => [b.kind, h(b.start), r2(h(b.start) + (b.end - b.start) / 3_600_000)] as [string, number, number])
    const morning = blocks.filter(b => b[0] === 'sleep' && b[2] <= 14).pop()
    const up = morning?.[2] ?? 7
    // The main sleep from here on (a short nap after landing is shown apart), and the one after it.
    const ahead = sleeps.filter(b => h(b.start, b.tz) >= 10 && h(b.start, b.tz) > up)
    const main = ahead.filter(b => b.kind === 'early' || b.end - b.start >= 3 * 3_600_000)
    const bed = main[0], then = bed?.kind === 'early' ? main[1] : undefined
    const nap = ahead.find(b => b !== bed && b.kind !== 'early' && b.end - b.start < 3 * 3_600_000 && h(b.start, b.tz) < 24)
    const from = bed ? h(bed.start, bed.tz) : 23
    const to = bed ? r2(from + (bed.end - bed.start) / 3_600_000) : 31
    const id = ids[d.date]
    roster[d.date] = {
      type: d.home ? 'off' : 'away', title: d.standby ?? d.headline, note: d.city,
      ...(d.event ? { event: d.event.label, eventAt: h(d.event.at) } : {}),
      gym: d.gym === null ? null : h(d.gym), bed: from, wake: to, up, last: r2(Math.max(up + 4, Math.min(bed?.kind === 'early' ? 21 : from - 2, 22))),
      ...(bed?.kind === 'early' ? { label: 'Before flight' } : {}),
      ...(then ? { then: h(then.start, then.tz), thenDay: weekday(localDate(then.start, then.tz)) } : {}), ...(nap ? { nap: h(nap.start, nap.tz) } : {}),
      ...(from >= 34 && bed ? { sleepDay: weekday(localDate(bed.start, bed.tz)) } : {}),
      ...(d.coffee !== null ? { coffee: h(d.coffee) } : {}), blocks,
    }
    const place = d.home ? p.home : p.away
    const next = s.days.filter(x => x.date > d.date && ids[x.date] !== 'R').slice(0, 2).map(x => `${weekday(x.date)} ${sessionName(p, ids[x.date])}`)
    work[d.date] = {
      name: workoutName(p, id, log[d.date]), lift: isStrength(id), done: !!log[d.date]?.done, tired: !!log[d.date]?.tired,
      rows: id === 'X' ? [] : sessionRows(p, id, place, log, d.date, start).map(r => [r.name, dose(r)]), next: next.length ? `Next: ${next.join(', ')}` : '',
    }
  }
  const eaten: Record<string, object> = {}
  for (let i = 6; i >= 0; i--) {
    const d = addDays(s.today, -i), f = log[d]?.food
    if (f) eaten[d] = { ...f, chat: log[d].chat?.p ?? 0, chatKcal: log[d].chat?.kcal ?? 0 }
  }
  const food = Object.fromEntries(Object.entries(chat).filter(([d]) => d >= addDays(s.today, -3)))
  const out = { at: new Date().toISOString().slice(0, 19) + 'Z', roster, food, ginger: { at: new Date().toISOString().slice(0, 19) + 'Z', protein: goal?.protein ?? 0, kcal: goal?.kcal ?? 0, eaten, work } }
  const text = JSON.stringify(out)
  if (text.length > 16_000) throw new Error('The data file is too large')
  writeFileSync(dst, text)
  console.log(`OK: ${added} day(s) of chat food added to Ginger, ${Object.keys(work).length} days of plan written, ${text.length} bytes.`)
}

main().catch(e => { console.error('FAILED:', e instanceof Error ? e.message : e); process.exit(1) })
