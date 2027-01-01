// 🏋️ Trainer — pure planning rules (no server imports, no AI).
//
// 1) SCHEDULE: one person's saved trips + pick-ups → when to sleep, train and
//    stop coffee, day by day, in the local time of wherever they are.
//      · wake-up before a flight follows lib/duty.ts (2h before pick-up for the
//        wife, 1h for the owner)
//      · evening/night pick-up → a sleep block just before it
//      · early pick-up → an early night · night landing → recovery sleep
//      · landing and leaving times abroad are not on the roster: FlightAware's
//        time if we have it, else estimated from the distance ("about")
// 2) WORKOUTS: the next session follows the last one DONE, so a skipped day
//    just moves along. Weights follow the logged sets (nextOf).
// 3) FOOD: targets from the setup form. Hidden in "careful" mode.
import type { Rec } from '@/lib/records'
import { dohaMs, isDohaDateTime, leaveHomeOf, wakeLeadMs, pickupOf, HOME_AFTER_LANDING_MS, standbyList, standbyTimes, standbyRest, lateNight, USUAL_NIGHT } from '@/lib/duty'
import { liveOf, outLand } from '@/lib/live-times'
import { fitted, isWalk, minsOf, restSec, LIMIT, LONG_LIMIT } from '@/lib/workout-time'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const DOHA = 'Asia/Qatar'

// ---------------------------------------------------------------- setup form
export type Place = 'gym' | 'dumbbells' | 'body'
export type Profile = {
  sex: 'male' | 'female'
  age: number
  height: number // cm
  weight: number // kg
  goal: 'lose' | 'build' | 'fit'
  days: 2 | 3 | 4 | 5 | 6
  home: Place
  away: Place
  careful: boolean // ticked the health box: gentle training, no food numbers
  // Their own rhythm on a free day, as hours (25 = 01:00). Not set = 02:00 to 10:00, gym mid-morning.
  bed?: number
  up?: number
  gymAt?: 'morning' | 'midday' | 'evening'
}

