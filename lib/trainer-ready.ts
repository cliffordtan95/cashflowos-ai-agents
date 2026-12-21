import 'server-only'
import type { Rec } from '@/lib/records'
import { rosterPeople } from '@/lib/layover-weather'
import { getTrainer, type Role } from '@/lib/trainer'
import { addDays, atLocal, schedule } from '@/lib/trainer-plan'
import { nextReport, reports } from '@/lib/trainer-report'

// 🏅 "Your report card is ready": once a month, to each person about their OWN card.
// 19:00 on the last day of the month where they are, or just after they wake if the
// plan has them asleep then. The text never has any results in it. No AI.
// lib/alerts.ts sends it and remembers the key, so it goes out once.
const HOUR = 3_600_000
export type Ready = { role: Role; key: string; due: number; until: number; text: string }

export async function reportsReady(rows: Rec[], now: number): Promise<Ready[]> {
  const dom = new Date(now + 3 * HOUR).getUTCDate()
  if (dom > 2 && dom < 27) return [] // nothing to look up for most of the month
  const people = rosterPeople(rows), out: Ready[] = []
  for (const role of ['owner', 'crew'] as const) {
    try {
      const t = await getTrainer(role)
      if (!t?.profile) continue
      const me = people.find(x => (role === 'crew') === !!x.role)?.person ?? ''
      const s = schedule(rows, me, t.profile, t.log, now, 2, null, t.start?.after)
      const end = nextReport(s.today) === s.today ? s.today : addDays(s.today.slice(0, 7) + '-01', -1)
      if (s.today > addDays(end, 1)) continue
      const month = end.slice(0, 7)
      if (reports(t.profile, t.log, end, t.tune?.adj)[0]?.month !== month) continue // nothing logged, no card
      let due = atLocal(end, 19, s.tz)
      // The day plan shows today's sleeps until they are over, so look from that evening.
      const asleep = schedule(rows, me, t.profile, t.log, due, 2, null, t.start?.after).days.flatMap(d => d.sleeps).find(b => b.start <= due && b.end > due)
      if (asleep) due = asleep.end + HOUR / 4
      const name = new Date(end + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
      out.push({
        role, key: `report:${role}:${month}`, due, until: due + 24 * HOUR,
        text: role === 'crew'
          ? `🧸 <b>Your ${name} report card is ready!</b>\nDudu has your results and a plan for next month. Open Ginger → Trainer to see it. Only you can.`
          : `🏅 <b>Your ${name} report card is ready!</b>\nYour results and a plan for next month are in Ginger → Trainer.`,
      })
    } catch (e) {
      console.error('[CFO] report card alert skipped:', e instanceof Error ? e.message : e)
    }
  }
  return out
}
