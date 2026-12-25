// ☀️ Today's brief: the next thing on your roster, today and tomorrow in order (with your own
// sleep and workout), tasks to tick off, weather and time together. No AI, so it costs nothing.
// Sleep and workouts come from the login's own Trainer; the crew login never gets money.
import Link from 'next/link'
import { getRecords, rm, type Rec } from '@/lib/records'
import { getRole } from '@/lib/role'
import { getTrainer } from '@/lib/trainer'
import { planWindow, rosterPeople, tripForecast, upcomingTogether, upcomingTrips } from '@/lib/layover-weather'
import { describe, packingTip } from '@/lib/weather'
import { canSee, isDone } from '@/lib/tasks'
import { agenda, busyOf, nudge, warmCalendar } from '@/lib/calendar'
import { DOHA } from '@/lib/calendar-plan'
import { clock, localDate, sessionName } from '@/lib/trainer-plan'
import { weekPlan } from '@/lib/week-plan'
import { briefNext } from '@/lib/brief-next'
import { BriefTasks, Countdown, type BriefTask } from './BriefParts'

export const dynamic = 'force-dynamic'

const HOUR = 3_600_000
const dayName = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const WAITING = ['waiting', 'unpaid', 'overdue', 'pending']
type Line = { id: string; at: number; time: string; title: string; note: string; kind: 'duty' | 'sleep' | 'gym' | 'event'; past: boolean; far: boolean } // far: on the clock of the layover