export function readProfile(x: any): Profile | string {
  const n = (v: unknown) => (String(v ?? '').trim() === '' ? NaN : Number(v))
  const age = Math.round(n(x?.age)), height = n(x?.height), weight = n(x?.weight), days = n(x?.days)
  const place = (v: unknown): Place => (v === 'gym' || v === 'dumbbells' ? v : 'body')
  if (x?.sex !== 'male' && x?.sex !== 'female') return 'Please choose male or female (used for the calorie formula).'
  if (!(age >= 18 && age <= 90)) return 'Age should be 18 to 90.'
  if (!(height >= 120 && height <= 220)) return 'Height should be in cm, like 165.'
  if (!(weight >= 35 && weight <= 250)) return 'Weight should be in kg, like 60.'
  if (![2, 3, 4, 5, 6].includes(days)) return 'Choose 2 to 6 training days.'
  const hour = (v: unknown) => { const m = /^(\d{2}):(\d{2})$/.exec(String(v ?? '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] + +m[2] / 60 : typeof v === 'number' && Number.isFinite(v) ? v : null }
  const b0 = hour(x?.bed), up = hour(x?.up), bed = b0 === null ? null : b0 < 12 ? b0 + 24 : b0
  if (bed !== null && up !== null && !(bed >= 19 && bed <= 29 && up >= 3 && up <= 13 && up + 24 - bed >= 5 && up + 24 - bed <= 11)) return 'Please check your usual sleep times. They should be 5 to 11 hours apart, at night.'
  const own = { ...(bed !== null && up !== null ? { bed, up } : {}), ...(['morning', 'midday', 'evening'].includes(x?.gymAt) ? { gymAt: x.gymAt as Profile['gymAt'] } : {}) }
  return { ...own, sex: x.sex, age, height, weight, goal: x.goal === 'lose' || x.goal === 'build' ? x.goal : 'fit', days: days as Profile['days'], home: place(x.home), away: place(x.away), careful: !!x.careful }
}

// Daily targets: Mifflin-St Jeor x 1.5. A deficit of about 11% only when there is
// room for it (BMI 21 or more); never below 1.2 x resting needs. null = careful.
// adj: what the weigh-ins have changed so far (tuneFor), in kcal a day.
export function targets(p: Profile, adj = 0): { protein: number; kcal: number } | null {
  if (p.careful) return null
  const rest = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'male' ? 5 : -161)
  const bmi = p.weight / (p.height / 100) ** 2
  const factor = p.goal === 'lose' && bmi >= 21 ? 0.89 : p.goal === 'build' || bmi < 18.5 ? 1.05 : 1
  const kcal = Math.max(rest * 1.5 * factor + (bmi < 21 ? Math.max(0, adj) : adj), rest * 1.2)
  // Protein by body weight, capped at the weight for BMI 27 so it stays realistic.
  const base = Math.min(p.weight, 27 * (p.height / 100) ** 2)
  return { protein: Math.round((base * (p.goal === 'fit' ? 1.6 : 1.9)) / 5) * 5, kcal: Math.round(kcal / 50) * 50 }
}

// ------------------------------------------------------------------ workouts
// [name, sets, fewest reps, goal reps, kg step (0 = body weight), "each" = kg per side/dumbbell]
export type Ex = { name: string; sets: number; low: number; top: number; step: number; each?: boolean; fixed?: string; max?: number; own?: boolean; was?: string } // was: the planned exercise this one stands in for today. own: their own exercise. max: the longest walk that fits in the hour
const E = (name: string, sets: number, low: number, top: number, step = 0, each = false): Ex => ({ name, sets, low, top, step, each })
const F = (name: string, fixed: string): Ex => ({ name, sets: 0, low: 0, top: 0, step: 0, fixed })
type Session = { name: string } & Record<Place, Ex[]>

const PLANK = F('Plank', '3 x 40 s')
const FULL: Record<string, Session> = {
  A: { name: 'Full body A',
    gym: [E('Squat', 3, 6, 10, 2.5), E('Bench press', 3, 6, 10, 2.5), E('Cable row', 3, 8, 12, 5), PLANK],
    dumbbells: [E('Goblet squat', 3, 8, 12, 2), E('Dumbbell press', 3, 8, 12, 2, true), E('Dumbbell row', 3, 8, 12, 2, true), PLANK],
    body: [E('Squat (body weight)', 3, 12, 20), E('Push-up (knees are fine)', 3, 6, 15), E('Superman hold', 3, 8, 15), PLANK] },
  B: { name: 'Full body B',
    gym: [E('Romanian deadlift', 3, 8, 12, 2.5), E('Shoulder press', 3, 8, 12, 2, true), E('Lat pulldown', 3, 8, 12, 5), E('Leg raise', 3, 10, 15)],
    dumbbells: [E('Romanian deadlift', 3, 8, 12, 2, true), E('Shoulder press', 3, 8, 12, 2, true), E('One-arm row', 3, 8, 12, 2, true), E('Leg raise', 3, 10, 15)],
    body: [E('Glute bridge', 3, 12, 20), E('Pike push-up', 3, 5, 12), E('Reverse snow angel', 3, 10, 15), E('Leg raise', 3, 10, 15)] },
  C: { name: 'Full body C',
    gym: [E('Leg press', 3, 8, 12, 5), E('Incline press', 3, 8, 12, 2, true), E('Seated row', 3, 8, 12, 5), E('Calf raise', 3, 12, 20)],
    dumbbells: [E('Split squat', 3, 8, 12, 2, true), E('Floor press', 3, 8, 12, 2, true), E('Lateral raise', 3, 12, 15, 1, true), E('Calf raise', 3, 12, 20)],
    body: [E('Split squat', 3, 8, 15), E('Push-up (knees are fine)', 3, 6, 15), E('Hip thrust', 3, 12, 20), E('Calf raise', 3, 15, 25)] },
}
const SPLIT: Record<string, Session> = {
  A: { name: 'Upper A',
    gym: [E('Bench press', 4, 6, 8, 1.25, true), E('Cable row', 4, 8, 12, 7), E('Shoulder press', 3, 8, 12, 2.5, true), E('Face pull', 3, 12, 15, 7), E('Triceps pulldown', 3, 10, 15, 4)],
    dumbbells: [E('Dumbbell press', 4, 8, 12, 2.5, true), E('One-arm row', 4, 8, 12, 2.5, true), E('Shoulder press', 3, 8, 12, 2.5, true), E('Push-up', 3, 10, 15)],
    body: [E('Push-up', 4, 8, 20), E('Superman hold', 4, 10, 15), E('Pike push-up', 3, 5, 12), PLANK] },
  B: { name: 'Lower A',
    gym: [E('Squat', 4, 6, 8, 2.5, true), E('Romanian deadlift', 3, 8, 12, 2.5, true), E('Leg curl', 3, 10, 12, 5), E('Calf raise', 3, 12, 20), PLANK],
    dumbbells: [E('Goblet squat', 4, 10, 15, 2.5), E('Romanian deadlift', 3, 8, 12, 2.5, true), E('Calf raise', 3, 12, 20), PLANK],
    body: [E('Squat (body weight)', 4, 15, 25), E('Glute bridge', 3, 15, 25), E('Calf raise', 3, 15, 25), PLANK] },
  C: { name: 'Upper B',
    gym: [E('Lat pulldown', 4, 8, 12, 7), E('Chest press', 3, 8, 12, 2.5, true), E('Cable crossover', 4, 10, 15, 6, true), E('Lateral raise', 3, 12, 18, 1, true), E('EZ bar curl', 3, 8, 12, 1.25, true)],
    dumbbells: [E('Dumbbell row', 4, 8, 12, 2.5, true), E('Push-up', 4, 10, 15), E('Lateral raise', 3, 12, 18, 1, true), E('Dumbbell curl', 3, 8, 12, 2, true)],
    body: [E('Wide push-up', 4, 8, 20), E('Reverse snow angel', 4, 10, 15), E('Chair dip', 3, 8, 15), PLANK] },
  D: { name: 'Lower B',
    gym: [E('Leg press', 4, 8, 12, 10), E('Split squat', 3, 8, 12, 2.5, true), E('Lower back', 3, 10, 15, 5), E('Leg raise', 3, 12, 20), F('Incline walk', '20 min')],
    dumbbells: [E('Split squat', 4, 8, 12, 2.5, true), E('Hip thrust', 3, 10, 15, 2.5), E('Leg raise', 3, 12, 20), F('Brisk walk', '20 min')],
    body: [E('Split squat', 4, 8, 15), E('Hip thrust', 3, 15, 25), E('Leg raise', 3, 12, 20), F('Brisk walk', '20 min')] },
}
const same = (name: string, list: Ex[]): Session => ({ name, gym: list, dumbbells: list, body: list })
const OTHER: Record<string, Session> = {
  W: { name: 'Cardio', gym: [F('Incline walk', '45 min, incline 10 to 13'), PLANK, F('Hip and back stretch', '5 min')], dumbbells: [F('Brisk walk', '45 min'), PLANK, F('Hip and back stretch', '5 min')], body: [F('Brisk walk', '45 min'), PLANK, F('Hip and back stretch', '5 min')] },
  X: same('Other workout', [F('Activity', 'Your own')]), // a swim, a class, football: named in did.Activity
  M: same('My own mix', []), // any exercises they picked themselves, see mixOf
  R: same('Recovery', [F('Easy walk', '20 min'), F('Hip stretch', '5 min'), F('Back stretch', '5 min')]),
  G: same('Gentle session', [F('Easy walk', '20 min'), F('Cat-cow stretch', '2 x 10'), F('Hip and back stretch', '5 min')]),
}

// 🔁 The machine is taken, or there is none: exercises that train the same muscles, closest first.
const LIKE: string[][] = [
  ['Bench press', 'Chest press', 'Dumbbell press', 'Incline press', 'Floor press', 'Push-up', 'Wide push-up', 'Push-up (knees are fine)'],
  ['Cable row', 'Seated row', 'One-arm row', 'Dumbbell row', 'Superman hold', 'Reverse snow angel'],
  ['Squat', 'Leg press', 'Goblet squat', 'Split squat', 'Squat (body weight)'],
  ['Romanian deadlift', 'Lower back', 'Hip thrust', 'Glute bridge', 'Sliding leg curl'],
]
// Never planned, only offered as a swap or in their own mix.
const DUMBBELL_CURL = E('Dumbbell leg curl', 3, 8, 12, 1), SLIDE_CURL = E('Sliding leg curl', 3, 6, 12)
const EXTRA: Record<Place, Ex[]> = { gym: [DUMBBELL_CURL, SLIDE_CURL], dumbbells: [DUMBBELL_CURL, SLIDE_CURL], body: [SLIDE_CURL] }
const ALSO: Record<string, string[]> = {
  'Cable crossover': ['Chest press', 'Dumbbell press', 'Push-up', 'Wide push-up'], 'Lat pulldown': ['Seated row', 'One-arm row', 'Dumbbell row', 'Reverse snow angel'],
  'Shoulder press': ['Lateral raise', 'Pike push-up'], 'Pike push-up': ['Shoulder press'], 'Lateral raise': ['Shoulder press', 'Pike push-up'], 'Face pull': ['One-arm row', 'Reverse snow angel'],
  'Triceps pulldown': ['Floor press', 'Chair dip'], 'Chair dip': ['Triceps pulldown', 'Push-up'], 'EZ bar curl': ['Dumbbell curl', 'One-arm row'], 'Dumbbell curl': ['EZ bar curl', 'One-arm row'],
  'Leg curl': ['Dumbbell leg curl', 'Sliding leg curl', 'Romanian deadlift', 'Hip thrust', 'Glute bridge'], 'Incline walk': ['Brisk walk'], 'Brisk walk': ['Incline walk'],
}
// Everything that can be done with what is there: a gym has dumbbells and a floor too.
function poolOf(p: Profile, place: Place): Map<string, Ex & { body: boolean }> {
  const all = new Map<string, Ex & { body: boolean }>(), bare = new Set([...Object.values(FULL), ...Object.values(SPLIT)].flatMap(x => x.body).concat(EXTRA.body).map(e => e.name)), add = (x: Ex) => { if (!all.has(x.name)) all.set(x.name, { ...x, body: !x.step && bare.has(x.name) }) }
  for (const at of (place === 'gym' ? ['gym', 'dumbbells', 'body'] : place === 'dumbbells' ? ['dumbbells', 'body'] : ['body']) as Place[]) {
    for (const s of [...Object.values(program(p)), ...Object.values(FULL), ...Object.values(SPLIT), OTHER.W]) s[at].forEach(add)
    EXTRA[at].forEach(add)
  }
  return all
}
export type Alt = { name: string; body: boolean } // body: needs no equipment
// Swaps they typed in themselves for this exercise, the latest first.
const typedFor = (p: Profile, log: Log, name: string) => { const known = poolOf(p, 'gym'); return [...new Set(Object.keys(log).sort().reverse().map(d => log[d].swap?.[name]).filter((n): n is string => !!n && !known.has(n)))] }
// What they typed, as we know it: one of ours, one they used before, or a new name.
export function typedName(p: Profile, log: Log, name: string, text: unknown): string {
  const t = String(text ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)
  return [...poolOf(p, 'gym').keys(), ...typedFor(p, log, name)].find(n => n.toLowerCase() === t.toLowerCase()) ?? t
}
function altsOf(p: Profile, name: string, place: Place, taken: string[], log: Log): Alt[] {
  const mine = typedFor(p, log, name).filter(n => !taken.includes(n)).slice(0, 2).map(n => ({ name: n, body: false }))
  const pool = poolOf(p, place), all = [...new Set([...(LIKE.find(g => g.includes(name)) ?? []), ...(ALSO[name] ?? [])])].filter(n => n !== name && !taken.includes(n) && pool.has(n)).map(n => ({ name: n, body: pool.get(n)!.body }))
  return [...mine, ...(all.length > 4 ? [...all.slice(0, 3), all.slice(3).find(x => x.body) ?? all[3]] : all)]
}
// The stand-in keeps the planned number of sets (or minutes), with its own reps and weight steps.
function swapped(p: Profile, x: Ex, to: string | undefined, place: Place, log: Log): Ex {
  if (!to) return x
  const n = poolOf(p, place).get(to) ?? poolOf(p, 'gym').get(to)
  // Their own: kg is up to them, and it moves up like the others once they use it.
  if (!n) return x.fixed ? { ...x, name: to, was: x.name, own: true } : { ...E(to, x.sets, 8, 12, Object.values(log).some(d => parts(d).some(y => y.sets?.[to]?.some(s => s[0] > 0))) ? 2.5 : 0), was: x.name, own: true }
  if ( !!n.fixed !== !!x.fixed) return x
  const { body: _b, ...ex } = n
  return x.fixed ? { ...x, name: ex.name, fixed: x.fixed.match(/^\d+ min/)?.[0] ?? x.fixed, was: x.name } : { ...ex, sets: x.sets, was: x.name }
}

export const strengthPerWeek = (p: Profile) => (p.careful ? 0 : Math.min(4, p.days >= 4 ? p.days - 1 : p.days))
const program = (p: Profile) => (strengthPerWeek(p) >= 4 ? SPLIT : FULL)
export const isStrength = (id?: string) => !!id && 'ABCD'.includes(id)
// A mix is lifting too, so it counts as a strength day. It has no place in the A-B-C-D order: the planned one waits.
const isLift = (id?: string) => isStrength(id) || id === 'M'
export const sessionName = (p: Profile, id: string) => (program(p)[id] ?? OTHER[id] ?? OTHER.R).name

// What they can say they did instead, or on top.
export const choicesOf = (p: Profile) => (p.careful ? ['G', 'X'] : [...Object.keys(program(p)), 'M', 'W', 'X'])
// The name of a day's workout: their own words for something that is not one of ours.
export const workoutName = (p: Profile, id: string, d?: DayLog) => (id === 'X' && d?.w === 'X' && d.did?.Activity ? d.did.Activity : sessionName(p, id))

export type SetLog = [number, number] // [kg, reps]
export type Food = { p: number; kcal: number; c: number; f: number }
// chat: how much of `food` came from photos sent to a Claude chat (importChatFood).
export type Effort = 'easy' | 'hard' // not set = about right
// effort: per exercise, from the end-of-workout form. did: what was really done for the
// ones without sets (plank, walk, stretch), '' = skipped. feel + mins: older cardio
// entries, one answer for the whole session. place: where it was done, so it can still be edited later.
// kg: a weigh-in. was: the profile's weight before it, so it can be undone.
// One thing eaten: when it was added, what it was and how much.
// late: added afterwards for an earlier day, so "at" is when it was typed in, not when it was eaten.
export type Eat = { at: number; what: string; p: number; kcal: number; c: number; f: number; late?: true }
// pulse: resting pulse in beats a minute, one for each long sleep, whatever the date or time zone: at = when it was
// counted, s = when that sleep started (0 = no sleep logged). hr: the older way, one a day.
export type Beat = { at: number; v: number; s: number }
// load: how heavy a duty was, as they said: at = when its last flight landed.
export type Load = 'light' | 'ok' | 'heavy'
// spot: where they train today when it is not the usual place. swap: planned exercise -> what they do for it today.
// keep: "place:planned exercise" -> what they always do for it from now on, '' = the planned one again.
export type DayLog = { keep?: Record<string, string>; eats?: Eat[]; hr?: number; pulse?: Beat[]; load?: { at: number; how: Load }[]; spot?: Place; swap?: Record<string, string>; kg?: number; was?: number; effort?: Record<string, Effort>; did?: Record<string, string>; feel?: Effort; mins?: number; place?: Place; w?: string; done?: boolean; tired?: boolean; sets?: Record<string, SetLog[]>; food?: { p: number; kcal: number; c: number; f: number }; ai?: number; chat?: Food; land?: Land; rest?: RestLog; slept?: [number, number][]; outs?: Out[]; rate?: Rate[]; wk?: Wk; hurt?: string[]; undo?: { what: 'sleep' | 'gym' | 'nap'; on: number }[]; go?: number; time?: [number, number]; tz?: string; more?: More[] }
// time: when they really trained, from and to, in tz. go: they tapped Start and are not done yet.
// more: workouts on top of the day's own one. Each has its own sets, so they never mix.
export type More = Pick<DayLog, 'w' | 'done' | 'place' | 'sets' | 'did' | 'effort' | 'hurt' | 'time' | 'tz'> & { id: number }
const parts = (d: DayLog): DayLog[] => (d.more?.length ? [d, ...d.more] : [d])
const withSets = (d: DayLog, name: string) => parts(d).find(x => x.sets?.[name]?.length)
// The strength session a day ended on, extra ones included.
const lastLift = (d?: DayLog) => (d ? parts(d).filter(x => x.done && isStrength(x.w)).pop()?.w : undefined)
const extraLifts = (d?: DayLog) => d?.more?.filter(x => isLift(x.w)).length ?? 0
export type Log = Record<string, DayLog>
// outs: times they said they are going out. rate: how a sleep was, and why (at = when it started,
// on = when they said so, night = an ordinary night). wk: how the whole workout suited them.
// hurt: exercises that hurt. undo: "change it back" for something Ginger had learned.
// drinks: set only when they said otherwise than the words in "what" do.
export type Out = { start: number; end: number; what: string; drinks?: boolean }
export const drinkWords = (s: string) => /\b(drinks?|drinking|alcohol|booze|beers?|wines?|cocktails?|whisk(e)?y|champagne|pub|bar|bars|club|clubbing|nightclub|party|partying|happy hour)\b/i.test(s) && !/\b(soft drinks?|no (alcohol|drinks?|drinking)|juice bar|salad bar|snack bar|coffee bar|book club|golf club|gym club)\b/i.test(s)
export const hasDrinks = (x: Out) => x.drinks ?? drinkWords(x.what)
export type SleepWhy = 'late' | 'early' | 'broken' | 'short'
// nap: the nap before duty. rest: the crew rest on board (at = the take-off). how 'none' = they had none.
export type Rate = { at: number; on: number; how: Slept | 'none'; nap?: boolean; rest?: boolean; why?: SleepWhy; night?: boolean }
export type Wk = { on: number; felt?: Effort | 'ok'; size?: 'long' | 'short' | 'ok'; time?: 'early' | 'late' | 'ok' }
export type Busy = Out & { cal?: boolean } // cal: from their calendar, not typed in here
// After a long flight: how they felt on landing (asked = when they said so), how the first night
// away went, and whether that stay was a short layover kept near Doha time.
export type Feel = 'drained' | 'okay' | 'fresh'
export type Slept = 'good' | 'ok' | 'bad'
// Crew rest on board for one trip (trip = its leave_doh): which rest on each way. Only one way
// needs to be set: the other way is the opposite rest.
export type RestSet = 'A' | 'B'
// outAt / backAt: the real rest times they typed in during the flight.
export type RestLog = { trip: string; out?: RestSet | 'none'; back?: RestSet | 'none'; outAt?: [number, number]; backAt?: [number, number]; wake?: number }
// wake: the wake-up call at the layover for the flight home, when they know it.
export type Land = { at: number; feel?: Feel; asked?: number; slept?: Slept; short?: boolean; doha?: boolean }
// Known weights from before Ginger: [kg, reps] by "place:exercise", used until that
// exercise has its own logged sets. after: the last strength session done back then.
export type Start = { after?: string; weights?: Record<string, SetLog> }
export type Next = { word: 'Up' | 'Same' | 'Down'; kg: number; reps: number; why?: string }

// What to do next time, from one day's sets, judged on the heaviest weight.
// Easy moves you up as soon as the fewest reps are reached. Hard never moves you up.
export function nextOf(ex: Ex, sets: SetLog[], effort?: Effort): Next {
  const heavy = Math.max(...sets.map(s => s[0]))
  const at = sets.filter(s => s[0] === heavy).map(s => s[1])
  const least = Math.min(...at)
  const enough = at.length >= Math.min(ex.sets, 3)
  const say = (word: Next['word'], kg: number, reps: number): Next => ({ word, kg: Math.round(kg * 100) / 100, reps })
  if (effort === 'easy' && enough && least >= ex.low) return ex.step ? say('Up', heavy + ex.step, ex.low) : say('Up', 0, Math.min(50, least + 3))
  if (effort === 'hard') {
    if (ex.step && least < ex.low && heavy > ex.step) return say('Down', heavy - ex.step, ex.low)
    return say('Same', ex.step ? heavy : 0, Math.max(ex.low, ex.step ? Math.min(ex.top, least) : least))
  }
  if (!ex.step) return enough && least >= ex.top ? say('Up', 0, Math.min(50, least + 2)) : say('Same', 0, Math.max(ex.low, least + (enough ? 1 : 0)))
  if (enough && least >= ex.top) return say('Up', heavy + ex.step, ex.low)
  if (least <= ex.low - 3 && heavy > ex.step) return say('Down', heavy - ex.step, ex.low)
  return say('Same', heavy, Math.max(ex.low, Math.min(ex.top, least + (enough ? 1 : 0))))
}

// The last three real tries at an exercise, oldest first. Lighter ("go easy") days never count.
type Try = { sets: SetLog[]; effort?: Effort }
const triesOf = (log: Log, name: string, until: string): Try[] =>
  Object.keys(log).filter(d => d <= until && !log[d].tired && withSets(log[d], name)).sort().slice(-3).map(d => { const x = withSets(log[d], name)!; return { sets: x.sets![name], effort: effortOf(x, name) } })

// nextOf, plus the reason in words, plus a reset when three tries in a row got nowhere.
export function nextFor(ex: Ex, tries: Try[]): Next {
  const { sets, effort } = tries[tries.length - 1]
  const n = nextOf(ex, sets, effort)
  const heavy = (t: Try) => Math.max(...t.sets.map(s => s[0]))
  const least = (t: Try) => Math.min(...t.sets.filter(s => s[0] === heavy(t)).map(s => s[1]))
  const kg = heavy(tries[0])
  if (ex.step && tries.length === 3 && n.word === 'Same' && tries.every(t => heavy(t) === kg) && least(tries[2]) <= least(tries[0])) {
    const drop = Math.max(ex.step, Math.round((kg * 0.1) / ex.step) * ex.step)
    if (kg > drop) return { word: 'Down', kg: Math.round((kg - drop) * 100) / 100, reps: Math.min(ex.top, ex.low + 2), why: 'stuck 3 times, so a lighter reset to build back up' }
  }
  const short = sets.filter(s => s[0] === heavy(tries[tries.length - 1])).length < Math.min(ex.sets, 3)
  const why = n.word === 'Up' ? (effort === 'easy' ? 'it felt easy' : 'you hit all your reps')
    : n.word === 'Down' ? 'the reps fell short at that weight'
    : effort === 'hard' ? 'it felt hard' : short ? 'finish all the sets first' : ex.step ? 'a few more reps before more weight' : 'one more rep'
  return { ...n, why }
}

// Planks and walks move too. Stretches and easy walks stay as they are.
export type FixedNext = { word: Next['word']; text: string; why: string }
export function fixedNext(x: { name: string; fixed?: string; max?: number }, did: string, effort?: Effort): FixedNext | null {
  const plan = x.fixed ?? ''
  const hold = plan.match(/^(\d+) x (\d+) s$/), walk = /^(Incline|Brisk) walk$/.test(x.name) ? plan.match(/^(\d+) min(.*)$/) : null
  const word = (a: number, b: number): Next['word'] => (b > a ? 'Up' : b < a ? 'Down' : 'Same')
  const feel = effort === 'easy' ? 'it felt easy' : effort === 'hard' ? 'it felt hard' : 'it felt about right'
  if (hold) {
    const d = did.match(/(\d+)\s*(?:x|×|sets? of)\s*(\d+)/i)
    if (!d) return null
    const secs = Math.min(120, Math.max(20, Number(d[2]))), all = Number(d[1]) >= Number(hold[1])
    const to = !all || effort === 'hard' ? secs : Math.max(secs, Math.min(90, secs + (effort === 'easy' ? 10 : 5)))
    return { word: word(secs, to), text: `${hold[1]} x ${to} s`, why: all ? feel : 'finish all the sets first' }
  }
  if (walk) {
    const d = did.match(/(\d+)/)
    if (!d) return null
    const base = Number(walk[1]), mins = Math.min(120, Math.max(10, Number(d[1])))
    const to = effort === 'hard' ? mins : effort === 'easy' ? Math.max(mins, Math.min(base + 15, mins + 5)) : mins < base ? Math.min(base, mins + 5) : mins
    if (x.max && to > x.max) return { word: word(mins, Math.max(mins, x.max)), text: `${x.max} min${walk[2]}`, why: 'that fills your gym time, so walk a little faster or steeper instead' }
    return { word: word(mins, to), text: `${to} min${walk[2]}`, why: mins < base && effort !== 'hard' ? 'building back up to the full time' : feel }
  }
  return null
}
// What was done last time in the same workout, up to a date.
const lastDid = (log: Log, id: string, name: string, until: string) => {
  const here = (d: DayLog) => parts(d).find(x => x.w === id && x.did?.[name])
  const d = Object.keys(log).filter(d => d <= until && !log[d].tired && here(log[d])).sort().pop(), x = d && here(log[d])
  return x ? { date: d!, did: x.did![name], effort: effortOf(x, name) } : null
}

// How one exercise felt. Not said for this one: how they said the whole workout felt.
export const effortOf = (d: DayLog, name: string): Effort | undefined => d.effort?.[name] ?? (d.wk?.felt === 'easy' || d.wk?.felt === 'hard' ? d.wk.felt : undefined)
// How a finished workout felt: easy or hard if at least half of the exercises did.
export function feelOf(d: DayLog): Effort | null {
  if (d.wk?.felt) return d.wk.felt === 'ok' ? null : d.wk.felt
  if (d.feel) return d.feel
  const all = Object.values(d.effort ?? {}), hard = all.filter(x => x === 'hard').length, easy = all.length - hard
  const half = (Object.keys(d.sets ?? {}).length + Object.values(d.did ?? {}).filter(Boolean).length) / 2
  return hard > 0 && hard >= half ? 'hard' : easy > 0 && easy >= half ? 'easy' : null
}
// The last three workouts (within 10 days) all felt hard → one set less until one doesn't.
export function needsEasier(log: Log, date: string): boolean {
  const last = Object.keys(log).filter(d => d < date && d >= addDays(date, -10) && log[d].done && log[d].w !== 'R').sort().slice(-3)
  return last.length === 3 && last.every(d => feelOf(log[d]) === 'hard')
}

// They said a duty was heavy (lots of walking and lifting) and it ended today or yesterday: one set less.
export const heavyDuty = (log: Log, date: string): boolean => { const t = atLocal(date, 22, DOHA); return Object.values(log).some(d => d.load?.some(x => x.how === 'heavy' && x.at <= t && t - x.at < 34 * HOUR)) }

// It hurt the last time they did it, up to two weeks ago: leave it out until it feels normal.
export function hurtLately(log: Log, name: string, date: string): boolean {
  const d = Object.keys(log).filter(d => d < date && d >= addDays(date, -14) && parts(log[d]).some(x => x.hurt?.includes(name) || x.sets?.[name]?.length || x.did?.[name])).sort().pop()
  return !!d && parts(log[d]).some(x => x.hurt?.includes(name))
}
// Workouts felt too long → one set less everywhere. Too short → one more set on the first two.
const sized = (x: Ex, size: number, i: number): Ex => (!x.sets || !size ? x : size < 0 ? { ...x, sets: Math.max(2, x.sets - 1) } : i < 2 ? { ...x, sets: x.sets + 1 } : x)

// Every exercise they can pick for their own mix: their own plan's first, then the other plan's,
// a plank and a walk, and names they typed in before.
export function libraryOf(p: Profile, place: Place, log: Log): Ex[] {
  const all = new Map<string, Ex>()
  for (const s of [...Object.values(program(p)), ...Object.values(FULL), ...Object.values(SPLIT), OTHER.W, { name: '', ...EXTRA }]) for (const x of s[place]) if (!all.has(x.name) && !/stretch/i.test(x.name)) all.set(x.name, x.fixed && isWalk(x.name) ? { ...x, fixed: '20 min' } : x)
  for (const d of Object.keys(log).sort()) for (const x of parts(log[d])) if (x.w === 'M') for (const [name, sets] of Object.entries(x.sets ?? {})) {
    if (all.has(name) && !all.get(name)!.own) continue
    all.set(name, { ...E(name, 3, 8, 12, sets.some(s => s[0] > 0) || all.get(name)?.step ? 2.5 : 0), own: true })
  }
  return [...all.values()]
}
// The mix of one day: what they logged, in their order.
function mixOf(p: Profile, place: Place, log: Log, date: string): Ex[] {
  const d = log[date] ?? {}, all = libraryOf(p, place, log)
  return [...Object.keys(d.sets ?? {}), ...Object.keys(d.did ?? {})].map(n => all.find(x => x.name === n) ?? E(n, 3, 8, 12, d.sets?.[n]?.some(s => s[0] > 0) ? 2.5 : 0))
}

// 🔁 The same swap 3 times in a row at the same place becomes the plan (their gym has that machine, not ours),
// and 3 times in a row back undoes it. "Always use this" does it at once. Skipped ones do not count.
export const SWITCH = 3
export function usualFor(log: Log, place: Place, name: string, date: string): string | null {
  let usual = name, to = '', run = 0
  for (const d of Object.keys(log).filter(d => d <= date).sort()) {
    const x = log[d], kept = x.keep?.[`${place}:${name}`]
    if (kept !== undefined) { usual = kept || name; run = 0 }
    if (d === date || !x.done || x.place !== place || !(isStrength(x.w) || x.w === 'W')) continue
    const did = x.swap?.[name] ?? usual
    if (!x.sets?.[did]?.length && !x.did?.[did]) continue
    if (did === usual) { run = 0; continue }
    run = did === to ? run + 1 : 1
    to = did
    if (run >= SWITCH) { usual = did; run = 0 }
  }
  return usual === name ? null : usual
}
// What stands in for a planned exercise that day: today's own swap first, then their usual one.
const swapOn = (log: Log, place: Place, name: string, date: string) => { const t = log[date]?.swap?.[name]; return t ? (t === name ? undefined : t) : usualFor(log, place, name, date) ?? undefined }

// One workout as it is planned for a day: their usual length, then made to fit in the gym time.
function listOf(p: Profile, id: string, place: Place, log: Log, date: string): Ex[] {
  if (id === 'M') return mixOf(p, place, log, date)
  const lift = isStrength(id), size = lift ? learnHabits(log, date).size : 0
  const list = (program(p)[id] ?? OTHER[id] ?? OTHER.R)[place].map((x, i) => sized(x, size, i))
  const plan = lift || id === 'W' ? fitted(list, place, lift, size > 0 ? LONG_LIMIT : LIMIT, learnPace(p, log, date)) : list
  const used = new Set(plan.map(x => x.name))
  return plan.map(x => {
    const to = swapOn(log, place, x.name, date)
    if (!to || (!log[date]?.swap?.[x.name] && used.has(to))) return x // never the same exercise twice
    used.add(to)
    return swapped(p, x, to, place, log)
  })
}
// How long their last workouts really took next to the estimate, from the times they put in.
// The middle one of the last five, from two on; 1 = as planned.
export function learnPace(p: Profile, log: Log, before: string): number {
  const all = Object.keys(log).filter(d => d < before && !log[d].tired).sort().flatMap(d => parts(log[d]).map(x => [x, d] as const)).flatMap(([x, d]) => {
    if (!x.done || !x.time || !isStrength(x.w) || !program(p)[x.w!]) return []
    const place = x.place ?? p.home
    const rows = program(p)[x.w!][place].map(e => swapped(p, e, swapOn(log, place, e.name, d), place, log)).flatMap(e => {
      if (e.fixed) return x.did?.[e.name] ? [{ ...e, reps: 0, fixed: x.did[e.name] }] : []
      const s = x.sets?.[e.name] ?? []
      return s.length ? [{ ...e, sets: s.length, reps: s.reduce((n, y) => n + y[1], 0) / s.length }] : []
    })
    const est = minsOf(rows, place, true)
    return rows.length > 1 ? [(x.time[1] - x.time[0]) / MIN / est] : []
  }).slice(-5).sort((a, b) => a - b)
  return all.length < 2 ? 1 : Math.min(1.5, Math.max(0.75, all.length % 2 ? all[(all.length - 1) / 2] : (all[all.length / 2 - 1] + all[all.length / 2]) / 2))
}
// Minutes for a workout as shown, with the rests.
export const workoutMins = (p: Profile, id: string, place: Place, log: Log, date: string, rows: Row[]) =>
  Math.round(minsOf(rows, place, isStrength(id), isStrength(id) || id === 'W' ? learnPace(p, log, date) : 1) / 5) * 5

export type Row = { was: string | null; usual: boolean; alts: Alt[]; rest: number; hurt: boolean; nextFixed: FixedNext | null; name: string; fixed?: string; sets: number; reps: number; kg: number | null; weighted: boolean; step: number; each: boolean; logged: SetLog[]; last: SetLog[] | null; next: Next | null; effort: Effort | null; did: string | null }

export function sessionRows(p: Profile, id: string, place: Place, log: Log, date: string, start?: Start, list?: Ex[]): Row[] {
  const today = log[date] ?? {}
  const lighter = today.tired || (isStrength(id) && (needsEasier(log, date) || heavyDuty(log, date)))
  if (today.tired && id === 'W') return [F('Easy walk', '25 min'), F('Hip and back stretch', '5 min')].map(x => row(x))
  const size = isStrength(id) ? learnHabits(log, date).size : 0
  const plan = list ?? listOf(p, id, place, log, date), names = plan.flatMap(x => (x.was ? [x.name, x.was] : [x.name]))
  return plan.map(row)
  function row(x: Ex): Row {
    const logged = today.sets?.[x.name] ?? []
    // Lighter ("slept badly") days never count towards the next step.
    const before = Object.keys(log).filter(d => d < date && !log[d].tired && withSets(log[d], x.name)).sort().pop()
    const last = before ? withSets(log[before], x.name)!.sets![x.name] : null
    const known = last ? null : start?.weights?.[`${place}:${x.name}`]
    const goal: Next | null = last ? nextFor(x, triesOf(log, x.name, before!)) : known ? { word: 'Same', kg: known[0], reps: known[1] } : null
    const was = x.fixed ? lastDid(log, id, x.name, addDays(date, -1)) : null
    const fixed = was ? fixedNext(x, was.did, was.effort)?.text ?? x.fixed : x.fixed
    const did = x.fixed ? today.did?.[x.name] ?? null : null
    return {
      was: x.was ?? null, usual: !!x.was && !today.swap?.[x.was], alts: list || id === 'M' ? [] : altsOf(p, x.was ?? x.name, place, names, log),
      rest: x.fixed ? 0 : restSec(x, place), hurt: hurtLately(log, x.name, date),
      nextFixed: did && !today.tired ? fixedNext(x, did, effortOf(today, x.name)) : null,
      name: x.name, fixed, sets: id === 'M' && logged.length ? logged.length : lighter && x.sets && size >= 0 ? Math.max(2, x.sets - 1) : x.sets,
      reps: goal?.reps ?? x.low, kg: x.step ? goal?.kg ?? null : null, weighted: x.step > 0 || (!!x.own && !!x.was && !x.fixed), step: x.step, each: !!x.each,
      logged, last, next: logged.length ? (today.tired ? (goal ? { ...goal, word: 'Same' } : null) : nextFor(x, triesOf(log, x.name, date))) : null,
      effort: effortOf(today, x.name) ?? null, did,
    }
  }
}

// -------------------------------------------------------------- local time
const fmtCache = new Map<string, Intl.DateTimeFormat>()
function offsetMs(tz: string, ms: number): number {
  let f = fmtCache.get(tz)
  if (!f) fmtCache.set(tz, (f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })))
  const g: Record<string, number> = {}
  for (const x of f.formatToParts(ms)) if (x.type !== 'literal') g[x.type] = Number(x.value)
  return Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute, g.second) - Math.floor(ms / 1000) * 1000
}
export const localDate = (ms: number, tz: string) => new Date(ms + offsetMs(tz, ms)).toISOString().slice(0, 10)
export const clock = (ms: number, tz: string) => new Date(ms + offsetMs(tz, ms)).toISOString().slice(11, 16)
export const localHour = (ms: number, tz: string) => ((ms + offsetMs(tz, ms)) % DAY) / HOUR
export const atLocal = (date: string, hour: number, tz: string) => { const u = Date.parse(date + 'T00:00:00Z') + hour * HOUR; return u - offsetMs(tz, u - offsetMs(tz, u)) }
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)
const validTz = (tz: unknown): tz is string => { try { new Intl.DateTimeFormat('en', { timeZone: String(tz) }); return !!tz } catch { return false } }

