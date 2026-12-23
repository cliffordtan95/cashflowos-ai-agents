import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { getRecords } from '@/lib/records'
import { upcomingTogether, planWindow, fmtWhen, fmtHours, fmtDay, fmtSleep } from '@/lib/layover-weather'
import { bumpDailyCounter } from '@/lib/bot-memory'
import { couple } from '@/lib/couple'

// 🕯️ Date-night ideas for one "both home" window. This is the ONLY Us feature
// that uses API credit: one small Haiku call (~1 US cent or less), and only when
// someone taps "Date ideas" on the Us page. Capped at 15 a day for safety.

const CAP_ID = -43 // bot_memory row that counts today's idea requests
const DAILY_CAP = 15

export async function dateIdeas(windowStart: unknown): Promise<{ ok: boolean; message: string; ideas?: string[] }> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) return { ok: false, message: 'Ginger has no API key set up.' }
  const rows = await getRecords()
  // The start can move a little while the page is open (live landing times), so take the closest one.
  const gap = (x: { start: number }) => Math.abs(x.start - Number(windowStart))
  const w = upcomingTogether(rows).windows.filter(x => gap(x) < 3 * 3_600_000).sort((a, b) => gap(a) - gap(b))[0]
  if (!w) return { ok: false, message: 'That time together is no longer in the rosters.' }

  const day = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)
  if ((await bumpDailyCounter(CAP_ID, 'ideas', day)) > DAILY_CAP) return { ok: false, message: `That's ${DAILY_CAP} idea lists today. More tomorrow!` }

  const p = planWindow(w, rows)
  const { owner, partner } = couple(rows)
  const facts = [
    `Both home from ${fmtWhen(w.start)} until ${w.rosterEnd ? 'at least ' : ''}${fmtWhen(w.end)} (Doha time), awake at home together: ${p.days.map(d => `${fmtDay(d.date)} ${fmtHours(d.hours)}${d.duty.length ? ` (${d.duty.join(', ')})` : ''}`).join('; ')}.`,
    p.arrivedBy ? `${p.arrivedBy} has just flown in, so may be tired at the start.` : '',
    p.leavesBy ? `${p.leavesBy} flies out at the end, so the last evening should be calm and early.` : '',
    p.fullDays.length ? `Full free days together: ${p.fullDays.map(fmtDay).join(', ')}.` : 'No full free day: plan around short awake stretches.',
    p.sleep.length ? `Suggested sleep: ${p.sleep.map(b => `${fmtSleep(b)} ${b.label}`).join('; ')}.` : '',
    w.standby.length ? `Standby days in this time: ${w.standby.join(', ')}. On a standby day that person can be called out to fly at short notice, so must stay reachable and within easy reach of the airport: suggest things close to home on those days, and never call a standby day "free" or "off standby".` : '',
  ].filter(Boolean).join(' ')

  try {
    const res = await new Anthropic({ apiKey }).messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 500,
      system:
        `You suggest date ideas in Doha, Qatar for ${owner} and ${partner}, an airline cabin-crew couple who live there and rarely get time at home together. ` +
        `Fit the ideas to the hours they are awake together, the time of day, the weekday, December weather in Doha (mild, 18-25°C) and tiredness after flights. ` +
        `Mix one cosy at-home idea, one out-and-about idea (real Doha places such as the Corniche, Souq Waqif, Katara, MIA Park, The Pearl, Msheireb, a desert or sea trip on a full day), and one special idea. ` +
        `Reply with exactly 3 lines, each: an emoji, a short title, " — ", then one sentence saying when in their time to do it. No intro, no markdown.`,
      messages: [{ role: 'user', content: facts }],
    })
    const text = res.content.map(c => (c.type === 'text' ? c.text : '')).join('').trim()
    const ideas = text.split('\n').map(l => l.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean).slice(0, 4)
    return ideas.length ? { ok: true, message: 'Ideas ready', ideas } : { ok: false, message: 'Ginger went blank. Try again.' }
  } catch (e) {
    console.error('[CFO] date ideas failed:', e)
    return { ok: false, message: 'Could not get ideas right now. Try again later.' }
  }
}
