// ☀️ Today's brief in the app — the same morning brief Ginger sends on Telegram,
// always up to date, built from your own data. No AI, so it costs nothing.
// The partner's login sees trips, weather and shared tasks only (no money).
import Link from 'next/link'
import { getRecords, rm, type Rec } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRole } from '@/lib/role'
import { briefWeather } from '@/lib/layover-weather'
import { canSee, isDone } from '@/lib/tasks'
import { agenda, nudge, timeOf } from '@/lib/calendar'
import { DOHA } from '@/lib/calendar-plan'

export const dynamic = 'force-dynamic'

const HOUR = 3_600_000
const dohaDate = (ms = Date.now()) => new Date(ms + 3 * HOUR).toISOString().slice(0, 10)
const fmtDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const WAITING = ['waiting', 'unpaid', 'overdue', 'pending']

// The weather text is Telegram HTML: keep only <b>/<i>, escape everything else.
const safe = (html: string) =>
  html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/&lt;(\/?)(b|i)&gt;/g, '<$1$2>')

async function pendingYes(): Promise<string[]> {
  if (!supabaseConfigured) return []
  const { data } = await supabase
    .from('agent_actions').select('agent_key, payload, expires_at').eq('status', 'proposed')
    .gt('expires_at', new Date().toISOString()).order('proposed_at', { ascending: false })
  return (data ?? []).map((a: any) => {
    const p = a.payload || {}
    if (p.note) return String(p.note)
    if (p.text) return String(p.text)
    const bits = [p.title || p.merchant, Number(p.amount) > 0 ? rm(Number(p.amount)) : null].filter(Boolean)
    return bits.length ? bits.join(' · ') : a.agent_key
  })
}