// ---------------------------------------------------------------- schedule
type Seg = { up?: number // layover: when they woke up for the flight that brought them there
  restHow?: Rate['how']; start: number; end: number; tz: string; city: string; home: boolean; wake: number | null; leave: number | null; pickup: boolean; arrived: number | null; longFlight: boolean; about: boolean; to: string | null; flightH?: number; land?: Land | null; doha?: boolean; napAdj?: number
  trip?: string; nextTrip?: string; fromTrip?: string; nextH?: number; restNext?: RestSet; restPrev?: RestSet; overnight?: boolean } // overnight: home from a turnaround that took the whole night
// hard: this sleep has to end then (a wake-up call, a pick-up or an early standby).
export type Block = { kind: 'sleep' | 'early' | 'duty' | 'gym' | 'out'; start: number; end: number; real?: boolean; hard?: boolean; call?: boolean } // call: a nap before standby
export type DayPlan = {
  date: string; tz: string; city: string; home: boolean
  headline: string; event: { label: string; at: number; about: boolean } | null
  sleeps: (Block & { tz: string; city: string })[]; gym: number | null; together: boolean; kind: 'strength' | 'cardio' | 'rest'; coffee: number | null
  blocks: Block[]; standby: string | null; outs: Busy[]; fresh?: boolean; why?: string; pre?: boolean; sbOpen?: boolean // pre: a workout on the day they fly out.
  // why: the reason for a rest day.
  // sbOpen: on standby, but its times are not known
}

// Great-circle distance from Doha → a rough flight time, when nothing better is known.
export function flightMs(lat: unknown, lon: unknown): number {
  const R = Math.PI / 180, a = Number(lat), b = Number(lon)
  if (lat == null || lon == null || !Number.isFinite(a) || !Number.isFinite(b)) return 6 * HOUR
  const cos = Math.sin(25.27 * R) * Math.sin(a * R) + Math.cos(25.27 * R) * Math.cos(a * R) * Math.cos((b - 51.61) * R)
  return (6371 * Math.acos(Math.min(1, Math.max(-1, cos))) / 830 + 0.6) * HOUR
}

