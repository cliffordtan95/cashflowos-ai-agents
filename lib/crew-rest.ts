// 🛏️ The purser's sum for crew rest, all in Doha time. Safe for the browser, so it
// also works on board with no internet. Same steps as on paper:
//   Rest A starts  = first main service finished + time to eat and get ready
//   Rest B ends    = TOD − how long before TOD the second main service starts
//   what is left, minus the gap in the middle, is split into two equal rests
//   touch down     = TOD (top of descent) + 30 minutes
export const TOD_TO_LAND = 30
export const DEFAULTS = { ready: 20, second: 120, gap: 30 }
export type RestIn = { done: string; tod: string; ready: number; second: number; gap: number }
// Minutes since 00:00 Doha on the day the first service ends; over 1440 = the next day.
export type RestOut = { a: [number, number]; b: [number, number]; half: number; spare: number; service: number; tod: number; land: number }

const DAY = 1440, HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
export const clockOf = (m: number) => { const x = ((m % DAY) + DAY) % DAY; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }
export const spanOf = (m: number) => [Math.floor(m / 60) ? `${Math.floor(m / 60)}h` : '', m % 60 || m < 60 ? `${m % 60}m` : ''].filter(Boolean).join(' ')

export function splitRest(i: RestIn): RestOut | { error: string } | null {
  if (!HHMM.test(i.done) || !HHMM.test(i.tod)) return null
  const done = mins(i.done), start = Math.ceil((done + i.ready) / 5) * 5
  let tod = mins(i.tod)
  while (tod <= done) tod += DAY
  // No flight has 18 hours left after the first service: a time is wrong, or not in Doha time.
  if (tod - done > 18 * 60) return { error: 'Those times don’t fit together. Check that both are in Doha time.' }
  const service = tod - i.second, half = Math.floor((service - start - i.gap) / 2 / 5) * 5
  if (half < 15) return { error: 'There is not enough time left for two rests. Try a shorter gap, or start the second service later.' }
  const a: [number, number] = [start, start + half], b: [number, number] = [a[1] + i.gap, a[1] + i.gap + half]
  return { a, b, half, spare: service - b[1], service, tod, land: tod + TOD_TO_LAND }
}
