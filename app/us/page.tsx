import { getRecords } from '@/lib/records'
import { upcomingTogether, planWindow } from '@/lib/layover-weather'
import { couple, goals, splits, balance, memories, photoUrls, wishes, buckets, nextChance } from '@/lib/couple'
import { globeData } from '@/lib/globe'
import { getRole } from '@/lib/role'
import UsBoard from './UsBoard'

export const dynamic = 'force-dynamic'

// ❤️ Us — the page you share: when you're next both home, savings goals, split
// expenses, layovers you share, the "bring me back" wishlist, your bucket list
// and your travel map. Both logins see the same page.
export default async function Us() {
  const crew = (await getRole()) === 'crew'
  const rows = await getRecords()
  const { owner, partner } = couple(rows)
  const tg = upcomingTogether(rows)
  const together = tg.windows.slice(0, 6).map(w => ({ start: w.start, end: w.end, rosterEnd: w.rosterEnd, fullDays: planWindow(w, rows).fullDays }))
  const mem = memories(rows)
  const now = Date.now()
  const overlaps = (await globeData(rows)).overlaps.filter(o => o.end > now).slice(0, 6)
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
      wishes={wishes(rows).slice(0, 40).map(w => ({ ...w, next: w.done ? null : nextChance(rows, w.city) }))}
      buckets={buckets(rows)}
      overlaps={overlaps}
      now={now}
    />
  )
}