const tripKey = (m: any) => String(m.leave_doh ?? m.return_doh)
// The flight home from a layover. Crew rule there: wake-up call 3h before take-off, pick-up 1h after it.
// Take-off is live (FlightAware) or the roster's own time. NEVER guessed: without one, dep is null, and so
// are the wake-up call and pick-up, unless the real wake-up call was keyed in (meta.wake_back, Doha time).
// The wake-up call never moves the take-off.
// planEnd: how far a day at the layover may be planned. With no take-off that is hours before the earliest
// it could be. It is only a limit for the planner, never a time to show.
export type BackDuty = { dep: number | null; land: number; wake: number | null; pickup: number | null; keyed: boolean; depLive: boolean; planEnd: number }
export function backDuty(m: any): BackDuty | null {
  if (!isDohaDateTime(m?.return_doh)) return null
  const live = liveOf(m), land = live.back?.on ?? live.back?.eon ?? dohaMs(m.return_doh)
  const keyed = isDohaDateTime(m.wake_back) ? dohaMs(m.wake_back) : null, known = live.back?.off ?? live.back?.eoff
  const dep = known ?? (isDohaDateTime(m.depart_back) ? dohaMs(m.depart_back) : null)
  const wake = keyed ?? (dep === null ? null : dep - 3 * HOUR), pickup = wake === null ? null : wake + HOUR
  return { dep, land, wake, pickup, keyed: keyed !== null, depLive: known !== undefined, planEnd: pickup ?? dohaMs(m.return_doh) - 1.35 * flightMs(m.lat, m.lon) - 5 * HOUR }
}
// Flight times at a layover that nobody has told the app: asked for on Home, Trips, Trainer and Crew rest.
export type Missing = { id: number; what: 'dep' | 'land'; flight: string; city: string; near: number; who?: string }
export function missingTimes(rows: Rec[], person: string | null, now: number): Missing[] {
  return rows.filter(r => r.category === 'trip' && r.status !== 'turnaround' && r.meta?.person && (!person || r.meta.person === person) && isDohaDateTime(r.meta.return_doh) && dohaMs(r.meta.return_doh) > now)
    .sort((a, b) => String(a.meta.return_doh).localeCompare(String(b.meta.return_doh)))
    .flatMap(r => {
      const m = r.meta, city = String(m.city ?? m.iata ?? 'the layover'), qr = (f: unknown, or: string) => (f ? `QR${String(f).replace(/^QR/i, '')}` : or)
      const base = { id: r.id as number, city, near: dohaMs(m.return_doh), ...(person ? {} : { who: String(m.person) }) }, out: Missing[] = []
      if (isDohaDateTime(m.leave_doh) && outLand(m) === null && dohaMs(m.leave_doh) + flightMs(m.lat, m.lon) > now) out.push({ ...base, what: 'land', flight: qr(m.flight_out, 'your flight') })
      if (backDuty(m)?.dep === null) out.push({ ...base, what: 'dep', flight: qr(m.flight_back, 'your flight home') })
      return out
    })
}
// A sleep they told the app about (tapped "Going to sleep", or typed in after): [start, end], end 0 = still asleep.
export function realSleeps(log: Log): [number, number][] {
  return Object.values(log).flatMap(d => d.slept ?? []).filter(x => Array.isArray(x) && Number.isFinite(x[0])).sort((a, b) => a[0] - b[0])
}
// The long sleep they last woke up from, not a nap.
export const lastMain = (log: Log, now: number) => realSleeps(log).filter(([a, b]) => b && b <= now && b - a >= 3 * HOUR && now - b < 20 * HOUR).pop() ?? null
export const beatsOf = (log: Log): Beat[] => Object.entries(log).flatMap(([d, x]) => x.pulse ?? (x.hr ? [{ at: atLocal(d, 10, DOHA), v: x.hr, s: 0 }] : [])).sort((a, b) => a.at - b.at)
// The one that belongs to a sleep (or, with no sleep logged, to the last 12 hours).
export const beatFor = (log: Log, main: [number, number] | null, now: number): Beat | null =>
  beatsOf(log).filter(x => (main ? x.s === main[0] || (x.at >= main[1] - 10 * MIN && x.at < main[1] + 6 * HOUR) : x.at <= now && now - x.at < 12 * HOUR)).pop() ?? null
export const asleepSince = (log: Log, now: number) => realSleeps(log).find(([a, b]) => !b && a <= now && now - a < 20 * HOUR)?.[0] ?? null
function segments(rows: Rec[], person: string, from: number, to: number): Seg[] {
  const trips = rows.filter(r => r.category === 'trip' && r.meta?.person === person && (isDohaDateTime(r.meta?.leave_doh) || isDohaDateTime(r.meta?.return_doh)))
    .sort((a, b) => String(a.meta.leave_doh ?? a.meta.return_doh).localeCompare(String(b.meta.leave_doh ?? b.meta.return_doh)))
  const out: Seg[] = []
  let home: { at: number; arrived: number | null; long: boolean; about: boolean; trip?: string; h?: number; night?: boolean } = { at: from, arrived: null, long: false, about: false }
  for (const t of trips) {
    const m = t.meta, live = liveOf(m), dur = flightMs(m.lat, m.lon), city = String(m.city ?? m.iata ?? 'Layover')
    const leave = leaveHomeOf(m, t.status), dep = isDohaDateTime(m.leave_doh) ? live.out?.off ?? live.out?.eoff ?? dohaMs(m.leave_doh) : null
    // A turnaround that lands after the roster's last day has no return time: estimate there and back.
    const guess = t.status === 'turnaround' && dep !== null ? dep + 2 * dur + 75 * MIN : null
    const land = isDohaDateTime(m.return_doh) ? live.back?.on ?? live.back?.eon ?? dohaMs(m.return_doh) : guess
    if (leave !== null && leave > home.at)
      out.push({ start: home.at, end: leave, tz: DOHA, city: 'Doha', home: true, wake: leave - wakeLeadMs(m), leave, pickup: pickupOf(m) !== null, arrived: home.arrived, longFlight: home.long, about: home.about, to: city, fromTrip: home.trip, flightH: home.h, overnight: home.night, nextTrip: tripKey(m), nextH: dur / HOUR })
    if (t.status !== 'turnaround') {
      const known = outLand(m) ?? undefined
      const a = dep === null ? from : known ?? dep + dur
      const bd = land === null ? null : backDuty(m)
      const start = dep === null ? from : a + 75 * MIN
      const out2 = bd === null ? to : bd.planEnd // pick-up at the layover
      const tz = validTz(m.tz) ? m.tz : `Etc/GMT${-Math.round(Number(m.lon ?? 45) / 15) >= 0 ? '+' : ''}${-Math.round(Number(m.lon ?? 45) / 15)}`
      if (out2 - start >= 5 * HOUR)
        out.push({ start, end: out2, tz, city, home: false, wake: bd === null ? null : bd.wake, leave: bd === null ? null : bd.pickup, pickup: false, arrived: dep === null ? null : a, longFlight: dur >= 5 * HOUR, about: known === undefined, ...(leave !== null && dep !== null ? { up: leave - wakeLeadMs(m) } : {}), to: 'Doha', flightH: dur / HOUR, trip: tripKey(m), nextH: dur / HOUR })
    }
    const t0 = dep === null ? 12 : localHour(dep, DOHA), t1 = land === null ? 0 : localHour(land, DOHA)
    // Worked through the night and landed in the morning, with no crew rest on board (under 9h): a turnaround,
    // or a flight home from a layover (Paris 00:00 to 06:20). They need a real sleep then, not a short nap.
    const off = t.status === 'turnaround' ? null : backDuty(m)?.dep ?? null, b0 = off === null ? 12 : localHour(off, DOHA)
    const night = t.status === 'turnaround' ? (t0 >= 19 || t0 < 3) && t1 >= 5 && t1 < 17 : dur < 9 * HOUR && (b0 >= 19 || b0 < 4) && t1 >= 5 && t1 < 14
    home = { at: land === null ? to : land + HOME_AFTER_LANDING_MS, arrived: land, night, long: night || (dur >= 5 * HOUR && t.status !== 'turnaround'), about: land !== null && land === guess, trip: tripKey(m), h: dur / HOUR }
  }
  if (home.at < to) out.push({ start: home.at, end: to, tz: DOHA, city: 'Doha', home: true, wake: null, leave: null, pickup: false, arrived: home.arrived, longFlight: home.long, about: home.about, to: null, fromTrip: home.trip, flightH: home.h, overnight: home.night })
  return out.filter(s => s.end > from && s.start < to)
}

// Where someone is at a time: the stay they are in, or while flying the next one.
export function placeAt(rows: Rec[], person: string, now: number, days: number): (ms: number) => { tz: string; home: boolean } {
  const segs = segments(rows, person, now - 4 * DAY, now + days * DAY)
  return ms => segs.find(s => s.end > ms) ?? segs[segs.length - 1] ?? { tz: DOHA, home: true }
}

// ✈️ A day follows the clock where they are, so flying east makes it shorter and flying west longer.
// The real hours of every such date (Doha to Tokyo: 18). Dates of about 24 hours are left out.
export type Lengths = Record<string, number>
export function dayHours(rows: Rec[], person: string, first: string, last: string): Lengths {
  const from = atLocal(first, 0, DOHA) - 3 * DAY, to = atLocal(last, 0, DOHA) + 4 * DAY, ms: Lengths = {}
  let at = from
  for (const s of segments(rows, person, from, to)) {
    for (let d = localDate(at, s.tz); at < s.end; d = addDays(d, 1)) { // while flying, the clock of the next place counts
      const next = Math.min(s.end, atLocal(addDays(d, 1), 0, s.tz))
      ms[d] = (ms[d] ?? 0) + Math.max(0, next - at)
      at = Math.max(at, next)
    }
  }
  return Object.fromEntries(Object.entries(ms).filter(([d, x]) => d >= first && d <= last && Math.abs(x - DAY) >= 2 * HOUR).map(([d, x]) => [d, Math.round(x / HOUR)]))
}
// A day's food target for the hours it really has, at most half as much again.
const partOf = (hours?: number) => (hours === undefined ? 1 : Math.min(1.5, hours / 24))
export const proteinOn = (goal: number, hours?: number) => Math.max(5, Math.round((goal * partOf(hours)) / 5) * 5)
export const kcalOn = (kcal: number, hours?: number) => Math.round((kcal * partOf(hours)) / 50) * 50

// Short layovers: the night starts at their usual bedtime in Doha, kept between 20:00 and 02:00 local.
function dohaNight(d: string, tz: string) {
  const lag = Math.round(((localHour(atLocal(d, 12, tz), tz) - localHour(atLocal(d, 12, tz), DOHA)) + 36) % 24) - 12
  return atLocal(d, Math.min(26, Math.max(20, NIGHT.bed + lag)), tz)
}
// 🛏️ Nights at a layover. Their 02:00–10:00 is a habit at home, not a rule abroad: what counts is how long
// they have been awake. First night: once they are tired (about 15h after the wake-up call for the flight,
// more with crew rest on board), but after 2h at the hotel for a shower and dinner. Later nights: 16h after
// waking up, only 6 to 8h after a nap, and up to 2h later before a midday or later pick-up, to be up for
// less of that duty. Never before 20:00, and never later than Doha bedtime or 02:00 (midnight on long stays).
function layoverNights(s: Seg, out: Block[], limit: number, add: (a: number, b: number) => void) {
  for (let d = addDays(localDate(s.start, s.tz), -1); atLocal(d, 20, s.tz) < limit; d = addDays(d, 1)) {
    const cap = s.doha ? dohaNight(d, s.tz) : atLocal(d, 24, s.tz), floor = atLocal(d, 20, s.tz)
    if (cap + 4 * HOUR < s.start) continue // that night was over before they got there
    const prev = out.filter(x => x.end <= cap).sort((a, b) => a.end - b.end).pop(), long = prev ? (prev.end - prev.start) / HOUR : 0
    const lateDuty = s.wake !== null && localDate(s.wake, s.tz) === addDays(d, 1) && localHour(s.wake, s.tz) >= 11
    const rest = (s.flightH ?? 0) >= 9 && s.restHow !== 'none' ? ((s.flightH ?? 0) - 6) / 2 : 0
    const tired = prev ? prev.end + (long < 4 ? 5 + long : (long < 6 ? 14 : 16) + (lateDuty ? 2 : 0)) * HOUR
      : s.up !== undefined ? s.up + (15 + rest + (s.land?.feel === 'fresh' ? 2 : s.land?.feel === 'drained' ? -1 : 0)) * HOUR : cap
    const a = Math.max(floor, Math.min(cap, tired), s.arrived === null ? 0 : s.start + 2 * HOUR)
    const same = out.find(x => x.end - x.start >= 3 * HOUR && x.end > floor + 3 * HOUR && x.start < atLocal(d, 33, s.tz))
    // An early wake-up call already set the end of this night: go to bed when tired, not later.
    if (same) {
      if (same.kind === 'sleep' && same.end === limit && a < same.start) {
        same.start = Math.round(a / (15 * MIN)) * 15 * MIN
        if (same.end - same.start > 10 * HOUR) { same.end = same.start + 9 * HOUR; delete same.hard }
      }
      continue
    }
    add(a, a + (lateDuty ? 9 : 8) * HOUR)
  }
}
type Night = { bed: number; up: number; nap?: number; train?: boolean } // train: wants a workout on flying days too.
 // // nap: hours more or less before a flight
