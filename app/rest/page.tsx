import { getRecords } from '@/lib/records'
import { getRole } from '@/lib/role'
import { getTrainer } from '@/lib/trainer'
import { missingTimes, restCheck } from '@/lib/trainer-plan'
import AskTimes from '@/app/_components/AskTimes'
import { rosterPeople } from '@/lib/layover-weather'
import RestBoard from './RestBoard'
import '../trainer/trainer.css'
import './rest.css'

export const dynamic = 'force-dynamic'

// 🛏️ Crew rest: works out Rest A and Rest B from the TOD, and keeps your own rest
// for your next long flight (the Trainer plans naps around it). Own login only.
export default async function Rest() {
  const role = (await getRole()) === 'crew' ? 'crew' : 'owner'
  const early = getTrainer(role)
  early.catch(() => {})
  const rows = await getRecords(), people = rosterPeople(rows)
  const me = (role === 'crew' ? people.find(p => p.role) : people.find(p => !p.role))?.person ?? null
  const mine = await early.catch(() => null) // the sums work without it
  return <><AskTimes items={me ? missingTimes(rows, me, Date.now()) : []} /><RestBoard rest={me ? restCheck(rows, me, mine?.log ?? {}, Date.now(), true) : null} canSave={!!mine?.profile} crew={role === 'crew'} /></>
}
