import { getRecords } from '@/lib/records'
import { getRole } from '@/lib/role'
import { getTrainer, FOOD_BACK, FOOD_PHOTOS_PER_DAY } from '@/lib/trainer'
import AskTimes from '@/app/_components/AskTimes'
import { dayHours, kcalOn, proteinOn, heavyDuty, lastMain, missingTimes, lastRest, choicesOf, libraryOf, workoutMins, workoutName, type DayLog, addDays, asleepSince, landingCheck, restCheck, sessionName, sessionRows, targets, isStrength, feelOf, needsEasier, outsOf, placeAt, review, trendOf, weighIns } from '@/lib/trainer-plan'
import { busyFor, warmCalendar, zonesOf } from '@/lib/calendar'
import { coach, rateOf } from '@/lib/trainer-coach'
import { dutyClash, weekPlan } from '@/lib/week-plan'
import { alarmInfo } from '@/lib/alarm'
import { dutyItems } from '@/lib/calendar-plan'
import { flightsOf, history, lastDuty, readiness, weekReview } from '@/lib/trainer-score'
import { rosterPeople } from '@/lib/layover-weather'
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
    const { s, other, notes, ids } = weekPlan(role, rows, mine!, busy, now)
    const d = s.days[0]
    const id = ids[d.date]
    const day = log[d.date] ?? {}
    const place = day.spot ?? (d.home ? p.home : p.away)
    const where = placeAt(rows, me ?? '', now, 18)
    const result = (w: string, at: typeof place, date: string, log = mine!.log) => { const rows = sessionRows(p, w, at, log, date, mine!.start), x = log[date]; return { id: w, name: workoutName(p, w, x), place: at, strength: isStrength(w), rows, tz: x?.tz ?? (date === d.date ? d.tz : where(Date.parse(date + 'T12:00:00Z')).tz), time: x?.done ? x.time ?? null : null, est: w === 'X' || w === 'M' ? null : workoutMins(p, w, at, log, date, rows), feel: log[date]?.feel ?? null, mins: log[date]?.mins ?? null, hurt: log[date]?.hurt ?? [], wk: log[date]?.wk ?? null, felt: log[date]?.wk?.felt ?? (log[date]?.effort || log[date]?.feel ? feelOf(log[date]) ?? 'ok' as const : null) } }
    // Workouts on top of the day's own one, each with its own sets.
    const more = (day.more ?? []).map(x => ({ ...result(x.w!, x.place ?? place, d.date, { ...log, [d.date]: { ...x, tired: day.tired } as DayLog }), extra: x.id }))
    const recent = Object.keys(log).filter(x => log[x].done).sort().reverse().slice(0, 5)
    // Finished workouts from the last two days can still be corrected.
    const past = [1, 2].map(n => addDays(d.date, -n)).filter(x => log[x]?.done && log[x].w && log[x].w !== 'R').map(x => {
      const w = log[x].w!, at = log[x].place ?? p.home
      return { date: x, ...result(w, at, x) }
    })
    // What they may have done instead, or on top. On a recovery day the next one in line comes first.
    const nextUp = s.days.map(x => ids[x.date]).find(x => isStrength(x)), all = choicesOf(p)
    const choices = [...all.filter(w => id === 'R' && w === nextUp), ...all.filter(w => id !== 'R' || w !== nextUp)].filter(w => w !== id || w === 'X')
    const instead = day.done ? [] : choices.filter(w => w === 'X' || !day.more?.some(x => x.w === w)).map(w => result(w, place, d.date))
    const bare = { ...log, [d.date]: day.tired ? { tired: true } : {} }
    const onTop = (day.more?.length ?? 0) >= 3 ? [] : choices.filter(w => w === 'X' || !day.more?.some(x => x.w === w)).map(w => result(w, place, d.date, bare))
    // When nothing is left to sleep today: the next sleeps of the coming days.
    const ahead = s.days.slice(1).flatMap(x => x.sleeps).filter((b, i, all) => b.start > now && all.findIndex(y => y.start === b.start) === i && !d.sleeps.some(y => y.start === b.start)).sort((a, b) => a.start - b.start).slice(0, 3)
    // Travel days are shorter or longer than 24 hours, and so is their food target.
    const len = dayHours(rows, me ?? '', addDays(d.date, -125), d.date), daily = targets(p, adj), hours = len[d.date]
    const results = review(p, log, d.date, adj, len), landing = me ? landingCheck(rows, me, log, now) : null
    const rate = s.last ? rateOf(log, s.last.start) : null, napRate = s.nap ? rateOf(log, s.nap.start, 'nap') : null, aboard = me ? lastRest(rows, me, log, now) : null, restRate = aboard ? rateOf(log, aboard.at, 'rest') : null
    // Going out while on duty: the same warning as on the Calendar page.
    const duties = me ? dutyItems(rows, me, now - 32 * 86_400_000, now + 16 * 86_400_000) : []
    const flights = flightsOf(duties), far = placeAt(rows, me ?? '', now - 32 * 86_400_000, 48), said = rate?.how ?? landing?.slept ?? null
    const ready = readiness(p, log, d, sessionName(p, id), s.last, said === 'none' ? null : said, flights, now)
    const outs = outsOf(log).filter(x => x.end > now).map(x => ({ ...x, tz: where(x.start).tz, clash: dutyClash(x, duties) }))
    const hit = (date: string) => s.days.find(x => x.date === date)?.outs.some(o => outs.some(x => x.start === o.start && x.clash))
    // Everything they can tap for their own mix, with the last weights filled in.
    const library = sessionRows(p, 'M', day.done ? day.place ?? place : place, bare, d.date, mine!.start, libraryOf(p, day.done ? day.place ?? place : place, log))
    const alarm = await alarmInfo(role, rows, me, now)
    board = {
      ready, points: history(log, d.date, 28, flights, ms => far(ms).tz, now, ready.score).map(x => (daily && len[x.date] ? { ...x, goal: proteinOn(daily.protein, len[x.date]) } : x)), weekly: weekReview(p, log, d.date, adj, len),
      alarm,
      library,
      zones: zonesOf(rows, role, s.days.map(d => d.date), now), outs, notes: notes.map(n => (hit(n.date) ? { ...n, lines: n.lines.filter(l => !/still fit/.test(l)) } : n)).filter(n => n.lines.length), coach: coach(p, log, d, s.last, results, now, s.nap, aboard),
      ask: s.last && landing?.ask !== 'slept' ? { at: s.last.start, night: s.last.night, how: rate?.how ?? null, why: rate?.why ?? null } : null,
      askRest: aboard ? { ...aboard, how: restRate?.how ?? null, why: restRate?.why ?? null } : null,
      askNap: s.nap ? { at: s.nap.start, end: s.nap.end, tz: s.nap.tz, real: s.nap.real, how: napRate?.how ?? null, why: napRate?.why ?? null } : null,
      askDuty: lastDuty(duties, log, now), heavy: isStrength(id) ? heavyDuty(log, d.date) : false, woke: lastMain(log, now)?.[1] ?? null,
      now, ahead, eats: day.eats ?? [], day: d, session: result(id, log[d.date]?.done ? day.place ?? place : place, d.date), past, instead, onTop, more, go: !day.done && day.go && now - day.go < 5 * 3_600_000 ? day.go : null, cups: s.cups, partner: other, reports: reports(p, log, d.date, adj, len), nextReport: nextReport(d.date), review: results, easier: isStrength(id) && needsEasier(log, d.date),
      done: !!day.done, tired: !!day.tired, food: day.food ?? { p: 0, kcal: 0, c: 0, f: 0 }, photosLeft: FOOD_PHOTOS_PER_DAY - (day.ai ?? 0),
      targets: daily,
      // The last 7 days, for a meal that was forgotten.
      meals: daily ? Array.from({ length: FOOD_BACK }, (_, i) => addDays(d.date, -i - 1)).map(x => ({ date: x, food: log[x]?.food ?? { p: 0, kcal: 0, c: 0, f: 0 }, eats: log[x]?.eats ?? [], aim: { protein: proteinOn(daily.protein, len[x]), kcal: kcalOn(daily.kcal, len[x]), hours: len[x] ?? null } })) : [],
      aim: daily && { protein: proteinOn(daily.protein, hours), kcal: kcalOn(daily.kcal, hours), hours: hours ?? null },
      weight: p.careful ? null : { list: weighIns(log).slice(-12), perWeek: trendOf(weighIns(log, addDays(d.date, -35))), tune: mine!.tune ?? null, base: targets(p)!.kcal, goal: p.goal, now: p.weight },
      week: s.days.slice(1).map(x => ({ date: x.date, headline: x.headline, fresh: x.fresh, why: x.why, pre: x.pre, event: x.event, gym: x.gym, together: x.together, tz: x.tz, sleeps: x.sleeps, standby: x.standby, session: sessionName(p, ids[x.date]) })),
      recent: recent.map(x => ({ date: x, name: workoutName(p, log[x].w ?? 'R', log[x]), feel: feelOf(log[x]) })),
      rosterEnd: s.rosterEnd, hasRoster: !!me && !!s.rosterEnd,
      landing,
      rest: me ? restCheck(rows, me, log, now) : null,
      asleep: asleepSince(log, now),
    }
  }
  return <>{p && me ? <AskTimes items={missingTimes(rows, me, now)} /> : null}<TrainerBoard key={p ? 'on' : 'setup'} profile={p} board={board} name={me} crew={role === 'crew'} /></>
}
