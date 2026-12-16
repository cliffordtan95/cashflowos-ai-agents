import HorizonHome, { type Moon } from '@/app/_components/HorizonHome'
import { getRecords, getPendingCount } from '@/lib/records'
import { globeData } from '@/lib/globe'
import { rosterPeople } from '@/lib/layover-weather'
import { getRole } from '@/lib/role'
import { memories, buckets } from '@/lib/couple'
import { openTaskCount } from '@/lib/tasks'
import TaskTick from '@/app/_components/TaskTick'

export const dynamic = 'force-dynamic'

// 🌅 Home: the horizon globe. Moons open each section; a crew login (the
// partner) only gets Trips, and nothing about money is loaded for her.
export default async function Home() {
  const crew = (await getRole()) === 'crew'
  const rows = await getRecords()
  const people = rosterPeople(rows)
  // Greet the person looking: the owner is the roster without a role, the partner the one with one.
  const me = (crew ? people.find(p => p.role) : people.find(p => !p.role))?.person ?? ''
  const [pending, openTasks] = await Promise.all([crew ? 0 : getPendingCount(), openTaskCount(crew ? 'crew' : 'owner')])
  const tick = <TaskTick open={openTasks} />

  const moons: Moon[] = crew
    ? [
        { href: '/trips', label: 'Our rosters', icon: '✈️', color: '#7690BE' },
        { href: '/us', label: 'Us', icon: '❤️', color: '#D98A9E' },
        { href: '/tasks', label: 'Tasks', icon: tick, color: '#8F81B3' },
      ]
    : [
        { href: '/trips', label: 'Trips', icon: '✈️', color: '#7690BE' },
        { href: '/dashboard', label: 'Money', icon: '💰', color: '#CF9A57' },
        { href: '/us', label: 'Us', icon: '❤️', color: '#D98A9E' },
        { href: '/tasks', label: 'Tasks', icon: tick, color: '#8F81B3' },
        { href: '/approvals', label: 'Approvals', icon: '🙋', color: '#CF8164', badge: pending || undefined },
      ]

  return <HorizonHome data={await globeData(rows, { crew })} me={me} moons={moons} crew={crew} pins={memories(rows).map(m => ({ lat: m.lat, lon: m.lon, city: m.city }))} wants={buckets(rows).filter(b => !b.visited).map(b => ({ lat: b.lat, lon: b.lon, city: b.city }))} />
}
