'use client'
// The three task lists as columns (tabs on a phone): quick add, tick off,
// move between lists, delete. Done tasks fold away under each list.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { tick, useTicks } from '../_components/ticks'

type Who = 'owner' | 'both' | 'partner'
export type TaskItem = { id: number; title: string; due: string | null; time: string | null; done: boolean; list: Who; by: string | null; wish: boolean; monthly: number | null; back: string | null; waiting?: boolean }

async function post(body: object) {
  const off = !navigator.onLine
  try {
    const r = await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return (await r.json().catch(() => ({ ok: false, message: 'Something went wrong.' }))) as { ok: boolean; message: string }
  } catch {
    return { ok: false, message: off ? 'No internet, so this was not saved. Try again when you are back online.' : 'The connection dropped. Check the list before you try again.' }
  }
}
const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`
// 29, 30 and 31 do not exist in every month.
const onThe = (n: number) => (n > 28 ? `on the ${nth(n)}, or the last day` : `on the ${nth(n)}`)
const fmtDue = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function TaskBoard({ items: saved, crew, owner, partner, today }: { items: TaskItem[]; crew: boolean; owner: string; partner: string; today: string }) {
  const lists: { key: Who; name: string; icon: string; color: string; hint: string }[] = crew
    ? [
        { key: 'partner', name: 'Mine', icon: '🌸', color: '#A9D6F5', hint: 'Only you (and ' + owner + ') see these' },
        { key: 'both', name: 'Both of us', icon: '💞', color: '#F2A93B', hint: 'You both see these' },
      ]
    : [
        { key: 'owner', name: 'Mine', icon: '🙋', color: '#6E96C4', hint: 'Only you see these' },
        { key: 'both', name: 'Both of us', icon: '💞', color: '#3D5A94', hint: `You and ${partner} see these` },
        { key: 'partner', name: `${partner}'s`, icon: '🌸', color: '#C27BA0', hint: `${partner}'s own list` },
      ]
  // Ticks on this phone count straight away, also before they are sent.
  const ticks = useTicks()
  const items = saved.map(i => { const w = ticks.wait[i.id], t = w ?? ticks.sent[i.id]; return t ? { ...i, done: t.done, waiting: !!w && ticks.stuck } : i })
  const [tab, setTab] = useState<Who>(lists[0].key)
  const openCount = (k: Who) => items.filter(i => i.list === k && !i.done).length

  return (
    <div className="tb">
      <style>{CSS}</style>
      <div className="tb-tabs seg" role="tablist">
        {lists.map(l => (
          <button key={l.key} role="tab" aria-selected={tab === l.key} onClick={() => setTab(l.key)}>
            {l.name} <span className="tb-n">{openCount(l.key)}</span>
          </button>
        ))}
      </div>
      <div className="tb-cols" style={{ ['--cols' as any]: lists.length }}>
        {lists.map(l => (
          <Column key={l.key} list={l} items={items.filter(i => i.list === l.key)} lists={lists} today={today} active={tab === l.key} />
        ))}
      </div>
    </div>
  )
}