const NIGHT: Night = USUAL_NIGHT
function sleepsOf(s: Seg, standby: Map<string, number>, own: Night = NIGHT): Block[] {
  const out: Block[] = []
  const limit = s.wake ?? s.end
  const add = (kind: Block['kind'], a: number, b: number, least: number, hard = false) => {
    for (const x of out) if (a < x.end + HOUR && b > x.start - HOUR) { if (x.start > a) b = Math.min(b, x.start - HOUR); else a = Math.max(a, x.end + HOUR) }
    a = Math.max(a, s.start); b = Math.min(b, limit)
    a = Math.round(a / (15 * MIN)) * 15 * MIN
    if (b - a >= (least - 0.2) * HOUR) out.push({ kind, start: a, end: b, ...(hard || (b === limit && s.wake !== null) ? { hard: true } : {}) })
  }
  // By the local time at the hotel (or home) after landing:
  // night → sleep first; before 06:00 → sleep 5h; morning to 14:00 after a long flight → a nap before
  // going out: 3h (two sleep cycles) after 9h or more in the air, else 1h30, over by 16:30;
  // afternoon or evening after a long flight → no nap: dinner, then an early night from 21:00.
  // How they said they feel changes it: drained → sleep from when they said so, an hour longer
  // (up to 4h, over by 17:00), and a short nap even in the afternoon; fresh → no nap, normal night.
  if (s.arrived !== null) {
    const h = localHour(s.start, s.tz), day = localDate(s.start, s.tz), feel = s.land?.feel
    const from = (t: number) => Math.round(Math.max(t, s.land?.asked ?? 0) / (15 * MIN)) * 15 * MIN
    if (h >= 21 || h < 2) add('sleep', s.start + 45 * MIN, s.start + 45 * MIN + 8 * HOUR, 2)
    else if (h < 6) add('sleep', s.start + 45 * MIN, s.start + 45 * MIN + 5 * HOUR, 2)
    else if (!s.home && h >= 14) {
      // Up all night and at the hotel in the afternoon: a short nap, then the night (layoverNights).
      const a = from(s.start + 30 * MIN)
      if (feel === 'drained' || (feel !== 'fresh' && s.up !== undefined && s.start - s.up >= 14 * HOUR && h < 17)) add('sleep', a, Math.min(a + 1.5 * HOUR, atLocal(day, feel === 'drained' ? 19 : 18, s.tz)), 1)
    } else if (h >= 14 && s.longFlight) {
      if (feel === 'drained' || (s.overnight && feel !== 'fresh')) { const a = from(s.start + 30 * MIN); add('sleep', a, Math.min(a + 1.5 * HOUR, atLocal(day, 19, s.tz)), 1) }
      if (feel !== 'fresh') {
        const a = Math.max(atLocal(day, Math.max(21, own.bed - 2), s.tz), s.start + 2 * HOUR)
        add('sleep', a, a + 8 * HOUR, 3)
      }
    } else if ((s.longFlight || (s.up !== undefined && s.start - s.up >= 9 * HOUR)) && feel !== 'fresh') {
      // Second rest ended 2h before landing, so less nap needed; first rest was long ago, a bit more.
      const plan = Math.max(1, (s.overnight ? 4 : (s.flightH ?? 0) >= 9 || (s.up !== undefined && s.start - s.up >= 12 * HOUR) ? 3 : 1.5) + (s.napAdj ?? 0) + (s.restHow === 'none' ? 1 : s.restHow === 'bad' ? 0.5 : 0) + (s.restPrev === 'B' ? -1 : s.restPrev === 'A' ? 0.5 : 0))
      const a = from(s.start + 30 * MIN), cap = Math.min(atLocal(day, feel === 'drained' ? 17 : 16.5, s.tz), s.doha ? dohaNight(day, s.tz) - 4 * HOUR : Infinity)
      add('sleep', a, Math.min(a + (feel === 'drained' ? Math.min(4, plan + 1) : plan) * HOUR, cap), 1)
    }
  }
  // Before a flight.
  if (s.wake !== null) {
    // Crew rest on board: first rest comes soon after take-off, so a shorter nap; second rest is
    // many hours away, so a longer one.
    // Ahead of 12h or more of flying, half an hour more.
    const h = localHour(s.wake, s.tz), long = (s.nextH ?? 0) >= 12 ? 0.5 : 0
    const more = (s.nextH ?? 0) >= 9 ? (s.restNext === 'B' ? 1 : s.restNext === 'A' ? -1 : 0) : 0, mine = own.nap ?? 0
    if (h < Math.max(8, own.up) && h >= 1) add('sleep', s.wake - 7.5 * HOUR, s.wake, 3)
    else if (h >= 18 || h < 1) add('early', s.wake - Math.max(1.5, 3.5 + long + more + mine) * HOUR, s.wake, 1.5)
    // An afternoon pick-up: a nap only for a long flight, or when they have been up for hours.
    else if (h >= 14 && !(s.home && h < own.up + 8) && ((s.nextH ?? 0) >= 9 || h - 2 - own.up >= 5)) add('early', s.wake - Math.max(1.5, 2 + long + more + mine) * HOUR, s.wake, 1)
  }
  if (!s.home) { layoverNights(s, out, limit, (a, b) => add('sleep', a, b, 3)); return out.sort((a, b) => a.start - b.start) }
  const naps: Block[] = []
  // Ordinary nights, 02:00–10:00 or their own usual times; earlier before an early standby.
  for (let d = addDays(localDate(s.start, s.tz), -1); atLocal(d, Math.min(23, own.bed), s.tz) < s.end; d = addDays(d, 1)) {
    const sb = s.home ? standby.get(addDays(d, 1)) : undefined
    const usual = atLocal(addDays(d, 1), own.up, s.tz), rest = sb === undefined ? null : standbyRest(sb, usual), up = rest?.until ?? usual
    if (rest?.nap && rest.nap[0] > s.start && rest.nap[1] <= limit) naps.push({ kind: 'early', start: rest.nap[0], end: rest.nap[1], hard: true, call: true })
    const late = s.home && s.wake !== null && localDate(s.wake, s.tz) === addDays(d, 1) && !rest ? lateNight(s.wake, atLocal(d, own.bed, s.tz), usual) : null
    // Up to 1¼h earlier, the same length, when that makes room for a workout before leaving.
    if (late && own.train && s.leave !== null) {
      const end = Math.floor((s.leave - 3.75 * HOUR) / (15 * MIN)) * 15 * MIN, by = late[1] - end
      if (by > 0 && by <= 1.25 * HOUR && late[0] - by >= atLocal(d, own.bed, s.tz) - HOUR) { late[0] -= by; late[1] = end }
    }
    if (late && !out.some(x => x.end - x.start >= 4 * HOUR && x.end > atLocal(d, own.bed, s.tz) && x.start < late[1])) { add('sleep', late[0], late[1], 3, true); continue }
    // They already sleep through this night (home late, an early night after a flight, an early pick-up).
    const same = out.find(x => x.end - x.start >= 4 * HOUR && x.end > atLocal(d, own.bed, s.tz) && x.start < up)
    if (same) { if (up > usual) same.end = Math.max(same.end, Math.min(up, same.start + 10 * HOUR)); continue }
    add('sleep', Math.min(atLocal(d, own.bed, s.tz), up - Math.min(7.5, own.up + 24 - own.bed) * HOUR), up, 3, up < usual)
  }
  for (const n of naps) if (!out.some(x => n.start < x.end + 2 * HOUR && n.end > x.start)) out.push(n)
  return out.sort((a, b) => a.start - b.start)
}

// Standby duties from one person's rosters: wake-up times, and a label to show.
function standbyOf(rosters: Rec[]) {
  const starts = new Map<string, number>(), codes = new Map<string, string>()
  for (const r of rosters) for (const sb of standbyList(r.meta)) {
    const t = standbyTimes(sb, r.meta)
    codes.set(sb.date, `${t.airport ? 'Airport standby' : 'Standby'}${sb.start ? ` ${sb.start}` : ''}${sb.end ? `–${sb.end}` : ''}`)
    if (t.wake !== null) starts.set(sb.date, t.wake)
  }
  return { starts, codes }
}
// Standby is duty at home, ready to go: no gym in it. Without times the whole day is kept free.
// Airport standby also keeps the time to get ready and the way home free.
function standbyBlocks(rosters: Rec[]): (Busy & { open: boolean; from: number; to: number })[] {
  return rosters.flatMap(r => standbyList(r.meta).map(sb => ({ sb, t: standbyTimes(sb, r.meta) }))).map(({ sb, t }) => {
    if (t.start === null) { const a = dohaMs(`${sb.date}T00:00`); return { start: a, end: a + DAY, from: a, to: a + DAY, what: 'Standby', open: true } }
    const to = t.end ?? t.start + 12 * HOUR, from = t.leave ?? t.start
    return { start: t.airport ? from - 1.5 * HOUR : from, end: t.airport ? to + HOUR : to, from, to, what: 'Standby', open: false }
  })
}

// She keeps her hair fresh for work: no sweating in the 16 hours before a duty (the same waking day).
// Only for the roster with a role (the wife's); worked out from the rosters, so both pages agree.
const FRESH_MS = 16 * HOUR
function freshBefore(segs: Seg[], rosters: Rec[]): Busy[] {
  if (!rosters.some(r => r.meta?.role)) return []
  return [...segs.flatMap(s => (s.leave === null ? [] : [s.leave])), ...standbyBlocks(rosters).filter(b => !b.open).map(b => b.from)]
    .map(t => ({ start: t - FRESH_MS, end: t, what: 'Duty' }))
}

type SegSleep = Block & { seg: Seg }

// ------------------------------------------------ learning what suits them
// From what they tell Ginger about ordinary nights and whole workouts. Two of the last three
// answers pointing the same way change one thing by one small step, then the count starts again.
// "Change it back" (undo) goes back to their own setup. No AI.
export type LastSleep = { start: number; end: number; tz: string; real: boolean; night: boolean }
export type Habits = { bedShift: number; longer: number; gymShift: number; size: number; sleepWhy: string; gymWhy: string; timeWhy: string; usual: number | null; nap: number; napWhy: string }
// usual: the hour they really start training at home, from the times they put in (the middle of the last
// five, from three on). It becomes the hour gym time aims for; a "too early" or "too late" moves it on from there.
export function learnHabits(log: Log, before: string): Habits {
  const h: Habits = { bedShift: 0, longer: 0, gymShift: 0, size: 0, sleepWhy: '', gymWhy: '', timeWhy: '', usual: null, nap: 0, napWhy: '' }
  let starts: number[] = []
  let nights: (SleepWhy | '')[] = [], naps: string[] = [], sizes: string[] = [], times: string[] = []
  const all = Object.entries(log).filter(([d]) => d < before).flatMap(([, d]) => [
    ...(d.rate ?? []).filter(r => r.night).map(r => ({ on: r.on, go: () => sleep(r.how === 'good' ? '' : r.why ?? '') })),
    ...(d.rate ?? []).filter(r => r.nap && r.how !== 'none').map(r => ({ on: r.on, go: () => nap(r.how === 'good' ? '' : r.why ?? '') })),
    ...(d.wk ? [{ on: d.wk.on, go: () => { size(d.wk!.size); time(d.wk!.time) } }] : []),
    ...(d.done && d.time && d.w !== 'R' && (d.tz ?? DOHA) === DOHA ? [{ on: d.time[1], go: () => start(localHour(d.time![0], DOHA)) }] : []),
    ...(d.undo ?? []).map(u => ({ on: u.on, go: () => { if (u.what === 'nap') { h.nap = 0; h.napWhy = ''; naps = [] } else if (u.what === 'sleep') { h.bedShift = h.longer = 0; h.sleepWhy = ''; nights = [] } else { h.gymShift = h.size = 0; h.gymWhy = h.timeWhy = ''; h.usual = null; sizes = []; times = []; starts = [] } } })),
  ]).sort((a, b) => a.on - b.on)
  const two = (list: string[], v: string) => list.slice(-3).filter(x => x === v).length >= 2
  function sleep(why: SleepWhy | '') {
    nights.push(why)
    if (two(nights, 'late') && h.bedShift < 1.5) { h.bedShift += 0.5; h.sleepWhy = 'You couldn’t fall asleep on two nights, so your bedtime moved 30 minutes later.'; nights = [] }
    else if (two(nights, 'early') && h.bedShift > -1.5) { h.bedShift -= 0.5; h.sleepWhy = 'You woke too early on two nights, so your bedtime moved 30 minutes earlier.'; nights = [] }
    else if (two(nights, 'short') && h.longer < 1) { h.longer += 0.5; h.sleepWhy = 'Two nights felt too short, so your nights are 30 minutes longer.'; nights = [] }
  }
  // The nap before duty always ends at the wake-up call, so only its start can move.
  function nap(why: SleepWhy | '') {
    naps.push(why === 'late' || why === 'early' ? 'less' : why)
    if (two(naps, 'less') && h.nap > -1) { h.nap -= 0.5; h.napWhy = h.nap ? 'You could not sleep through two naps before duty, so they start 30 minutes later.' : 'You could not sleep through two naps before duty, so they are back to the normal length.'; naps = [] }
    else if (two(naps, 'short') && h.nap < 1) { h.nap += 0.5; h.napWhy = h.nap ? 'Two naps before duty felt too short, so they start 30 minutes earlier.' : 'Two naps before duty felt too short, so they are back to the normal length.'; naps = [] }
  }
  function size(v?: string) {
    if (!v) return
    sizes.push(v)
    if (two(sizes, 'long') && h.size > -1) { h.size--; h.gymWhy = h.size ? 'Two workouts felt too long, so each exercise has one set less.' : 'Two workouts felt too long, so they are back to the normal length.'; sizes = [] }
    else if (two(sizes, 'short') && h.size < 1) { h.size++; h.gymWhy = h.size ? 'Two workouts felt too short, so the first two exercises have one set more.' : 'Two workouts felt too short, so they are back to the normal length.'; sizes = [] }
  }
  function start(hour: number) {
    starts.push(hour)
    if (starts.length < 3) return
    const s = starts.slice(-5).sort((a, b) => a - b), k = s.length >> 1
    h.usual = Math.min(20, Math.max(7, Math.round((s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) * 4) / 4))
    h.gymShift = 0; h.timeWhy = ''
  }
  function time(v?: string) {
    if (!v) return
    times.push(v)
    if (two(times, 'early') && h.gymShift < 6) { h.gymShift += 1.5; h.timeWhy = 'Two workouts came too early in the day, so gym time moved 1½ hours later where your day allows.'; times = []; starts = [] }
    else if (two(times, 'late') && h.gymShift > -6) { h.gymShift -= 1.5; h.timeWhy = 'Two workouts came too late in the day, so gym time moved 1½ hours earlier where your day allows.'; times = []; starts = [] }
  }
  for (const x of all) x.go()
  return h
}
export const gymBase = (p: Profile) => (p.gymAt ? { morning: 8.5, midday: 13, evening: 18 }[p.gymAt] : 10.5)
export function ownNight(p: Profile, h: Habits): Night {
  const bed = Math.min(29, Math.max(19, (p.bed ?? NIGHT.bed) + h.bedShift - h.longer / 2))
  return { bed, nap: h.nap, up: Math.min(13, Math.max(3, (p.up ?? NIGHT.up) + h.bedShift + h.longer / 2)) }
}

// ------------------------------------------------ learning how they sleep
const SHORT = 48 * HOUR
const landOf = (log: Log, at: number) => Object.values(log).map(d => d.land).find((l): l is Land => !!l && Math.abs(l.at - at) < 3 * HOUR) ?? null
// From what they told Ginger after past flights:
// - drained after most of the last 5 long flights → naps after landing 30 min longer; fresh → 30 min shorter.
// - short layovers start near Doha time; 2 bad nights out of the last 3 on one way switch to the other.
export function learnSleep(log: Log): { napAdj: number; doha: boolean; why: string[] } {
  const all = Object.values(log).flatMap(d => (d.land ? [d.land] : [])).sort((a, b) => a.at - b.at)
  const feels = all.filter(x => x.feel).slice(-5), why: string[] = []
  let napAdj = 0
  if (feels.length >= 3) {
    const dr = feels.filter(x => x.feel === 'drained').length, fr = feels.filter(x => x.feel === 'fresh').length
    if (dr * 2 > feels.length) { napAdj = 0.5; why.push(`You felt drained after ${dr} of your last ${feels.length} long flights, so your nap after landing is 30 minutes longer.`) }
    else if (fr * 2 > feels.length) { napAdj = -0.5; why.push(`You felt fresh after ${fr} of your last ${feels.length} long flights, so your nap after landing is 30 minutes shorter.`) }
  }
  let doha = true, since = 0
  const rated = all.filter(x => x.slept && x.short)
  rated.forEach((x, i) => { const w = rated.slice(since, i + 1).filter(y => !!y.doha === doha).slice(-3); if (w.filter(y => y.slept === 'bad').length >= 2) { doha = !doha; since = i + 1 } })
  if (!doha) why.push('You slept badly on Doha time on short layovers, so they now follow local time.')
  else if (since > 0) why.push('You slept badly on local time on short layovers, so they are back near Doha time.')
  return { napAdj, doha, why }
}
function tagged(segs: Seg[], log: Log): Seg[] {
  const l = learnSleep(log)
  const rests = Object.values(log).flatMap(d => d.rate ?? []).filter(r => r.rest)
  for (const s of segs) {
    s.restHow = s.arrived === null ? undefined : rests.find(r => s.arrived! > r.at && s.arrived! - r.at < 20 * HOUR)?.how
    s.land = s.arrived !== null ? landOf(log, s.arrived) : null
    s.doha = !s.home && s.arrived !== null && s.end - s.start < SHORT && l.doha
    s.napAdj = l.napAdj
    s.restNext = s.home ? restOn(log, s.nextTrip, 'out') : restOn(log, s.trip, 'back')
    // Their real wake-up call at the layover replaces the estimate (take-off guessed from the landing).
    s.restPrev = s.home ? restOn(log, s.fromTrip, 'back') : restOn(log, s.trip, 'out')
    // Real rest times beat the estimate: a rest that ended within 3h 45m of landing counts as Rest B
    // (it ends up to 3h before TOD, which is 30 min before landing; Rest A always ends earlier than that).
    const real = s.home ? restLog(log, s.fromTrip)?.backAt : restLog(log, s.trip)?.outAt
    if (real && s.arrived !== null) s.restPrev = s.arrived - real[1] <= 3.75 * HOUR ? 'B' : 'A'
  }
  return segs
}
const flip = (x: RestSet | 'none' | undefined): RestSet | undefined => (x === 'A' ? 'B' : x === 'B' ? 'A' : undefined)
const restLog = (log: Log, trip?: string) => (trip ? Object.values(log).map(d => d.rest).find((r): r is RestLog => !!r && r.trip === trip) ?? null : null)
function restOn(log: Log, trip: string | undefined, dir: 'out' | 'back'): RestSet | undefined {
  const r = restLog(log, trip)
  if (!r) return undefined
  const mine = r[dir]
  return mine === 'A' || mine === 'B' ? mine : mine === 'none' ? undefined : flip(r[dir === 'out' ? 'back' : 'out'])
}
// The rest card: for the next flight of 9h or more, from 12h before its pick-up until it lands.
// Rest times from the flying time: everyone works the first 3h, 30 min together in the middle and
// from 2h before TOD (30 min before landing); the rest is split in two equal halves, as on the
// Crew rest page (lib/crew-rest.ts), which works out the real times.
export type RestCheck = { id: number; tz: string; city: string; wake: number | null; wakeEst: number | null; trip: string; dir: 'out' | 'back'; flight: string; hours: number; sure: boolean; set: RestSet | 'none' | null; derived: boolean; actual: [number, number] | null; dep: number; land: number; win: Record<RestSet, [number, number]>
  // soon: from 12h before pick-up (or landing at the layover). off: it has really taken off.
  // from: where the landing time comes from: FlightAware, the roster, or the flying distance.
  soon: boolean; off: boolean; from: 'live' | 'roster' | 'distance' }
