// ⏱️ How long a workout really takes: warm-up, every set, the rest after it and changing over.
// Used to fit each workout into its hour, and to compare with the times they really trained. No AI.
import type { Ex, Place } from '@/lib/trainer-plan'

const WARM = 5 // minutes
export const LIMIT = 55, LONG_LIMIT = 70 // what fits in the hour, or in 1h15 for people who asked for more

type Work = { name: string; sets: number; reps: number; step: number }
// Seconds of rest after a set: big lifts need the most.
export function restSec(x: { name: string; step: number }, place: Place): number {
  if (!x.step) return 60
  if (place === 'gym' && /^(Squat|Bench press|Romanian deadlift|Leg press)$/.test(x.name)) return 150
  return /pull$|Triceps|curl|crossover|raise|Lower back/i.test(x.name) ? 75 : 120
}
const exMins = (x: Work, place: Place, first: boolean) => {
  if (!x.sets) return 0
  const work = x.reps * 3.5 * (/^(Split squat|One-arm)/.test(x.name) ? 2 : 1)
  return (x.sets * (work + restSec(x, place))) / 60 + (x.step ? 1.5 : 0.75) + (first && restSec(x, place) === 150 ? 3 : 0) // two lighter sets first
}
export const isWalk = (name: string) => / walk$/.test(name)
// "3 x 40 s" with 30 s in between, "20 min", "2 x 10".
export function fixedMins(text: string): number {
  const hold = text.match(/(\d+)\s*(?:x|×)\s*(\d+)\s*s\b/i), min = text.match(/(\d+)\s*min/i)
  return hold ? (Number(hold[1]) * (Number(hold[2]) + 30)) / 60 + 0.5 : min ? Number(min[1]) + 0.5 : 2
}
// pace: how their real workouts compare with this estimate (1.2 = a fifth longer). Walks are as long as they say.
export function minsOf(rows: { name: string; fixed?: string; sets: number; reps: number; step: number }[], place: Place, strength: boolean, pace = 1): number {
  let other = strength ? WARM : 0, walk = 0
  rows.forEach((r, i) => { if (!r.fixed) other += exMins(r, place, i === 0); else if (isWalk(r.name)) walk += fixedMins(r.fixed); else other += fixedMins(r.fixed) })
  return other * pace + walk
}

// The same workout, made to fit: first a shorter walk at the end (never under 10 minutes), then
// one set less, starting from the last exercise. The first two keep three sets as long as possible.
export function fitted(list: Ex[], place: Place, strength: boolean, limit: number, pace: number): Ex[] {
  const out = list.map(x => ({ ...x }))
  const total = () => minsOf(out.map(x => ({ ...x, reps: (x.low + x.top) / 2 })), place, strength, pace)
  const walk = out.find(x => x.fixed && isWalk(x.name))
  const size = () => {
    if (!walk) return
    const plan = Number(list.find(x => x.name === walk.name)!.fixed!.match(/\d+/)![0])
    const room = Math.max(10, Math.floor((limit + 0.5 - (total() - fixedMins(walk.fixed!)) - 0.5) / 5) * 5)
    walk.max = room
    walk.fixed = walk.fixed!.replace(/\d+/, String(Math.min(plan, room)))
  }
  size()
  for (const [firstTwo, others] of [[3, 2], [2, 2]])
    for (let i = out.length - 1, cut = false; total() > limit; i--) {
      if (i < 0) { if (!cut) break; i = out.length - 1; cut = false }
      if (out[i].sets > (i < 2 ? firstTwo : others)) { out[i].sets--; cut = true }
    }
  size()
  return out
}