export default async function Brief() {
  const role = (await getRole()) === 'crew' ? 'crew' : 'owner', crew = role === 'crew', now = Date.now()
  warmCalendar(role)
  const [rows, mine] = await Promise.all([getRecords(), getTrainer(role).catch(() => null)])
  const people = rosterPeople(rows), me = people.find(p => crew === !!p.role)?.person ?? ''
  const today = localDate(now, DOHA), month = today.slice(0, 7), soon = localDate(now + 7 * 24 * HOUR, DOHA)
  const trips = upcomingTrips(rows).filter(r => String(r.due_date) <= soon && r.status !== 'turnaround')
  const [cal, weather] = await Promise.all([agenda(role, rows, 8, now).catch(() => null), Promise.all(trips.map(t => tripForecast(t).catch(() => [])))])
  const next = briefNext(rows, me, now), then = next ? briefNext(rows, me, next.at) : null

  // Today and tomorrow in order: roster, phone calendar, timed tasks, and the Trainer's own plan.
  const plan = cal && mine?.profile ? weekPlan(role, rows, mine, busyOf(cal.days, now), now) : null
  const planned: (Line & { date: string })[] = plan ? plan.s.days.flatMap(d => [
    // A sleep that began on an earlier day: "Now" while it lasts, gone once it is over.
    ...d.sleeps.filter(b => b.end > now || localDate(b.start, b.tz) >= cal!.today).map(b => ({
      id: `sleep-${b.start}`, date: [localDate(b.start, b.tz), cal!.today].sort()[1], at: b.start, time: localDate(b.start, b.tz) < cal!.today ? 'Now' : clock(b.start, b.tz), kind: 'sleep' as const, past: b.end <= now,
      title: `${b.end - b.start < 4 * HOUR && b.kind !== 'early' ? 'Nap' : 'Sleep'} until ${clock(b.end, b.tz)}`, note: b.kind === 'early' ? 'Before duty' : '', far: b.tz !== DOHA,
    })),
    ...(d.gym === null || mine!.log[d.date]?.done ? [] : [{
      id: `gym-${d.date}`, date: d.date, at: d.gym, time: clock(d.gym, d.tz), kind: 'gym' as const, past: d.gym + HOUR <= now,
      title: sessionName(mine!.profile!, plan.ids[d.date]), note: ['Workout', d.together && plan.other ? `together with ${plan.other}` : ''].filter(Boolean).join(', '), far: d.tz !== DOHA,
    }]),
  ]).filter((x, i, all) => all.findIndex(y => y.id === x.id) === i) : []
  const days = (cal?.days.slice(0, 2) ?? []).map((d, i) => {
    const stay = d.items.filter(x => x.kind === 'stay').map(x => x.title)
    const lines: Line[] = [
      ...d.items.filter(x => x.kind !== 'stay' && !(x.kind === 'task' && (x.start === undefined || x.date < cal!.today))).map(x => ({
        id: x.id, at: x.start ?? 0, time: x.start === undefined ? (x.kind === 'duty' ? 'No time' : 'All day') : clock(x.start, x.tz), title: x.title.replace(/^[^\p{L}\d]+/u, ''),
        note: x.start === undefined && x.kind === 'duty' ? 'Its time is not saved. Add it in Trips' : '', far: x.start !== undefined && x.tz !== DOHA,
        kind: x.kind === 'duty' ? 'duty' as const : 'event' as const, past: x.start !== undefined && (x.end ?? x.start) <= now,
      })),
      ...planned.filter(x => x.date === d.date),
    ].sort((a, b) => a.at - b.at)
    // Said once for the day when every time in it is the layover's, else on the lines that are.
    const all = lines.length > 0 && lines.every(x => x.far)
    if (all) stay.push('local time')
    else for (const x of lines) if (x.far) x.note = [x.note, 'Local time there'].filter(Boolean).join('. ')
    return { date: d.date, name: `${i ? 'Tomorrow' : 'Today'}, ${dayName(d.date)}`, stay, lines }
  })
  // Sleep and gym are on these days too, so "empty" would read wrong here.
  const push = cal ? nudge(cal).replace('is still empty', 'has no other plans yet').replace('Nothing is planned today', 'You have no other plans today') : ''

  const tasks = rows.filter((r: Rec) => r.category === 'task' && !isDone(r) && canSee(role)(r))
    .filter(r => (crew ? r.meta?.for !== 'owner' : r.meta?.for !== 'partner'))
    .sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')))
  const list: BriefTask[] = tasks.slice(0, 5).map(t => {
    const due = t.due_date ? String(t.due_date).slice(0, 10) : null
    return { id: t.id, title: t.title, tone: !due ? '' : due < today ? 'late' : due === today ? 'today' : '', when: !due ? '' : due < today ? `Overdue, ${dayName(due)}` : due === today ? `Today${t.meta?.time ? `, ${t.meta.time}` : ''}` : dayName(due) }
  })

  // Money: one small line, only for the owner and only when there is something to say.
  const sum = (rs: Rec[]) => rs.reduce((s, r) => s + Number(r.amount || 0), 0)
  const waits = (r: Rec) => WAITING.includes((r.status || '').toLowerCase()), when = (r: Rec) => String(r.due_date || r.created_at.slice(0, 10))
  const owed = crew ? 0 : sum(rows.filter(r => r.category === 'cash_in' && waits(r)))
  const got = crew ? 0 : sum(rows.filter(r => r.category === 'cash_in' && !waits(r) && when(r).startsWith(month)))
  const spent = crew ? 0 : sum(rows.filter(r => r.category === 'cash_out' && when(r).startsWith(month)))

  const both = upcomingTogether(rows), w = both.windows[0], p = w ? planWindow(w, rows) : null
  const at = (ms: number) => `${dayName(localDate(ms, DOHA))} ${clock(ms, DOHA)}`
  const full = p?.fullDays.filter(d => d >= today).length ?? 0
  const duty = p?.days.filter(d => d.date >= today && d.duty.length).slice(0, 3) ?? []

  return (
    <div className="br">
      <style>{CSS}</style>
      <p className="br-date">{dayName(today)}</p>
      <h1 className="ph">Today&apos;s brief</h1>

      <section className="br-next">
        {next ? (
          <>
            <p className="br-k">{next.over ? 'Now' : 'Next'}</p>
            <h2>{next.label}</h2>
            <p className="br-t">{clock(next.at, next.tz)}{next.about ? <small>estimate</small> : null}</p>
            <Countdown key={next.at} at={next.at} now={now} over={next.over} />
            <p className="br-w">{dayName(localDate(next.at, next.tz))}, {next.place} time</p>
            {next.about ? <p className="br-w"><Link href="/trips">Add your real time in Trips</Link></p> : null}
            {then ? <p className="br-then">Then {then.label} {clock(then.at, then.tz)}{then.about ? ' (estimate)' : ''}{localDate(then.at, then.tz) !== localDate(next.at, next.tz) ? `, ${dayName(localDate(then.at, then.tz))}` : ''}{then.tz !== next.tz ? `, ${then.place} time` : ''}</p> : null}
          </>
        ) : <><p className="br-k">Next</p><h2>No duty coming up</h2><p className="br-w">Nothing more on the roster you saved.</p></>}
      </section>

      {cal ? (
        <section className="br-card">
          <h2>Your day <Link href="/calendar">Calendar</Link></h2>
          {days.map(d => (
            <div key={d.date} className="br-dayb">
              <h3>{d.name}{d.stay.length ? <span>{d.stay.join(', ')}</span> : null}</h3>
              {d.lines.length ? (
                <ol className="br-line">
                  {d.lines.map(x => <li key={x.id} className={`${x.kind}${x.past ? ' past' : ''}`}><time>{x.time}</time><i aria-hidden="true" /><span>{x.title}{x.note ? <small>{x.note}</small> : null}</span></li>)}
                </ol>
              ) : <p className="br-none">Nothing planned.</p>}
            </div>
          ))}
          {!mine?.profile ? <p className="br-push"><Link href="/trainer">Set up Trainer to see your sleep and workouts here</Link></p> : null}
          {push ? <p className="br-push"><Link href="/calendar">{push}</Link></p> : null}
        </section>
      ) : <section className="br-card"><h2>Your day</h2><p className="br-none">Your calendar could not be read just now. Please open this page again.</p></section>}

      <BriefTasks tasks={list} more={tasks.length - list.length} />

      {both.people.length > 1 ? (
        <section className="br-card">
          <h2>Together <Link href="/trips">Trips</Link></h2>
          {w ? (
            <>
              <p className="br-big">{w.start <= now ? 'Home together now' : `Home together from ${at(w.start)}`}</p>
              <p className="br-sub">{w.rosterEnd ? `Until the saved roster ends, ${dayName(localDate(w.end - 60_000, DOHA))}` : `Until ${at(w.end)}`}{full ? `. ${full} full day${full > 1 ? 's' : ''} together` : ''}.</p>
              {duty.length ? <p className="br-sub">{duty.map(d => `${d.duty.join(', ')} on ${dayName(d.date)}`).join('. ')}.</p> : null}
            </>
          ) : <p className="br-none">No time together on the saved rosters.</p>}
        </section>
      ) : null}

      {trips.length ? (
        <section className="br-card">
          <h2>Layover weather</h2>
          {trips.map((t, i) => (
            <div key={t.id} className="br-wx">
              <p className="br-big">{String(t.meta?.city ?? t.title)}{people.length > 1 && t.meta?.person ? <small>{t.meta.person === me ? 'You' : String(t.meta.person)}</small> : null}</p>
              {weather[i].length ? (
                <><div className="br-chips">{weather[i].map(d => <span key={d.date}><b>{dayName(d.date).split(' ').slice(0, 2).join(' ').replace(',', '')}</b> {describe(d.code).icon} {d.min}–{d.max}°{d.rain !== null && d.rain >= 30 ? <em>{d.rain}% rain</em> : null}</span>)}</div>
                  <p className="br-sub">{packingTip(weather[i])}</p></>
              ) : <p className="br-sub">Weather shows closer to the date.</p>}
            </div>
          ))}
        </section>
      ) : null}

      {owed || got || spent ? (
        <p className="br-money"><Link href="/dashboard">Money</Link><span>Owed to you <b>{rm(owed)}</b></span><span>In this month <b>{rm(got)}</b></span><span>Out <b>{rm(spent)}</b></span></p>
      ) : null}
    </div>
  )
}

