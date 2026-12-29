// 🟢 The morning readiness score and the weekly review. Plain rules over one person's own log and
// roster: no AI, no cost, nothing stored. There is no wearable, so it only uses what was logged,
// and gives no score at all when the last sleep is unknown.
import type { Item } from '@/lib/calendar-plan'
import { rateOf } from '@/lib/trainer-coach'
import { addDays, atLocal, beatFor, beatsOf, clock, lastMain, type Load, localDate as dateIn, hasDrinks, isStrength, outsOf, proteinOn, realSleeps, strengthPerWeek, targets, feelOf, type DayPlan, type LastSleep, type Lengths, type Log, type Profile, type Slept } from '@/lib/trainer-plan'

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
const span = (ms: number) => { const m = Math.round(ms / MIN / 5) * 5; return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export type Level = 'green' | 'amber' | 'red'
export type Ready = { score: number | null; level: Level | null; title: string; text: string; why: { good: boolean; text: string }[]; ease: boolean; slept: number | null; pulse: { today: number | null; usual: number | null; count: number } }
// shift: hours between the clock where it landed and Doha's.
export type Flight = { start: number; end: number; tiring: boolean; shift: number }
// One duty: flights with less than 5 hours between them, so there and back is one.
const dutiesFrom = <T extends { start: number; end: number }>(flights: T[]): T[][] => flights.reduce<T[][]>((all, f) => { const last = all[all.length - 1]; if (last && f.start - last[last.length - 1].end < 5 * HOUR) last.push(f); else all.push([f]); return all }, [])
const loadOf = (log: Log, end: number): Load | null => Object.values(log).flatMap(d => d.load ?? []).find(x => Math.abs(x.at - end) < 5 * HOUR)?.how ?? null
// The last duty, to ask how much walking and lifting it was. Never assumed: they say it.
export function lastDuty(items: Item[], log: Log, now: number): { at: number; flight: string; how: Load | null } | null {
  const flown = items.filter(x => x.start !== undefined && x.end !== undefined && x.end <= now && /-(out|back|fly)$/.test(x.id)).map(x => ({ start: x.start!, end: x.end!, title: x.title })).sort((a, b) => a.end - b.end)
  const duty = dutiesFrom(flown).pop(), end = duty?.[duty.length - 1].end
  if (!duty || !end || now - end > 36 * HOUR) return null
  return { at: end, flight: duty[0].title.replace(/^[^\p{L}\d]+/u, '') + (duty.length > 1 ? ' and back' : ''), how: loadOf(log, end) }
}
const HEAVY: Record<Load, number> = { light: 0.7, ok: 1, heavy: 1.4 }
const DOHA = 'Asia/Qatar'
const clockGap = (tz: string, ms: number) => { const m = (z: string) => { const [h, x] = clock(ms, z).split(':').map(Number); return h * 60 + x }; const g = Math.abs(m(tz) - m(DOHA)); return Math.min(g, 1440 - g) / 60 }
// The flights in a list of duties. Tiring: 6 hours or more, or most of the night.
export function flightsOf(items: Item[]): Flight[] {
  return items.filter(x => x.start !== undefined && x.end !== undefined && /-(out|back|fly)$/.test(x.id)).map(x => {
    const day0 = atLocal(dateIn(x.start!, DOHA), 0, DOHA)
    const night = [0, DAY].reduce((s, k) => s + Math.max(0, Math.min(x.end!, day0 + k + 6 * HOUR) - Math.max(x.start!, day0 + k)), 0)
    return { start: x.start!, end: x.end!, tiring: x.end! - x.start! >= 6 * HOUR || night >= 3 * HOUR, shift: x.lands ? clockGap(x.lands.tz, x.end!) : 0 }
  }).sort((a, b) => a.end - b.end)
}
const sleepRate = (log: Log, start: number): Slept | null => { const h = rateOf(log, start)?.how; return h && h !== 'none' ? h : null }

// Resting pulse, counted by hand after a long sleep. It goes with that sleep, not with a date, so changing time
// zones never makes it two or none. Usual: the middle of the last four weeks, once there are four.
export function pulseOf(log: Log, main: [number, number] | null, now: number) {
  const mine = beatFor(log, main, now), from = main ? main[0] : now - 12 * HOUR
  const old = beatsOf(log).filter(x => x !== mine && x.at < from && from - x.at < 28 * DAY).map(x => x.v).sort((a, b) => a - b)
  return { today: mine?.v ?? null, usual: old.length >= 4 ? old[Math.floor(old.length / 2)] : null, count: old.length + (mine ? 1 : 0) }
}

// The points, looked at from one moment. main: the long sleep just before it.
function points(log: Log, date: string, main: [number, number] | null, how: Slept | null, flights: Flight[], now: number) {
  const why: Ready['why'] = [], pulse = pulseOf(log, main, now)
  const real = realSleeps(log).filter(([a, b]) => b && b <= now && b > a)
  let score = 0, slept: number | null = null
  const minus = (n: number, text: string) => { score -= n; why.push({ good: false, text }) }
  // Sleep in the last 24 hours, naps too: 60 points for 7½ hours, none for 2 or less.
  if (main) {
    const h = real.reduce((s, [a, b]) => s + Math.max(0, b - Math.max(a, main[1] - DAY)), 0)
    slept = h / HOUR
    score += 60 * clamp((h / HOUR - 2) / 5.5, 0, 1)
    why.push({ good: h >= 6.5 * HOUR, text: `${span(h)} of sleep in 24 hours` })
  } else score += how === 'good' ? 52 : how === 'ok' ? 40 : 26
  score += how === 'good' ? 20 : how === 'ok' ? 12 : how === 'bad' ? 4 : 14
  if (how) why.push({ good: how === 'good', text: how === 'good' ? 'You slept well' : how === 'ok' ? 'Sleep was only okay' : 'You slept badly' })
  // The three days before.
  const t0 = main ? main[0] : now - 8 * HOUR, before = [1, 2, 3].map(n => real.reduce((s, [a, b]) => s + (a >= t0 - n * DAY && a < t0 - (n - 1) * DAY ? b - a : 0), 0)).filter(x => x >= 3 * HOUR)
  if (before.length >= 2) {
    const avg = before.reduce((a, b) => a + b, 0) / before.length
    score += 20 * clamp((avg / HOUR - 4) / 3, 0, 1)
    if (avg < 6 * HOUR) why.push({ good: false, text: `Short sleep on the days before, ${span(avg)} on average` })
  } else score += 14
  const landed = flights.filter(f => f.end <= now).pop()
  if (landed?.tiring && now - landed.end < DAY) minus(10, 'A long or overnight flight in the last day')
  const duty = dutiesFrom(flights.filter(f => f.end <= now)).pop()?.pop()
  if (duty && now - duty.end < DAY && loadOf(log, duty.end) === 'heavy') minus(8, 'A heavy duty: lots of walking and lifting')
  if (landed && landed.shift >= 4 && now - landed.end < 2 * DAY) minus(6, `The clock here is ${Math.round(landed.shift)} hours from Doha`)
  if (Object.values(log).some(x => x.land?.feel === 'drained' && x.land.at <= now && now - x.land.at < DAY)) minus(10, 'You felt drained after landing')
  if (outsOf(log).some(x => hasDrinks(x) && x.end <= now && now - x.end < 18 * HOUR)) minus(15, 'Drinks in the last day')
  const up = pulse.today && pulse.usual ? pulse.today - pulse.usual : 0
  if (up >= 6) minus(up >= 10 ? 15 : 8, `Pulse ${up} above your usual`)
  const y = log[addDays(date, -1)]
  if (y?.done && feelOf(y) === 'hard') minus(6, 'Yesterday’s workout felt hard')
  score = Math.round(clamp(score, 5, 100))
  return { score, why, slept, level: levelOf(score) }
}
export const levelOf = (score: number): Level => (score >= 70 ? 'green' : score >= 45 ? 'amber' : 'red')

export function readiness(p: Profile, log: Log, d: DayPlan, session: string, last: LastSleep | null, how: Slept | null, flights: Flight[], now: number): Ready {
  const main = lastMain(log, now), pulse = pulseOf(log, main, now), today = log[d.date] ?? {}
  if (!main && !(last && how)) return { score: null, level: null, title: 'No score yet', text: 'Log or rate your last sleep to get today’s score.', why: [], ease: false, slept: null, pulse }
  const { score, why, slept, level } = points(log, d.date, main, main ? sleepRate(log, main[0]) ?? how : how, flights, now)

  const when = d.gym ? `${session} at ${clock(d.gym, d.tz)}` : '', duty = !!d.event && /pick-up|report|standby|wake/i.test(d.event.label) || !!d.standby
  const say = (title: string, text: string, ease = false): Ready => ({ score, level, title, text, why, ease, slept, pulse })
  // Up for a long day and bed is near: no more training advice from an old score.
  const bed = d.sleeps.find(b => b.end > now)
  if (main && now - main[1] >= 13 * HOUR && bed && bed.start - now < 4 * HOUR) return say('Wind down', `${bed.start <= now ? 'It’s time to sleep.' : `Your next sleep is at ${clock(bed.start, bed.tz)}.`} You get a new score after it.`)
  if (today.done) return say('Workout done', 'Now recover: eat your protein and protect your next sleep.')
  if (!d.gym) {
    if (duty) return level === 'green' ? say('Rested for duty', 'No gym today. Save your energy for work.')
      : level === 'amber' ? say('Save your energy', 'No gym today. Take a nap before work if your day allows.')
      : say('Sleep before duty', 'Nap if you can. If you feel too tired to work safely, tell your airline before you go.')
    return say(level === 'red' ? 'Rest today' : 'Recovery day', 'No workout planned. An easy walk is enough.')
  }
  if (p.careful) return level === 'green' ? say('Gentle movement is fine', `${when}. Stop if anything feels wrong.`) : say('Take it easy', 'Rest comes first today. A short walk is enough.')
  if (today.tired) return say('Go light', `Your easier version is set: ${when}.`)
  if (level === 'green') return isLiftDay(d) ? say('Train hard', `${when}. Go for every target.`) : say('Train as planned', `${when}.`)
  if (level === 'amber') return say('Go light', `${when}, with less weight and fewer sets.`, true)
  return say('Rest today', 'Skip the hard workout. If you want to move, do the easier version.', true)
}
const isLiftDay = (d: DayPlan) => d.kind === 'strength'

// 📅 One week, Monday to Sunday: what worked and ONE thing to change.
type Key = 'log' | 'sleep' | 'protein' | 'gym' | 'weigh' | 'keep'
export type WeekReview = { from: string; to: string; soFar: boolean; fresh: boolean; facts: { name: string; value: string }[]; worked: string[]; change: { title: string; text: string } }
const mondayOf = (d: string) => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7))

