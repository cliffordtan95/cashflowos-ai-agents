// 🏅 The monthly report card. Pure rules over one person's own log: no AI, no cost,
// nothing stored. It is worked out when the page opens, on the last day of the month
// and after. Grades only go down to C ("room to grow"), and there is no grade for
// anything without enough data, or for body weight unless the goal is about it.
import { addDays, feelOf, proteinOn, targets, trendOf, weighIns, type Lengths, type Log, type Profile } from '@/lib/trainer-plan'

export type Grade = 'A' | 'B' | 'C'
export type Subject = { name: string; grade: Grade | null; text: string }
export type Report = { month: string; title: string; subjects: Subject[]; best: string[]; tips: string[]; aim: string; cheer: string }

const lastOf = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10)
const before = (month: string) => addDays(month + '-01', -1).slice(0, 7)
export const nextReport = (today: string) => lastOf(today.slice(0, 7))
const r1 = (n: number) => Math.round(n * 10) / 10
const extras = (log: Log, list: string[]) => list.reduce((n, d) => n + (log[d].more?.length ?? 0), 0)
const trained = (log: Log, d: string) => !!log[d].done && log[d].w !== 'R'
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

// The newest three months that are over (or end today) and have something in them.
export function reports(p: Profile, log: Log, today: string, adj = 0, len: Lengths = {}): Report[] {
  let m = lastOf(today.slice(0, 7)) === today ? today.slice(0, 7) : before(today.slice(0, 7))
  const out: Report[] = []
  for (let i = 0; i < 3; i++, m = before(m)) {
    const r = report(p, log, m, adj, len)
    if (r) out.push(r)
  }
  return out
}

