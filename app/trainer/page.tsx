import { getRecords } from '@/lib/records'
import { getRole } from '@/lib/role'
import { rosterPeople } from '@/lib/layover-weather'
import { getTrainer, FOOD_PHOTOS_PER_DAY } from '@/lib/trainer'
import { addDays, asleepSince, landingCheck, restCheck, schedule, sessionIds, sessionName, sessionRows, targets, isStrength, feelOf, needsEasier, outsOf, type Log, review, trendOf, weighIns } from '@/lib/trainer-plan'
import { busyFor, warmCalendar } from '@/lib/calendar'
import { coach, outNotes, rateOf } from '@/lib/trainer-coach'
import { nextReport, reports } from '@/lib/trainer-report'
import TrainerBoard, { type Board } from './TrainerBoard'
import './trainer.css'

export const dynamic = 'force-dynamic'

// 🏋️ Trainer: your own workouts, sleep, coffee and food for today, planned
// around your roster and pick-ups. Each login sees only its own page.
export default async function Trainer() {
  const role = (await getRole()) === 'crew' ? 'crew' : 'owner'
  const early = getTrainer(role) // asked together with the roster; checked below
  early.catch(() => {})
  warmCalendar(role)
  const rows = await getRecords()
  const people = rosterPeople(rows)
  const me = (role === 'crew' ? people.find(p => p.role) : people.find(p => !p.role))?.person ?? null
  const other = (role === 'crew' ? people.find(p => !p.role) : people.find(p => p.role))?.person ?? null
  let mine: Awaited<ReturnType<typeof getTrainer>> = null
  try {
    mine = await early
  } catch {
    return <><h1 className="ph">Trainer</h1><div className="banner">Your trainer page could not be loaded. Please try again in a minute.</div></>
  }

  const p = mine?.profile ?? null
  const now = Date.now()
  let board: Board | null = null
  if (p) {
    const log = mine!.log, adj = mine!.tune?.adj ?? 0
    const busy = await busyFor(role, rows, now)
    const s = schedule(rows, me ?? '', p, log, now, 7, other, mine!.start?.after, busy)
    // The same plan with nothing on, to say in words what going out changes.
    const bare: Log = Object.fromEntries(Object.entries(log).map(([k, d]) => [k, { ...d, outs: [] }]))
    const notes = s.days.some(d => d.outs.length) ? outNotes(s.days, schedule(rows, me ?? '', p, bare, now, 7, other, mine!.start?.after).days) : []
    const ids = sessionIds(p, s.days, log, mine!.start)
    const d = s.days[0]
    const id = ids[d.date]
    const place = d.home ? p.home : p.away
    const day = log[d.date] ?? {}
    const result = (w: string, at: typeof place, date: string) => ({ id: w, name: sessionName(p, w), place: at, strength: isStrength(w), rows: sessionRows(p, w, at, log, date, mine!.start), feel: log[date]?.feel ?? null, mins: log[date]?.mins ?? null, hurt: log[date]?.hurt ?? [], wk: log[date]?.wk ?? null, felt: log[date]?.wk?.felt ?? (log[date]?.effort || log[date]?.feel ? feelOf(log[date]) ?? 'ok' as const : null) })
    const recent = Object.keys(log).filter(x => log[x].done).sort().reverse().slice(0, 5)
    // Finished workouts from the last two days can still be corrected.
    const past = [1, 2].map(n => addDays(d.date, -n)).filter(x => log[x]?.done && log[x].w && log[x].w !== 'R').map(x => {
      const w = log[x].w!, at = log[x].place ?? p.home
      return { date: x, ...result(w, at, x) }
    })
    // On a recovery day: what they may have done instead, so it can still be saved.
    const nextUp = s.days.map(x => ids[x.date]).find(x => isStrength(x)) ?? 'A'
    const extra = id !== 'R' ? [] : (p.careful ? ['G'] : [nextUp, 'W']).map(w => result(w, place, d.date))
    // When nothing is left to sleep today: the next sleeps of the coming days.
    const ahead = s.days.slice(1).flatMap(x => x.sleeps).filter((b, i, all) => b.start > now && all.findIndex(y => y.start === b.start) === i && !d.sleeps.some(y => y.start === b.start)).sort((a, b) => a.start - b.start).slice(0, 3)
    const results = review(p, log, d.date, adj), landing = me ? landingCheck(rows, me, log, now) : null
    const rate = s.last ? rateOf(log, s.last.start) : null
    board = {
      outs: outsOf(log).filter(x => x.end > now), notes, coach: coach(p, log, d, s.last, results, now),
      ask: s.last && landing?.ask !== 'slept' ? { at: s.last.start, night: s.last.night, how: rate?.how ?? null, why: rate?.why ?? null } : null,
      now, ahead, eats: day.eats ?? [], day: d, session: result(id, log[d.date]?.done ? day.place ?? place : place, d.date), past, extra, partner: other, reports: reports(p, log, d.date, adj), nextReport: nextReport(d.date), review: results, easier: isStrength(id) && needsEasier(log, d.date),
      done: !!day.done, tired: !!day.tired, food: day.food ?? { p: 0, kcal: 0, c: 0, f: 0 }, photosLeft: FOOD_PHOTOS_PER_DAY - (day.ai ?? 0),
      targets: targets(p, adj),
      weight: p.careful ? null : { list: weighIns(log).slice(-12), perWeek: trendOf(weighIns(log, addDays(d.date, -35))), tune: mine!.tune ?? null, base: targets(p)!.kcal, goal: p.goal, now: p.weight },
      week: s.days.slice(1).map(x => ({ date: x.date, headline: x.headline, event: x.event, gym: x.gym, together: x.together, tz: x.tz, sleeps: x.sleeps, standby: x.standby, session: sessionName(p, ids[x.date]) })),
      recent: recent.map(x => ({ date: x, name: sessionName(p, log[x].w ?? 'R'), feel: feelOf(log[x]) })),
      rosterEnd: s.rosterEnd, hasRoster: !!me && !!s.rosterEnd,
      landing,
      rest: me ? restCheck(rows, me, log, now) : null,
      asleep: asleepSince(log, now),
    }
  }
  return <TrainerBoard key={p ? 'on' : 'setup'} profile={p} board={board} name={me} crew={role === 'crew'} />
}
