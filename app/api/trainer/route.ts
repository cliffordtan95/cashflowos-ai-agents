import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { trainerWrite } from '@/lib/trainer'

// 🏋️ Trainer writes. Both logins may use it (proxy.ts lets crew reach it; the
// signed cookie is re-checked here). The role comes from the cookie only, so a
// login can never read or change the other person's row.
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (role !== 'owner' && role !== 'crew') return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  try {
    return Response.json(await trainerWrite(role, b))
  } catch {
    return Response.json({ ok: false, message: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