const CSS = `
.br{max-width:640px;font-variant-numeric:tabular-nums}
.br p{margin:0}
.br .br-date{margin:0 0 2px;font-size:13px;font-weight:600;color:var(--clay)}
.br .ph{margin-bottom:14px}
.br a{color:var(--clay-deep)}
.br-next{background:var(--btn);color:var(--btn-ink);border-radius:var(--r-20);padding:18px 20px;margin-bottom:14px}
.br-next a{color:inherit;text-decoration:underline;text-underline-offset:3px;display:inline-block;padding:8px 0}
.br-k,.br-w{font-size:13.5px;line-height:1.45}
.br-next h2{margin:2px 0 0;font-size:18px;font-weight:650;color:inherit}
.br-t{font-size:48px;font-weight:700;line-height:1.1;letter-spacing:-.02em;display:flex;align-items:baseline;gap:10px}
.br-t small{font-size:14px;font-weight:500;letter-spacing:0}
.br .br-in{font-size:18px;font-weight:600;margin:0 0 6px}
.br .br-then{margin-top:12px;padding-top:12px;border-top:1px solid color-mix(in srgb,currentColor 25%,transparent);font-size:14px;line-height:1.45}
.br-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-20);padding:16px 18px;margin-bottom:14px}
.br-card h2{display:flex;justify-content:space-between;align-items:center;margin:0 0 8px;font-size:16px;font-weight:650;color:var(--ink)}
.br-card h2 a{font-size:14px;font-weight:500;text-decoration:none;padding:10px 0 10px 16px;margin:-10px 0}
.br-dayb+.br-dayb{margin-top:16px}
.br-dayb h3{margin:0 0 8px;font-size:13.5px;font-weight:600;color:var(--ink-soft);display:flex;flex-wrap:wrap;gap:2px 10px}
.br-dayb h3 span{font-weight:400}
.br-line{list-style:none;margin:0;padding:0}
.br-line li{--k:var(--clay);position:relative;display:grid;grid-template-columns:52px 12px 1fr;gap:12px;padding-bottom:14px;font-size:15px;line-height:20px;color:var(--ink)}
.br-line li:last-child{padding-bottom:0}
.br-line li:not(:last-child)::after{content:"";position:absolute;left:69px;top:17px;bottom:-3px;width:2px;background:var(--line)}
.br-line time{font-weight:600;font-size:14px;text-align:right}
.br-line i{width:12px;height:12px;border-radius:99px;background:var(--k);margin-top:4px}
.br-line .sleep{--k:#8A7CC0}.br-line .gym{--k:var(--sage)}.br-line .event{--k:var(--honey)}
.br-line small{display:block;font-size:13px;line-height:18px;color:var(--ink-soft)}
.br-line .past{color:var(--ink-soft)}.br-line .past i{background:var(--card);box-shadow:inset 0 0 0 2px var(--line-2)}
.br-push{padding-top:6px;font-size:14px;line-height:1.45}
.br-push a{display:block;padding:8px 0;font-weight:500;text-decoration:none}
.br-tasks{list-style:none;margin:0;padding:0}
.br-tasks li{display:flex;align-items:center;gap:8px;min-height:44px;font-size:15px;line-height:1.35;color:var(--ink)}
.br-tasks li>span{flex:1;min-width:0;overflow-wrap:anywhere}
.br-tasks em{font-style:normal;font-size:13px;color:var(--ink-soft);white-space:nowrap}
.br-tasks em.late{color:var(--rust);font-weight:600}.br-tasks em.today{color:var(--ink);font-weight:600}
.br-tasks button{border:0;background:none;font:inherit;color:var(--clay-deep);cursor:pointer;min-width:44px;height:44px;padding:0}
.br-tasks .tick{margin-left:-11px;display:grid;place-items:center}
.br-tasks .tick i{width:22px;height:22px;box-sizing:border-box;border-radius:99px;border:2px solid var(--ink-faint);font-style:normal;font-size:13px;font-weight:700;line-height:18px;text-align:center}
.br-tasks .done>span{color:var(--ink-soft);text-decoration:line-through}
.br-tasks .done .tick i{background:var(--btn);border-color:var(--btn);color:var(--btn-ink)}
.br-tasks .undo{font-size:14px;font-weight:600}
.br-err{color:var(--rust);font-size:14px}
.br-more a{display:inline-block;padding:10px 0;font-size:14px;font-weight:550;text-decoration:none}
.br-big{font-size:16px;font-weight:600;line-height:1.4;color:var(--ink)}
.br-big small{margin-left:8px;font-size:13px;font-weight:400;color:var(--ink-soft)}
.br-sub{font-size:14px;line-height:1.5;color:var(--ink-soft)}
.br-none{font-size:14px;line-height:1.5;color:var(--ink-soft)}
.br-wx+.br-wx{margin-top:16px}
.br-chips{display:flex;flex-wrap:wrap;gap:4px 16px;margin:4px 0;font-size:14px;color:var(--ink)}
.br-chips b{font-weight:550;color:var(--ink-soft)}
.br-chips em{font-style:normal;color:var(--ink-soft);margin-left:4px}
.br-money{display:flex;flex-wrap:wrap;gap:2px 16px;align-items:baseline;padding:4px 18px 0;font-size:13px;color:var(--ink-soft)}
.br-money a{font-weight:600;text-decoration:none;padding:10px 0}
.br-money b{color:var(--ink);font-weight:600}
`
