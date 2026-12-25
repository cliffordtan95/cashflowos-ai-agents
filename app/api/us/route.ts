import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { addGoal, addToGoal, addSplit, settleUp, addMemory, addPhotos, setCover, editMemory, removeUs, couple, addWish, setWishDone, addBucket } from '@/lib/couple'
import { dateIdeas } from '@/lib/date-ideas'
import { setPickup, setBody, setWakeBack, setFlightTime, markRosterChecked, setStandby, setStandbyPickup } from '@/lib/pickup'
import { editDuty, removeDuty } from '@/lib/duty-edit'
import { getRecords } from '@/lib/records'
import { notifyPartner } from '@/lib/us-notify'

// ❤️ The "Us" page's writes (goals, split expenses, travel map). Both logins may
// use it: proxy.ts lets crew reach /api/us, and we re-check the signed cookie
// here. It can only touch goal / split / memory rows (see lib/couple.ts).
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (!role) return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })

  const b = await req.json().catch(() => ({}))
  const rows = await getRecords()
  const { owner, partner } = couple(rows)
  const me = role === 'crew' ? partner : owner
  // Whose roster a duty change is for: their own, or the other one's (that person is told who changed it).
  const whose = !b?.who ? me : rows.some(r => r.category === 'roster' && r.meta?.person === b.who) ? String(b.who) : null
  const other = role === 'crew' ? owner : partner
  switch (b?.op) {
    case 'goal': return Response.json(await addGoal(b))
    case 'contribute': return Response.json(await addToGoal({ ...b, who: me }))
    case 'split': return Response.json(await addSplit(b))
    case 'settle': return Response.json(await settleUp())
    case 'memory': { // new place: tell the other person (free Telegram message)
      const r = await addMemory(b)
      if (r.ok && r.id) await notifyPartner(rows, me, other, r.id, 'place')
      return Response.json(r)
    }
    case 'edit': return Response.json(await editMemory(b.id, b))
    case 'cover': return Response.json(await setCover(b.id, b.index))
    case 'photos': { // more photos on a place: tell the other person
      const r = await addPhotos(b.id, b.photos)
      if (r.ok) await notifyPartner(rows, me, other, b.id, 'photos', b.photos)
      return Response.json(r)
    }
    case 'wish': return Response.json(await addWish({ ...b, by: me }))
    case 'wish-done': return Response.json(await setWishDone(b.id, b.done))
    case 'bucket': return Response.json(await addBucket(b))
    case 'ideas': return Response.json(await dateIdeas(b.start)) // the one paid call: Haiku, on tap only
    case 'pickup': return Response.json(await setPickup(b.id, b.time, me)) // pick-up for a flight out of Doha; messages the other person
    case 'wake': return Response.json(await setWakeBack(b.id, b.time, me)) // wake-up call at a layover for the flight home
    case 'flight-time': return Response.json(await setFlightTime(b.id, b.what, b.time)) // a layover landing or take-off the roster did not give
    case 'roster-checked': return Response.json(await markRosterChecked(rows, me, b.id, b.sig)) // own roster only
    case 'standby': return Response.json(await setStandby(b.person, b.date, b.start, b.end)) // standby times the roster did not show
    case 'standby-pickup': return Response.json(await setStandbyPickup(b.person, b.date, b.time, me)) // airport standby only
    case 'duty-check': return Response.json(await editDuty(rows, whose, b, false, me)) // one duty by hand: what it would save
    case 'duty-save': return Response.json(await editDuty(rows, whose, b, true, me))
    case 'duty-remove': return Response.json(await removeDuty(rows, whose, b, me))
    case 'body': return Response.json(await setBody(b.id, b.body))
    case 'remove': return Response.json(await removeUs(b.id))
    default: return Response.json({ ok: false, message: 'Unknown action.' }, { status: 400 })
  }
}