function Column({ list, items, lists, today, active }: {
  list: { key: Who; name: string; icon: string; color: string; hint: string }
  items: TaskItem[]; lists: { key: Who; name: string; icon: string }[]; today: string; active: boolean
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [monthly, setMonthly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [err, setErr] = useState('')
  const open = items.filter(i => !i.done)
  const done = items.filter(i => i.done), waiting = items.filter(i => i.waiting).length

  async function act(body: object) {
    setBusy(true); setErr('')
    const r = await post(body)
    setBusy(false)
    if (!r.ok) setErr(r.message)
    else router.refresh()
    return r.ok
  }
  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    if (await act({ op: 'add', title, due: due || null, for: list.key, monthly })) { setTitle(''); setDue(''); setMonthly(false) }
  }

  return (
    <section className={`tb-col${active ? ' tb-active' : ''}`} style={{ ['--c' as any]: list.color }}>
      <header className="tb-head">
        <span>{list.icon} {list.name}</span>
        <small>{list.hint}</small>
      </header>
      <form className="tb-add" onSubmit={add}>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Add a task…" aria-label={`Add a task to ${list.name}`} maxLength={140} />
        <input type="date" value={due} onChange={e => setDue(e.target.value)} aria-label={monthly ? 'First day' : 'Due date (optional)'} required={monthly} />
        <button className="btn" disabled={busy || !title.trim()}>Add</button>
        <label className="tb-mon"><input type="checkbox" checked={monthly} onChange={e => setMonthly(e.target.checked)} />Every month{monthly && (due ? ` ${onThe(Number(due.slice(8)))}` : ': pick the first day')}</label>
      </form>
      {err && <p className="tb-err" role="alert">⚠️ {err}</p>}
      {waiting > 0 && <p className="tb-wait" role="status">{waiting === 1 ? '1 change is' : `${waiting} changes are`} kept on this phone. {waiting === 1 ? 'It saves' : 'They save'} when you open Ginger with internet.</p>}
      {open.length === 0 && <p className="tb-empty">Nothing here. ✨</p>}
      <ul className="tb-list">
        {open.map(t => <Row key={t.id} t={t} today={today} lists={lists} busy={busy} act={act} />)}
      </ul>
      {done.length > 0 && (
        <>
          <button className="tb-donebtn" onClick={() => setShowDone(!showDone)}>{showDone ? '▾' : '▸'} Done ({done.length})</button>
          {showDone && <ul className="tb-list tb-donelist">{done.map(t => <Row key={t.id} t={t} today={today} lists={lists} busy={busy} act={act} />)}</ul>}
        </>
      )}
    </section>
  )
}

function Row({ t, today, lists, busy, act }: { t: TaskItem; today: string; lists: { key: Who; name: string; icon: string }[]; busy: boolean; act: (b: object) => Promise<boolean> }) {
  const [menu, setMenu] = useState(false)
  const [ed, setEd] = useState<{ title: string; due: string; time: string; list: Who; monthly: boolean } | null>(null)
  const old = !!t.monthly && !t.back // a newer month is already on the list: this one no longer decides
  const overdue = !t.done && t.due && t.due < today
  const dueToday = !t.done && t.due === today
  if (ed) return (
    <li className="tb-row">
      <form className="tb-edit" onSubmit={async e => { e.preventDefault(); if (await act({ op: 'edit', id: t.id, title: ed.title, due: ed.due || null, time: ed.due && ed.time ? ed.time : null, for: ed.list, monthly: old ? undefined : ed.monthly })) setEd(null) }}>
        <label>Task<input value={ed.title} maxLength={140} required autoFocus onChange={e => setEd({ ...ed, title: e.target.value })} /></label>
        <div>
          <label>{ed.monthly ? 'Day' : 'Day (optional)'}<input type="date" value={ed.due} required={ed.monthly} onChange={e => setEd({ ...ed, due: e.target.value })} /></label>
          <label>Time (optional)<input type="time" value={ed.time} disabled={!ed.due} onChange={e => setEd({ ...ed, time: e.target.value })} /></label>
        </div>
        {!old && <label className="tb-mon"><input type="checkbox" checked={ed.monthly} onChange={e => setEd({ ...ed, monthly: e.target.checked })} />Every month{ed.monthly && ed.due && ` ${onThe(ed.due === t.due && t.monthly ? t.monthly : Number(ed.due.slice(8)))}`}</label>}
        <label>List<select value={ed.list} onChange={e => setEd({ ...ed, list: e.target.value as Who })}>{lists.map(l => <option key={l.key} value={l.key}>{l.name}</option>)}</select></label>
        <div><button className="save" disabled={busy || !ed.title.trim()}>{busy ? 'Saving…' : 'Save'}</button><button type="button" onClick={() => setEd(null)}>Cancel</button></div>
      </form>
    </li>
  )
  return (
    <li className={`tb-row${t.done ? ' tb-done' : ''}`}>
      <button className="tb-check" aria-label={t.done ? 'Mark not done' : 'Mark done'} onClick={() => tick(t.id, !t.done)}>
        {t.done ? '✅' : ''}
      </button>
      <div className="tb-body">
        <span className="tb-title">{t.title}</span>
        <span className="tb-meta">
          {t.due && <span className={`tb-due${overdue ? ' late' : dueToday ? ' today' : ''}`}>{overdue ? 'Overdue · ' : dueToday ? 'Today · ' : ''}{fmtDue(t.due)}{t.time ? ` ${t.time}` : ''}</span>}
          {t.monthly && !t.done && <span className="tb-by">🔁 Every month</span>}
          {t.done && t.back && <span className="tb-by">🔁 Next one shows {fmtDue(t.back)}</span>}
          {t.waiting && <span className="tb-by">⏳ Not sent yet</span>}
          {t.wish && <span className="tb-tag">🛍️ Bring me back</span>}
          {t.by && <span className="tb-by">by {t.by}</span>}
        </span>
      </div>
      <button className="tb-more" aria-label="More" onClick={() => setMenu(!menu)}>⋯</button>
      {menu && (
        <div className="tb-menu" onMouseLeave={() => setMenu(false)}>
          <button disabled={busy} onClick={() => { setMenu(false); setEd({ title: t.title, due: t.due ?? '', time: t.time ?? '', list: t.list, monthly: !!t.monthly }) }}>✏️ Edit</button>
          {lists.filter(l => l.key !== t.list).map(l => (
            <button key={l.key} disabled={busy} onClick={() => { setMenu(false); act({ op: 'move', id: t.id, for: l.key }) }}>Move to {l.icon} {l.name}</button>
          ))}
          <button className="del" disabled={busy} onClick={() => { setMenu(false); if (confirm(t.back ? `Delete “${t.title}”? It will stop coming every month.${t.done ? '' : ' To finish only this month, tick it instead.'}` : `Delete “${t.title}”?`)) act({ op: 'remove', id: t.id }) }}>🗑️ Delete</button>
        </div>
      )}
    </li>
  )
}

const CSS = `
.tb-tabs{display:none}
.tb .tb-tabs button{font-size:15px;padding:0 4px}
.tb-n{display:inline-block;min-width:18px;padding:0 5px;border-radius:9px;background:rgba(0,0,0,.06);color:var(--ink-soft);font-size:11px;margin-left:2px}
.tb-cols{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:14px;align-items:start}
.tb-col{background:var(--card);border:1px solid var(--line);border-top:4px solid var(--c);border-radius:var(--r-20);padding:16px}
.tb-head{display:flex;flex-direction:column;margin-bottom:10px}
.tb-head span{font-weight:700;font-size:16px}
.tb-head small{color:var(--ink-faint);font-size:12px}
.tb-add{display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap}
.tb-add input{font:inherit;font-size:16px;min-height:44px;padding:8px 12px;border:1px solid var(--line-2);border-radius:12px;background:var(--paper);color:var(--ink);min-width:0}
.tb-add input:first-child{flex:1 1 140px}
.tb-add input[type=date]{flex:0 0 auto;font-size:13px;color:var(--ink-soft)}
.tb-add .btn{min-height:44px}
.tb-mon{flex:1 1 100%;display:flex;align-items:center;gap:8px;min-height:36px;font-size:15px;color:var(--ink-soft);cursor:pointer}
.tb form .tb-mon input[type=checkbox]{flex:0 0 auto;width:20px;height:20px;min-height:0;margin:0;padding:0;accent-color:var(--btn)}
.tb-edit label.tb-mon{flex-direction:row;align-items:center;gap:8px;font-size:15px}
.tb-err{color:#A33;font-size:13px;margin:4px 0}
.tb-wait{margin:4px 0 8px;padding:9px 12px;border-radius:12px;background:var(--clay-tint);color:var(--ink);font-size:14px;line-height:1.35}
.tb-empty{color:var(--ink-faint);font-size:13px;margin:10px 2px}
.tb-list{list-style:none;margin:0;padding:0}
.tb-row{position:relative;display:flex;align-items:flex-start;gap:10px;padding:9px 2px;border-bottom:1px solid var(--line)}
.tb-row:last-child{border-bottom:0}
.tb-check{flex:0 0 22px;height:22px;border-radius:7px;border:2px solid var(--c);background:transparent;cursor:pointer;font-size:13px;line-height:1;padding:0;margin-top:1px}
.tb-done .tb-check{border-color:transparent}
.tb-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.tb-title{word-break:break-word}
.tb-done .tb-title{text-decoration:line-through;color:var(--ink-faint)}
.tb-meta{display:flex;flex-wrap:wrap;gap:6px;font-size:12px;color:var(--ink-faint)}
.tb-due{padding:1px 7px;border-radius:999px;background:rgba(33,28,22,.06);color:var(--ink-soft)}
.tb-due.late{background:rgba(190,60,40,.12);color:#A33;font-weight:600}
.tb-due.today{background:var(--clay-tint);color:var(--clay-deep);font-weight:600}
.tb-tag{padding:1px 7px;border-radius:999px;background:rgba(194,123,160,.14);color:#8A4D6E}
.tb-more{background:none;border:0;font-size:17px;color:var(--ink-faint);cursor:pointer;padding:0 4px}
.tb-menu{position:absolute;right:0;top:34px;z-index:5;background:var(--card);border:1px solid var(--line-2);border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.12);display:flex;flex-direction:column;min-width:180px;overflow:hidden}
.tb-menu button{background:none;border:0;text-align:left;padding:10px 12px;cursor:pointer;font:inherit;font-size:15px}
.tb-menu button:hover{background:rgba(33,28,22,.05)}
.tb-menu .del{color:#A33;border-top:1px solid var(--line)}
.tb-edit{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
.tb-edit>div{display:flex;gap:8px}
.tb-edit label{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--ink-soft)}
.tb-edit input,.tb-edit select{font:inherit;font-size:16px;width:100%;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--line-2);border-radius:9px;background:var(--card);color:var(--ink);box-sizing:border-box}
.tb-edit button{min-height:44px;padding:8px 16px;font:inherit;border:1px solid var(--line-2);border-radius:9px;background:none;color:var(--ink-soft);cursor:pointer}
.tb-edit .save{background:var(--btn);color:var(--btn-ink);border-color:transparent;font-weight:600}
.tb-donebtn{background:none;border:0;color:var(--ink-soft);font-size:13px;cursor:pointer;padding:8px 2px 2px}
@media (max-width:760px){
  .tb-tabs{display:flex}
  .tb-cols{display:block}
  .tb-col{display:none}
  .tb-col.tb-active{display:block;border-top:1px solid var(--line)}
  .tb-head span{display:none}
  .tb .tb-add input:first-child{flex:1 1 100%}
  .tb .tb-add input[type=date]{flex:1;font-size:16px}
}
`
