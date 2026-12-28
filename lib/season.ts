// 🎄 Her app dresses up for Christmas until 4 January (Doha date), then goes back to her usual baby blue.
// The Chinese New Year look (cny) is started but on hold: to switch it on, return 'cny' after the date.
// null = baby blue. Only the crew login has any of this.
export type Season = 'xmas' | 'cny' | null
const XMAS_ENDS = '2027-01-05'
export const herSeason = (now: number): Season => (new Date(now + 3 * 3_600_000).toISOString().slice(0, 10) < XMAS_ENDS ? 'xmas' : null)
