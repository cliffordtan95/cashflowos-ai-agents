// 📅 Calendar: your roster, your phone's calendar, your dated tasks and the times you go out
// in one list, with your gym and sleep planned around them. Each login sees only its own.
import { headers } from 'next/headers'
import { getRecords, type Rec } from '@/lib/records'
import { getRole } from '@/lib/role'
import { getTrainer } from '@/lib/trainer'
import { agenda, busyOf, nudge, timeOf, warmCalendar, zonesOf } from '@/lib/calendar'
import { DOHA, type Item } from '@/lib/calendar-plan'
import { clock, localDate, outsOf, sessionName, type DayPlan } from '@/lib/trainer-plan'
import { dutyClash, weekPlan } from '@/lib/week-plan'
import { comesBack } from '@/lib/tasks'
import CalendarBoard, { type Day } from './CalendarBoard'

export const dynamic = 'force-dynamic'

const HOUR = 3_600_000
type Line = Day['items'][number] & { at: number }

export default async function Calendar() {
  const role = (await getRole()) === 'crew' ? 'crew' : 'owner', now = Date.now()
  warmCalendar(role)
  const [rows, mine] = await Promise.all([getRecords(), getTrainer(role).catch(() => null)])
  const a = await agenda(role, rows, 14, now)
  const zones = zonesOf(rows, role, a.days.map(d => d.date), now)
  const outs = new Map(outsOf(mine?.log ?? {}).map(x => [`out-${x.start}`, x]))
  const duties = [...new Map(a.days.flatMap(d => d.items).filter(x => x.kind === 'duty' && !x.id.endsWith('-lands')).map(x => [x.id, x])).values()]
  // Gym, sleep and advice for the next 7 days: exactly what the Trainer page shows.
  const plan = mine?.profile ? weekPlan(role, rows, mine, busyOf(a.days.slice(0, 8), now), now) : null
  // Each sleep once, under the date it really starts (after midnight = the next day).
  const told = new Set<number>()
  const planned = (d: DayPlan): (Line & { date: string })[] => {
    const night = d.coffee !== null && d.coffee > now ? d.sleeps.find(b => b.start > d.coffee! && b.end - b.start >= 1.9 * HOUR) : undefined
    const tag = (tz: string) => (tz === DOHA ? '' : 'Local time there')
    const sleeps = d.sleeps.filter(b => !told.has(b.start) && !!told.add(b.start)).map(b => ({
      date: [localDate(b.start, b.tz), a.today].sort()[1],
      id: `sleep-${b.start}`, kind: 'plan' as const, at: b.start, time: clock(b.start, b.tz), away: false, task: null, edit: null, out: null,
      title: `😴 ${b.end - b.start < 4 * HOUR && b.kind !== 'early' ? 'Nap' : 'Sleep'} until ${clock(b.end, b.tz)}${b.kind === 'early' ? ', before duty' : ''}`,
      note: [tag(b.tz), b === night ? `Last coffee ${clock(d.coffee!, d.tz)}` : ''].filter(Boolean).join('. ') || null,
    }))
    const gone = !!mine!.log[d.date]?.done
    return d.gym === null || gone ? sleeps : [...sleeps, { date: d.date, id: `gym-${d.date}`, kind: 'plan' as const, at: d.gym, time: clock(d.gym, d.tz), title: `🏋️ ${sessionName(mine!.profile!, plan!.ids[d.date])}`, note: [tag(d.tz), d.together && plan!.other ? `Together with ${plan!.other}` : ''].filter(Boolean).join('. ') || null, away: false, task: null, edit: null, out: null }]
  }
  // What the edit box starts with, for the things they added themselves.
  const raw = (id?: number) => { const r = id ? rows.find((x: Rec) => x.id === id && x.category === 'task') : undefined; return r ? { title: r.title, due: String(r.due_date ?? a.today).slice(0, 10), time: typeof r.meta?.time === 'string' ? r.meta.time : '', both: r.meta?.for === 'both', monthly: !!comesBack(r, rows, a.today) } : null }
  const line = (x: Item): Line => {
    const o = outs.get(x.id)
    return {
      id: x.id, kind: x.kind, title: o ? `${x.title}, back ${clock(o.end, x.tz)}` : x.title, note: x.note ?? null, time: timeOf(x, a.today), away: x.start !== undefined && x.tz !== DOHA, task: x.task ?? null, edit: raw(x.task),
      out: o ? { start: o.start, day: localDate(o.start, x.tz), from: clock(o.start, x.tz), to: clock(o.end, x.tz), what: o.what } : null,
      at: x.start === undefined || (x.kind === 'task' && x.date < a.today) ? 0 : x.start,
    }
  }
  const extra = plan ? plan.s.days.flatMap(planned) : []
  const days: Day[] = a.days.map(d => {
    const p = plan?.s.days.find(x => x.date === d.date), here = d.items.filter(x => outs.has(x.id))
    const clash = here.flatMap(x => { const c = dutyClash(outs.get(x.id)!, duties); return c ? [c] : [] })
    const notes = plan?.notes.find(n => n.date === d.date)?.lines ?? []
    const later = here.length && plan && !p ? ['Your gym and sleep are planned around this from 7 days before.'] : []
    // "Still fit" is no comfort next to a clash with work.
    const advice = [...clash, ...(clash.length ? notes.filter(n => !/still fit/.test(n)) : notes), ...later]
    const items = [...d.items.map(line), ...extra.filter(x => x.date === d.date).map(({ date: _d, ...x }) => x)].sort((x, y) => x.at - y.at)
    return { date: d.date, free: d.free, zones: zones[d.date], advice: [...new Set(advice)], items: items.map(({ at: _at, ...x }) => x) }
  })
  const host = (await headers()).get('host') ?? 'ginger-ai-agents.vercel.app'
  return (
    <CalendarBoard
      crew={role === 'crew'} today={a.today} nudge={nudge(a)} links={a.links} trainer={!!plan}
      feed={a.feed ? `webcal://${host}/api/feed/${a.feed}.ics` : null} days={days}
    />
  )
}
