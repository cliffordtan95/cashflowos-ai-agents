// 💰 Cash In — money people owe you and money that came back. Add, mark paid
// back (in full or part), undo or delete right here (MoneyBoard → /api/money).
// Ginger on Telegram can still log it too; both write the same `records` rows.
import { getRecords, rm, todayISO } from '@/lib/records'
import Stat from '@/app/_components/Stat'
import MoneyBoard, { type MoneyItem } from '@/app/_components/MoneyBoard'

export const dynamic = 'force-dynamic'

const WAITING = ['waiting', 'unpaid', 'overdue', 'pending']

export default async function CashIn() {
  const rows = (await getRecords()).filter(r => r.category === 'cash_in')
  const items: MoneyItem[] = rows
    .map(r => ({
      id: r.id, title: r.title, who: r.meta?.customer || null, amount: Number(r.amount || 0),
      owed: WAITING.includes((r.status || '').toLowerCase()), date: r.due_date || r.created_at.slice(0, 10),
      label: null, auto: false,
    }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id)

  const owed = items.filter(i => i.owed).reduce((s, i) => s + i.amount, 0)
  const dohaToday = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
  const month = dohaToday.slice(0, 7)
  const inMonth = items.filter(i => !i.owed && (i.date || '').startsWith(month)).reduce((s, i) => s + i.amount, 0)

  return (
    <>
      <h1 className="ph">Cash In</h1>
      <p className="cap">Money owed to you, and money that came back.</p>
      <div className="grid">
        <Stat label="Still owed to you" value={rm(owed)} yes={owed > 0} />
        <Stat label="Received this month" value={rm(inMonth)} />
      </div>
      <MoneyBoard kind="cash_in" items={items} today={dohaToday} />
    </>
  )
}
