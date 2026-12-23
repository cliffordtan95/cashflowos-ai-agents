// 💬 Ginger's side of the feedback, and what a plan to go out changes. Pure rules over one
// person's own log and plan: no AI, no cost, nothing stored.
import { workoutName, gymBase, learnPace, addDays, clock, feelOf, learnHabits, realSleeps, type DayPlan, type LastSleep, type Log, type Profile, type Rate, type Review, type RestAsk, hasDrinks } from '@/lib/trainer-plan'

const MIN = 60_000, HOUR = 60 * MIN
const span = (ms: number) => { const m = Math.round(ms / MIN / 5) * 5; return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export const rateOf = (log: Log, start: number, kind: 'nap' | 'rest' | '' = ''): Rate | null => Object.values(log).flatMap(d => d.rate ?? []).filter(r => (r.rest ? 'rest' : r.nap ? 'nap' : '') === kind && Math.abs(r.at - start) < 3 * HOUR).pop() ?? null

export type Coach = { sleep: string[]; gym: string[]; learnt: { what: 'sleep' | 'gym' | 'nap'; text: string }[]; easy: boolean }
export function coach(p: Profile, log: Log, day: DayPlan, last: LastSleep | null, results: Review, now: number, nap: LastSleep | null = null, rest: RestAsk | null = null): Coach {
  const sleep: string[] = [], gym: string[] = [], h = learnHabits(log, '9999')
  const rate = last ? rateOf(log, last.start) : null, len = last?.real ? last.end - last.start : null

  if (last && len !== null) sleep.push(`You slept ${span(len)}, ${clock(last.start, last.tz)} to ${clock(last.end, last.tz)}.${len < 5.5 * HOUR ? ' That is short.' : len >= 7 * HOUR ? ' That is a good length.' : ''}`)
  if (rate) sleep.push(rate.how === 'good' ? 'You slept well, so your sleep times stay as they are.'
    : rate.why === 'late' ? 'Couldn’t fall asleep? Get up for 15 minutes in dim light, then try again. If it happens again soon, your bedtime moves later.'
    : rate.why === 'early' ? 'Woke too early? Keep the room dark and skip your phone. If it happens again soon, your bedtime moves earlier.'
    : rate.why === 'short' ? 'Not long enough? If it happens again soon, your nights get longer where your roster allows.'
    : rate.why === 'broken' ? 'Broken sleep? A cool, dark room, earplugs and no coffee after your cut-off time help most. If it goes on for weeks, or you snore heavily, talk to a doctor.'
    : 'Thanks, noted. Pick a reason below and Ginger can change your sleep times to suit you.')
  const napped = nap ? rateOf(log, nap.start, 'nap') : null
  if (nap && napped) sleep.push(napped.how === 'none' ? 'No nap before duty? On board, take your crew rest as sleep, and go to bed early after landing.'
    : napped.how === 'good' ? 'Your nap before duty went well, so it stays as it is.'
    : napped.why === 'late' ? 'Couldn’t fall asleep for your nap? Lying down in a dark room still helps. If it happens again, your naps before duty start later.'
    : napped.why === 'early' ? 'Woke early from your nap? If it happens again, your naps before duty get a little shorter.'
    : napped.why === 'short' ? 'Nap not long enough? If it happens again, your naps before duty start earlier.'
    : napped.why === 'broken' ? 'Broken nap? Try earplugs, an eye mask and your phone on silent with only the alarm on.'
    : 'Thanks, noted. Pick what was wrong with your nap and Ginger can change the next ones.')
  const aboard = rest ? rateOf(log, rest.at, 'rest') : null
  if (rest && aboard) sleep.push(aboard.how === 'none' ? 'No rest on board, so your nap after landing is an hour longer where your day allows. Sleep as soon as you can.'
    : aboard.how === 'good' ? 'Good rest on board, so your nap after landing stays as planned.'
    : `${aboard.how === 'bad' ? 'Bad rest on board, so your nap after landing is 30 minutes longer where your day allows.' : 'Your rest on board was okay, so your nap after landing stays as planned.'}${aboard.why === 'late' ? ' Next time, no coffee in the 6 hours before your rest, and no phone in the bunk.' : aboard.why === 'broken' ? ' Next time, try earplugs, an eye mask and an extra layer: bunks are noisy and cold.' : ''}`)
  const week = realSleeps(log).filter(([a, b]) => b && b - a >= 3 * HOUR && a > now - 7 * 24 * HOUR)
  if (week.length >= 3) {
    const avg = week.reduce((s, [a, b]) => s + b - a, 0) / week.length
    sleep.push(`Your last ${week.length} long sleeps were ${span(avg)} on average. ${avg < 6.5 * HOUR ? 'Most adults need 7 hours or more, so protect your next night off.' : 'Keep that up.'}`)
  } else if (!sleep.length) sleep.push('Tap “Going to sleep” and “I’m up” around your sleeps, and Ginger can tell you how you are really sleeping.')

  const done = Object.keys(log).filter(d => log[d].done && log[d].w !== 'R' && d <= day.date && d >= addDays(day.date, -4)).sort().pop()
  if (done) {
    const l = log[done], items = results.items.filter(x => x.date === done), up = items.filter(x => x.word === 'Up'), down = items.filter(x => x.word === 'Down'), felt = feelOf(l)
    gym.push(`${done === day.date ? 'Today' : 'Last time'} you finished ${workoutName(p, l.w!, l)}${felt ? ` and most of it felt ${felt}` : ''}. ${up.length ? `${up.slice(0, 2).map(x => x.name).join(' and ')} ${up.length > 2 ? `and ${plural(up.length - 2, 'more')} go` : up.length > 1 ? 'go' : 'goes'} up next time.` : items.length ? 'Same targets next time until every set is complete.' : 'Well done.'}`)
    if (l.time) gym.push(`You trained ${clock(l.time[0], l.tz ?? day.tz)} to ${clock(l.time[1], l.tz ?? day.tz)}, ${span(l.time[1] - l.time[0])}.`)
    if (down.length) gym.push(`${down.map(x => x.name).slice(0, 2).join(' and ')}: lighter next time, to build back up with good form.`)
    // What they said about the whole workout. When it has just changed the plan, "Changed for you" says so.
    const was = learnHabits(log, done), again = 'Say it again after your next workout and Ginger will'
    if (l.wk?.felt === 'hard' && !up.length) gym.push('It felt hard, so nothing gets heavier yet. Sleep and protein help you recover.')
    if (l.wk?.size === 'long' && was.size === h.size && h.size > -1) gym.push(`Too long? ${again} take one set off each exercise.`)
    if (l.wk?.size === 'short' && was.size === h.size && h.size < 1) gym.push(`Too short? ${again} add a set to the first two exercises.`)
    if (l.wk?.time === 'early' && was.gymShift === h.gymShift) gym.push(`Too early in the day? ${again} move your gym time later.`)
    if (l.wk?.time === 'late' && was.gymShift === h.gymShift) gym.push(`Too late in the day? ${again} move your gym time earlier.`)
    if (l.hurt?.length) gym.push(`${l.hurt.join(', ')} hurt. Leave it out until it feels normal, and see a doctor or physio if it stays.`)
  }
  const pace = learnPace(p, log, addDays(day.date, 1))
  if (pace > 1.1) gym.push(`Your real workouts take about ${Math.round((pace - 1) * 20) * 5}% longer than planned, so yours are made shorter to fit your gym time.`)
  if (pace < 0.9) gym.push('You train faster than planned, so a little more fits in your gym time.')
  const left = p.days - results.workouts
  gym.push(results.workouts ? `${plural(results.workouts, 'workout')} in the last 7 days${results.extra ? `, plus ${plural(results.extra, 'extra one')}` : ''}. ${left > 0 ? `Your aim is ${p.days}, so ${left} more to go.` : 'That is your full week, so rest counts now.'}` : 'No workouts in the last 7 days. Start with the first two exercises. Short still counts.')
  const poor = (len !== null && len < 5.5 * HOUR) || rate?.how === 'bad'
  const easy = poor && !log[day.date]?.done && !log[day.date]?.tired && day.gym !== null
  const learnt: Coach['learnt'] = []
  if (h.sleepWhy) learnt.push({ what: 'sleep', text: h.sleepWhy })
  if (h.napWhy) learnt.push({ what: 'nap', text: h.napWhy })
  const usual = h.usual !== null && Math.abs(h.usual - gymBase(p)) >= 1 ? `At home you usually start training around ${String(Math.floor(h.usual)).padStart(2, '0')}:${String(Math.round((h.usual % 1) * 60)).padStart(2, '0')}, so your gym time aims for that where your day allows.` : ''
  const why = [h.gymWhy, usual, h.timeWhy].filter(Boolean).join(' ')
  if (why) learnt.push({ what: 'gym', text: why })
  return { sleep, gym, learnt, easy }
}

// What going out changes, in words: this plan next to the one without it.
export type OutNote = { date: string; lines: string[] }
export function outNotes(plan: DayPlan[], without: DayPlan[]): OutNote[] {
  const said = new Set<string>()
  return plan.flatMap((d, k) => {
    // The day after drinks counts too: the gym waits.
    if (!d.outs.length) {
      const w = plan[k - 1]?.outs.some(hasDrinks) ? without.find(x => x.date === d.date && x.tz === d.tz) : null
      if (!w || w.gym === null || (d.gym !== null && Math.abs(d.gym - w.gym) < 10 * MIN)) return []
      return [{ date: d.date, lines: [d.gym === null ? 'No gym the day after drinks. That workout moves to your next free day.' : `Gym ${clock(d.gym, d.tz)} instead of ${clock(w.gym, d.tz)}, the day after drinks.`] }]
    }
    const i = without.findIndex(x => x.date === d.date && x.tz === d.tz), w = without[i], lines: string[] = []
    if (!w) return []
    // The night before counts too: something early moves it.
    const near = (s: { start: number; end: number }) => d.outs.some(o => s.end > o.start - 6 * HOUR && s.start < o.end + 12 * HOUR)
    const old = [...(without[i - 1]?.sleeps ?? []), ...w.sleeps].filter((s, k, all) => near(s) && all.findIndex(y => y.start === s.start) === k)
    const fresh = [...(plan[plan.indexOf(d) - 1]?.sleeps ?? []), ...d.sleeps]
    if (w.gym !== null && d.gym === null) lines.push(d.outs.some(hasDrinks) ? 'No gym after drinks, so that workout moves to your next free day.' : 'No good time left for the gym, so that workout moves to your next free day.')
    else if (w.gym !== null && d.gym !== null && Math.abs(w.gym - d.gym) >= 10 * MIN) lines.push(`Gym ${clock(d.gym, d.tz)} instead of ${clock(w.gym, d.tz)}.`)
    for (const s of old) {
      if (s.real) continue
      const n = fresh.find(x => x.start < s.end + 3 * HOUR && x.end > s.start - 2 * HOUR), what = s.kind === 'early' ? 'sleep before your flight' : s.end - s.start < 4 * HOUR ? 'nap' : 'sleep'
      const home = `Be back by ${clock(s.start - 45 * MIN, s.tz)} to keep it.`
      if (!n) { lines.push(`No time left for your ${what}. ${home}`); continue }
      if (Math.abs(n.start - s.start) < 10 * MIN && Math.abs(n.end - s.end) < 10 * MIN) continue
      const lost = s.end - s.start - (n.end - n.start)
      lines.push(`${what[0].toUpperCase()}${what.slice(1)} ${clock(n.start, n.tz)}–${clock(n.end, n.tz)} instead of ${clock(s.start, s.tz)}–${clock(s.end, s.tz)}.${lost >= 45 * MIN ? ` That is ${span(lost)} less.${n.start > s.start ? ` ${home}` : ''}` : ''}`)
    }
    const own = lines.filter(x => !said.has(x))
    lines.forEach(x => said.add(x))
    if (lines.length && !own.length) return []
    return [{ date: d.date, lines: lines.length ? own : ['Your gym and sleep times still fit.'] }]
  })
}
