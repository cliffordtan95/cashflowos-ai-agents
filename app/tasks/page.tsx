// ✅ Tasks — three lists: your own, both of you, and hers. The owner sees all
// three; a crew login (the wife) sees "Both of us" and her own, never his own.
// A "Bring me back" wish on the Us page adds a task to whoever flies there next.
import { getRecords, todayISO } from '@/lib/records'
import { getRole } from '@/lib/role'
import { couple } from '@/lib/couple'
import { canSee, whoOf, isDone, monthlyOf, comesBack } from '@/lib/tasks'
import TaskBoard, { type TaskItem } from './TaskBoard'

export const dynamic = 'force-dynamic'

export default async function Tasks() {
  const role = await getRole()
  const all = await getRecords()
  const { owner, partner } = couple(all)
  const items: TaskItem[] = all
    .filter(r => r.category === 'task' && canSee(role === 'crew' ? 'crew' : 'owner')(r))
    .map(r => ({
      id: r.id,
      title: r.title,
      due: r.due_date ?? null,
      time: r.meta?.time ? String(r.meta.time) : null,
      done: isDone(r),
      list: whoOf(r),
      by: r.meta?.by ? String(r.meta.by) : null,
      wish: !!r.meta?.wish_id,
      monthly: monthlyOf(r),
      back: comesBack(r, all, todayISO()),
    }))
    .sort((a, b) => String(a.due ?? '9999').localeCompare(String(b.due ?? '9999')) || b.id - a.id)

  return (
    <>
      <h1 className="ph">Tasks</h1>
      <p className="cap">Your own list, and the one you share.</p>
      <TaskBoard items={items} crew={role === 'crew'} owner={owner} partner={partner ?? 'Her'} today={todayISO()} />
      <p className="cap" style={{ marginTop: 14 }}>{role === 'crew' ? 'On Telegram: “add task …”.' : 'On Telegram: “add task …” or “add task … for both of us”.'}</p>
    </>
  )
}