type RestLeg = { dir: 'out' | 'back'; dep: number; land: number; leave: number; flight: string; from?: number; est?: number; keyed?: boolean; off: boolean; src: RestCheck['from'] }
function legsOf(t: Rec): RestLeg[] {
  const m = t.meta, live = liveOf(m), est = flightMs(m.lat, m.lon), city = String(m.city ?? m.iata ?? 'the layover')
  const legs: RestLeg[] = []
  if (isDohaDateTime(m.leave_doh)) {
    const dep = live.out?.off ?? live.out?.eoff ?? dohaMs(m.leave_doh), land = outLand(m) ?? dep + est
    legs.push({ off: !!live.out?.off, src: live.out?.on ?? live.out?.eon ? 'live' : outLand(m) !== null ? 'roster' : 'distance', dir: 'out', dep, land, leave: leaveHomeOf(m, t.status) ?? dep - 3 * HOUR, flight: m.flight_out ? `QR${String(m.flight_out).replace(/^QR/i, '')}` : `your flight to ${city}` })
  }
  // Flight home: only with a real take-off time, never a guessed one.
  const bd = backDuty(m)
  if (bd && bd.dep !== null && bd.wake !== null && bd.pickup !== null) {
    const { dep, land } = bd, leave = bd.pickup
    // The card for the flight home shows for the whole layover, so the wake-up call can go in early.
    legs.push({ off: !!live.back?.off, src: live.back?.on ?? live.back?.eon ? 'live' : 'roster', dir: 'back', dep, land, leave, from: isDohaDateTime(m.leave_doh) ? (outLand(m) ?? (live.out?.off ?? live.out?.eoff ?? dohaMs(m.leave_doh)) + est) : leave - 12 * HOUR, est: bd.wake, keyed: bd.keyed, flight: m.flight_back ? `QR${String(m.flight_back).replace(/^QR/i, '')}` : 'your flight home' })
  }
  return legs
}
// Both rests exactly the same length, on whole 5 minutes.
function restWindows(dep: number, land: number): Record<RestSet, [number, number]> {
  const FIVE = 5 * MIN, half = Math.floor(((land - dep) / HOUR - 6) / 2 * HOUR / FIVE) * FIVE, a0 = Math.round((dep + 3 * HOUR) / FIVE) * FIVE
  return { A: [a0, a0 + half], B: [a0 + half + 30 * MIN, a0 + 2 * half + 30 * MIN] }
}
// The crew rest on board to ask about: from when it ended (or the landing, when they did not say which
// rest they were) until a day after landing. Not when they said there was none.
export type RestAsk = { at: number; flight: string; win: [number, number] | null }
export function lastRest(rows: Rec[], person: string, log: Log, now: number): RestAsk | null {
  return rows.filter(r => r.category === 'trip' && r.meta?.person === person && r.status !== 'turnaround').flatMap(t => {
    const r = restLog(log, tripKey(t.meta))
    return legsOf(t).filter(g => g.land - g.dep >= 9 * HOUR && g.dep < now && now < g.land + DAY).flatMap(g => {
      const mine = r?.[g.dir], set = mine ?? flip(r?.[g.dir === 'out' ? 'back' : 'out'])
      if (mine === 'none') return []
      const win = r?.[g.dir === 'out' ? 'outAt' : 'backAt'] ?? (set === 'A' || set === 'B' ? restWindows(g.dep, g.land)[set] : null)
      return now >= (win ? win[1] : g.land) ? [{ at: g.dep, flight: g.flight, win }] : []
    })
  }).sort((a, b) => a.at - b.at).pop() ?? null
}
// next: also show a long flight that is still days away (the Crew rest page).
export function restCheck(rows: Rec[], person: string, log: Log, now: number, next = false): RestCheck | null {
  const trips = rows.filter(r => r.category === 'trip' && r.meta?.person === person && r.status !== 'turnaround')
    .sort((a, b) => String(a.meta.leave_doh ?? a.meta.return_doh).localeCompare(String(b.meta.leave_doh ?? b.meta.return_doh)))
  for (const t of trips) {
    const m = t.meta, trip = tripKey(m), city = String(m.city ?? m.iata ?? 'the layover'), legs = legsOf(t)
    for (const g of legs) {
      const hours = (g.land - g.dep) / HOUR
      const soon = now >= Math.min(g.leave - 12 * HOUR, g.from ?? Infinity)
      if (hours < 9 || now > g.land || !(soon || next)) continue
      const r = restLog(log, trip), mine = r?.[g.dir], other = flip(r?.[g.dir === 'out' ? 'back' : 'out'])
      return {
        tz: validTz(m.tz) ? m.tz : DOHA, city, id: t.id, wake: g.dir === 'back' && g.keyed ? g.est ?? null : null, wakeEst: g.est ?? null,
        soon, off: g.off, from: g.src, trip, dir: g.dir, flight: g.flight, hours, sure: hours >= 10, dep: g.dep, land: g.land,
        set: mine ?? other ?? null, derived: !mine && !!other, actual: r?.[g.dir === 'out' ? 'outAt' : 'backAt'] ?? null,
        win: restWindows(g.dep, g.land),
      }
    }
  }
  return null
}
// What to ask on the Trainer page: how they feel, up to 10h after landing from a long flight;
// how they slept, the morning after the first night away.
export type LandCheck = { ask: 'feel' | 'slept' | null; at: number; city: string; feel: Feel | null; slept: Slept | null; short: boolean; doha: boolean; why: string[] }
export function landingCheck(rows: Rec[], person: string, log: Log, now: number): LandCheck | null {
  const l = learnSleep(log)
  const s = tagged(segments(rows, person, now - 3 * DAY, now + DAY), log).find(x => x.arrived !== null && x.arrived <= now && x.end > now && x.longFlight)
  if (!s || s.arrived === null) return l.why.length ? { ask: null, at: 0, city: '', feel: null, slept: null, short: false, doha: false, why: l.why } : null
  const e = s.land ?? null, short = !s.home && s.end - s.start < SHORT, h = localHour(now, s.tz)
  const ask = now < s.arrived + 10 * HOUR ? 'feel' : !s.home && !e?.slept && now > s.arrived + 12 * HOUR && h >= 5 && h < 15 ? 'slept' : null
  return { ask, at: s.arrived, city: s.city, feel: e?.feel ?? null, slept: e?.slept ?? null, short, doha: !!s.doha, why: l.why }
}
// A daytime nap whose start has passed. The nap after landing from a long flight still counts:
// drained people sleep when they get in, so it runs from now, as long as planned, until 16:30.
// Other missed naps are dropped.
function napNow(b: SegSleep, now: number): SegSleep | null {
  const s = b.seg, h = localHour(b.start, s.tz)
  if (b.real || (b.call && b.end - now >= 45 * MIN)) return b
  if (b.end - b.start >= 4 * HOUR || b.start >= now - 15 * MIN || h < 6 || h >= 20) return b
  // Once they said how they feel, the nap was planned from that tap: it stays put.
  if (s.land?.feel && b.end > now) return b
  if (s.arrived !== null && s.longFlight && b.start - s.start < 3 * HOUR) {
    const cap = atLocal(localDate(s.start, s.tz), 16.5, s.tz), end = Math.min(now + (b.end - b.start), cap)
    return end - now >= HOUR ? { ...b, start: now, end: Math.ceil(end / (15 * MIN)) * 15 * MIN } : null
  }
  return null
}
// The earliest and latest good START for an hour of gym in one stay on one day:
// 2h after waking, well before the next sleep and the pick-up. null = no room.
// slept: a daytime sleep they logged counts as waking up again, so the gym comes after it
// (2 hours after, or 1 hour after a short nap) instead of being planned before it.
// ready: hours after waking up. 2 on a normal day, less when they are going out and it is the only time left.
function gymWindow(seg: Seg, sleeps: SegSleep[], date: string, slept = false, awake = 2): [number, number] | null {
  const d0 = atLocal(date, 0, seg.tz)
  const own = sleeps.filter(b => b.seg === seg)
  const day = slept ? own.filter(b => b.real && b.start >= d0 + 7 * HOUR && b.start < d0 + 18 * HOUR && b.end > d0 + 14 * HOUR) : []
  const asleep = own.filter(b => !day.includes(b)), ready = Math.max(...day.map(b => b.end + (b.end - b.start < 2 * HOUR ? 1 : 2) * HOUR), -Infinity)
  const wakeUp = Math.max(...asleep.filter(b => b.end <= d0 + 14 * HOUR).map(b => b.end), seg.arrived !== null ? seg.start : -Infinity)
  const nextSleep = asleep.filter(b => b.start > Math.max(wakeUp, d0)).sort((a, b) => a.start - b.start)[0]
  const lo = Math.max(d0 + 7 * HOUR, wakeUp + awake * HOUR, ready, seg.start + (seg.arrived !== null ? 1.5 * HOUR : 0))
  const hi = Math.min(d0 + 20 * HOUR, (nextSleep?.start ?? Infinity) - (nextSleep?.call ? 2 : nextSleep?.kind === 'early' ? 4 : 3.5) * HOUR, (seg.leave ?? Infinity) - 4.5 * HOUR)
  return hi >= lo ? [lo, hi] : null
}
// The day they fly out: an hour of gym is still fine when it starts an hour after waking up and is over
// 1½ hours before they leave or nap. Landed that same day: only after at least 3 hours of sleep.
function flightDayWindow(seg: Seg, sleeps: SegSleep[], date: string, len: number): [number, number] | null {
  const d0 = atLocal(date, 0, seg.tz)
  // A pick-up soon after midnight belongs to the evening before.
  if (seg.leave === null || seg.leave < d0 + 4 * HOUR || seg.leave >= d0 + 28 * HOUR) return null
  const own = sleeps.filter(b => b.seg === seg), before = own.filter(b => b.end <= seg.leave! && b.kind !== 'early')
  const woke = before.sort((a, b) => a.end - b.end).pop()
  if (seg.arrived !== null && seg.start > d0 - 3 * HOUR && !(woke && woke.end - woke.start >= 2.9 * HOUR)) return null
  const nap = own.find(b => b.kind === 'early' && b.start > (woke?.end ?? d0))
  const lo = Math.max(d0 + 7 * HOUR, (woke?.end ?? -Infinity) + HOUR), hi = Math.min(d0 + 20 * HOUR, seg.leave, nap?.start ?? Infinity) - 1.5 * HOUR - len
  return hi >= lo ? [lo, hi] : null
}
// The slot itself: 10:30 if it fits, else as close as the window allows.
// late: today's slot has gone by and is not done yet, so move it later if there is room.
const slotIn = ([lo, hi]: [number, number], d0: number, late: number, like = 10.5) =>
  Math.round(Math.min(hi, Math.max(lo, d0 + like * HOUR, late > hi ? 0 : late)) / (15 * MIN)) * 15 * MIN

// The same slot, kept clear of their plans: an hour of gym and half an hour on both sides.
// The nearest free quarter of an hour in the window, or null when there is none.
const clashes = (t: number, busy: Busy[], len = HOUR) => busy.some(x => t < x.end + 30 * MIN && t + len > x.start - 30 * MIN)
function freeSlot(w: [number, number], slot: number, late: number, busy: Busy[], len = HOUR, inside = false): number | null {
  if (!clashes(slot, busy, len) && (!inside || (slot >= Math.max(w[0], late) && slot <= w[1]))) return slot
  const step = 15 * MIN, first = Math.ceil(Math.max(w[0], late) / step) * step
  let best: number | null = null
  for (let t = first; t <= w[1]; t += step) if (!clashes(t, busy, len) && (best === null || Math.abs(t - slot) < Math.abs(best - slot))) best = t
  return best
}
// Sleep around their plans. Out late: bed 45 minutes after they are back, and up later if nothing
// fixes the morning. Something early: up an hour before it, and to bed earlier to make up for it.
function around(plan: SegSleep[], busy: Busy[], now: number): SegSleep[] {
  const Q = 15 * MIN, out: SegSleep[] = []
  for (const b of plan) {
    const len = b.end - b.start, night = len >= 4 * HOUR
    let { start, end } = b
    for (const x of busy) {
      const back = Math.ceil((x.end + 45 * MIN) / Q) * Q, ready = Math.floor((x.start - (night ? HOUR : 45 * MIN)) / Q) * Q
      if (back <= start || ready >= end) continue
      if (x.start <= start + 2 * HOUR) {
        start = back
        if (!b.hard) end = Math.max(end, Math.min(start + len, b.end + 3 * HOUR))
      } else {
        const lost = end - ready
        end = ready
        if (night && start > now) start = Math.max(start - Math.min(2 * HOUR, lost), b.seg.start + 45 * MIN, now)
      }
    }
    const before = out[out.length - 1]
    if (before && start < before.end + HOUR) start = before.end + HOUR
    if (end - start >= HOUR) out.push({ ...b, start, end })
  }
  return out.map((b, i) => { const n = out[i + 1]; return n && b.end > n.start - HOUR && n.start - HOUR - b.start >= HOUR && !b.hard ? { ...b, end: Math.min(b.end, n.start - HOUR) } : b })
}
export const outsOf = (log: Log): Out[] => Object.values(log).flatMap(d => d.outs ?? []).filter(x => x && Number.isFinite(x.start) && x.end > x.start).sort((a, b) => a.start - b.start)