export default async function Brief() {
  const crew = (await getRole()) === 'crew'
  const rows = await getRecords()
  const today = dohaDate()
  const month = today.slice(0, 7)
  const [cal, weather, yes] = await Promise.all([agenda(crew ? 'crew' : 'owner', rows, 7).catch(() => null), briefWeather().catch(() => ''), crew ? Promise.resolve([]) : pendingYes()])

  const tasks = rows
    .filter((r: Rec) => r.category === 'task' && !isDone(r) && canSee(crew ? 'crew' : 'owner')(r))
    .filter(r => (crew ? r.meta?.for !== 'owner' : r.meta?.for !== 'partner'))
    .sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')))
  const owed = rows.filter(r => r.category === 'cash_in' && WAITING.includes((r.status || '').toLowerCase()))
  const sum = (rs: Rec[]) => rs.reduce((s, r) => s + Number(r.amount || 0), 0)
  const when = (r: Rec) => r.due_date || r.created_at.slice(0, 10)
  const inMonth = sum(rows.filter(r => r.category === 'cash_in' && !WAITING.includes((r.status || '').toLowerCase()) && when(r).startsWith(month)))
  const outMonth = sum(rows.filter(r => r.category === 'cash_out' && when(r).startsWith(month)))

  // Split only at the section headers (🌤️ Layover weather, 🏠 Together in Doha next).
  const sections = weather.split(/\n\n(?=(?:🌤️|🏠) <b>)/).map(s => s.trim()).filter(Boolean)

  return (
    <div className="br">
      <style>{CSS}</style>
      <p className="br-date">{fmtDay(today)}</p>
      <h1 className="ph">Today&apos;s brief</h1>
      <p className="cap">The same brief Ginger sends on Telegram, always up to date here.</p>

      {cal ? (
        <section className="br-card">
          <h2>Your day <Link href="/calendar">Open calendar</Link></h2>
          {cal.days.slice(0, 4).filter((d, i) => i === 0 || d.items.length).map((d, i) => (
            <div key={d.date}>
              {i > 0 ? <h3 className="br-day">{fmtDay(d.date)}</h3> : null}
              {d.items.length ? <ul>{d.items.map(x => <li key={x.id}>{x.title} <em className={x.kind === 'task' && x.date < cal.today ? 'late' : ''}>{timeOf(x, cal.today)}{x.start !== undefined && x.tz !== DOHA ? ' local' : ''}</em></li>)}</ul> : <p className="br-none">Nothing planned today.</p>}
            </div>
          ))}
          {nudge(cal) ? <p className="br-push"><Link href="/calendar">{nudge(cal)}</Link></p> : null}
        </section>
      ) : null}

      {!crew ? (
        <section className="br-card">
          <h2>Money <Link href="/cash-in">Open</Link></h2>
          <div className="br-nums">
            <div><span>Owed to you</span><b>{rm(sum(owed))}</b></div>
            <div><span>In this month</span><b>{rm(inMonth)}</b></div>
            <div><span>Out this month</span><b>{rm(outMonth)}</b></div>
          </div>
          {owed.length ? (
            <ul>{owed.slice(0, 6).map(r => <li key={r.id}>{r.meta?.customer || r.title} <em>{rm(Number(r.amount))}</em></li>)}</ul>
          ) : <p className="br-none">Nobody owes you anything.</p>}
        </section>
      ) : null}

      {!crew ? (
        <section className="br-card">
          <h2>Needs your yes <Link href="/approvals">Open</Link></h2>
          {yes.length ? <ul>{yes.slice(0, 6).map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="br-none">Nothing waiting for you.</p>}
        </section>
      ) : null}

      <section className="br-card">
        <h2>Tasks <Link href="/tasks">Open</Link></h2>
        {tasks.length ? (
          <ul>
            {tasks.slice(0, 8).map(t => {
              const late = t.due_date && t.due_date < today
              const now = t.due_date === today
              return (
                <li key={t.id}>
                  {t.title}
                  {t.due_date ? <em className={late ? 'late' : now ? 'today' : ''}>{late ? 'Overdue · ' : now ? 'Today · ' : ''}{fmtDay(t.due_date)}</em> : null}
                </li>
              )
            })}
          </ul>
        ) : <p className="br-none">No open tasks. 🎉</p>}
      </section>

      {sections.map((s, i) => {
        const [head, ...body] = s.split('\n')
        return (
          <section className="br-card" key={i}>
            <h2 className="br-h" dangerouslySetInnerHTML={{ __html: safe(head) }} />
            <pre className="br-pre" dangerouslySetInnerHTML={{ __html: safe(body.join('\n').replace(/^ {3}/gm, '')) }} />
          </section>
        )
      })}
      {!sections.length ? (
        <section className="br-card"><h2>Trips</h2><p className="br-none">No layovers in the next 7 days.</p></section>
      ) : null}
    </div>
  )
}

const CSS = `
.br{max-width:720px}
.br-date{margin:0 0 2px;font-size:12px;font-weight:600;color:var(--clay);letter-spacing:.04em;text-transform:uppercase}
.br-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px;margin-bottom:14px}
.br-card h2{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 10px;font-size:14px;font-weight:600;color:var(--ink)}
.br-card h2 a{font-size:12px;font-weight:500;color:var(--clay);text-decoration:none}
.br-card ul{list-style:none;margin:0;padding:0}
.br-card li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line);font-size:14px;color:var(--ink)}
.br-card li:first-child{border-top:0;padding-top:2px}
.br-card li em{font-style:normal;color:var(--ink-faint);white-space:nowrap;font-variant-numeric:tabular-nums}
.br-card li em.late{color:var(--rust)}
.br-card li em.today{color:var(--honey)}
.br-nums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.br-nums div{background:var(--paper);border-radius:12px;padding:10px 12px}
.br-nums span{display:block;font-size:11px;color:var(--ink-faint);margin-bottom:3px}
.br-nums b{font-size:15px;font-weight:650;font-variant-numeric:tabular-nums}
.br-card h2.br-h{display:block}
.br-day{margin:14px 0 4px;font-size:13px;font-weight:600;color:var(--ink-soft)}
.br-push{margin:12px 0 0;font-size:14px}
.br-push a{color:var(--clay-deep);font-weight:600}
.br-none{margin:0;font-size:14px;color:var(--ink-faint)}
.br-pre{margin:0;white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.6;color:var(--ink-soft)}
.br-pre b{color:var(--ink)}
@media (max-width:560px){.br-nums{grid-template-columns:1fr 1fr 1fr}.br-nums b{font-size:13px}}
`
