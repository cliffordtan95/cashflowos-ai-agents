'use client'
// 📅 The Calendar page: add something or a time you go out, the next two weeks with gym,
// sleep and advice, and the two phone links.
import { useRef, useState } from 'react'
import { tick, useTicks } from '../_components/ticks'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

type Outing = { start: number; day: string; from: string; to: string; what: string }
type Item = { id: string; kind: 'duty' | 'stay' | 'event' | 'task' | 'plan'; title: string; note: string | null; time: string; away: boolean; task: number | null; edit: { title: string; due: string; time: string; both: boolean; monthly?: boolean } | null; out: Outing | null }
// zones: the time zone there, or one for each hour on a day with a flight.
export type Day = { date: string; free: boolean; zones: string[]; advice: string[]; items: Item[] }
const dayName = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function CalendarBoard({ crew, today, nudge, links, feed, days, trainer }: { trainer: boolean; crew: boolean; today: string; nudge: string; links: { name: string; ok: boolean }[]; feed: string | null; days: Day[] }) {
  const router = useRouter()
  // Going out: leave and back. `was` = the outing being changed.
  const [mode, setMode] = useState<'do' | 'out'>('do')
  const [to, setTo] = useState('')
  const [was, setWas] = useState<number | null>(null)
  const [shown, setShown] = useState('') // the day whose advice is shown right under the form
  const top = useRef<HTMLFormElement>(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(days.find(d => d.free)?.date ?? today)
  const [time, setTime] = useState('')
  const [both, setBoth] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const what = useRef<HTMLInputElement>(null)
  // The item being changed, with its new values.
  const ticks = useTicks(), ticked = (id: number | null) => id !== null && !!(ticks.wait[id] ?? ticks.sent[id])?.done, waiting = ticks.stuck && Object.keys(ticks.wait).length > 0
  const [ed, setEd] = useState<{ id: number; title: string; due: string; time: string; both: boolean } | null>(null)

  async function post(path: string, body: object, done?: string) {
    setBusy(true); setMsg(null)
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))
    setBusy(false)
    if (!r.ok) setMsg({ ok: false, text: r.message ?? 'Could not save.' })
    else { if (done) setMsg({ ok: true, text: done }); router.refresh() }
    return !!r.ok
  }
  const zones = days.find(d => d.date === (date || today))?.zones ?? ['Asia/Qatar']
  const zone = zones[zones.length > 1 ? Number(time.slice(0, 2)) || 0 : 0]
  const clear = () => { setTitle(''); setTime(''); setTo(''); setWas(null) }
  const pick = (m: 'do' | 'out') => { setMode(m); setWas(null); setMsg(null); setShown(''); if (m === 'out' && mode !== 'out') setDate(today) }
  const change = (o: Outing) => { setMode('out'); setWas(o.start); setTitle(o.what); setDate(o.day); setTime(o.from); setTo(o.to); setMsg(null); setShown(''); top.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
  const tips = shown ? days.find(d => d.date === shown)?.advice ?? [] : []
  async function add(e: React.FormEvent) {
    e.preventDefault()
    setShown('')
    if (mode === 'out') {
      const day = date || today
      if (await post('/api/trainer', { op: 'out', date: today, day, from: time, to, tz: zone, what: title, ...(was ? { was } : {}) }, `${was ? 'Changed' : 'Added'}: ${dayName(day)}, ${time} to ${to}.`)) { clear(); setShown(day) }
      return
    }
    if (!title.trim()) return
    if (await post('/api/tasks', { op: 'add', title, due: date || today, time: time || null, for: both ? 'both' : crew ? 'partner' : 'owner' }, `Added to ${dayName(date || today)}.`)) { setTitle(''); setTime('') }
  }

  return (
    <div className="cal">
      <style>{CSS}</style>
      <h1 className="ph">Calendar</h1>
      <p className="cap">Your duties, plans and sleep in one place.</p>
      <form className="cal-card cal-add" onSubmit={add} ref={top}>
        <div className="cal-mode seg" role="group" aria-label="What to add">
          <button type="button" aria-pressed={mode === 'do'} onClick={() => pick('do')}>To do</button>
          <button type="button" aria-pressed={mode === 'out'} onClick={() => pick('out')}>Going out</button>
        </div>
        <h2>{mode === 'out' ? (was ? 'Change this plan' : 'When are you going out?') : nudge || 'What do you want to get done?'}</h2>
        <input ref={what} id="cal-what" value={title} maxLength={mode === 'out' ? 40 : 140} placeholder={mode === 'out' ? 'What for? (optional) Like “Dinner”' : 'Like “Call the bank” or “Buy a gift”'} aria-label={mode === 'out' ? 'What for?' : 'What do you want to do?'} onChange={e => setTitle(e.target.value)} />
        <div className={mode === 'out' ? 'cal-when cal-when3' : 'cal-when'}>
          <label>Day<input id="cal-date" type="date" required value={date} min={today} max={mode === 'out' ? days[days.length - 1].date : undefined} onChange={e => setDate(e.target.value)} /></label>
          <label>{mode === 'out' ? 'I leave at' : 'Time (optional)'}<input id="cal-time" type="time" required={mode === 'out'} value={time} onChange={e => setTime(e.target.value)} /></label>
          {mode === 'out' && <label>I&apos;m back at<input id="cal-to" type="time" required value={to} onChange={e => setTo(e.target.value)} /></label>}
        </div>
        <div className="cal-foot">
          {mode === 'out'
            ? <p className="cal-fine">{zone === 'Asia/Qatar' ? 'Your gym and sleep move around it. Flights and pick-ups never move.' : `Use ${zone.split('/').pop()!.replace(/_/g, ' ')} time. Flights and pick-ups never move.`}</p>
            : <label className="cal-both"><input type="checkbox" checked={both} onChange={e => setBoth(e.target.checked)} />For both of us</label>}
          <span className="cal-acts">
            {was !== null && <button type="button" className="cal-tick" disabled={busy} onClick={clear}>Cancel</button>}
            <button className="btn" disabled={busy || (mode === 'out' ? !time || !to : !title.trim())}>{busy ? 'Saving…' : was ? 'Save' : 'Add'}</button>
          </span>
        </div>
      </form>
      {msg && <p className={msg.ok ? 'cal-msg' : 'cal-msg bad'} role="status">{msg.text}{msg.ok && tips.map(t => <span key={t}>{t}</span>)}{msg.ok && shown && !trainer && <span><Link href="/trainer">Set up Trainer</Link> and your gym and sleep are planned around it too.</span>}</p>}

      {waiting && <p className="cal-msg" role="status">Kept on this phone. It saves when you open Ginger with internet.</p>}

      <section className="cal-card">
        {days.map(d => (
          <div className="cal-day" key={d.date}>
            <h3>{d.date === today ? 'Today' : dayName(d.date)}</h3>
            <ul>
              {d.items.filter(x => !ticked(x.task)).map(x => (
                <li key={x.id} className={`k-${x.kind}`}>
                  <time className={x.time === 'Overdue' ? 'late' : ''}>{x.time}</time>
                  <div><span>{x.title}</span>{(x.away || x.note) && <small>{[x.away ? 'Local time there' : '', x.note].filter(Boolean).join('. ')}</small>}</div>
                  {x.out && <span className="cal-acts">
                    <button type="button" className="cal-ic" aria-label={`Edit ${x.title}`} disabled={busy} onClick={() => change(x.out!)}>✏️</button>
                    <button type="button" className="cal-ic" aria-label={`Delete ${x.title}`} disabled={busy} onClick={async () => { if (confirm(`Delete “${x.title}”?`)) { setShown(''); if (was === x.out!.start) clear(); await post('/api/trainer', { op: 'out', act: 'remove', date: today, start: x.out!.start }, 'Deleted. Your gym and sleep are back to normal.') } }}>🗑️</button>
                  </span>}
                  {x.task !== null && ed?.id !== x.task && <span className="cal-acts">
                    <button type="button" className="cal-tick" aria-label={`Mark ${x.title} as done`} onClick={() => { tick(x.task!, true); setShown(''); setMsg({ ok: true, text: 'Done.' }) }}>Done</button>
                    {x.edit && <button type="button" className="cal-ic" aria-label={`Edit ${x.title}`} disabled={busy} onClick={() => setEd({ id: x.task!, ...x.edit! })}>✏️</button>}
                    <button type="button" className="cal-ic" aria-label={`Delete ${x.title}`} disabled={busy} onClick={() => confirm(x.edit?.monthly ? `Delete “${x.title}”? It will stop coming every month. To finish only this month, tap Done instead.` : `Delete “${x.title}”? This can’t be undone.`) && post('/api/tasks', { op: 'remove', id: x.task }, 'Deleted.')}>🗑️</button>
                  </span>}
                  {ed && ed.id === x.task && (
                    <form className="cal-edit" onSubmit={async e => { e.preventDefault(); if (await post('/api/tasks', { op: 'edit', id: ed.id, title: ed.title, due: ed.due, time: ed.time || null, for: ed.both ? 'both' : 'me' }, 'Saved.')) setEd(null) }}>
                      <input value={ed.title} maxLength={140} aria-label="What" onChange={e => setEd({ ...ed, title: e.target.value })} autoFocus />
                      <div className="cal-when">
                        <label>Day<input type="date" required value={ed.due} onChange={e => setEd({ ...ed, due: e.target.value })} /></label>
                        <label>Time (optional)<input type="time" value={ed.time} onChange={e => setEd({ ...ed, time: e.target.value })} /></label>
                      </div>
                      <div className="cal-foot">
                        <label className="cal-both"><input type="checkbox" checked={ed.both} onChange={e => setEd({ ...ed, both: e.target.checked })} />For both of us</label>
                        <span className="cal-acts">
                          <button type="button" className="cal-tick" disabled={busy} onClick={() => setEd(null)}>Cancel</button>
                          <button className="btn" disabled={busy || !ed.title.trim() || !ed.due}>Save</button>
                        </span>
                      </div>
                    </form>
                  )}
                </li>
              ))}
              {d.advice.map(t => <li key={t} className="cal-tip"><span>{t}</span></li>)}
              {d.items.every(x => x.kind === 'plan') && <li className="cal-free"><span>{d.free ? 'Free' : 'Nothing planned'}</span><button type="button" onClick={() => { setWas(null); setDate(d.date); what.current?.focus() }}>Plan something</button></li>}
            </ul>
          </div>
        ))}
      </section>

      <section className="cal-card">
        <h2>Ginger in your iPhone calendar</h2>
        <p>Your pick-ups, flights, layovers, standby, times you go out and dated tasks show in the Calendar app and change when your roster does.</p>
        {feed ? <>
          <a className="btn" href={feed}>Add to my iPhone calendar</a>
          <p className="cal-fine">Tap it on your iPhone, then tap Subscribe. Once is enough. The iPhone looks for changes by itself, which can take some hours.</p>
          <p className="cal-fine">Anyone with this link can see your roster, so don&apos;t share it. <button type="button" disabled={busy} onClick={() => confirm('Make a new link? The old one stops working, also for the automatic alarm, so you need to subscribe again.') && post('/api/calendar', { op: 'feed' }, 'New link ready. Tap Add to my iPhone calendar again.')}>Make a new link</button> <button type="button" disabled={busy} onClick={() => confirm('Turn this off? Ginger’s events stop updating in your calendar.') && post('/api/calendar', { op: 'feedOff' }, 'Turned off.')}>Turn off</button></p>
        </> : <button type="button" className="btn" disabled={busy} onClick={() => post('/api/calendar', { op: 'feed' }, 'Ready. Now tap Add to my iPhone calendar.')}>Turn on</button>}
      </section>

      <section className="cal-card">
        <h2>Your iPhone calendar in Ginger</h2>
        <p>What you write in your own calendar then shows here{crew ? ' and in Today’s brief' : ', in Today’s brief and in the morning message'}.</p>
        {links.map((l, i) => <p key={i} className="cal-link"><b>{l.name}</b><span className={l.ok ? '' : 'late'}>{l.ok ? 'Connected' : 'Could not be read just now'}</span><button type="button" disabled={busy} onClick={() => confirm(`Disconnect ${l.name}?`) && post('/api/calendar', { op: 'unlink', index: i }, 'Disconnected.')}>Remove</button></p>)}
        {links.length < 3 && <details open={!links.length}>
          <summary>{links.length ? 'Connect another calendar' : 'How to connect it'}</summary>
          <ol>
            <li>Open the Calendar app and tap <b>Calendars</b> at the bottom.</li>
            <li>Tap the <b>ⓘ</b> beside the iCloud calendar you use.</li>
            <li>Turn on <b>Public Calendar</b>, tap <b>Share Link</b>, then <b>Copy</b>.</li>
            <li>Paste it here.</li>
          </ol>
          <p className="cal-fine">Public means anyone who has that link can read that calendar, so keep the link to yourself. Google Calendar works too: on a computer, open the calendar&apos;s settings and copy “Secret address in iCal format”.</p>
          <form className="cal-paste" onSubmit={async e => { e.preventDefault(); if (url.trim() && await post('/api/calendar', { op: 'link', url }, 'Connected.')) setUrl('') }}>
            <input id="cal-url" value={url} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="webcal://…" aria-label="Calendar link" onChange={e => setUrl(e.target.value)} />
            <button className="btn" disabled={busy || !url.trim()}>{busy ? 'Checking…' : 'Connect'}</button>
          </form>
        </details>}
      </section>
    </div>
  )
}

