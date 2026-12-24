import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { couple } from '@/lib/couple'
import { getRecords } from '@/lib/records'
import { addTask, editTask, setTaskDone, moveTask, removeTask, type Who } from '@/lib/tasks'

// ✅ Task list writes from the Tasks page. Both logins may use it (proxy.ts lets
// crew reach /api/tasks; the signed cookie is re-checked here). Crew can never
// see or touch the owner's own list (enforced in lib/tasks.ts).
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (role !== 'owner' && role !== 'crew') return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })

  const b = await req.json().catch(() => ({}))
  const { owner, partner } = couple(await getRecords())
  const me = role === 'crew' ? partner : owner
  switch (b?.op) {
    case 'add': return Response.json(await addTask({ title: b.title, due: b.due, time: b.time, for: b.for as Who, by: me, monthly: b.monthly }, role))
    case 'done': return Response.json(await setTaskDone(b.id, b.done, role))
    case 'move': return Response.json(await moveTask(b.id, b.for, role))
    case 'remove': return Response.json(await removeTask(b.id, role))
    case 'edit': return Response.json(await editTask(b.id, { title: b.title, due: b.due, time: b.time, for: b.for, monthly: b.monthly }, role))
    default: return Response.json({ ok: false, message: 'Unknown action.' }, { status: 400 })
  }
}