// ☕ Coffee around one flight, from a day before it until they are back on the ground. Before every sleep
// on the way there is a last coffee: the sleep before the flight, the crew rest on board (when there is
// one) and the first sleep after landing. 8 hours before a real sleep, 6 before a nap or a crew rest, and
// never less than one cup in the first half hour after waking up.
const lastCup = (start: number, up: number, hours: number) => Math.round(Math.max(up + 30 * MIN, start - hours * HOUR) / (15 * MIN)) * 15 * MIN
// at: the last coffee. one: only the cup after waking up fits. none: not even that. set: only if they are that rest.
export type Cup = { at: number; tz: string; what: 'sleep' | 'nap' | 'rest' | 'landed'; start: number; end: number; tz2: string; one: boolean; none: boolean; set?: RestSet }
export type FlightCups = { to: string; rest: RestSet | 'own' | 'none' | 'ask' | 'short'; cups: Cup[]; away: { tz: string; city: string } } // away: the layover end, to show its time next to Doha's
function flightCups(rows: Rec[], person: string, log: Log, segs: Seg[], sleeps: SegSleep[], now: number): FlightCups | null {
  const i = segs.findIndex((s, k) => s.leave !== null && now < (segs[k + 1]?.start ?? s.leave) && s.start <= Math.max(now, segs[0].start))
  const s = segs[i], next = segs[i + 1]
  if (!s || s.leave! - now > 24 * HOUR) return null
  const cups: Cup[] = [], land = next?.start ?? s.leave!
  let up = Math.max(s.start, ...sleeps.filter(b => b.seg === s && b.end <= now).map(b => b.end))
  const add = (what: Cup['what'], start: number, end: number, tz2: string, hours: number, set?: RestSet, latest = Infinity) => {
    if (start > now) {
      const at = Math.max(Math.min(lastCup(start, up, hours), latest), Math.round((up + 30 * MIN) / (15 * MIN)) * 15 * MIN)
      cups.push({ at, tz: at < s.leave! ? s.tz : at < land ? DOHA : next!.tz, what, start, end, tz2, one: at <= up + 40 * MIN, none: at > start - 3 * HOUR, ...(set ? { set } : {}) })
    }
    if (set !== 'B') up = Math.max(up, end)
  }
  for (const b0 of sleeps.filter(b => b.seg === s && b.end > now)) {
    const b = napNow(b0, now)
    if (b) add(b.end - b.start < 1.9 * HOUR ? 'nap' : 'sleep', b.start, b.end, s.tz, b.end - b.start < 1.9 * HOUR ? 6 : 8)
  }
  const long = (s.nextH ?? 0) >= 9 || undefined, r = restCheck(rows, person, log, now, true)
  const mine = r && r.dep > s.leave! - HOUR && r.dep < land ? r : null
  const rest: FlightCups['rest'] = !mine ? (long && now > s.leave! ? 'none' : 'short') : mine.set === 'none' ? 'none' : mine.actual ? 'own' : mine.set ?? 'ask'
  if (mine && rest !== 'none') {
    if (s.wake !== null) up = Math.max(up, s.wake)
    if (mine.actual) add('rest', mine.actual[0], mine.actual[1], DOHA, 6)
    else if (mine.set === 'A' || mine.set === 'B') add('rest', ...mine.win[mine.set], DOHA, 6)
    else { const was = up; add('rest', ...mine.win.B, DOHA, 6, 'B'); up = was; add('rest', ...mine.win.A, DOHA, 6, 'A'); cups.sort((a, b) => a.start - b.start) }
  } else if (s.wake !== null) up = Math.max(up, s.wake)
  // After landing. While still at work 6 hours is enough, so there is coffee for most of a night flight.
  const after = next && sleeps.filter(b => b.seg === next)[0]
  if (after && after.start - next.start < 18 * HOUR) {
    const off = after.start - 8 * HOUR >= next.start
    add('landed', after.start, after.end, next.tz, off ? 8 : 6, undefined, off ? Infinity : Math.floor(next.start / (15 * MIN)) * 15 * MIN)
  }
  return cups.length ? { to: s.to ?? '', rest, cups, away: s.home && next ? { tz: next.tz, city: next.city } : { tz: s.tz, city: s.city } } : null
}

const landedOn = (s: Seg, date: string) => {
  const d0 = atLocal(date, 0, s.tz)
  return s.arrived !== null && (localDate(s.arrived, s.tz) === date || (s.longFlight && s.start > d0 - 3 * HOUR && s.start < d0 + DAY))
}

// partner: the other person's name. On days you are both home in Doha and both
// rosters leave room, the gym time is one that suits both. It uses their ROSTER
// only (which you both see anyway), never their private Trainer details.
export function schedule(rows: Rec[], person: string, p: Profile, log: Log, now: number, days = 7, partner?: string | null, after?: string, calendar: Busy[] = []): { today: string; tz: string; days: DayPlan[]; rosterEnd: string | null; last: LastSleep | null; nap: LastSleep | null; cups: FlightCups | null } {
  const from = now - 3 * DAY, to = now + (days + 2) * DAY
  const segs = tagged(segments(rows, person, from, to), log)
  const rosters = rows.filter(r => r.category === 'roster' && r.meta?.person === person)
  const rosterEnd = rosters.map(r => String(r.meta.end ?? '')).sort().pop() || null
  const { starts: standby, codes } = standbyOf(rosters)
  const habits = learnHabits(log, '9999'), own: Night = { ...ownNight(p, habits), train: p.days >= 5 && !rosters.some(r => r.meta?.role) }, like = (habits.usual ?? gymBase(p)) + habits.gymShift, gymLen = habits.size > 0 ? 75 * MIN : HOUR
  const busy: Busy[] = [...outsOf(log), ...calendar].filter(x => x.end > from && x.start < to).sort((a, b) => a.start - b.start)
  const plan0: SegSleep[] = around(segs.flatMap(s => sleepsOf(s, standby, own).map(b => ({ ...b, seg: s }))).sort((a, b) => a.start - b.start), busy, now)
  // The sleeps they really took replace the planned ones they overlap.
  const real: SegSleep[] = realSleeps(log).filter(([a, b]) => (b || now) > from && a < to).flatMap(([a, b]) => {
    const seg = segs.find(s => s.start <= a && s.end > a)
    if (!seg) return []
    const over = plan0.find(p => p.start < (b || now) && p.end > a)
    return [{ kind: 'sleep' as const, start: a, end: b || Math.max(now + 5 * MIN, over?.end ?? 0), seg, real: true }]
  })
  // A nap that started well before a planned night and only ran into it does not replace it:
  // the night starts later, 1½ hours after the nap at the earliest, and never before their usual bedtime.
  const kept = plan0.flatMap(p => {
    const hit = real.filter(r => p.start < r.end && p.end > r.start)
    if (!hit.length) return [p]
    const nap = hit.length === 1 && hit[0].end <= now && hit[0].end - hit[0].start < 4 * HOUR && hit[0].start < p.start - 30 * MIN && p.end - p.start >= 4 * HOUR ? hit[0] : null
    if (!nap || nap.end > (p.start + p.end) / 2) return []
    const day = localDate(p.start, p.seg.tz), usual = localHour(p.start, p.seg.tz) >= 18 ? atLocal(day, own.bed, p.seg.tz) : p.start
    const start = Math.ceil(Math.max(p.start, nap.end + 1.5 * HOUR, usual) / (15 * MIN)) * 15 * MIN, end = p.hard ? p.end : Math.min(p.end + 3 * HOUR, start + (p.end - p.start))
    return end - start >= 3 * HOUR ? [{ ...p, start, end }] : [{ ...p, start: Math.ceil(nap.end / (15 * MIN)) * 15 * MIN }]
  })
  const sleeps: SegSleep[] = [...kept, ...real].sort((x, y) => x.start - y.start)
  const here = segs.find(s => s.start <= now && s.end > now) ?? segs.find(s => s.start > now) ?? segs[segs.length - 1]
  const tz = here?.tz ?? DOHA
  const today = localDate(now, tz)

  // Days both can train at the same time. Worked out the same way from either side,
  // so both pages show the same time. Only inside both saved rosters.
  const theirs = partner ? rows.filter(r => r.category === 'roster' && r.meta?.person === partner) : []
  const theirSegs = theirs.length ? tagged(segments(rows, partner!, from, to), {}) : []
  const theirStandby = standbyOf(theirs).starts
  const onCall = standbyBlocks(rosters), fresh = freshBefore(segs, rosters), anyCall = [...onCall, ...standbyBlocks(theirs), ...fresh, ...freshBefore(theirSegs, theirs)]
  // After drinks: no gym for the 12 hours after they are back.
  const noGym: Busy[] = [...busy.map(x => (hasDrinks(x) ? { ...x, end: x.end + 12 * HOUR } : x)), ...onCall, ...fresh]
  const theirSleeps: SegSleep[] = theirSegs.flatMap(s => sleepsOf(s, theirStandby).map(b => ({ ...b, seg: s })))
  const covered = (list: Rec[], d: string) => list.some(r => String(r.meta.start ?? '') <= d && String(r.meta.end ?? '') >= d)
  const homeWindows = (list: Seg[], naps: SegSleep[], d: string) =>
    list.filter(s => s.home && s.end > atLocal(d, 0, DOHA) && s.start < atLocal(d, 24, DOHA) && !(s.longFlight && landedOn(s, d)))
      .flatMap(s => { const w = gymWindow(s, naps, d); return w ? [w] : [] })
  const shared = new Map<string, number>()
  for (let i = 0; theirs.length && i < days + 6; i++) {
    const d = addDays(today, i)
    if (!covered(rosters, d) || !covered(theirs, d)) continue
    const both = homeWindows(segs, sleeps, d).flatMap(a => homeWindows(theirSegs, theirSleeps, d).map((b): [number, number] => [Math.max(a[0], b[0]), Math.min(a[1], b[1])])).filter(w => w[1] >= w[0])
    if (!both.length) continue
    const late = i === 0 && !log[d]?.done ? now + 30 * MIN : 0
    const slot = slotIn(both[0], atLocal(d, 0, DOHA), late)
    if (clashes(slot, anyCall)) continue
    if (!late || slot >= now - HOUR) shared.set(d, slot)
  }

  // Strength days already done in the 6 days before a date (real log, then the plan).
  const planned: Record<string, string> = {}
  const out: DayPlan[] = []
  // Where the A-B-C-D rotation stands (as sessionIds works it out), so a day before a night
  // flight can still be an upper-body session: only legs are kept off those days.
  const order = Object.keys(program(p))
  const lastDone = Object.keys(log).filter(d => d < today && lastLift(log[d])).sort().pop()
  let rot = order.indexOf(lastDone ? lastLift(log[lastDone])! : after ?? '')
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i)
    const touching = segs.filter(s => localDate(s.start, s.tz) <= date && localDate(s.end - 1, s.tz) >= date)
    const overlap = (s: Seg) => Math.min(s.end, atLocal(date, 24, s.tz)) - Math.max(s.start, atLocal(date, 0, s.tz))
    const seg = i === 0 && here && touching.includes(here) ? here : touching.sort((a, b) => overlap(b) - overlap(a))[0] ?? segs.find(s => localDate(s.start, s.tz) > date) ?? here
    if (!seg) break
    const z = seg.tz, d0 = atLocal(date, 0, z), d1 = atLocal(date, 24, z)
    const inDay = touching.includes(seg)
    const mine = sleeps.filter(b => b.end > d0 && b.start < d1 + 6 * HOUR)
    // The day's sleeps to show: those that end later than its start and begin before 05:00 next day.
    const list = mine.filter(b => b.start < d1 + 5.5 * HOUR && !(i > 0 && b.end <= d0 + 13 * HOUR && b.start < d0 + 5.5 * HOUR && b.kind === 'sleep' && b.start < d0 && out[i - 1]?.sleeps.some(x => x.start === b.start)) && !(i === 0 && b.end <= now) && b.seg.start >= seg.start)
      // A night that starts after midnight belongs to the evening before, where it is already shown.
      .filter(b => !(i > 0 && b.kind === 'sleep' && b.start >= d0 && b.start < d0 + 5.5 * HOUR && b.start - b.seg.start > 3 * HOUR && out[i - 1]?.sleeps.some(x => x.start === b.start)))
      .flatMap(b => { const x = napNow(b, now); return x ? [x] : [] })
      .flatMap(b => { const x = b.real || b.end - b.start >= 4 * HOUR ? undefined : busy.find(x => x.start < b.end + 45 * MIN && x.end > b.start); return !x ? [b] : x.start - 45 * MIN - b.start >= HOUR ? [{ ...b, end: x.start - 45 * MIN }] : [] })

    let gym: number | null = null, together = false, pre = false
    if (inDay) {
      const w = gymWindow(seg, sleeps, date, !log[date]?.done)
      const late = i === 0 && !log[date]?.done ? now + 30 * MIN : 0
      if (w) gym = freeSlot(w, slotIn(w, d0, late, like), late, noGym, gymLen)
      // Going out leaves no normal slot: train soon after waking up, over an hour before they leave.
      const next = gym === null ? noGym.find(x => busy.some(y => y.start === x.start) && x.start > Math.max(d0, late) && x.start < d1) : undefined
      const soon = next ? gymWindow(seg, sleeps, date, !log[date]?.done, 0.75) : null
      if (next && soon) gym = freeSlot([soon[0], Math.min(soon[1], next.start - HOUR - gymLen)], Math.floor((next.start - HOUR - gymLen) / (15 * MIN)) * 15 * MIN, late, noGym, gymLen, true)
      const both = seg.home ? shared.get(date) : undefined
      if (w && both !== undefined && both >= w[0] - 8 * MIN && both <= w[1] + 8 * MIN && !clashes(both, noGym, gymLen)) { gym = both; together = true }
      const eve = gym === null || (landedOn(seg, date) && seg.longFlight) ? flightDayWindow(seg, sleeps, date, gymLen) : null
      if (eve) { gym = freeSlot(eve, Math.round(Math.max(late, Math.min(eve[1], eve[0] + 30 * MIN)) / (15 * MIN)) * 15 * MIN, late, noGym, gymLen, true); pre = gym !== null; together = false }
      const want = seg.home ? p.home : p.away
      if (gym !== null && want !== 'body' && localHour(gym, z) < 7) { gym = null; together = false }
    }
    const wasFree = gym !== null, landedToday = landedOn(seg, date)
    const nightOut = sleeps.some(b => b.seg === seg && b.kind === 'early' && b.start >= d0 && b.start < d1 && b.end - b.start > 2.5 * HOUR)
    const recent = Array.from({ length: 6 }, (_, k) => addDays(date, -1 - k))
    const did = (d: string) => (log[d]?.done ? log[d].w : undefined) ?? planned[d]
    const strength = recent.reduce((n, d) => n + (isLift(did(d)) ? 1 : 0) + extraLifts(log[d]), 0)
    const trained = recent.reduce((n, d) => n + (did(d) && did(d) !== 'R' ? 1 : 0) + extraLifts(log[d]), 0)
    // Would training today use up the week's sessions before a day you can train together? Then rest today.
    const count = (from: string, to: string) => { let n = 0; for (let d = from; d <= to; d = addDays(d, 1)) { if (did(d) && did(d) !== 'R') n++; n += extraLifts(log[d]) } return n }
    const saveIt = !together && [1, 2, 3, 4, 5, 6].some(k => {
      const d = addDays(date, k)
      if (!shared.has(d)) return false
      // Full-body sessions need a day in between, so two shared days in a row count as one.
      let ahead = 0, lastOne = ''
      for (let j = 1; j < k; j++) {
        const x = addDays(date, j)
        if (shared.has(x) && (strengthPerWeek(p) >= 4 || lastOne !== addDays(x, -1))) { ahead++; lastOne = x }
      }
      if (strengthPerWeek(p) < 4 && lastOne === addDays(d, -1)) return false
      const before = count(addDays(d, -6), addDays(date, -1)) + ahead
      return before < p.days && before + 1 >= p.days
    })
    let kind: DayPlan['kind'] = 'rest'
    // 6 days a week: a 5th strength workout in a week with no long flight (9h+) around it.
    const longNear = segs.some(s => !s.home && Math.max(s.flightH ?? 0, s.nextH ?? 0) >= 9 && s.start < atLocal(addDays(date, 2), 0, DOHA) && s.end > atLocal(addDays(date, -6), 0, DOHA))
    const cap = p.days >= 6 && !p.careful && !longNear ? 5 : strengthPerWeek(p)
    if (gym !== null && (pre || !(landedToday && seg.longFlight)) && trained < p.days && !saveIt) kind = strength >= cap || (pre && landedToday) || ((nightOut || pre) && !/^Upper/.test(program(p)[order[(rot + 1) % order.length]]?.name ?? '')) ? 'cardio' : 'strength'
    // Full-body sessions need a day in between: cardio there if the week still has one to place.
    if (kind === 'strength' && strengthPerWeek(p) < 4 && isLift(did(addDays(date, -1)))) kind = recent.filter(d => did(d) === 'W').length < p.days - strengthPerWeek(p) ? 'cardio' : 'rest'
    if (p.careful && kind === 'strength') kind = 'cardio'
    if (log[date]?.w && !(p.careful && isStrength(log[date].w))) kind = isLift(log[date].w) ? 'strength' : log[date].w === 'R' ? 'rest' : 'cardio'
    if (kind === 'rest') { gym = null; together = false }
    // Done, and they said when: show that instead of the plan.
    const really = log[date]?.done && kind !== 'rest' ? log[date].time : undefined
    if (really) gym = really[0]
    if (kind === 'strength') rot = isStrength(log[date]?.w) ? order.indexOf(log[date].w!) : log[date]?.w === 'M' ? rot : (rot + 1) % order.length
    const lastExtra = lastLift({ more: log[date]?.more })
    if (lastExtra) rot = order.indexOf(lastExtra)
    planned[date] = kind === 'strength' ? 'A' : kind === 'cardio' ? 'W' : 'R'

    const leaves = seg.leave !== null && seg.leave >= d0 && seg.leave < d1 + 3 * HOUR ? seg.leave : null
    const lands = seg.arrived !== null && localDate(seg.arrived, z) === date ? seg.arrived : null
    const event = leaves !== null ? { label: 'Pick-up', at: leaves, about: !seg.pickup } : lands !== null ? { label: 'Landed', at: lands, about: seg.about } : null
    const headline = !inDay ? 'Flying' : leaves !== null ? `Flight to ${seg.to}` : seg.home ? 'Home' : `Layover, ${seg.city}`
    const bed = sleeps.filter(b => b.start >= d0 + 10 * HOUR && b.start < d1 + 6 * HOUR && b.end - b.start >= 1.9 * HOUR)[0] ?? null
    const up = sleeps.filter(b => b.end > d0 && b.end <= d0 + 14 * HOUR).pop()?.end ?? d0 + 7 * HOUR
    const coffee = bed && inDay ? lastCup(bed.start, up, 8) : null

    // Everything between two stays is duty (travel to work, flight, travel back).
    const duty: Block[] = []
    for (let k = 0; k + 1 < segs.length; k++) duty.push({ kind: 'duty', start: segs[k].end, end: segs[k + 1].start })
    for (const s of onCall) if (!s.open) duty.push({ kind: 'duty', start: s.from, end: s.to })
    const clip = (b: Block) => ({ kind: b.kind, start: Math.max(b.start, d0), end: Math.min(b.end, d1) })
    // Why there is no workout, in words: a rest day should never look like a mistake.
    const t = (ms: number) => clock(ms, z), called = onCall.some(s => s.start < d1 && s.end > d0 + 6 * HOUR), night = seg.arrived !== null && localDate(seg.arrived, z) === date
    const why = kind !== 'rest' || log[date]?.w ? undefined
      : !inDay ? 'You are flying'
      : leaves !== null && night ? `You land at ${t(seg.arrived!)} and leave again at ${t(leaves)}`
      : leaves !== null && localDate(leaves, z) === date ? seg.pickup || !seg.home ? `Too close to your pick-up at ${t(leaves)}` : `Too close to leaving home, about ${t(leaves)}`
      : lands !== null ? `You land at ${t(lands)}`
      : landedToday && seg.longFlight ? 'Recovering from a long flight'
      : seg.home && called ? 'You are on standby'
      : busy.some(x => hasDrinks(x) && x.end + 12 * HOUR > d0 + 10 * HOUR && x.start < d1) ? 'Going out with drinks'
      : trained >= p.days ? `You reached your ${p.days} workouts this week`
      : saveIt ? 'Saved for a day you can train together'
      : wasFree ? 'A rest day between workouts' : 'No good time left today'
    const blocks = [...mine.map(({ kind, start, end }) => ({ kind, start, end })), ...duty, ...(gym !== null ? [{ kind: 'gym' as const, start: gym, end: really?.[1] ?? gym + gymLen }] : []), ...busy.filter(x => !x.cal).map(x => ({ kind: 'out' as const, start: x.start, end: x.end }))].map(clip).filter(b => b.end - b.start >= 5 * MIN)
    out.push({ date, tz: z, city: seg.city, home: seg.home, headline, event, sleeps: list.map(({ kind, start, end, real, seg: s }) => ({ kind, start, end, tz: s.tz, city: s.city, ...(real ? { real } : {}) })), gym, together, kind, coffee, blocks, ...(why ? { why } : {}), ...(pre && gym !== null ? { pre } : {}), ...(kind === 'rest' && fresh.some(x => clashes(d0 + 12 * HOUR, [x])) ? { fresh: true } : {}), standby: seg.home ? codes.get(date) ?? null : null, ...(seg.home && onCall.some(s => s.open && localDate(s.start, DOHA) === date) ? { sbOpen: true } : {}), outs: busy.filter(x => x.end > d0 && x.start < d1) })
  }
  // The long sleep that just ended, to ask how it was.
  // The nap before an afternoon, evening or night pick-up is asked about on its own.
  const preDuty = (b: SegSleep) => {
    const s = b.seg
    if (b.kind === 'early') return true
    if (!b.real || s.wake === null || s.leave === null) return false
    const w = localHour(s.wake, s.tz)
    return (w >= 14 || w < 1) && s.leave - b.end < 5 * HOUR && b.start > s.wake - 8 * HOUR && b.end - b.start < 6 * HOUR
  }
  const awake = !realSleeps(log).some(x => !x[1] && now - x[0] < 20 * HOUR)
  const napped = sleeps.filter(b => b.end <= now && now - b.end < DAY && preDuty(b)).pop()
  const slept = sleeps.filter(b => b.end <= now && now - b.end < 14 * HOUR && b.end - b.start >= 3 * HOUR && !preDuty(b)).pop()
  const h = slept ? localHour(slept.start, slept.seg.tz) : 0
  const nap = napped && awake ? { start: napped.start, end: napped.end, tz: napped.seg.tz, real: !!napped.real, night: false } : null
  const last = slept && awake ? { start: slept.start, end: slept.end, tz: slept.seg.tz, real: !!slept.real, night: slept.kind === 'sleep' && (h >= 19 || h < 5) } : null
  return { today, tz, days: out, rosterEnd, last, nap, cups: flightCups(rows, person, log, segs, sleeps, now) }
}

