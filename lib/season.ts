// 🎄 Her app dresses up for Christmas until 31 December (Doha date). 🏮 From 1 January 2027 both apps wear the Chinese New Year
// look, until the owner says to go back: then return null after the last day (null = baby blue for her, sunset for him).
export type Season = 'xmas' | 'cny' | null
const XMAS_ENDS = '2027-01-01'
const over = (now: number) => new Date(now + 3 * 3_600_000).toISOString().slice(0, 10) >= XMAS_ENDS
export const herSeason = (now: number): Season => (over(now) ? 'cny' : 'xmas')
export const seasonOf = (crew: boolean, now: number): Season => (crew ? herSeason(now) : over(now) ? 'cny' : null)
