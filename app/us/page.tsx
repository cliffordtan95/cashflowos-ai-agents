import { getRecords } from '@/lib/records'
import { upcomingTogether, planWindow } from '@/lib/layover-weather'
import { couple, goals, splits, balance, memories, photoUrls } from '@/lib/couple'
import { getRole } from '@/lib/role'
import UsBoard from './UsBoard'

export const dynamic = 'force-dynamic'

// ❤️ Us — the page you share: when you're next both home, savings goals, split
// expenses and your travel map. Both logins see the same page.
export default async function Us() {
  const crew = (await getRole()) === 'crew'
  const rows = await getRecords()
  const { owner, partner } = couple(rows)
  const tg = upcomingTogether(rows)
  const together = tg.windows.slice(0, 6).map(w => ({ start: w.start, end: w.end, rosterEnd: w.rosterEnd, fullDays: planWindow(w, rows).fullDays }))
  const mem = memories(rows)
  return (
    <UsBoard
      me={crew ? partner : owner}
      owner={owner}
      partner={partner}
      together={together}
      goals={goals(rows)}
      splits={splits(rows).slice(0, 30)}
      balance={balance(rows)}
      memories={mem}
      photos={await photoUrls(mem)}
    />
  )
}