// 📈 Results: the latest try at every exercise (last 5 weeks) and what it changes.
export type Result1 = { name: string; date: string; was: string; word: Next['word']; next: string; why: string }
export type Review = { items: Result1[]; workouts: number; hard: number; easy: number; protein: { hit: number; of: number } | null; easier: boolean; extra: number; avg: number | null }
export function review(p: Profile, log: Log, today: string, adj = 0, len: Lengths = {}): Review {
  const items: Result1[] = [], seen = new Set<string>()
  const dates = Object.keys(log).filter(d => d >= addDays(today, -35) && d <= today && !log[d].tired).sort().reverse()
  for (const [date, day] of dates.flatMap(d => parts(log[d]).filter(x => x.done && x.w).map((x): [string, DayLog] => [d, x]))) {
    const id = day.w!
    for (const x of listOf(p, id, day.place ?? p.home, log, date)) {
      const key = x.fixed ? `${id}:${x.name}` : x.name
      if (seen.has(key)) continue
      if (x.fixed) {
        const did = day.did?.[x.name], n = did ? fixedNext(x, did, effortOf(day, x.name)) : null
        if (!did || !n) continue
        items.push({ name: x.name, date, was: did, word: n.word, next: n.text, why: n.why })
      } else {
        const sets = day.sets?.[x.name]
        if (!sets?.length) continue
        const n = nextFor(x, triesOf(log, x.name, date)), top = Math.max(...sets.map(s => s[0])), reps = Math.min(...sets.filter(s => s[0] === top).map(s => s[1]))
        const say = (kg: number, r: number) => (x.step ? `${kg} kg x ${r}` : `${r} reps`)
        items.push({ name: x.name, date, was: say(top, reps), word: n.word, next: say(n.kg, n.reps), why: n.why ?? '' })
      }
      seen.add(key)
    }
  }
  const week = Object.keys(log).filter(d => d > addDays(today, -7) && d <= today)
  const done = week.filter(d => log[d].done && log[d].w !== 'R'), goal = targets(p, adj)
  const times = week.flatMap(d => parts(log[d])).flatMap(x => (x.done && x.time && x.w !== 'R' ? [x.time[1] - x.time[0]] : []))
  const ate = week.filter(d => d < today && (log[d].food?.p ?? 0) > 0)
  return {
    items, extra: week.reduce((n, d) => n + (log[d].more?.length ?? 0), 0), avg: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length / MIN) : null, workouts: done.length, hard: done.filter(d => feelOf(log[d]) === 'hard').length, easy: done.filter(d => feelOf(log[d]) === 'easy').length,
    protein: goal && ate.length ? { hit: ate.filter(d => log[d].food!.p >= proteinOn(goal.protein, len[d]) * 0.9).length, of: ate.length } : null,
    easier: needsEasier(log, addDays(today, 1)),
  }
}

// ⚖️ Weigh-ins. The scale jumps about from day to day, so only a line through three
// or more weigh-ins over two weeks may change the calories: one small step (100 kcal),
// then two new weeks of weigh-ins before the next, and never more than 300 in all.
export type Tune = { adj: number; on: string; why: string; prev?: { adj: number; on: string; why: string } }
export type Weigh = { date: string; kg: number }
export const weighIns = (log: Log, from = ''): Weigh[] =>
  Object.keys(log).filter(d => d >= from && log[d].kg).sort().map(d => ({ date: d, kg: log[d].kg! }))
// Change per week in kg, or null when there is not enough to tell.
export function trendOf(w: Weigh[]): number | null {
  if (w.length < 3) return null
  const x = w.map(p => Date.parse(p.date) / (7 * DAY)), n = w.length
  if (x[n - 1] - x[0] < 13 / 7) return null
  const mx = x.reduce((a, b) => a + b, 0) / n, my = w.reduce((a, b) => a + b.kg, 0) / n
  return x.reduce((s, v, i) => s + (v - mx) * (w[i].kg - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0)
}
// A new calorie step, or null to leave things as they are.
export function tuneFor(p: Profile, log: Log, tune: Tune | undefined, today: string): Tune | null {
  if (p.careful) return null
  const from = [addDays(today, -35), tune?.on ?? ''].sort().pop()!
  const w = weighIns(log, from), perWeek = trendOf(w)
  if (perWeek === null) return null
  const pct = (perWeek / p.weight) * 100, adj = tune?.adj ?? 0, bmi = p.weight / (p.height / 100) ** 2
  const [step, why] =
    p.goal === 'lose' ? (pct < -1 ? [100, 'your weight is dropping faster than is good for keeping muscle'] : pct > -0.15 && bmi >= 21 ? [-100, 'your weight has held steady'] : [0, ''])
    : p.goal === 'build' ? (pct < 0.05 ? [100, 'your weight is not going up yet'] : pct > 0.5 ? [-100, 'your weight is going up faster than muscle can'] : [0, ''])
    : pct < -0.5 ? [100, 'your weight is dropping'] : [0, '']
  const next = Math.max(-300, Math.min(300, adj + (step as number)))
  // Already at the lowest safe number: cutting more would change nothing.
  if (next === adj || targets(p, next)!.kcal === targets(p, adj)!.kcal) return null
  return { adj: next, on: today, why: why as string, ...(tune ? { prev: { adj: tune.adj, on: tune.on, why: tune.why } } : {}) }
}

// The session of each planned day: the next one after the last one DONE.
export function sessionIds(p: Profile, plan: DayPlan[], log: Log, start?: Start): Record<string, string> {
  const order = Object.keys(program(p))
  const first = plan[0]?.date ?? ''
  const lastDone = Object.keys(log).filter(d => d < first && lastLift(log[d])).sort().pop()
  let at = order.indexOf(lastDone ? lastLift(log[lastDone])! : start?.after ?? '')
  const out: Record<string, string> = {}
  for (const d of plan) {
    const was = log[d.date]?.w
    const fixed = p.careful && isStrength(was) ? undefined : was // gentle mode never shows a strength session
    const extra = order.indexOf(lastLift({ more: log[d.date]?.more }) ?? '')
    if (fixed) { out[d.date] = fixed; if (order.includes(fixed)) at = order.indexOf(fixed); if (extra >= 0) at = extra; continue }
    if (p.careful) { out[d.date] = d.kind === 'rest' ? 'R' : 'G'; continue }
    if (d.kind === 'strength') { at = (at + 1) % order.length; out[d.date] = order[at] } else out[d.date] = d.kind === 'cardio' ? 'W' : 'R'
    if (extra >= 0) at = extra
  }
  return out
}
