// 📅 Calendar: your roster, your phone's calendar and your dated tasks in one list,
// with a quick way to plan something. Each login sees only its own.
import { headers } from 'next/headers'
import { getRecords } from '@/lib/records'
import { getRole } from '@/lib/role'
import { agenda, nudge, timeOf } from '@/lib/calendar'
import { DOHA } from '@/lib/calendar-plan'
import CalendarBoard from './CalendarBoard'

export const dynamic = 'force-dynamic'

export default async function Calendar() {
  const role = (await getRole()) === 'crew' ? 'crew' : 'owner'
  const a = await agenda(role, await getRecords(), 14)
  const host = (await headers()).get('host') ?? 'ginger-ai-agents.vercel.app'
  return (
    <CalendarBoard
      crew={role === 'crew'} today={a.today} nudge={nudge(a)} links={a.links}
      feed={a.feed ? `webcal://${host}/api/feed/${a.feed}.ics` : null}
      days={a.days.map(d => ({ date: d.date, free: d.free, items: d.items.map(x => ({ id: x.id, kind: x.kind, title: x.title, note: x.note ?? null, time: timeOf(x, a.today), away: x.start !== undefined && x.tz !== DOHA, task: x.task ?? null })) }))}
    />
  )
}
