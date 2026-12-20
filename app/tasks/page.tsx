// ✅ Tasks — three lists: your own, both of you, and hers. The owner sees all
// three; a crew login (the wife) sees "Both of us" and her own, never his own.
// A "Bring me back" wish on the Us page adds a task to whoever flies there next.
import { getRecords, todayISO } from '@/lib/records'
import { getRole } from '@/lib/role'
import { couple } from '@/lib/couple'
import { canSee, whoOf, isDone } from '@/lib/tasks'
import TaskBoard, { type TaskItem } from './TaskBoard'
import TaskTick from '@/app/_components/TaskTick'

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
    }))
    .sort((a, b) => String(a.due ?? '9999').localeCompare(String(b.due ?? '9999')) || b.id - a.id)

  return (
    <>
      <h1 className="ph">Tasks <TaskTick open={items.filter(i => !i.done && (i.list === 'both' || i.list === (role === 'crew' ? 'partner' : 'owner'))).length} /></h1>
      <p className="cap">
        {role === 'crew'
          ? `Your own list and the one you share with ${owner}. Tell Ginger “add task …” to add one from Telegram.`
          : `Your own list, the one you share with ${partner ?? 'her'}, and hers. ${partner ?? 'She'} sees “Both of us” and her own, never yours. Tell Ginger “add task … for both of us” from Telegram.`}
      </p>
      <TaskBoard items={items} crew={role === 'crew'} owner={owner} partner={partner ?? 'Her'} today={todayISO()} />
    </>
  )
}
