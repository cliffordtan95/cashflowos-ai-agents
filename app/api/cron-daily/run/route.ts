import { GET as morningBrief } from '../route'
import { markRun } from '@/lib/health'
import { rollMonthly } from '@/lib/tasks'
import { todayISO } from '@/lib/records'

// The daily cron's entry point (vercel.json): runs the morning brief exactly as
// before, then notes that it was sent, for the weekly "Ginger is OK" message.
// The brief does its own Bearer check; a refused call is passed straight back.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  // 🔁 Monthly tasks due within a week go on the list first, so the brief can show them.
  const secret = process.env.CRON_SECRET?.trim()
  if (secret && req.headers.get('authorization') === `Bearer ${secret}`) await rollMonthly(todayISO()).catch(() => 0)
  const res = await morningBrief(req)
  if (res.ok) {
    const body = await res.clone().json().catch(() => null)
    if (body?.sent > 0) await markRun('brief')
  }
  return res
}
