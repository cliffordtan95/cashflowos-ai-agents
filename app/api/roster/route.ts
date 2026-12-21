import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { rosterFromApp } from '@/lib/layover-weather'

// ✈️ Upload a roster from the app (Trips page), in place of sending it on Telegram.
// Both logins may use it; each one's roster is filed under that person. One Claude
// read per roster (about US$0.05–0.10), capped per day like on Telegram.
export const dynamic = 'force-dynamic'
export const maxDuration = 300 // a dense roster can take a minute or two to read

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (role !== 'owner' && role !== 'crew') return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })
  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!file || typeof file === 'string') return Response.json({ ok: false, message: 'Choose your roster file first.' })
  const bytes = Buffer.from(await file.arrayBuffer())
  return Response.json(await rosterFromApp(bytes, (file.type || '').toLowerCase(), role))
}
