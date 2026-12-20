import { getRecords } from '@/lib/records'
import { getRole } from '@/lib/role'
import { rosterPeople } from '@/lib/layover-weather'
import { getTrainer, FOOD_PHOTOS_PER_DAY } from '@/lib/trainer'
import { addDays, schedule, sessionIds, sessionName, sessionRows, targets, isStrength, type DayLog, type Effort } from '@/lib/trainer-plan'
import TrainerBoard, { type Board } from './TrainerBoard'
import './trainer.css'

export const dynamic = 'force-dynamic'

// How a finished workout felt: easy or hard if at least half of the exercises did.
function feelOf(d: DayLog): Effort | null {
  if (d.feel) return d.feel
  const all = Object.values(d.effort ?? {}), hard = all.filter(x => x === 'hard').length, easy = all.length - hard
  const half = (Object.keys(d.sets ?? {}).length + Object.values(d.did ?? {}).filter(Boolean).length) / 2
  return hard > 0 && hard >= half ? 'hard' : easy > 0 && easy >= half ? 'easy' : null
}

// 🏋️ Trainer: your own workouts, sleep, coffee and food for today, planned
// around your roster and pick-ups. Each login sees only its own page.
export default async function Trainer() {
  const role = (await getRole()) === 'crew' ? 'crew' : 'owner'
  const rows = await getRecords()
  const people = rosterPeople(rows)
  const me = (role === 'crew' ? people.find(p => p.role) : people.find(p => !p.role))?.person ?? null
  const other = (role === 'crew' ? people.find(p => !p.role) : people.find(p => p.role))?.person ?? null
  let mine: Awaited<ReturnType<typeof getTrainer>> = null
  try {
    mine = await getTrainer(role)
  } catch {
    return <><h1 className="ph">Trainer</h1><div className="banner">Your trainer page could not be loaded. Please try again in a minute.</div></>
  }

  const p = mine?.profile ?? null
  const now = Date.now()
  let board: Board | null = null
  if (p) {
    const log = mine!.log
    const s = schedule(rows, me ?? '', p, log, now, 7, other)
    const ids = sessionIds(p, s.days, log, mine!.start)
    const d = s.days[0]
    const id = ids[d.date]
    const place = d.home ? p.home : p.away
    const day = log[d.date] ?? {}
    const result = (w: string, at: typeof place, date: string) => ({ id: w, name: sessionName(p, w), place: at, strength: isStrength(w), rows: sessionRows(p, w, at, log, date, mine!.start), feel: log[date]?.feel ?? null, mins: log[date]?.mins ?? null })
    const recent = Object.keys(log).filter(x => log[x].done).sort().reverse().slice(0, 5)
    // Finished workouts from the last two days can still be corrected.
    const past = [1, 2].map(n => addDays(d.date, -n)).filter(x => log[x]?.done && log[x].w && log[x].w !== 'R').map(x => {
      const w = log[x].w!, at = log[x].place ?? p.home
      return { date: x, ...result(w, at, x) }
    })
    board = {
      now, day: d, session: result(id, log[d.date]?.done ? day.place ?? place : place, d.date), past, partner: other,
      done: !!day.done, tired: !!day.tired, food: day.food ?? { p: 0, kcal: 0, c: 0, f: 0 }, photosLeft: FOOD_PHOTOS_PER_DAY - (day.ai ?? 0),
      targets: targets(p),
      week: s.days.slice(1).map(x => ({ date: x.date, headline: x.headline, event: x.event, gym: x.gym, together: x.together, tz: x.tz, sleeps: x.sleeps, standby: x.standby, session: sessionName(p, ids[x.date]) })),
      recent: recent.map(x => ({ date: x, name: sessionName(p, log[x].w ?? 'R'), feel: feelOf(log[x]) })),
      rosterEnd: s.rosterEnd, hasRoster: !!me && !!s.rosterEnd,
    }
  }
  return <TrainerBoard key={p ? 'on' : 'setup'} profile={p} board={board} name={me} crew={role === 'crew'} />
}
