import type { Rec } from '@/lib/records'
import { leaveHomeOf, pickupOf, dohaMs, isDohaDateTime } from '@/lib/duty'
import { backDuty } from '@/lib/trainer-plan'
import { liveOf, outLand } from '@/lib/live-times'

// ⏭️ The very next thing on this person's roster, for the line on Home:
// pick-up from home, take-off, landing out there, wake-up call, pick-up at the
// hotel, take-off home, landing in Doha. No AI: roster + live flight times.
export type NextDuty = { label: string; at: number; tz: string; place: string; about: boolean }
const DOHA = 'Asia/Qatar'

export function nextDuty(rows: Rec[], person: string, now = Date.now()): NextDuty | null {
  if (!person) return null
  const out: NextDuty[] = []
  for (const r of rows) {
    const m = r.meta ?? {}
    if (r.category !== 'trip' || m.person !== person) continue
    const city = String(m.city ?? m.iata ?? 'layover'), tz = typeof m.tz === 'string' && m.tz ? m.tz : DOHA
    const live = liveOf(m)
    if (isDohaDateTime(m.leave_doh)) {
      const leave = leaveHomeOf(m, r.status)
      if (leave !== null) out.push({ label: pickupOf(m) ? 'Pick-up' : 'Leave home', at: leave, tz: DOHA, place: 'Doha', about: !pickupOf(m) })
      out.push({ label: `Take-off to ${city}`, at: live.out?.off ?? live.out?.eoff ?? dohaMs(m.leave_doh), tz: DOHA, place: 'Doha', about: false })
      const land = outLand(m)
      if (land) out.push({ label: `Land in ${city}`, at: land, tz, place: city, about: false })
    }
    if (r.status !== 'turnaround') {
      const b = backDuty(m)
      if (b) {
        if (b.wake !== null) out.push({ label: 'Wake-up call', at: b.wake, tz, place: city, about: !b.keyed })
        if (b.pickup !== null) out.push({ label: 'Hotel pick-up', at: b.pickup, tz, place: city, about: !b.keyed })
        if (b.dep !== null) out.push({ label: 'Take-off to Doha', at: b.dep, tz, place: city, about: false })
      }
    }
    if (isDohaDateTime(m.return_doh)) out.push({ label: 'Land in Doha', at: live.back?.on ?? live.back?.eon ?? dohaMs(m.return_doh), tz: DOHA, place: 'Doha', about: false })
  }
  return out.filter(x => Number.isFinite(x.at) && x.at > now).sort((a, b) => a.at - b.at)[0] ?? null
}
