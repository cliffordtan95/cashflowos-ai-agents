// 🧾 Cash Out — money spent. Add, delete right here (MoneyBoard → /api/money).
// Rows with meta.auto_filed were filed by Ginger from a receipt photo.
import { getRecords, rm, todayISO } from '@/lib/records'
import Stat from '@/app/_components/Stat'
import MoneyBoard, { type MoneyItem } from '@/app/_components/MoneyBoard'

export const dynamic = 'force-dynamic'

export default async function CashOut() {
  const rows = (await getRecords()).filter(r => r.category === 'cash_out')
  const items: MoneyItem[] = rows
    .map(r => ({
      id: r.id, title: r.title, who: null, amount: Number(r.amount || 0), owed: false,
      date: r.due_date || r.created_at.slice(0, 10), label: r.meta?.category || null, auto: !!r.meta?.auto_filed,
    }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id)

  const dohaToday = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)
  const month = dohaToday.slice(0, 7)
  const thisMonth = items.filter(i => (i.date || '').startsWith(month)).reduce((s, i) => s + i.amount, 0)
  const last = new Date(); last.setUTCDate(1); last.setUTCMonth(last.getUTCMonth() - 1)
  const lastKey = last.toISOString().slice(0, 7)
  const lastMonth = items.filter(i => (i.date || '').startsWith(lastKey)).reduce((s, i) => s + i.amount, 0)

  return (
    <>
      <h1 className="ph">Cash Out</h1>
      <p className="cap">What you've spent, newest first.</p>
      <div className="grid">
        <Stat label="This month" value={rm(thisMonth)} />
        <Stat label="Last month" value={rm(lastMonth)} />
      </div>
      <MoneyBoard kind="cash_out" items={items} today={dohaToday} />
    </>
  )
}