function week(p: Profile, log: Log, from: string, to: string, adj: number, soFar: boolean, len: Lengths) {
  const dates: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (!(soFar && d === to && !log[d]?.slept?.length && d > from)) dates.push(d) // today's sleep may still come
  const nights = dates.map(d => realSleeps(log).filter(([a, b]) => b && dateIn(a, 'Asia/Qatar') === d)).filter(x => x.some(([a, b]) => b - a >= 3 * HOUR)).map(x => x.reduce((s, [a, b]) => s + b - a, 0))
  const avg = nights.length ? nights.reduce((a, b) => a + b, 0) / nights.length : null
  const done = [...new Set([...dates, to])].flatMap(d => [log[d], ...(log[d]?.more ?? [])]).filter(x => x?.done && x.w && x.w !== 'R')
  const lifts = done.filter(x => isStrength(x!.w) || x!.w === 'M').length, aim = Math.min(3, strengthPerWeek(p))
  // Today is not over, so its food does not count yet.
  const goal = targets(p, adj)?.protein ?? null, ate = goal ? dates.filter(d => !(soFar && d === to) && (log[d]?.food?.p ?? 0) > 0).map(d => ({ p: log[d].food!.p, goal: proteinOn(goal, len[d]) })) : []
  const hit = ate.filter(x => x.p >= x.goal * 0.9).length, low = ate.filter(x => x.p < x.goal * 0.9)
  const weighed = Object.keys(log).some(d => log[d].kg && d <= to && d > addDays(to, -10))
  const logged = dates.filter(d => { const x = log[d]; return x && (x.done || x.slept?.length || x.kg || (x.food?.p ?? 0) > 0 || x.rate?.length) }).length
  const off: Record<Key, boolean> = {
    log: nights.length < Math.min(3, Math.ceil(dates.length * 0.6)), sleep: avg !== null && nights.length >= 2 && avg < 6.5 * HOUR,
    protein: ate.length >= 2 && hit / ate.length < 0.6, gym: !soFar && aim > 0 && lifts < aim, weigh: !p.careful && !weighed, keep: false,
  }
  const key = (['log', 'sleep', 'protein', 'gym', 'weigh'] as Key[]).find(k => off[k]) ?? 'keep'
  return { dates, nights, avg, done, lifts, aim, goal, ate, hit, low, logged, off, key }
}

