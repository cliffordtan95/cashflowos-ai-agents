import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { addKey, addOptions, countKeys, removeKeys } from '@/lib/passkey'

// 🙂 Face ID settings for whoever is logged in: each login only touches its own keys.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const role = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value)
  if (!role) return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  try {
    switch (b?.op) {
      case 'state': return Response.json({ ok: true, count: await countKeys(role) })
      case 'options': return Response.json({ ok: true, options: await addOptions(role) })
      case 'add': return Response.json((await addKey(role, b.response)) ? { ok: true } : { ok: false, message: 'Face ID could not be saved. Please try again.' })
      case 'remove': return Response.json((await removeKeys(role)) ? { ok: true } : { ok: false, message: 'Could not turn it off. Please try again.' })
      default: return Response.json({ ok: false, message: 'Unknown action.' }, { status: 400 })
    }
  } catch {
    return Response.json({ ok: false, message: 'Could not reach the database. Please try again.' }, { status: 503 })
  }
}