export function report(p: Profile, log: Log, month: string, adj = 0, len: Lengths = {}): Report | null {
  const days = Object.keys(log).filter(d => d.slice(0, 7) === month).sort()
  const end = lastOf(month), all = Object.keys(log).sort()
  const used = all.filter(d => trained(log, d) || log[d].more?.length || (log[d].food?.p ?? 0) > 0 || log[d].kg)
  if (!days.some(d => used.includes(d))) return null
  // Someone who started mid-month is only measured from that day.
  const start = [month + '-01', used[0]].sort().pop()!
  const span = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1
  const subjects: Subject[] = [], best: string[] = [], tips: string[] = []

  // Workouts
  const done = days.filter(d => trained(log, d)), plan = Math.max(1, Math.round((p.days * span) / 7)), share = done.length / plan
  const prev = before(month), last = all.filter(d => d.slice(0, 7) === prev && trained(log, d)).length
  subjects.push({ name: 'Showing up', grade: share >= 0.8 ? 'A' : share >= 0.5 ? 'B' : 'C', text: `${plural(done.length, 'workout')} of ${plan} planned${extras(log, days) ? ` and ${extras(log, days)} extra` : ''}${last && span > 25 ? `, ${done.length === last ? 'same as' : `${Math.abs(done.length - last)} ${done.length > last ? 'more' : 'fewer'} than`} the month before` : ''}` })

  // Strength: the best set now against the best set from before. Easy days are left out.
  type Best = { score: number; text: string }
  const tries = new Map<string, { name: string; old: Best | null; now: Best[] }>()
  for (const d of all.filter(d => d <= end && d >= addDays(month + '-01', -45) && !log[d].tired))
    for (const [name, sets, at] of [log[d], ...(log[d].more ?? [])].flatMap(x => Object.entries(x.sets ?? {}).map(([n, s]) => [n, s, x.place ?? p.home] as const))) {
      if (!sets.length) continue
      const key = `${at}:${name}`, t = tries.get(key) ?? { name, old: null, now: [] }
      const top = sets.map(([kg, reps]) => ({ score: kg > 0 ? kg * (1 + reps / 30) : reps, text: kg > 0 ? `${kg} kg x ${reps}` : plural(reps, 'rep') })).sort((a, b) => b.score - a.score)[0]
      if (d < month + '-01') t.old = top
      else t.now.push(top)
      tries.set(key, t)
    }
  const moved = [...tries.values()].flatMap(t => {
    const list = t.old ? [t.old, ...t.now] : t.now
    if (!t.now.length || list.length < 2) return []
    const a = list[0], b = list[list.length - 1]
    return [{ name: t.name, pct: (b.score / a.score - 1) * 100, from: a.text, to: b.text }]
  }).sort((a, b) => b.pct - a.pct)
  const up = moved.filter(x => x.pct > 0.5)
  if (!p.careful) subjects.push(moved.length >= 2
    ? { name: 'Strength', grade: up.length >= moved.length * 0.6 ? 'A' : up.length >= moved.length * 0.3 ? 'B' : 'C', text: `${up.length} of ${plural(moved.length, 'exercise')} went up` }
    : { name: 'Strength', grade: null, text: 'Needs the same exercise twice to compare' })
  for (const x of up.slice(0, 2)) best.push(`${x.name}: ${x.from} → ${x.to}`)
  const hold = done.flatMap(d => { const m = log[d].did?.Plank?.match(/(\d+)\s*(?:x|×)\s*(\d+)/i); return m ? [Number(m[2])] : [] })
  if (best.length < 3 && hold.length > 1 && Math.max(...hold) > hold[0]) best.push(`Plank: ${hold[0]} s → ${Math.max(...hold)} s`)

  // Protein
  const goal = targets(p, adj)
  const ate = days.filter(d => (log[d].food?.p ?? 0) > 0), hit = goal ? ate.filter(d => log[d].food!.p >= proteinOn(goal.protein, len[d]) * 0.9).length : 0
  if (goal) subjects.push(ate.length >= 5
    ? { name: 'Protein', grade: hit / ate.length >= 0.7 ? 'A' : hit / ate.length >= 0.4 ? 'B' : 'C', text: `On target ${hit} of ${ate.length} days you logged` }
    : { name: 'Protein', grade: null, text: `${plural(ate.length, 'day')} logged, needs 5 to judge` })

  // Weight: graded only when the goal is to change it.
  const w = weighIns(log, start).filter(x => x.date <= end), perWeek = trendOf(w)
  if (goal) {
    const pct = perWeek === null ? 0 : (perWeek / p.weight) * 100, diff = w.length ? r1(w[w.length - 1].kg - w[0].kg) : 0
    const grade: Grade | null = perWeek === null || p.goal === 'fit' || (p.goal === 'lose' && p.weight / (p.height / 100) ** 2 < 21) ? null
      : p.goal === 'lose' ? (pct <= -0.15 && pct >= -1 ? 'A' : pct < 0.15 ? 'B' : 'C')
      : pct >= 0.05 && pct <= 0.5 ? 'A' : pct > -0.15 ? 'B' : 'C'
    subjects.push({ name: 'Weight', grade, text: perWeek === null ? `${plural(w.length, 'weigh-in')}, needs 3 over 2 weeks` : Math.abs(diff) < 0.3 ? `Steady at ${w[w.length - 1].kg} kg` : `${w[0].kg} → ${w[w.length - 1].kg} kg (${diff > 0 ? '+' : '−'}${Math.abs(diff)})` })
  }

  // What to change. The most useful first, three at most.
  const felt = done.map(d => feelOf(log[d])), hard = felt.filter(x => x === 'hard').length, easy = felt.filter(x => x === 'easy').length
  if (done.length >= 4 && hard >= done.length / 2) tips.push('Half your workouts or more felt hard. Use the go easy tick after short sleep or a night flight: rest is when muscle grows.')
  if (share < 0.5) tips.push('Short still counts. On a busy flying week, do just the first two exercises and save it.')
  else if (share < 0.8) tips.push('You are one or two sessions a week from full marks. Pick the days in Next days that sit furthest from a flight.')
  if (goal && ate.length >= 5 && hit / ate.length < 0.7) tips.push('Put 30 g of protein in your first meal: eggs, Greek yoghurt or a shake. The rest of the day gets easier.')
  if (goal && ate.length < 5) tips.push('Log protein on more days. Sending Ginger “protein 40” on Telegram takes five seconds.')
  if (goal && perWeek === null) tips.push('Weigh in once a week, so Ginger can fit your calories to your real results.')
  if (!p.careful && moved.length >= 2 && up.length < moved.length * 0.3 && hard < done.length / 2) tips.push('Strength held steady. Sleep and protein are the usual missing pieces, and Ginger lightens any lift that gets stuck.')
  if (done.length >= 4 && easy >= done.length / 2) tips.push('Most workouts felt easy. Keep tapping Easy and Ginger will move you up faster.')
  if (!tips.length) tips.push('Change nothing. What you are doing works, so protect your sleep and keep going.')

  const marks = subjects.flatMap(s => (s.grade ? [{ A: 3, B: 2, C: 1 }[s.grade]] : [])), avg = marks.reduce((a, b) => a + b, 0) / marks.length
  const good = subjects.find(s => s.grade === 'A')
  const title = avg >= 2.6 ? 'A brilliant month' : avg >= 1.9 ? 'A solid month' : 'A month to build on'
  const cheer = !done.length ? 'Every month starts at zero, and one workout is enough to get moving again. Start with the easiest one this week.'
    : avg >= 2.6 ? `${plural(done.length, 'workout')} around a flying roster is something to be proud of. This is what strong habits look like.`
    : good?.name === 'Strength' ? 'You are stronger than when the month began. That work is yours to keep, so let’s add to it.'
    : good?.name === 'Protein' ? 'Eating well through different time zones is the hard part, and you did it. The training will follow.'
    : good ? 'You kept turning up, with jet lag and early pick-ups. That is the part most people never manage.'
    : `You did ${plural(done.length, 'workout')} that would not have happened by themselves. Build on that, one week at a time.`
  const perWk = Math.min(p.days, Math.max(1, Math.ceil((done.length * 7) / span) + (share < 0.8 ? 1 : 0)))
  return { month, title, subjects, best, tips: tips.slice(0, 3), aim: share >= 0.8 ? `Keep it at ${plural(p.days, 'workout')} a week` : `Aim for ${plural(perWk, 'workout')} a week`, cheer }
}