export function weekReview(p: Profile, log: Log, today: string, adj = 0, len: Lengths = {}): WeekReview | null {
  const mon = mondayOf(today), full = week(p, log, addDays(mon, -7), addDays(mon, -1), adj, false, len), soFar = full.logged < 3
  const from = soFar ? mon : addDays(mon, -7), to = soFar ? today : addDays(mon, -1)
  const w = soFar ? week(p, log, from, to, adj, true, len) : full
  if (w.logged < 2) return null
  const was = week(p, log, addDays(from, -7), addDays(from, -1), adj, false, len), worked: string[] = []
  const NAME: Record<Key, string> = { log: 'log every main sleep', sleep: 'sleep longer', protein: 'more protein', gym: `${w.aim} strength sessions`, weigh: 'weigh in', keep: '' }
  if (!soFar && was.logged >= 3 && was.key !== 'keep' && !w.off[was.key]) worked.push(`You did last week’s change: ${NAME[was.key]}.`)
  if (w.avg !== null && w.nights.length >= 2 && w.avg >= 7 * HOUR) worked.push(`You slept ${span(w.avg)} a day on average.`)
  if (w.aim > 0 && w.lifts >= w.aim) worked.push(`You did ${w.lifts} strength sessions.`)
  else if (w.done.length) worked.push(`You trained ${w.done.length === 1 ? 'once' : `${w.done.length} times`}.`)
  if (w.hit > 0) worked.push(`You reached your protein on ${w.hit} of ${w.ate.length} days.`)
  if (!worked.length) worked.push(`You logged ${w.logged} days. That is what makes this review possible.`)
  const short = w.goal && w.low.length ? Math.max(10, Math.round(w.low.reduce((a, b) => a + b.goal - b.p, 0) / w.low.length / 5) * 5) : 0
  const change = {
    log: { title: 'Log every main sleep', text: `You logged ${w.nights.length} of ${w.dates.length}. Sleep decides your score and your training, so this helps most. Your iPhone can do it for you: see “Log my sleep by itself”.` },
    sleep: { title: 'Sleep 30 minutes longer', text: `You averaged ${span(w.avg ?? 0)}. Most adults need 7 hours or more. Go to bed 30 minutes earlier, or add a nap on a duty day.` },
    protein: { title: `Add about ${short} g of protein on low days`, text: `You were low on ${w.low.length} of ${w.ate.length} days. Pack shakes, bars or Greek yogurt before each trip.` },
    gym: { title: `Reach ${w.aim} strength sessions`, text: `You did ${w.lifts}. Put them on your days off first. A short session still counts.` },
    weigh: { title: 'Weigh in once', text: 'Once a week, in the morning before you eat. Then your calories can follow your real progress.' },
    keep: { title: 'Change nothing', text: 'This works. Repeat it next week.' },
  }[w.key]
  const facts = [
    { name: 'Sleep a day', value: w.avg === null ? 'Not logged' : span(w.avg) },
    { name: 'Workouts', value: String(w.done.length) },
    ...(w.goal ? [{ name: 'Protein days', value: w.ate.length ? `${w.hit} of ${w.ate.length}` : 'Not logged' }] : []),
  ]
  return { from, to, soFar, fresh: !soFar && addDays(mon, 1) >= today, facts, worked: worked.slice(0, 3), change }
}

