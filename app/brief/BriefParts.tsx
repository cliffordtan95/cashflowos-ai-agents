'use client'
// ☀️ The live parts of Today's brief: the countdown to the next thing, and tasks to tick off.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

const MIN = 60_000
const left = (ms: number) => {
  const m = Math.max(0, Math.ceil(ms / MIN)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60
  if (d) return `${d} day${d > 1 ? 's' : ''}${h ? ` ${h}h` : ''}`
  return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r} min`
}
export function Countdown({ at, now, over }: { at: number; now: number; over?: boolean }) {
  const router = useRouter(), [t, setT] = useState(now)
  useEffect(() => {
    const tick = () => { setT(Date.now()); if (Date.now() >= at) router.refresh() }
    const first = setTimeout(tick, 0), id = setInterval(tick, 30_000)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [at, router])
  return <p className="br-in">{t >= at ? 'Now' : over ? `${left(at - t)} to go` : `In ${left(at - t)}`}</p>
}

export type BriefTask = { id: number; title: string; when: string; tone: 'late' | 'today' | '' }
export function BriefTasks({ tasks, more }: { tasks: BriefTask[]; more: number }) {
  const router = useRouter(), [done, setDone] = useState<BriefTask[]>([]), [busy, setBusy] = useState<number | null>(null), [err, setErr] = useState('')
  async function tick(t: BriefTask, to: boolean) {
    setBusy(t.id); setErr('')
    const r = await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'done', id: t.id, done: to }) }).then(x => x.json()).catch(() => null)
    setBusy(null)
    if (!r?.ok) return setErr(r?.message ?? 'Could not save. Please try again.')
    setDone(l => (to ? [...l.filter(x => x.id !== t.id), t] : l.filter(x => x.id !== t.id)))
    router.refresh()
  }
  const gone = new Set(done.map(t => t.id)), open = tasks.filter(t => !gone.has(t.id))
  return (
    <section className="br-card">
      <h2>Tasks <Link href="/tasks">Open</Link></h2>
      {!open.length && !done.length ? <p className="br-none">No open tasks.</p> : null}
      <ul className="br-tasks">
        {open.map(t => (
          <li key={t.id}><button type="button" className="tick" aria-label={`Mark done: ${t.title}`} disabled={busy !== null} onClick={() => tick(t, true)}><i /></button><span>{t.title}</span>{t.when ? <em className={t.tone}>{t.when}</em> : null}</li>
        ))}
        {done.map(t => (
          <li key={t.id} className="done"><button type="button" className="tick" aria-label={`Mark not done: ${t.title}`} disabled={busy !== null} onClick={() => tick(t, false)}><i>✓</i></button><span>{t.title}</span><button type="button" className="undo" disabled={busy !== null} onClick={() => tick(t, false)}>Undo</button></li>
        ))}
      </ul>
      {err ? <p className="br-err" role="alert">{err}</p> : null}
      {more > 0 ? <p className="br-more"><Link href="/tasks">{more} more</Link></p> : null}
    </section>
  )
}