const CSS = `
.cal{max-width:720px}
.cal-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-20);padding:16px 18px;margin-bottom:14px;font-size:15px;line-height:1.5}
.cal-card h2{margin:0 0 10px;font-size:17px;font-weight:650;line-height:1.35;color:var(--ink)}
.cal-card p{margin:0 0 12px;color:var(--ink-soft)}
.cal input:not([type=checkbox]){width:100%;min-width:0;box-sizing:border-box;min-height:44px;font:inherit;font-size:16px;padding:8px 12px;border:1px solid var(--line-2);border-radius:12px;background:var(--paper);color:var(--ink)}
.cal-when{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.cal-when label{font-size:13px;color:var(--ink-soft);min-width:0}
.cal-foot{display:flex;justify-content:space-between;align-items:center;margin-top:12px}
.cal-when.cal-when3{grid-template-columns:1fr 1fr}.cal-when3 label:first-child{grid-column:1/-1}
.cal-foot .cal-fine{flex:1;margin:0 12px 0 0}
.cal-msg span{display:block;margin-top:4px}
.cal-day .k-plan{color:var(--ink-soft)}
.cal-tip span{background:var(--clay-tint);border-radius:10px;padding:7px 10px;font-size:13px;line-height:1.45}
.cal-both{display:flex;align-items:center;gap:8px;min-height:44px;color:var(--ink)}
.cal-both input{width:20px;height:20px;accent-color:var(--clay)}
.cal .btn{display:inline-flex;align-items:center;min-height:44px;text-decoration:none}
.cal-msg{margin:0 0 14px;padding:10px 14px;border-radius:12px;background:var(--clay-tint);color:var(--ink);font-size:15px}
.cal-msg.bad,.cal .late{color:var(--rust)}
.cal-day{display:grid;grid-template-columns:86px 1fr;gap:8px;padding:10px 0;border-top:1px solid var(--line)}
.cal-day:first-child{border-top:0;padding-top:0}
.cal-day h3{margin:0;padding-top:4px;font-size:15px;font-weight:650;color:var(--ink)}
.cal-day ul{list-style:none;margin:0;padding:0;min-width:0}
.cal-day li{display:flex;gap:10px;align-items:flex-start;padding:4px 0;color:var(--ink)}
.cal-day li div{flex:1;min-width:0;overflow-wrap:anywhere}
.cal-day li{flex-wrap:wrap}
.cal-acts{display:flex;align-items:center;gap:12px;flex-shrink:0}
.cal li .cal-ic{min-width:32px;min-height:32px;font-size:15px;font-weight:400}
.cal-edit{flex:1 0 100%;background:var(--paper,#fff);border-radius:14px;padding:12px;margin:4px 0 6px;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
.cal-edit>input{width:100%;box-sizing:border-box}
.cal-edit .cal-when input{width:100%;box-sizing:border-box;min-width:0}
.cal-day time{flex:none;width:54px;color:var(--ink-soft);font-variant-numeric:tabular-nums}
.cal-day small{display:block;font-size:13px;color:var(--ink-soft)}
.cal-day .k-stay{color:var(--ink-soft)}
.cal-free{justify-content:space-between;color:var(--ink-soft)!important}
.cal li button,.cal p button{border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--clay-deep);cursor:pointer;min-height:28px}
.cal p button{margin-right:10px}
.cal-fine{font-size:13px}
.cal-card p.cal-fine{margin:10px 0 0}
.cal-link{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.cal-link b{color:var(--ink)}
.cal-link span{flex:1}
.cal summary{cursor:pointer;font-weight:600;color:var(--ink);min-height:32px}
.cal ol{margin:4px 0 0;padding-left:20px;color:var(--ink-soft)}
.cal-paste{display:flex;gap:8px;margin-top:12px}
@media (max-width:400px){.cal-day{grid-template-columns:72px 1fr}}
`
