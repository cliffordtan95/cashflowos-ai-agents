import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { addMoney, markReturned, undoReturned, removeMoney } from '@/lib/money'

// 💸 Cash In / Cash Out writes from the app. Owner only: crew can't reach this
// path (lib/session.ts), and the signed cookie is checked again here.
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (role !== 'owner') return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })

  const b = await req.json().catch(() => ({}))
  switch (b?.op) {
    case 'add': return Response.json(await addMoney(b))
    case 'returned': return Response.json(await markReturned(b.id, b.part))
    case 'unreturn': return Response.json(await undoReturned(b.id))
    case 'remove': return Response.json(await removeMoney(b.id))
    default: return Response.json({ ok: false, message: 'Unknown action.' }, { status: 400 })
  }
}
