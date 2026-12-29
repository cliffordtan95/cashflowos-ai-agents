import { herSeason } from '@/lib/season'
import HorizonHome, { type Moon } from '@/app/_components/HorizonHome'
import { getRecords } from '@/lib/records'
import { globeData } from '@/lib/globe'
import { rosterPeople } from '@/lib/layover-weather'
import { getRole } from '@/lib/role'
import { getFarm } from '@/lib/farm-store'
import { dayIn } from '@/lib/farm'
import { quizDone, wordsToday, WORDS } from '@/lib/malay'
import { memories, buckets } from '@/lib/couple'
import { openTasks as countTasks } from '@/lib/tasks'
import TaskTick from '@/app/_components/TaskTick'
import { nextDuty } from '@/lib/next-duty'
import { rosterChecks } from '@/lib/roster-check'
import { missingTimes } from '@/lib/trainer-plan'

export const dynamic = 'force-dynamic'

// 🌅 Home: the horizon globe. Moons open each section; a crew login (the
// partner) only gets Trips, and nothing about money is loaded for her.
export default async function Home() {
  const crew = (await getRole()) === 'crew'
  const [rows, openTasks, farm] = await Promise.all([getRecords(), countTasks(crew ? 'crew' : 'owner'), crew ? getFarm().catch(() => null) : null])
  // Her five Malay words, until today's quiz is done.
  const day = dayIn(Date.now()), words = farm && !quizDone(farm.malay, day) ? wordsToday(farm.malay, day).map(i => WORDS[i].w).join(', ') : ''
  const people = rosterPeople(rows)
  // Greet the person looking: the owner is the roster without a role, the partner the one with one.
  const me = (crew ? people.find(p => p.role) : people.find(p => !p.role))?.person ?? ''
  const tick = <TaskTick open={openTasks} />

  const moons: Moon[] = crew
    ? [
        { href: '/trips', label: 'Our rosters', icon: '✈️', color: '#7690BE' },
        { href: '/us', label: 'Us', icon: '❤️', color: '#D98A9E' },
        { href: '/tasks', label: 'Tasks', icon: tick, color: '#8F81B3' },
        { href: '/farm', label: 'Farm', icon: herSeason(Date.now()) === 'xmas' ? '🎄' : '🌱', color: '#C25B55' },
      ]
    : [
        { href: '/trips', label: 'Trips', icon: '✈️', color: '#7690BE' },
        { href: '/dashboard', label: 'Money', icon: '💰', color: '#CF9A57' },
        { href: '/us', label: 'Us', icon: '❤️', color: '#D98A9E' },
        { href: '/tasks', label: 'Tasks', icon: tick, color: '#8F81B3' },
        { href: '/trainer', label: 'Trainer', icon: '🏋️', color: '#CF8164' },
      ]

  return <HorizonHome data={await globeData(rows, { crew })} me={me} next={nextDuty(rows, me)} need={me ? missingTimes(rows, me, Date.now()).find(x => x.what === 'dep') ?? null : null} check={rosterChecks(rows, me, Date.now()).length > 0} moons={moons} snow={crew && herSeason(Date.now()) === 'xmas'} crew={crew} words={words} pins={memories(rows).map(m => ({ lat: m.lat, lon: m.lon, city: m.city }))} wants={buckets(rows).filter(b => !b.visited).map(b => ({ lat: b.lat, lon: b.lon, city: b.city }))} />
}
