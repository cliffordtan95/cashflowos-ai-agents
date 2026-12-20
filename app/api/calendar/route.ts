import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { calendarWrite } from '@/lib/calendar'

// 📅 Calendar settings. Both logins may use it; the role comes from the signed cookie
// only, so each person can only change their own calendar.
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (role !== 'owner' && role !== 'crew') return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  try {
    return Response.json(await calendarWrite(role, b))
  } catch {
    return Response.json({ ok: false, message: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
