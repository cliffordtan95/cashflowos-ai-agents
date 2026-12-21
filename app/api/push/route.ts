import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { addPhone, removePhone, setMode, modeOf, hasPhone, pushTo } from '@/lib/notify'

// 🔔 Phone notifications for whoever is logged in: add or remove this phone, choose
// App / Telegram / Both, or send a test. Each login only ever touches its own.
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (role !== 'owner' && role !== 'crew') return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  switch (b?.op) {
    case 'add': return Response.json((await addPhone(role, b.sub)) ? { ok: true, message: 'Notifications are on for this phone.' } : { ok: false, message: 'Could not turn them on. Please try again.' })
    case 'remove': return Response.json({ ok: await removePhone(role, b.endpoint), message: 'Turned off on this phone.' })
    case 'mode': return Response.json((await setMode(role, b.mode)) ? { ok: true, message: 'Saved.' } : { ok: false, message: 'Please choose one.' })
    case 'state': return Response.json({ ok: true, mode: await modeOf(role), phones: await hasPhone(role) })
    case 'test': {
      const n = await pushTo(role, '🐺 Awoo! Notifications work\nThis is how Ginger will reach you.', '/')
      return Response.json(n ? { ok: true, message: 'Sent. It should pop up in a few seconds.' } : { ok: false, message: process.env.VAPID_PRIVATE_KEY?.trim() ? 'No phone has notifications on yet.' : 'The notification key is not set in Vercel yet.' })
    }
    default: return Response.json({ ok: false, message: 'Unknown action.' }, { status: 400 })
  }
}
