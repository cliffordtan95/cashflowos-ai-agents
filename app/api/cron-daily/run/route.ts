import { GET as morningBrief } from '../route'
import { markRun } from '@/lib/health'

// The daily cron's entry point (vercel.json): runs the morning brief exactly as
// before, then notes that it was sent, for the weekly "Ginger is OK" message.
// The brief does its own Bearer check; a refused call is passed straight back.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const res = await morningBrief(req)
  if (res.ok) {
    const body = await res.clone().json().catch(() => null)
    if (body?.sent > 0) await markRun('brief')
  }
  return res
}