// 📊 "My data": one point a day, oldest first. null = not logged, which the charts leave empty.
export type Point = {
  date: string; score: number | null; night: number | null; nap: number // hours
  bed: [number, number] | null // the main sleep, in minutes after 12:00 on the clock where they were
  train: number; work: number; protein: number | null; pulse: number | null
  goal?: number // that day's own protein target, when a flight made the day shorter or longer
}
export function history(log: Log, today: string, days: number, flights: Flight[], tzAt: (ms: number) => string, now: number, score: number | null): Point[] {
  const real = realSleeps(log).filter(([a, b]) => b && b > a && b <= now).map(([a, b]) => ({ a, b, tz: tzAt(b), day: dateIn(b, tzAt(b)) }))
  // Time worked on board: without the crew rest they typed in, and more or less by how heavy they said it was.
  const rests = Object.values(log).flatMap(d => [d.rest?.outAt, d.rest?.backAt]).filter((x): x is [number, number] => !!x), over = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c))
  const work = dutiesFrom(flights).flatMap(g => { const how = HEAVY[loadOf(log, g[g.length - 1].end) ?? 'ok']; return g.map(f => ({ ...f, how })) })
  const beats = beatsOf(log).map(x => ({ ...x, day: dateIn(x.at, tzAt(x.at)) }))
  return Array.from({ length: days }, (_, i) => addDays(today, i - days + 1)).map(date => {
    const l = log[date] ?? {}, mine = real.filter(x => x.day === date), long = mine.filter(x => x.b - x.a >= 3 * HOUR).sort((x, y) => (y.b - y.a) - (x.b - x.a))[0]
    const d0 = atLocal(date, 0, DOHA), hours = work.reduce((s, f) => { const a = Math.max(f.start, d0), b = Math.min(f.end, d0 + DAY, now); return b > a ? s + (b - a - rests.reduce((r, [c, e]) => r + over(a, b, c, e), 0)) * f.how : s }, 0) / HOUR
    const train = [l, ...(l.more ?? [])].filter(x => x.done && x.w && x.w !== 'R').reduce((s, x) => { const f = feelOf(x); return s + (x.time ? (x.time[1] - x.time[0]) / MIN : 50) * (f === 'hard' ? 1.3 : f === 'easy' ? 0.8 : 1) }, 0)
    const t = Math.min(100, Math.round(train)), from = long ? (() => { const [h, m] = clock(long.a, long.tz).split(':').map(Number); return (h * 60 + m - 12 * 60 + 1440) % 1440 })() : 0
    return {
      date, score: date === today ? score : long ? points(log, date, [long.a, long.b], sleepRate(log, long.a), flights, long.b).score : null,
      night: long ? (long.b - long.a) / HOUR : null, nap: mine.filter(x => x !== long).reduce((s, x) => s + x.b - x.a, 0) / HOUR,
      bed: long ? [from, from + (long.b - long.a) / MIN] : null,
      train: t, work: Math.min(100 - t, Math.round(hours * 5)),
      protein: (l.food?.p ?? 0) > 0 ? Math.round(l.food!.p) : null, pulse: beats.filter(x => x.day === date).pop()?.v ?? null,
    }
  })
}
