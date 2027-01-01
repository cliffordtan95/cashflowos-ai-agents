'use client'
// 🏋️ The Trainer page: today's gym, sleep and coffee times, the workout with a
// set logger, protein and food, and the next six days. The first visit shows a
// short setup form. All writes go to /api/trainer, then the page reloads its data.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Figure from './Figure'
import { move, MOVES } from './moves'
import type { AlarmInfo } from '@/lib/alarm'
import type { Coach, OutNote } from '@/lib/trainer-coach'
import type { Cup, FlightCups, DayPlan, Eat, Effort, LandCheck, Out, Place, Rate, RestCheck, Wk, Profile, Review as Results, Row, Tune, Weigh } from '@/lib/trainer-plan'
import { drinkWords } from '@/lib/trainer-plan'
import { USUAL_NIGHT } from '@/lib/duty'

import { Dial, hm, Ring } from './Charts'
import Trends from './Charts'
import type { Point, Ready, WeekReview } from '@/lib/trainer-score'
import type { Report } from '@/lib/trainer-report'

type Food = { p: number; kcal: number; c: number; f: number }
export type Result = { id: string; name: string; place: Place; strength: boolean; rows: Row[]; feel: Effort | null; mins: number | null; hurt: string[]; wk: Wk | null; felt: Effort | 'ok' | null; tz: string; time: [number, number] | null; est: number | null }
export type Board = {
  ready: Ready; points: Point[]; weekly: WeekReview | null
  alarm: AlarmInfo
  zones: Record<string, string[]> // the time zone they are in, for each hour on a day with a flight
  outs: (Out & { tz: string; clash: string | null })[]; notes: OutNote[]; coach: Coach
  ask: { at: number; night: boolean; how: Rate['how'] | null; why: Rate['why'] | null } | null
  askRest: { at: number; flight: string; win: [number, number] | null; how: Rate['how'] | null; why: Rate['why'] | null } | null
  askNap: { at: number; end: number; tz: string; real: boolean; how: Rate['how'] | null; why: Rate['why'] | null } | null
  askDuty: { at: number; flight: string; how: 'light' | 'ok' | 'heavy' | null } | null; heavy: boolean; woke: number | null
  now: number
  ahead: DayPlan['sleeps']; eats: Eat[]; meals: { date: string; food: Food; eats: Eat[]; aim: { protein: number; kcal: number; hours: number | null } }[] // earlier days
  day: DayPlan
  session: Result
  past: (Result & { date: string })[]
  library: Row[]; instead: Result[]; onTop: Result[]; more: (Result & { extra: number })[]; go: number | null; cups: FlightCups | null
  partner: string | null
  review: Results
  reports: Report[]; nextReport: string
  weight: { list: Weigh[]; perWeek: number | null; tune: Tune | null; base: number; goal: Profile['goal']; now: number } | null
  easier: boolean
  done: boolean; tired: boolean; food: Food; photosLeft: number
  targets: { protein: number; kcal: number } | null // a normal day of 24 hours
  aim: { protein: number; kcal: number; hours: number | null } | null // today. hours: only on a travel day
  week: (Pick<DayPlan, 'date' | 'headline' | 'fresh' | 'why' | 'pre' | 'event' | 'gym' | 'together' | 'tz' | 'sleeps' | 'standby'> & { session: string })[]
  recent: { date: string; name: string; feel: Effort | null }[]
  rosterEnd: string | null; hasRoster: boolean
  landing: LandCheck | null
  asleep: number | null
  rest: RestCheck | null
}
type Reply = { ok: boolean; message?: string; [k: string]: any }

const HOUR = 3_600_000
const at = (ms: number, tz: string) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
const DOHA = 'Asia/Qatar'
// The same time on the other clock, or '' when both clocks show the same. b = the end of a stretch.
const stretch = (tz: string, a: number, b?: number) => at(a, tz) + (b === undefined ? '' : `–${at(b, tz)}`)
const other = (tz: string, a: number, b?: number) => (stretch(tz, a, b) === stretch(DOHA, a, b) ? '' : stretch(tz, a, b))
const inDoha = (tz: string, a: number, b?: number) => (other(tz, a, b) ? `${stretch(DOHA, a, b)} Doha` : '')
const day = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const PLACE: Record<Place, string> = { gym: 'Gym', dumbbells: 'Dumbbells', body: 'Body weight' }

export default function TrainerBoard({ profile, board, name, crew }: { profile: Profile | null; board: Board | null; name: string | null; crew: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState(false)
  const [tab, setTab] = useState<'today' | 'data'>('today')
  useEffect(() => { if (location.hash === '#data') setTab('data') }, [])

  // Fresh times when the app is opened again, and every 5 minutes while it is open.
  useEffect(() => {
    const fresh = () => document.visibilityState === 'visible' && router.refresh()
    document.addEventListener('visibilitychange', fresh)
    const t = setInterval(fresh, 5 * 60_000)
    return () => { document.removeEventListener('visibilitychange', fresh); clearInterval(t) }
  }, [router])

  async function send(body: Record<string, unknown>): Promise<Reply> {
    setBusy(true); setError('')
    let r: Reply
    try {
      r = await fetch('/api/trainer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json())
    } catch { r = { ok: false, message: 'No connection. Please try again.' } }
    if (!r.ok) setError(r.message ?? 'Could not save.')
    else if (body.op !== 'photo') router.refresh()
    setBusy(false)
    return r
  }

  if (!profile || !board || edit)
    return <Setup profile={profile} name={name} crew={crew} busy={busy} error={error} onCancel={profile ? () => { setEdit(false); setError('') } : null}
      onSave={async p => { if ((await send({ op: 'setup', profile: p })).ok) setEdit(false) }}
      onForget={profile ? async () => { if ((await send({ op: 'forget' })).ok) setEdit(false) } : null} />

  const d = board.day
  // On top from the last day of the month and for a week after, then further down.
  const fresh = board.reports[0]?.month === d.date.slice(0, 7) || (Number(d.date.slice(8)) <= 7 && board.reports[0]?.month === monthBefore(d.date))
  const news = fresh || !!board.weekly?.fresh
  const last = board.done && board.session.id !== 'R' ? board.session : board.past[0]
  const asks = [board.ask, board.askRest, board.askNap].filter(x => x && !x.how).length + (board.askDuty && !board.askDuty.how ? 1 : 0) + (last && !last.felt ? 1 : 0)
  const show = () => { setTab('data'); scrollTo(0, 0) }
  const base = { date: d.date, place: board.session.place, session: board.session.id }
  return (
    <div className={crew ? 'tr tr-blue' : 'tr'}>
      <header className="tr-head">
        <div>
          {crew && <p className="tr-who">{HER_TRAINER}</p>}
          <h1 className="ph">{d.headline}</h1>
          <p className="tr-sub">
            {day(d.date)}
            {d.event && <> · {d.event.label} {d.event.about ? 'about ' : ''}<b>{at(d.event.at, d.tz)}</b>{inDoha(d.tz, d.event.at) && ` (${inDoha(d.tz, d.event.at)})`}</>}
            {d.standby && <> · {d.standby}</>}
            <> · {d.home ? 'Doha' : d.city} time</>
          </p>
        </div>
        <button className="tr-link" onClick={() => setEdit(true)}>My details</button>
      </header>
      {!board.hasRoster && <div className="banner info">No roster found for you yet, so this is a plan for days at home. Send your roster to Ginger on Telegram and it will plan around your flights.</div>}
      {error && <div className="banner" role="alert">{error}</div>}
      <div className="dt-tabs seg" role="tablist" aria-label="Trainer">
        {([['today', 'Today'], ['data', 'My data']] as const).map(([v, t]) => <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}>{t}{v === 'data' && news && <i aria-label="New" />}</button>)}
      </div>
      {tab === 'today' ? <>
        <ReadyCard board={board} busy={busy} send={b => send({ ...base, ...b })} open={show} />
        {board.landing?.ask && <Landing check={board.landing} busy={busy} send={b => send({ ...base, ...b })} />}
        <Today board={board} busy={busy} send={b => send({ ...base, ...b })} />
        {board.targets && <FoodCard crew={crew} board={board} busy={busy} send={b => send({ ...base, ...b })} />}
        <Workout board={board} crew={crew} busy={busy} send={b => send({ ...base, ...b })} />
        <Fold id="out" title="Going out" info={board.outs.length ? `${board.outs.length} planned` : 'Plan around it'} force={board.outs.some(o => o.clash)}><GoingOut board={board} busy={busy} send={b => send({ ...base, ...b })} /></Fold>
        <Fold id="how" title="How was it?" info={asks ? `${asks} to rate` : 'Sleep, work and workout'}><CoachCard board={board} crew={crew} busy={busy} send={b => send({ ...base, ...b })} /></Fold>
        {board.rest && <Fold id="rest" title={board.rest.dir === 'back' && board.rest.wakeEst !== null ? 'Crew rest and wake-up call' : 'Crew rest'} info={board.rest.flight}><RestCard r={board.rest} busy={busy} /></Fold>}
        {board.landing && !board.landing.ask && (board.landing.doha || board.landing.why.length > 0) && <Fold id="land" title="Your layover sleep" info="What Ginger learned"><Landing check={board.landing} busy={busy} send={b => send({ ...base, ...b })} /></Fold>}
        <Fold id="week" title="Next days" info={board.week[0] ? `Tomorrow: ${board.week[0].gym ? board.week[0].session : 'rest'}` : ''}><Week board={board} busy={busy} send={send} /></Fold>
      </> : <>
        {board.weekly ? <WeekCard w={board.weekly} /> : <section className="tr-card"><h2>Weekly review</h2><p className="tr-note">Log two days of sleep, food or training, and your first review shows here.</p></section>}
        {fresh && <ReportCard list={board.reports} crew={crew} />}
        <Trends points={board.points} protein={board.targets?.protein ?? null}><Pulse board={board} busy={busy} send={b => send({ ...base, ...b })} /></Trends>
        {board.weight && <WeightCard key={board.weight.list.map(x => x.date + x.kg).join()} board={board} busy={busy} send={b => send({ ...base, ...b })} />}
        <ResultsCard board={board} days={profile.days} />
        {!fresh && board.reports.length > 0 && <ReportCard list={board.reports} crew={crew} folded />}
        <p className="tr-fine">Only your login shows this page. It uses what you log and your roster, not a medical device.</p>
      </>}
    </div>
  )
}

// ------------------------------------------------------- readiness
const READY_SLEPT: [string, string][] = [['good', 'Well'], ['ok', 'Okay'], ['bad', 'Badly']]
function ReadyCard({ board, busy, send, open }: { board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply>; open: () => void }) {
  const r = board.ready, p = board.points[board.points.length - 1], slept = r.slept ?? (p.night ?? 0) + p.nap, a = board.ask
  if (board.asleep) return null
  return (
    <section className="tr-card dt-hero">
      <div className="dt-top">
        <Ring score={r.score} level={r.level} />
        <div className="dt-say"><h2>{r.title}</h2><p>{r.text}</p></div>
      </div>
      {a && !a.how && <div className="dt-ask"><p>How did you sleep?</p><div className="tr-feel" role="group" aria-label="How did you sleep">{READY_SLEPT.map(([v, t]) => <button type="button" key={v} disabled={busy} onClick={() => send({ op: 'rate', at: a.at, how: v, why: null, night: a.night })}>{t}</button>)}</div></div>}
      {r.ease && <button type="button" className="btn dt-ease" disabled={busy} onClick={() => send({ op: 'tired', on: true })}>Make it easier</button>}
      <div className="dt-dials">
        <Dial name="Sleep" value={slept ? hm(slept).replace(/ (\d\d)m$/, ':$1').replace('h', '') : '–'} of={slept ? 'of 7:30 h' : 'not logged'} share={slept / 7.5} color="var(--c-sleep)" onClick={open} />
        <Dial name="Effort" value={String(p.train + p.work)} of="of 100" share={(p.train + p.work) / 100} color="var(--c-train)" onClick={open} />
        {board.aim && <Dial name="Protein" value={String(Math.round(board.food.p))} of={`of ${board.aim.protein} g`} share={board.food.p / board.aim.protein} color="var(--c-food)" onClick={open} />}
      </div>
      {r.why.length > 0 && <details className="dt-why"><summary>Why this score</summary>
        <ul>{r.why.map(w => <li key={w.text}><i aria-label={w.good ? 'Helps' : 'Lowers it'}>{w.good ? '↑' : '↓'}</i>{w.text}</li>)}</ul>
        <p>A guide from what you log, not a medical check. How you feel comes first.</p>
      </details>}
    </section>
  )
}

// One line that opens a card. It stays as they left it on this phone.
function Fold({ id, title, info, force, children }: { id: string; title: string; info: string; force?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { try { if (localStorage.getItem(`tr-fold-${id}`) === '1') setOpen(true) } catch {} }, [id])
  const on = open || !!force
  return (
    <section className={`dt-fold${on ? ' on' : ''}`}>
      <button type="button" aria-expanded={on} onClick={() => { setOpen(!on); try { localStorage.setItem(`tr-fold-${id}`, on ? '0' : '1') } catch {} }}><b>{title}</b><span>{info}</span><i aria-hidden="true" /></button>
      {on && children}
    </section>
  )
}

// ---------------------------------------------------- weekly review
function WeekCard({ w }: { w: WeekReview }) {
  return (
    <section className="tr-card dt-week">
      <div className="tr-title"><h2>{w.soFar ? 'This week so far' : 'Weekly review'}</h2><span>{day(w.from).replace(/^\w+,? /, '')} – {day(w.to).replace(/^\w+,? /, '')}</span></div>
      <dl>{w.facts.map(f => <div key={f.name}><dt>{f.name}</dt><dd>{f.value}</dd></div>)}</dl>
      <h3>What worked</h3>
      <ul>{w.worked.map(x => <li key={x}>{x}</li>)}</ul>
      <div className="dt-change"><h3>Change one thing</h3><b>{w.change.title}</b><p>{w.change.text}</p></div>
    </section>
  )
}

// ------------------------------------------------------ resting pulse
// No watch needed: a 30-second timer, and they type how many beats they counted.
function Pulse({ board, busy, send }: { board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const [end, setEnd] = useState(0)
  const [left, setLeft] = useState(0)
  const [beats, setBeats] = useState('')
  const box = useRef<HTMLInputElement>(null)
  const { today, usual, count } = board.ready.pulse, late = !!board.woke && today === null && board.now - board.woke > 3 * HOUR
  useEffect(() => {
    if (!end) return
    const t = setInterval(() => { const s = Math.ceil((end - Date.now()) / 1000); setLeft(Math.max(0, s)); if (s <= 0) { setEnd(0); navigator.vibrate?.(200); box.current?.focus() } }, 200)
    return () => clearInterval(t)
  }, [end])
  return (
    <section className="tr-card">
      <h2>Count my pulse</h2>
      <p className="tr-note">Once after each long sleep, in any time zone. Naps don’t count, and if you miss one, skip it.</p>
      {late && <p className="tr-note">You woke up at <b>{at(board.woke!, board.day.tz)}</b>, more than 3 hours ago. Wait for your next long sleep, because walking, coffee and food raise your pulse. Did you count it when you woke up? Enter it here.</p>}
      {today === null && !late && <p className="tr-note">Stay lying down. Put two fingers on your wrist, tap Start and count the beats for 30 seconds.</p>}
      {today === null && <form className="tr-inputs dt-pulse" onSubmit={async e => { e.preventDefault(); if ((await send({ op: 'pulse', beats, ...(late ? { woke: true } : {}) })).ok) setBeats('') }}>
        {!late && <button type="button" className="btn ghost" aria-live="polite" onClick={() => { setLeft(30); setEnd(end ? 0 : Date.now() + 30_000) }}>{end ? `${left} s` : 'Start 30 s'}</button>}
        <label>Beats in 30 seconds<input ref={box} inputMode="numeric" value={beats} onChange={e => setBeats(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
        <button className="btn" disabled={busy || !beats}>Save</button>
      </form>}
      {today !== null && <p className="tr-note">After your last sleep: <b>{today} beats a minute</b>. {today > 100 ? 'If it stays over 100 while you rest, talk to a doctor. ' : ''}<button type="button" className="tr-link" disabled={busy} onClick={() => send({ op: 'pulse', undo: true })}>Remove</button></p>}
      {usual === null && <p className="tr-fine">{count} of 5 counted. From the fifth one, your pulse is compared with your usual one in your readiness score.</p>}
    </section>
  )
}

// -------------------------------------------- after a long flight
const FEELS: [string, string][] = [['drained', 'Drained'], ['okay', 'Okay'], ['fresh', 'Fresh']]
const SLEPT: [string, string][] = [['good', 'Well'], ['ok', 'Okay'], ['bad', 'Badly']]
function Landing({ check: c, busy, send }: { check: LandCheck; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const tap = (k: 'feel' | 'slept', v: string) => send({ op: 'land', at: c.at, short: c.short, doha: c.doha, [k]: v })
  const opts = c.ask === 'feel' ? FEELS : SLEPT, value = c.ask === 'feel' ? c.feel : c.slept
  if (!c.ask && !c.doha && !c.why.length) return null
  return (
    <section className="tr-card tr-land">
      {c.ask && <>
        <h2>{c.ask === 'feel' ? `Landed${c.city ? ` in ${c.city}` : ''}. How do you feel?` : 'How did you sleep last night?'}</h2>
        <div className="tr-feel" role="group" aria-label={c.ask === 'feel' ? 'How you feel' : 'How you slept'}>
          {opts.map(([v, t]) => <button type="button" key={v} disabled={busy} aria-pressed={value === v} onClick={() => tap(c.ask!, v)}>{t}</button>)}
        </div>
        <p className="tr-note">{c.ask === 'feel'
          ? c.feel === 'drained' ? 'Sleep now. Your nap starts from when you tapped, and ends in time for a normal night.'
            : c.feel === 'fresh' ? 'No nap. Stay up and sleep at night.'
            : c.feel === 'okay' ? 'The planned nap stays as it is.'
            : 'Drained: sleep now, longer. Okay: the planned nap. Fresh: no nap. Your answers teach Ginger what works for you.'
          : 'Ginger uses this to learn which sleep times work for you on layovers.'}</p>
      </>}
      {c.doha && <p className="tr-note"><b>Short layover:</b> your night sleep stays near your Doha body clock, so the trip home is easier on your body.</p>}
      {c.why.map(w => <p key={w} className="tr-note">{w}</p>)}
    </section>
  )
}

// -------------------------------------------- crew rest on board
// The sums and the choice live on the Crew rest page; here only what the naps are planned from,
// and the wake-up call for the flight home, which ends the sleep at the layover.
function RestCard({ r, busy }: { r: RestCheck; busy: boolean }) {
  const doha = (ms: number) => at(ms, 'Asia/Qatar')
  const there = (a: number, b: number) => (other(r.tz, a, b) ? `, ${other(r.tz, a, b)} ${r.city} time` : '')
  const router = useRouter()
  const twice = (ms: number) => at(ms, r.tz) + (inDoha(r.tz, ms) && ` (${inDoha(r.tz, ms)})`)
  const [wakeMsg, setWakeMsg] = useState('')
  const [wake, setWake] = useState(r.wake ? at(r.wake, r.tz) : '')
  return (
    <section className="tr-card tr-land">
      <h2>Crew rest on {r.flight}</h2>
      <p className="tr-note" style={{ marginTop: 4 }}>
        {r.set === 'none' ? 'No rest on this flight. Your naps stay as planned.'
          : r.actual ? <><b>Your rest: {doha(r.actual[0])}–{doha(r.actual[1])} Doha time{there(...r.actual)}.</b> Your nap after landing is planned from it.</>
          : r.set ? <><b>Rest {r.set}, about {doha(r.win[r.set][0])}–{doha(r.win[r.set][1])} Doha time{there(...r.win[r.set])}.</b> Your naps are planned around it.</>
          : 'Say which rest you are, and your naps are planned around it.'}
      </p>
      <Link className="tr-link tr-go" href="/rest">Open Crew rest</Link>
      {r.dir === 'back' && r.wakeEst !== null && (
        <>
          <form className="tr-eat tr-rest-at" onSubmit={async e => {
            e.preventDefault()
            const res = await fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'wake', id: r.id, time: wake }) }).then(x => x.json()).catch(() => ({ ok: false, message: 'Something went wrong.' }))
            setWakeMsg(res.message ?? ''); if (res.ok) router.refresh()
          }}>
            <label>Wake-up call, {r.city} time<input type="time" value={wake} onChange={e => setWake(e.target.value)} /></label>
            <button className="btn" disabled={busy || !wake || (!!r.wake && wake === at(r.wake, r.tz))}>Save</button>
          </form>
          <p className="tr-note">{wakeMsg ? `${wakeMsg} ` : ''}{r.wake ? `Your sleep here ends at your wake-up call, ${twice(r.wake)}; pick-up ${twice(r.wake + HOUR)}.` : `Estimate: wake-up call ${twice(r.wakeEst)}, 3h before take-off, pick-up ${twice(r.wakeEst + HOUR)}. Put in your real wake-up call when you get it.`}</p>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------- going out
const quarter = (ms: number) => Math.ceil(ms / 900_000) * 900_000
function GoingOut({ board, busy, send }: { board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const d = board.day
  const days = [{ date: d.date, tz: d.tz }, ...board.week.map(x => ({ date: x.date, tz: x.tz }))]
  const [open, setOpen] = useState(false)
  const [on, setOn] = useState(d.date)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [what, setWhat] = useState('')
  const [said, setSaid] = useState<boolean | null>(null), drinks = said ?? drinkWords(what) // ticks itself from the words
  // The outing being changed. It can be a day further ahead than this page shows.
  const [was, setWas] = useState<{ start: number; day: string; tz: string } | null>(null)
  const far = was && !days.some(x => x.date === was.day) ? was.day : null
  const zones = board.zones[on]
  const tz = zones ? zones[zones.length > 1 ? Number(from.slice(0, 2)) || 0 : 0] : was?.tz ?? d.tz
  const edit = (o: Board['outs'][number]) => { const on = dateIn(o.start, o.tz); setWas({ start: o.start, day: on, tz: o.tz }); setOn(on); setFrom(at(o.start, o.tz)); setTo(at(o.end, o.tz)); setWhat(o.what); setSaid(o.drinks ?? null); setOpen(true) }
  const start = () => { setWas(null); const n = quarter(Date.now()); setOn(d.date); setFrom(at(n, d.tz)); setTo(at(n + 3 * HOUR, d.tz)); setWhat(''); setSaid(null); setOpen(true) }
  const cal = d.outs.filter(x => x.cal && x.end > board.now)
  return (
    <section className="tr-card tr-out">
      <div className="tr-title"><h2>{open && was ? 'Change this plan' : 'Going out?'}</h2>{open && <button type="button" className="tr-link" onClick={() => setOpen(false)}>Cancel</button>}</div>
      {board.outs.map(o => {
        const z = o.tz
        return <div key={o.start}><p className="tr-outing"><span><b>{o.what || 'Going out'}</b>{day(dateIn(o.start, z))}, {at(o.start, z)}–{at(o.end, z)}</span><span className="tr-outacts"><button type="button" className="tr-link" disabled={busy} aria-label={`Edit ${o.what || 'going out'}`} onClick={() => edit(o)}>Edit</button><button type="button" className="tr-link" disabled={busy} aria-label={`Remove ${o.what || 'going out'}`} onClick={() => { if (was?.start === o.start) { setOpen(false); setWas(null) } send({ op: 'out', act: 'remove', start: o.start }) }}>Remove</button></span></p>{o.clash && <p className="tr-clash" role="alert">⚠️ {o.clash}</p>}</div>
      })}
      {cal.length > 0 && <p className="tr-note">From your calendar today: {cal.map(o => `${o.what} ${at(o.start, d.tz)}–${at(o.end, d.tz)}`).join(', ')}.</p>}
      {board.notes.length > 0 && <ul className="tr-moves">{board.notes.map(n => <li key={n.date}><b>{n.date === d.date ? 'Today' : day(n.date)}</b>{n.lines.map(l => <span key={l}>{l}</span>)}</li>)}</ul>}
      {open ? (
        <form className="tr-eat tr-rest-at" onSubmit={async e => { e.preventDefault(); if ((await send({ op: 'out', day: on, from, to, tz, what, drinks, ...(was ? { was: was.start } : {}) })).ok) setOpen(false) }}>
          <label className="full">Day<select value={on} onChange={e => setOn(e.target.value)}>{far && <option value={far}>{day(far)}</option>}{days.map((x, i) => <option key={x.date} value={x.date}>{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : day(x.date)}</option>)}</select></label>
          <label>I leave at<input type="time" value={from} onChange={e => setFrom(e.target.value)} required /></label>
          <label>I&apos;m back at<input type="time" value={to} onChange={e => setTo(e.target.value)} required /></label>
          <label className="full">What for? (optional)<input value={what} maxLength={40} placeholder="Dinner, city tour…" onChange={e => setWhat(e.target.value)} /></label>
          <label className="full tr-drinks"><input type="checkbox" checked={drinks} onChange={e => setSaid(e.target.checked)} /> I’ll be drinking alcohol (no gym for 12 hours after)</label>
          {tz !== 'Asia/Qatar' && <p className="tr-note full">Use {tz.split('/').pop()!.replace(/_/g, ' ')} time.</p>}
          <button className="btn" disabled={busy || !from || !to}>{busy ? 'Planning…' : was ? 'Save' : 'Plan around it'}</button>
        </form>
      ) : <>
        {!board.outs.length && !cal.length && <p className="tr-note">Tell Ginger when, and your gym and sleep move around it. Flights and pick-ups never move.</p>}
        <div className="tr-actions"><button className="btn" disabled={busy} onClick={start}>{board.outs.length ? 'Add another' : 'I’m going out'}</button></div>
      </>}
    </section>
  )
}

// ⏰ A web page cannot ring an iPhone by itself, so this hands the time to a shortcut that sets a real
// alarm in the Clock app. The time is the phone's own clock, so it rings at the right moment.
const alarmLink = (ms: number, three: boolean) => `shortcuts://run-shortcut?name=${encodeURIComponent('Ginger alarm')}&input=text&text=${encodeURIComponent((three ? [0, 2, 4] : [0]).map(m => new Date(ms + m * 60_000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })).join('\n'))}`
function Alarm({ list, info }: { list: DayPlan['sleeps']; info: AlarmInfo }) {
  const router = useRouter()
  const [note, setNote] = useState('')
  // Only a wake-up that can be set now: one for next month is no news today.
  const w = info.next && info.next.at < Date.now() + 23 * HOUR ? info.next : null, tz = w?.tz ?? list[0]?.tz
  const ends = [...new Set(list.map(b => b.end))].filter(e => !w || Math.abs(e - w.at) > 20 * 60_000).sort((x, y) => x - y).slice(0, w ? 1 : 2)
  const link = info.token ? `/api/feed/${info.token}/alarm` : null
  const copy = async () => { try { await navigator.clipboard.writeText(location.origin + link); setNote('Copied. Keep this link private.') } catch { setNote('Could not copy. Please try again.') } }
  const copySleep = async (act: 'on' | 'off') => { try { await navigator.clipboard.writeText(`${location.origin}/api/feed/${info.token}/sleep/${act}`); setNote(`Copied the “${act === 'on' ? 'asleep' : 'awake'}” link. Keep it private.`) } catch { setNote('Could not copy. Please try again.') } }
  const post = async (body: object, bad: string) => {
    const r = await fetch('/api/calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => null)
    if (r?.ok) { setNote(''); router.refresh() } else setNote(bad)
  }
  const make = () => post({ op: 'feed' }, 'Could not make the link. Please try again.')
  const { three } = info, setThree = (on: boolean) => post({ op: 'three', on }, 'Could not save. Please try again.')
  const times = (ms: number, z: string) => (three ? `${at(ms, z)}, ${at(ms + 120_000, z)}, ${at(ms + 240_000, z)}` : at(ms, z))
  return (
    <div className="tr-alarm">
      {w && <p className="tr-wake"><b>Wake up {day(dateIn(w.at, w.tz))} {at(w.at, w.tz)}</b> for {w.why}{w.sent && ' · sent to your iPhone'}</p>}
      <p>
        {w && <button type="button" className="tr-link" onClick={() => { location.href = alarmLink(w.at, three) }}>⏰ Set alarm{three && 's'} {times(w.at, w.tz)}</button>}
        {tz && ends.map(e => <button type="button" className="tr-link" key={e} onClick={() => { location.href = alarmLink(e, three) }}>⏰ Set alarm{three && 's'} {times(e, tz)}</button>)}
      </p>
      {!w && !ends.length && <p>No wake-up to set in the next 23 hours. “Set alarm” shows here when there is one.</p>}
      <details>
        <summary>{three ? '3 alarms, 2 minutes apart: on' : 'Ring 3 times, 2 minutes apart'}</summary>
        {three ? <>
          <p>Every wake-up sets 3 alarms: at the wake-up time, then 2 and 4 minutes later.</p>
          <p><button type="button" className="tr-link" onClick={() => setThree(false)}>Go back to 1 alarm</button> {note && <span role="status">{note}</span>}</p>
        </> : <>
          <p>Do steps 1 to 3 first. Without them your iPhone may set the alarms wrongly.</p>
          <ol>
            <li>In the <b>Shortcuts</b> app, hold <b>Ginger alarm</b> and tap <b>Edit</b>.</li>
            <li>In <b>Add Alarm</b>, tap the word <b>Dates</b>, clear it, then choose <b>Select Variable</b> and tap <b>Repeat Item</b>.</li>
            <li>Tap <b>Done</b>.</li>
            <li>Come back here and tap <b>Turn on 3 alarms</b>. Then try “Set alarms” once, and check that the Clock app shows all 3.</li>
          </ol>
          <p><button type="button" className="tr-link" onClick={() => setThree(true)}>Turn on 3 alarms</button> {note && <span role="status">{note}</span>}</p>
        </>}
      </details>
      <details>
        <summary>Set up alarms on this iPhone</summary>
        <h3>1. The alarm shortcut</h3>
        <ol>
          <li>Open the <b>Shortcuts</b> app, tap <b>Library</b>, then <b>+</b>.</li>
          <li>Add <b>Get Dates from Input</b>. Set its input to <b>Shortcut Input</b>.</li>
          <li>Add <b>Repeat with Each</b>. Set its items to <b>Dates</b>.</li>
          <li>Add <b>Add Alarm</b> and set its time to <b>Repeat Item</b>. Then drag <b>End Repeat</b> down below it.</li>
          <li>Name it exactly <b>Ginger alarm</b> and tap <b>Done</b>. “Set alarm” above now works. If your iPhone asks, choose <b>Always Allow</b>.</li>
        </ol>
        <h3>2. Make it automatic</h3>
        <p>{link ? <button type="button" className="tr-link" onClick={copy}>Copy my alarm link</button> : <button type="button" className="tr-link" onClick={make}>Make my alarm link</button>} {note && <span role="status">{note}</span>}</p>
        <ol>
          <li>In Shortcuts, tap <b>Automation</b>, then <b>+</b>, then <b>Charger</b>.</li>
          <li>Choose <b>Is Connected</b> and <b>Run Immediately</b>, then <b>Next</b> and <b>Create New Shortcut</b> (or <b>New Blank Automation</b>).</li>
          <li>Add <b>Get Contents of URL</b> and paste your alarm link.</li>
          <li>Add <b>Run Shortcut</b>, choose <b>Ginger alarm</b>, and set its input to <b>Contents of URL</b>.</li>
        </ol>
        <p>Each time you plug in to charge, your iPhone gets the next wake-up for work within 23 hours. It needs your real pick-up in Trips, or at a layover the wake-up call. If a time changes, plug in again for the new alarm and delete the old one. Always check the Clock app before you sleep.</p>
      </details>
      <details>
        <summary>Log my sleep by itself</summary>
        <p>Your iPhone tells Ginger when you turn Sleep Focus on and off. You turn it on when you go to bed, so it works for naps and layovers too.</p>
        <p>{link ? <><button type="button" className="tr-link" onClick={() => copySleep('on')}>Copy “asleep” link</button> <button type="button" className="tr-link" onClick={() => copySleep('off')}>Copy “awake” link</button></> : <button type="button" className="tr-link" onClick={make}>Make my links</button>} {note && <span role="status">{note}</span>}</p>
        <ol>
          <li>In Shortcuts, tap <b>Automation</b>, then <b>+</b>. Scroll down to the <b>Focus</b> modes and choose <b>Sleep</b>. (Not the other “Sleep” with bedtime and waking up.)</li>
          <li>Tick <b>When Turning On</b> only, choose <b>Run Immediately</b>, then <b>Next</b> and <b>Create New Shortcut</b>.</li>
          <li>Add <b>Get Contents of URL</b> and paste the <b>“asleep” link</b>. Tap <b>Done</b>.</li>
          <li>Make a second one the same way with <b>When Turning Off</b> only and the <b>“awake” link</b>.</li>
        </ol>
        <p>No Sleep Focus on your iPhone? Do Not Disturb works too, if you only use it for sleep. Off for less than 45 minutes counts as the same sleep. If a time is wrong, add the right one with “Add a sleep you took”.</p>
      </details>
    </div>
  )
}

// ----------------------------------------------- feedback, both ways
const LENGTH: [string, string][] = [['short', 'Too short'], ['ok', 'Good'], ['long', 'Too long']]
const TIME: [string, string][] = [['early', 'Too early'], ['ok', 'Good'], ['late', 'Too late']]
const WHY: [string, string][] = [['late', 'Couldn’t fall asleep'], ['early', 'Woke too early'], ['broken', 'Kept waking up'], ['short', 'Not long enough']]
const DUTY: [string, string][] = [['light', 'Light'], ['ok', 'Normal'], ['heavy', 'Heavy']]
function CoachCard({ board, crew, busy, send }: { board: Board; crew: boolean; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const c = board.coach
  // The workout to ask about: today's when it is done, else the last one from the two days before.
  const w = board.done && board.session.id !== 'R' ? { ...board.session, date: board.day.date } : board.past[0]
  const say = (b: Record<string, unknown>) => send({ op: 'felt', date: w.date, ...b })
  // One question is open at a time: the first without an answer, or the one they tapped.
  const [tapped, setTapped] = useState<string | null | undefined>(undefined)
  const slept = (key: string, name: string, about: string, x: { at: number; how: Rate['how'] | null; why: Rate['why'] | null } | null, extra: Record<string, unknown>, none?: string) => {
    if (!x) return []
    const rate = async (how: string, why: string | null) => {
      setTapped(how === 'good' || how === 'none' || why ? undefined : key)
      await send({ op: 'rate', at: x.at, how, why, ...extra })
    }
    const said = none && x.how === 'none' ? none : SLEPT.find(([v]) => v === x.how)?.[1], why = WHY.find(([v]) => v === x.why)?.[1]
    return [{ key, name, about, said: said ? [said, why?.toLowerCase()].filter(Boolean).join(', ') : null, body: <>
      <div className={`tr-feel tr-${key}`} role="group" aria-label={name}>{[...SLEPT, ...(none ? [['none', none]] : [])].map(([v, t]) => <button type="button" key={v} disabled={busy} aria-pressed={x.how === v} onClick={() => rate(v, null)}>{t}</button>)}</div>
      {(x.how === 'ok' || x.how === 'bad') && <div className="tr-feel tr-why" role="group" aria-label={`${name}: what was wrong`}>{WHY.map(([v, t]) => <button type="button" key={v} disabled={busy} aria-pressed={x.why === v} onClick={() => rate(x.how!, x.why === v ? null : v)}>{t}</button>)}</div>}
    </> }]
  }
  const pick = (label: string, k: 'felt' | 'size' | 'time', opts: [string, string][], value: string | null | undefined) => (
    <div className="tr-feel" role="group" aria-label={label}>{opts.map(([v, t]) => <button type="button" key={v} disabled={busy} aria-pressed={value === v} onClick={() => { if (k === 'felt' && !w.felt) setTapped(undefined); say({ [k]: value === v ? null : v }) }}>{t}</button>)}</div>
  )
  const a = board.ask, n = board.askNap, o = board.askRest
  const asks = [
    ...slept('slept', 'Last sleep', '', a, { night: a?.night }),
    ...slept('aboard', 'Rest on board', o ? `${o.flight}${o.win ? `, ${stretch(DOHA, ...o.win)} Doha` : ''}` : '', o, { rest: true }, 'No rest'),
    ...slept('nap', 'Nap before duty', n ? `${n.real ? '' : 'Planned '}${stretch(n.tz, n.at, n.end)}${inDoha(n.tz, n.at, n.end) ? ` (${inDoha(n.tz, n.at, n.end)})` : ''}` : '', n, { nap: true }, n?.real ? undefined : 'No nap'),
    ...(board.askDuty ? [{ key: 'duty', name: 'Work on board', about: board.askDuty.flight, said: DUTY.find(([v]) => v === board.askDuty!.how)?.[1] ?? null, body: <>
      <p className="tr-note">How much walking and lifting was it?</p>
      <div className="tr-feel tr-duty" role="group" aria-label="How heavy the work was">{DUTY.map(([v, t]) => <button type="button" key={v} disabled={busy} aria-pressed={board.askDuty!.how === v} onClick={() => { setTapped(undefined); send({ op: 'load', at: board.askDuty!.at, how: v }) }}>{t}</button>)}</div>
    </> }] : []),
    ...(w ? [{ key: 'workout', name: 'Workout', about: `${w.name}${w.date === board.day.date ? '' : `, ${day(w.date)}`}`, said: w.felt ? [FEEL.find(([v]) => v === w.felt)?.[1], w.hurt.length ? `${w.hurt.length} hurt` : ''].filter(Boolean).join(', ') : null, body: <>
      {pick('How the workout felt', 'felt', FEEL, w.felt)}
      {w.felt && <>
        {w.strength && <><p className="tr-note">Length</p>{pick('Length of the workout', 'size', LENGTH, w.wk?.size)}</>}
        <p className="tr-note">Time of day</p>{pick('Time of day', 'time', TIME, w.wk?.time)}
        {w.id !== 'X' && <><p className="tr-note">Did anything hurt? Tap it.</p>
        <div className="tr-feel tr-why tr-hurt" role="group" aria-label="What hurt">{w.rows.map(r => <button type="button" key={r.name} disabled={busy} aria-pressed={w.hurt.includes(r.name)} onClick={() => say({ hurt: w.hurt.includes(r.name) ? w.hurt.filter(x => x !== r.name) : [...w.hurt, r.name] })}>{r.name}</button>)}</div></>}
      </>}
    </> }] : []),
  ]
  const open = tapped === undefined ? asks.find(q => !q.said)?.key ?? null : tapped
  return (
    <section className="tr-card tr-coach">
      <h2>How was it?</h2>
      {asks.map(q => (
        <div className={`tr-q${open === q.key ? ' on' : ''}`} key={q.key}>
          <button type="button" className="tr-qh" aria-expanded={open === q.key} onClick={() => setTapped(open === q.key ? null : q.key)}>
            <span><b>{q.name}</b>{q.about && <small>{q.about}</small>}</span>
            <em className={q.said ? 'said' : ''}>{q.said ?? (open === q.key ? '' : 'Rate')}</em>
          </button>
          {open === q.key && q.body}
        </div>
      ))}
      {!asks.length && <p className="tr-note">After your next sleep or workout, rate it here in one tap.</p>}
      {c.learnt.length > 0 && <div className="tr-says">
        {c.learnt.map(l => <p key={l.what}><b>Changed for you</b>{l.text} <button type="button" className="tr-link" disabled={busy} onClick={() => send({ op: 'undo', what: l.what })}>Change it back</button></p>)}
      </div>}
      {(c.sleep.length > 0 || c.gym.length > 0) && <details className="tr-says">
        <summary>{crew ? HER_TRAINER : 'Ginger 🐺'}’s advice</summary>
        {c.sleep.length > 0 && <p><b>Sleep</b>{c.sleep.join(' ')}</p>}
        {c.gym.length > 0 && <p><b>Workout</b>{c.gym.join(' ')}</p>}
      </details>}
    </section>
  )
}

// ------------------------------------------------ how an exercise looks
function HowTo({ name, place }: { name: string; place: Place }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => { if (open && !ref.current?.open) ref.current?.showModal() }, [open])
  const m = move(name, place)
  return <>
    <button type="button" className="tr-how" aria-label={`How to do ${name}`} onClick={() => setOpen(true)}>?</button>
    {open && (
      <dialog ref={ref} className="tr-pop" aria-label={`How to do ${name}`} onClose={() => setOpen(false)} onClick={e => { if (e.target === e.currentTarget) ref.current?.close() }}>
        <div>
          <h2>{name}</h2>
          {m ? <><p className="tr-fine">Works: {m.works.toLowerCase()}</p>
          <div className="tr-figs">{m.frames.map((f, i) => <figure key={i}><Figure frame={f} title={`${name}, ${f.label?.trim() || (i ? 'finish' : 'start')}`} />{(f.label ?? 'x').trim() && <figcaption>{f.label ?? (i ? 'Finish' : 'Start')}</figcaption>}</figure>)}</div>
          <ol>{m.how.map(h => <li key={h}>{h}</li>)}</ol></> : <>
            <p>Ginger has no drawing for this one yet.</p>
            <p><a className="tr-link" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`how to do ${name}`)}`} target="_blank" rel="noreferrer">See how on YouTube</a></p></>}
          <button type="button" className="btn" autoFocus onClick={() => ref.current?.close()}>Close</button>
        </div>
      </dialog>
    )}
  </>
}

// Her trainer's name.
const HER_TRAINER = 'Dudu 🧸'

// ---------------------------------------------------------------- today
function Today({ board, busy, send }: { board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const d = board.day
  const [adding, setAdding] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [now, setNow] = useState(board.now)
  // Opened from the widget's “Going to sleep” button: go straight to it.
  const bed = useRef<HTMLDivElement>(null)
  const [called, setCalled] = useState(false)
  useEffect(() => { if (location.hash === '#sleep') { setCalled(true); bed.current?.scrollIntoView({ block: 'center' }); history.replaceState(null, '', location.pathname) } }, [])
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])
  const today = d.sleeps.find(b => b.end > now)
  // Nothing left today (like after the sleep before a flight): the next long sleep, as on the widget.
  const next = today ?? board.ahead.find(b => b.end - b.start >= 3 * HOUR) ?? board.ahead[0]
  const later = (today ? d.sleeps : board.ahead).filter(b => b !== next && b.end > now && (today || b.start < next!.start))[0]
  const label = (b: DayPlan['sleeps'][number]) => (b.real && b.start <= now ? 'Asleep since' : b.real ? 'You slept' : b.start <= now ? 'Sleep now' : b.kind === 'early' ? 'Sleep before duty' : b.end - b.start < 2 * HOUR ? 'Short nap' : b.end - b.start < 4 * HOUR ? 'Nap' : 'Sleep')
  const d0 = d.blocks.length ? startOf(d) : 0
  const x = (ms: number) => `${Math.min(100, Math.max(0, ((ms - d0) / (24 * HOUR)) * 100))}%`
  const coffee = d.coffee === null || board.cups ? null : now < d.coffee ? `Last coffee ${at(d.coffee, d.tz)}${inDoha(d.tz, d.coffee) && ` (${inDoha(d.tz, d.coffee)})`}` : next && next.start > now ? 'No more coffee before sleep' : null
  return (
    <section className="tr-card tr-today">
      <div className="tr-times">
        <div>
          <p><i className="gym" />{board.done ? 'Workout done' : 'Gym'}</p>
          <strong>{d.gym ? at(d.gym, d.tz) : 'Rest'}</strong>
          <span>{d.gym ? board.session.name : 'Recovery today'}</span>
          {d.gym && inDoha(d.tz, d.gym) && <em>{inDoha(d.tz, d.gym)}</em>}
        </div>
        <div>
          <p><i className={next?.kind === 'early' ? 'early' : 'sleep'} />{next ? `${label(next)}${today ? '' : ` ${weekday(next)}`}` : 'Sleep'}</p>
          <strong>{next ? at(next.start, next.tz) : '—'}</strong>
          <span>{next ? `to ${at(next.end, next.tz)}${next.tz !== d.tz ? `, ${next.city} time` : ''}` : 'See tomorrow'}</span>
          {next && inDoha(next.tz, next.start) && <em>{inDoha(next.tz, next.start, next.end)}</em>}
        </div>
      </div>
      <div className="tr-bar" role="img" aria-label="Your day from midnight to midnight, with sleep, gym and duty">
        {d.blocks.map((b, i) => <i key={i} className={b.kind} style={{ left: x(b.start), width: `calc(${x(b.end)} - ${x(b.start)})` }} />)}
        {now >= d0 && now < d0 + 24 * HOUR && <b style={{ left: x(now) }} />}
      </div>
      <div className="tr-scale" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
      <p className="tr-key">
        <span><i className="sleep" />Sleep</span>
        {d.blocks.some(b => b.kind === 'early') && <span><i className="early" />Before duty</span>}
        {d.gym && <span><i className="gym" />Gym</span>}
        {d.blocks.some(b => b.kind === 'duty') && <span><i className="duty" />Duty</span>}
        {d.blocks.some(b => b.kind === 'out') && <span><i className="out" />Out</span>}
      </p>
      {d.together && d.gym && !board.done && <p className="tr-note"><b>{board.partner} is free at {at(d.gym, d.tz)} too.</b> It’s the best time to train together, from both rosters.</p>}
      {d.fresh && !d.sbOpen && !board.done && <p className="tr-note"><b>No gym before duty,</b> so you keep your hair fresh for work.</p>}
      {d.sbOpen && !board.done && <p className="tr-note"><b>No gym today: you’re on standby.</b> Add your standby times in <Link className="tr-link" href="/trips#standby">Trips</Link> and Ginger plans the gym around them.</p>}
      {(coffee || later) && (
        <p className="tr-note">
          {coffee}{coffee && later && ' · '}
          {later && <>{today ? 'Then' : 'First a'} {label(later).toLowerCase()} {day(dateIn(later.start, later.tz)).split(' ')[0]} {at(later.start, later.tz)}–{at(later.end, later.tz)}{later.tz !== d.tz && `, ${later.city} time`}</>}
        </p>
      )}
      {board.cups && <Coffee c={board.cups} now={now} />}
      {/* The sleep they really take: tap when going to sleep and when up, or type it in after. */}
      <div className={called ? 'tr-sleep called' : 'tr-sleep'} ref={bed}>
        {board.asleep
          ? <><span>😴 Asleep since <b>{at(board.asleep, d.tz)}</b></span><button className="btn" disabled={busy} onClick={() => send({ op: 'sleep', act: 'end' })}>☀️ I’m up</button></>
          : <><button className="btn" disabled={busy} onClick={() => send({ op: 'sleep', act: 'start' })}>😴 Going to sleep</button>
              <button className="tr-link" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '＋ Add a sleep you took'}</button></>}
      </div>
      <Alarm info={board.alarm} list={[...d.sleeps, ...board.ahead].filter(b => b.tz === d.tz && b.end > now + 5 * 60_000 && b.end < now + 23.5 * HOUR && !(b.real && !board.asleep))} />
      {adding && !board.asleep && (
        <form className="tr-eat tr-rest-at" onSubmit={async e => { e.preventDefault(); if ((await send({ op: 'sleep', act: 'add', from, to, tz: d.tz })).ok) { setAdding(false); setFrom(''); setTo('') } }}>
          <label>Slept from<input type="time" value={from} onChange={e => setFrom(e.target.value)} required /></label>
          <label>to<input type="time" value={to} onChange={e => setTo(e.target.value)} required /></label>
          <button className="btn" disabled={busy || !from || !to}>Save</button>
        </form>
      )}
    </section>
  )
}
// ☕ Coffee around the next flight: before the sleep that comes first, the crew rest and the sleep after landing.
function Coffee({ c, now }: { c: FlightCups; now: number }) {
  // Both clocks, the one they live by at that moment first. A sleep at home needs only Doha.
  const two = (x: Cup, tz: string, a: number, b?: number) => {
    const f = (z: string) => stretch(z, a, b)
    if (f(c.away.tz) === f(DOHA) || ((x.what === 'sleep' || x.what === 'nap') && x.tz2 === DOHA)) return [f(tz), '']
    const doha = `${f(DOHA)} Doha`, there = `${f(c.away.tz)} ${c.away.city}`
    return tz === DOHA ? [doha, there] : [there, doha]
  }
  const what = (x: Cup) => (x.what === 'rest' ? (x.set ? `Rest ${x.set}` : 'your crew rest') : x.what === 'landed' ? `your ${x.end - x.start < 4 * HOUR ? 'nap' : 'sleep'} after landing` : `your ${x.what}`)
  const live = c.cups.filter(x => x.start > now)
  if (!live.length) return null
  return (
    <div className="tr-cups">
      <h3>☕ Coffee for your flight{c.to && ` to ${c.to}`}</h3>
      <ul>{live.map(x => (
        <li key={`${x.what}${x.set ?? ''}${x.start}`}>
          <b>{x.none ? 'No coffee' : now >= x.at ? 'No more coffee' : `Last coffee ${two(x, x.tz, x.at)[0]}`}</b>
          {!x.none && now < x.at && two(x, x.tz, x.at)[1] && <em>{two(x, x.tz, x.at)[1]}</em>}
          <span>{x.set ? `If you are ${what(x)}, ` : `Before ${what(x)}, `}{two(x, x.tz2, x.start, x.end).filter(Boolean).map((t, i) => <i key={t}>{i ? ` (${t})` : t}</i>)}{x.one && !x.none && now < x.at && '. Just one, after you wake up'}</span>
        </li>
      ))}</ul>
      <p className="tr-note">{c.rest === 'ask' ? <>Say which rest you are in <Link href="/rest">Crew rest</Link> and this shows only yours.</>
        : c.rest === 'none' || c.rest === 'short' ? 'No crew rest on this flight, so coffee can go on longer at work.'
        : 'After your rest you can have coffee again, until the next time here.'} If you feel too sleepy on duty, staying alert comes first.</p>
    </div>
  )
}
const weekday = (b: DayPlan['sleeps'][number]) => new Date(b.start).toLocaleDateString('en-GB', { weekday: 'short', timeZone: b.tz })
const dateIn = (ms: number, tz: string) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz })
// Local midnight of the plan's day: step back from noon UTC by the zone's clock.
function startOf(d: DayPlan): number {
  let t = Date.parse(d.date + 'T00:00:00Z')
  for (let i = 0; i < 2; i++) {
    const [h, m] = at(t, d.tz).split(':').map(Number)
    const ahead = dateIn(t, d.tz) >= d.date
    t += ahead ? -(h * HOUR + m * 60_000) : (24 - h) * HOUR - m * 60_000
  }
  return t
}

// -------------------------------------------------------------- workout
function Workout({ board, crew, busy, send }: { board: Board; crew: boolean; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const s = board.session
  const rest = s.id === 'R', fresh = !board.done && !s.rows.some(r => r.logged.length)
  const [review, setReview] = useState<{ s: Result; extra?: number | 'new' } | null>(null)
  const [list, setList] = useState<'instead' | 'onTop' | null>(null)
  const choices = list ? board[list] : []
  const why = rest && !board.done ? board.day.why : undefined
  return (
    <section className="tr-card tr-work">
      <div className="tr-title">
        <h2>{(review?.s ?? s).name}</h2>
        <span>{[s.strength ? PLACE[s.place] : '', !review && s.est && !rest ? `about ${s.est} min` : ''].filter(Boolean).join(' · ')}</span>
      </div>
      {board.day.pre && !board.done && <p className="tr-note">You fly today: keep something in the tank, and finish at least 1½ hours before you leave or nap.</p>}
      {why && <p className="tr-note">{why}, so today is for recovery.</p>}
      {!rest && !board.done && (
        <label className="tr-check tr-gentle">
          <input type="checkbox" checked={board.tired} disabled={busy} onChange={e => send({ op: 'tired', on: e.target.checked })} />
          <span><b>{crew ? 'Go gentle with me' : 'Go easy on me'}</b>{board.tired ? (s.strength ? 'Fewer sets today, same weight. It won’t count against your progress.' : 'Easy walk and a stretch today.') : 'Tired or slept badly? Turn this on for an easier workout today.'}</span>
        </label>
      )}
      {board.easier && !board.tired && !board.done && <p className="tr-note">Your last 3 workouts felt hard, so this one has one set less.</p>}
      {board.heavy && !board.tired && !board.done && <p className="tr-note">Your last duty was heavy, so this one has one set less. You already walked and lifted a lot.</p>}
      {!review && s.strength && fresh && <div className="tr-spot"><p className="tr-fine">Where are you training today?</p><div className="tr-feel" role="group" aria-label="Where you train today">{(['gym', 'dumbbells', 'body'] as const).map(v => <button type="button" key={v} disabled={busy} aria-pressed={s.place === v} onClick={() => s.place !== v && send({ op: 'spot', spot: v })}>{v === 'gym' ? 'Full gym' : v === 'dumbbells' ? 'Dumbbells' : 'No equipment'}</button>)}</div></div>}
      {!review && s.strength && !board.done && <p className="tr-note">Fits your gym time, with a 5 minute warm-up and the rests between sets. Machine taken? Tap the exercise to swap it.</p>}
      {review ? <Review key={`${board.day.date}${review.s.id}${review.extra ?? ''}`} s={review.s} go={review.extra === undefined ? board.go : null} library={review.s.id === 'M' ? board.library : undefined} extra={review.extra !== undefined} busy={busy} onCancel={() => setReview(null)} onSave={async b => { if ((await send({ ...b, session: review.s.id, place: review.s.place, ...(review.extra !== undefined ? { extra: review.extra } : {}) })).ok) { setReview(null); setList(null) } }} /> : <>
      {s.time && <p className="tr-note">You trained <b>{at(s.time[0], s.tz)}–{at(s.time[1], s.tz)}</b>, {mins(s.time)}.</p>}
      {s.id !== 'X' && <ul className="tr-ex">
        {s.rows.map(r => r.fixed
          ? <li key={r.name} className="tr-fixed"><b>{r.name}</b><HowTo name={r.name} place={s.place} /><span>{r.did === '' ? 'Skipped' : r.did ?? r.fixed}{r.nextFixed && <small>Next time: {r.nextFixed.text}</small>}</span>{!board.done && <Swap r={r} busy={busy} send={send} />}</li>
          : <Exercise key={`${board.day.date}${r.name}${r.logged.length}`} r={r} done={board.done || s.id === 'M'} place={s.place} busy={busy} send={send} />)}
      </ul>}
      {board.go && <p className="tr-note tr-going">Started at <b>{at(board.go, board.day.tz)}</b>. <button type="button" className="tr-link" disabled={busy} onClick={() => send({ op: 'go', on: false })}>Undo</button></p>}
      <div className="tr-actions">
        {!rest && !board.done && !board.go && <button className="btn ghost" disabled={busy} onClick={() => send({ op: 'go', on: true })}>Start workout</button>}
        <button className="btn" disabled={busy} onClick={() => setReview({ s })}>{board.done ? 'Edit workout' : rest ? 'Recovery done' : 'Workout done'}</button>
        {board.done && <button className="btn ghost" disabled={busy} onClick={() => send({ op: 'done', done: false })}>Not done yet</button>}
      </div>
      {board.more.map(x => (
        <p key={x.extra} className="tr-outing tr-plus"><span><b>{x.name}</b>Extra workout{x.time ? `, ${at(x.time[0], x.tz)}–${at(x.time[1], x.tz)}` : ''}</span><span className="tr-outacts"><button type="button" className="tr-link" disabled={busy} aria-label={`Edit ${x.name}`} onClick={() => setReview({ s: x, extra: x.extra })}>Edit</button><button type="button" className="tr-link" disabled={busy} aria-label={`Remove ${x.name}`} onClick={() => send({ op: 'unextra', extra: x.extra })}>Remove</button></span></p>
      ))}
      <div className="tr-more tr-extra">
        {board.instead.length > 0 && list !== 'onTop' && <button type="button" className="tr-link" aria-expanded={list === 'instead'} onClick={() => setList(list === 'instead' ? null : 'instead')}>{rest ? 'I trained anyway' : 'I did another workout instead'}</button>}
        {board.onTop.length > 0 && list !== 'instead' && !(rest && !board.done) && <button type="button" className="tr-link" aria-expanded={list === 'onTop'} onClick={() => setList(list === 'onTop' ? null : 'onTop')}>＋ Add an extra workout</button>}
      </div>
      {list && choices.length > 0 && <div className="tr-feel tr-why tr-choose" role="group" aria-label={list === 'instead' ? 'What you did instead' : 'Your extra workout'}>
        {choices.map(x => <button type="button" key={x.id} disabled={busy} onClick={() => setReview({ s: x, ...(list === 'onTop' ? { extra: 'new' as const } : {}) })}>{x.id === 'X' ? 'Something else' : x.name}</button>)}
      </div>}
      <p className="tr-fine">Stop if something hurts. Skipped a day? Do nothing, the workout moves to your next gym day.</p>
      </>}
    </section>
  )
}

const mins = (t: [number, number]) => { const m = Math.round((t[1] - t[0]) / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` }
const restText = (s: number) => (s % 60 && s !== 150 ? `${s} s` : s === 150 ? '2½ min' : `${s / 60} min`)
const kgText = (kg: number) => `${kg} kg`
// The same muscles with something else: for today, or from now on.
function Swap({ r, busy, send }: { r: Row; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const [typing, setTyping] = useState(false), [name, setName] = useState('')
  if (r.logged.length || (r.fixed && !r.was && !r.alts.length)) return null
  const go = (to: string) => send({ op: 'swap', exercise: r.name, to }), pick = !r.was || r.usual
  return <div className="tr-swap">
    {r.was && (r.usual
      ? <p className="tr-fine">Your usual instead of {r.was}. <button type="button" className="tr-link" disabled={busy} onClick={() => go(r.was!)}>Go back to {r.was}</button></p>
      : <><p className="tr-fine">Today instead of {r.was}. After 3 times in a row it becomes your usual.</p>
        <p className="tr-keep"><button type="button" className="tr-link" disabled={busy} onClick={() => send({ op: 'keep', exercise: r.name })}>Always use this</button><button type="button" className="tr-link" disabled={busy} onClick={() => go(r.was!)}>Change back</button></p></>)}
    {pick && <p className="tr-fine">{r.fixed ? 'No treadmill? Swap it for today:' : 'Not available? Swap it for today:'}</p>}
    {pick && <div className="tr-feel tr-why" role="group" aria-label={`Swap ${r.name}`}>{r.alts.map(x => <button type="button" key={x.name} disabled={busy} onClick={() => go(x.name)}>{x.name}{x.body && !/body weight|walk/i.test(x.name) && <small> {x.name === 'Sliding leg curl' ? 'just a towel' : 'no equipment'}</small>}</button>)}
      {!typing && <button type="button" disabled={busy} onClick={() => setTyping(true)}>Something else</button>}</div>}
    {pick && typing && <form className="tr-inputs" onSubmit={async e => { e.preventDefault(); if (name.trim()) await send({ op: 'swap', exercise: r.name, own: name }) }}>
      <label>What will you do instead?<input value={name} maxLength={40} autoFocus list="tr-names" placeholder="Name of the exercise" onChange={e => setName(e.target.value)} /></label>
      <button className="btn" disabled={busy || !name.trim()}>Use it</button>
      <Names />
    </form>}
  </div>
}
// Names Ginger has a drawing for, offered while typing.
const Names = () => <datalist id="tr-names">{MOVES.map(n => <option key={n} value={n} />)}</datalist>
function Exercise({ r, done, place, busy, send }: { r: Row; done: boolean; place: Place; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const lastSet = r.logged[r.logged.length - 1]
  const [kg, setKg] = useState(String(lastSet?.[0] ?? r.kg ?? ''))
  const [reps, setReps] = useState(String(r.reps))
  const [open, setOpen] = useState(r.logged.length > 0 && r.logged.length < r.sets)
  const full = r.logged.length >= r.sets
  const plan = `${r.sets} x ${r.reps}${r.kg !== null ? `, ${kgText(r.kg)}${r.each ? ' each' : ''}` : ''}`
  const word = { Up: 'Go up next time', Same: 'Stay here next time', Down: 'Go lighter next time' }
  return (
    <li>
      <div className="tr-line1"><HowTo name={r.name} place={place} /><button className="tr-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b>{r.name}{!full && <small>{r.was && !r.usual ? `Instead of ${r.was}` : `Rest ${restText(r.rest)}`}</small>}</b>
        <span className={full ? 'ok' : ''}>{r.logged.length ? `${r.logged.length} of ${r.sets} sets` : plan}</span>
      </button></div>
      {r.hurt && <p className="tr-next down">This hurt last time. Leave it out until it feels normal.</p>}
      {r.next && full && <p className={`tr-next ${r.next.word.toLowerCase()}`}>{word[r.next.word]}: {r.sets} x {r.next.reps}{r.weighted && r.next.kg > 0 ? `, ${kgText(r.next.kg)}` : ''}{r.next.why && <small>Because {r.next.why}</small>}</p>}
      {open && (
        <div className="tr-log">
          <p className="tr-fine">
            {r.logged.length > 0 && <>Today: {r.logged.map(s => (s[0] > 0 ? `${s[0]} kg x ${s[1]}` : s[1])).join(', ')}<br /></>}
            {r.last ? <>Last time: {r.last.map(s => (s[0] > 0 ? `${s[0]} kg x ${s[1]}` : s[1])).join(', ')}</> : r.weighted && !r.step ? `First time: stop when you have 2 or 3 left in you. Leave kg empty if you use no weight.` : r.weighted ? `First time: choose a weight you could lift 2 or 3 more times than ${r.reps}.` : `First time: stop when you have 2 or 3 left in you.`}
          </p>
          <div className="tr-inputs">
            {r.weighted && <label>{r.each ? 'Kg each side' : 'Kg'}<input id={`kg-${r.name}`} inputMode="decimal" value={kg} placeholder="0" onChange={e => setKg(e.target.value.replace(',', '.').replace(/[^\d.]/g, ''))} /></label>}
            <label>Reps<input id={`reps-${r.name}`} inputMode="numeric" value={reps} onChange={e => setReps(e.target.value.replace(/\D/g, ''))} /></label>
            <button className="btn" disabled={busy || !reps || (r.weighted && r.step > 0 && !kg)} onClick={() => send({ op: 'set', exercise: r.name, kg, reps })}>Save set</button>
          </div>
          {r.logged.length > 0 && <button className="tr-link" disabled={busy} onClick={() => send({ op: 'unset', exercise: r.name })}>Undo last set</button>}
          {!done && <Swap r={r} busy={busy} send={send} />}
        </div>
      )}
    </li>
  )
}

// ------------------------------------------------- what you really did
const FEEL: [Effort | 'ok', string][] = [['easy', 'Easy'], ['ok', 'About right'], ['hard', 'Hard']]
function Feel({ label, value, set }: { label: string; value: Effort | 'ok'; set: (v: Effort | 'ok') => void }) {
  return <div className="tr-feel" role="group" aria-label={label}>{FEEL.map(([v, t]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => set(v)}>{t}</button>)}</div>
}
type Line = { kg: string; reps: string }
// One form for the whole workout. If sets were saved along the way it starts from those;
// if none were, it starts from the plan, so a workout done as planned is one tap.
const DID = ['Swimming', 'Running', 'Cycling', 'Yoga', 'Pilates', 'Football', 'Gym class', 'Long walk']
const AREA: [string, (n: string) => boolean][] = [['Core and cardio', n => /plank|leg raise|lower back|superman|walk$/i.test(n)], ['Legs', n => /squat|deadlift|leg press|leg curl|calf|thrust|bridge/i.test(n)], ['Upper body', () => true]]
function Review({ s, library, go, extra, busy, onSave, onCancel }: { s: Result; library?: Row[]; go?: number | null; extra?: boolean; busy: boolean; onSave: (b: Record<string, unknown>) => void; onCancel: () => void }) {
  const mix = !!library
  const [rows, setRows] = useState(s.rows) // only their own mix can change this
  const lifts = rows.filter(r => !r.fixed), others = rows.filter(r => r.fixed)
  const any = lifts.some(r => r.logged.length)
  const planned = (r: Row): Line => ({ kg: r.kg === null ? '' : String(r.kg), reps: String(r.reps) })
  const [sets, setSets] = useState<Record<string, Line[]>>(() => Object.fromEntries(lifts.map(r => [r.name, any ? r.logged.map(x => ({ kg: String(x[0]), reps: String(x[1]) })) : Array.from({ length: r.sets }, () => planned(r))])))
  const [effort, setEffort] = useState<Record<string, Effort | 'ok'>>(() => Object.fromEntries(s.rows.map((r, i) => [r.name, r.effort ?? (i === 0 ? s.feel : null) ?? 'ok'])))
  const [did, setDid] = useState<Record<string, string>>(() => Object.fromEntries(others.map((r, i) => [r.name, r.did || (s.id === 'X' ? '' : i === 0 && !lifts.length && s.mins ? `${s.mins} min` : r.fixed!)])))
  const [skip, setSkip] = useState<Record<string, boolean>>(() => Object.fromEntries(others.map(r => [r.name, r.did === ''])))
  const [size, setSize] = useState<string>(s.wk?.size ?? '')
  const [time, setTime] = useState<string>(s.wk?.time ?? '')
  const [hurt, setHurt] = useState<string[]>(s.hurt)
  // When they really trained. From the Start button if they tapped it; never a guess.
  // Started less than 5 minutes ago = Start was tapped late: both stay empty, so the form can be saved at once.
  const [[t0, t1]] = useState(() => s.time ?? (go && Date.now() - go >= 5 * 60_000 ? [go, Date.now()] : [0, 0]))
  const [from, setFrom] = useState(t0 ? at(t0, s.tz) : '')
  const [to, setTo] = useState(t1 ? at(t1, s.tz) : '')
  const own = s.id === 'X'
  const put = (n: string, list: Line[]) => setSets(x => ({ ...x, [n]: list }))
  // Tap an exercise in or out of the mix. A name of their own takes kg too, but does not need it.
  const [mine, setMine] = useState('')
  const flip = (r: Row) => {
    if (rows.some(x => x.name === r.name)) { setRows(x => x.filter(y => y.name !== r.name)); setHurt(x => x.filter(y => y !== r.name)); return }
    setRows(x => [...x, r])
    if (r.fixed) { setDid(x => ({ ...x, [r.name]: r.fixed! })); setSkip(x => ({ ...x, [r.name]: false })) } else put(r.name, Array.from({ length: r.sets }, () => planned(r)))
    setEffort(x => ({ ...x, [r.name]: 'ok' }))
  }
  const addMine = () => {
    const name = mine.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40), known = library!.find(x => x.name.toLowerCase() === name.toLowerCase())
    if (name && !rows.some(x => x.name.toLowerCase() === name.toLowerCase())) flip(known ?? { was: null, usual: false, alts: [], rest: 0, hurt: false, nextFixed: null, name, sets: 3, reps: 10, kg: null, weighted: true, step: 0, each: false, logged: [], last: null, next: null, effort: null, did: null })
    setMine('')
  }
  const areas = AREA.map(([t], i) => [t, (library ?? []).filter(r => AREA.findIndex(a => a[1](r.name)) === i)] as const).reverse()
  const missing = lifts.find(r => sets[r.name].some(l => !Number(l.reps) || (r.weighted && r.step > 0 && l.kg === '')))
  return (
    <form className="tr-review" onSubmit={e => {
      e.preventDefault()
      onSave({ op: 'finish', from, to, tz: s.tz, size, time, hurt, sets: Object.fromEntries(lifts.map(r => [r.name, sets[r.name].map(l => [Number(l.kg) || 0, Number(l.reps)])])), effort, did: Object.fromEntries(others.map(r => [r.name, skip[r.name] ? '' : did[r.name].trim() || r.fixed])) })
    }}>
      {mix && <fieldset>
        <legend>What did you do?</legend>
        <p className="tr-fine">Tap each exercise, then change the sets below.</p>
        {areas.map(([t, list]) => <div key={t}><p className="tr-fine">{t}</p><div className="tr-feel tr-why" role="group" aria-label={t}>{list.map(r => <button type="button" key={r.name} aria-pressed={rows.some(x => x.name === r.name)} onClick={() => flip(r)}>{r.name}</button>)}</div></div>)}
        <Names /><div className="tr-inputs"><label>Not in the list?<input value={mine} maxLength={40} list="tr-names" placeholder="Name of the exercise" onChange={e => setMine(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addMine() } }} /></label><button type="button" className="btn ghost" disabled={!mine.trim()} onClick={addMine}>Add</button></div>
      </fieldset>}
      {!own && !mix && <p className="tr-note">Change anything that was different, then say how each one felt. Your next workout changes to match.</p>}
      {own && <fieldset>
        <legend>What did you do?</legend>
        <div className="tr-did"><input maxLength={40} required aria-label="What you did" placeholder="Swimming, a class…" value={did.Activity} onChange={e => setDid({ Activity: e.target.value })} /></div>
        <div className="tr-feel tr-why tr-ideas" role="group" aria-label="Ideas">{DID.map(x => <button type="button" key={x} aria-pressed={did.Activity === x} onClick={() => setDid({ Activity: x })}>{x}</button>)}</div>
        <p className="tr-fine">How did it feel?</p><Feel label="How it felt" value={effort.Activity} set={v => setEffort({ Activity: v })} />
      </fieldset>}
      <fieldset>
        <legend>When did you train?<span>Optional</span></legend>
        <div className="tr-inputs tr-when"><label>Started<input type="time" value={from} onChange={e => setFrom(e.target.value)} /></label><label>Finished<input type="time" value={to} onChange={e => setTo(e.target.value)} /></label></div>
        <p className="tr-fine">Ginger learns from this how long your workouts take and when you like to train.</p>
      </fieldset>
      {lifts.map(r => {
        const list = sets[r.name]
        return (
          <fieldset key={r.name}>
            <legend>{r.name}{r.weighted && <span>{r.each ? 'kg each side' : 'kg'}</span>}</legend>
            {!list.length && <p className="tr-fine">Skipped</p>}
            {list.map((l, i) => (
              <div className="tr-set" key={i}>
                <span>{i + 1}</span>
                {r.weighted && <><input inputMode="decimal" aria-label={`${r.name}, set ${i + 1}, kg`} placeholder="kg" value={l.kg} onChange={e => put(r.name, list.map((x, j) => (j === i ? { ...x, kg: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') } : x)))} /><span>x</span></>}
                <input inputMode="numeric" aria-label={`${r.name}, set ${i + 1}, reps`} value={l.reps} onChange={e => put(r.name, list.map((x, j) => (j === i ? { ...x, reps: e.target.value.replace(/\D/g, '') } : x)))} /><span>reps</span>
              </div>
            ))}
            <div className="tr-more">
              {list.length < 8 && <button type="button" className="tr-link" onClick={() => put(r.name, [...list, list[list.length - 1] ?? planned(r)])}>Add a set</button>}
              {list.length > (mix ? 1 : 0) && <button type="button" className="tr-link" onClick={() => put(r.name, list.slice(0, -1))}>Remove last</button>}
              {list.length > 1 && <button type="button" className="tr-link" onClick={() => (mix ? flip(r) : put(r.name, []))}>{mix ? 'Take it out' : 'Skipped it'}</button>}
            </div>
            {list.length > 0 && <Feel label={`How ${r.name} felt`} value={effort[r.name]} set={v => setEffort(x => ({ ...x, [r.name]: v }))} />}
          </fieldset>
        )
      })}
      {!own && others.map(r => (
        <fieldset key={r.name}>
          <legend>{r.name}<span>Plan: {r.fixed}</span></legend>
          {!skip[r.name]
            ? <div className="tr-did"><input maxLength={40} aria-label={`${r.name}, what you did`} value={did[r.name]} onChange={e => setDid(x => ({ ...x, [r.name]: e.target.value }))} /></div>
            : <p className="tr-fine">Skipped</p>}
          <div className="tr-more"><button type="button" className="tr-link" onClick={() => (mix ? flip(r) : setSkip(x => ({ ...x, [r.name]: !x[r.name] })))}>{mix ? 'Take it out' : skip[r.name] ? 'I did it' : 'Skipped it'}</button></div>
          {!skip[r.name] && <Feel label={`How ${r.name} felt`} value={effort[r.name]} set={v => setEffort(x => ({ ...x, [r.name]: v }))} />}
        </fieldset>
      ))}
      {!own && rows.length > 0 && <fieldset>
        <legend>The whole workout<span>Optional</span></legend>
        {s.strength && !extra && <><p className="tr-fine">Length</p><div className="tr-feel" role="group" aria-label="Length of the workout">{LENGTH.map(([v, t]) => <button type="button" key={v} aria-pressed={size === v} onClick={() => setSize(size === v ? '' : v)}>{t}</button>)}</div></>}
        {!extra && <><p className="tr-fine">Time of day</p><div className="tr-feel" role="group" aria-label="Time of day">{TIME.map(([v, t]) => <button type="button" key={v} aria-pressed={time === v} onClick={() => setTime(time === v ? '' : v)}>{t}</button>)}</div></>}
        <p className="tr-fine">Did anything hurt? Tap it.</p><div className="tr-feel tr-why" role="group" aria-label="What hurt">{rows.map(r => <button type="button" key={r.name} aria-pressed={hurt.includes(r.name)} onClick={() => setHurt(x => (x.includes(r.name) ? x.filter(y => y !== r.name) : [...x, r.name]))}>{r.name}</button>)}</div>
      </fieldset>}
      {!!from !== !!to && <p className="tr-next down">Enter both times, or leave both empty.</p>}
      {missing && <p className="tr-next down">{missing.name} still needs {missing.weighted ? 'kg and reps' : 'reps'}, or mark it as skipped.</p>}
      <div className="tr-actions">
        <button className="btn" disabled={busy || !!missing || !!from !== !!to || (own && !did.Activity?.trim()) || (mix && !rows.length)}>{busy ? 'Saving…' : 'Save workout'}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

// ----------------------------------------------------------------- food
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, 1024 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.8)
  } finally { URL.revokeObjectURL(url) }
}

function FoodCard({ board, busy, send, crew }: { crew: boolean; board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  // Another day can be picked, for a meal that was forgotten. A day that is no longer in the list = today.
  const [pick, setPick] = useState('')
  const old = board.meals.find(m => m.date === pick) ?? null, { food, aim } = old ?? board, t = aim!
  const add = (b: Record<string, unknown>) => send({ op: 'food', ...b, ...(old ? { date: old.date, late: true } : {}) })
  const file = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  const [grams, setGrams] = useState('')
  const [guess, setGuess] = useState<(Food & { name: string; tip: string }) | null>(null)
  const [reading, setReading] = useState(false)
  const [bad, setBad] = useState('')
  async function photo(f: File | undefined) {
    if (!f) return
    setGuess(null); setBad(''); setReading(true)
    try {
      const r = await send({ op: 'photo', image: await shrink(f), note })
      if (r.ok) setGuess(r as any)
    } catch { setBad("That photo couldn't be opened. Try a screenshot of it.") }
    setReading(false)
    if (file.current) file.current.value = ''
  }
  return (
    <section className="tr-card">
      <div className="tr-title"><h2>Protein</h2><span>{food.kcal ? `${food.kcal.toLocaleString('en-US')} of ` : 'About '}{t.kcal.toLocaleString('en-US')} kcal</span></div>
      <label className="tr-which">Day
        <select id="food-day" value={old?.date ?? ''} onChange={e => setPick(e.target.value)}>
          <option value="">Today</option>
          {board.meals.map((m, i) => <option key={m.date} value={m.date}>{i ? '' : 'Yesterday, '}{day(m.date)}</option>)}
        </select>
      </label>
      <div className="tr-protein">
        <p><strong>{food.p}</strong> of {t.protein} g</p>
        <button className="tr-round" aria-label="Take off 10 grams of protein" disabled={busy || !food.p} onClick={() => add({ p: -10 })}>−</button>
        <button className="btn" disabled={busy} onClick={() => add({ p: 10 })}>+10 g</button>
      </div>
      <div className="tr-meter" role="img" aria-label={`${food.p} of ${t.protein} grams`}><i style={{ width: `${Math.min(100, (food.p / t.protein) * 100)}%` }} /></div>
      {t.hours && <p className="tr-note"><b>{t.hours < 24 ? 'Short' : 'Long'} travel day,</b> about {t.hours} hours. {old ? 'The' : 'Your'} target {old ? 'was' : 'is'} {t.protein} g instead of {board.targets!.protein} g.</p>}
      {(food.c > 0 || food.f > 0) && <p className="tr-note">Carbs {food.c} g · fat {food.f} g</p>}
      <form className="tr-eat" onSubmit={async e => { e.preventDefault(); if (Number(grams) > 0 && (await add({ p: Number(grams), what: note })).ok) { setGrams(''); setNote('') } }}>
        <input id="food-note" value={note} maxLength={60} placeholder="What did you eat?" aria-label="What did you eat?" onChange={e => setNote(e.target.value)} />
        <input id="food-grams" inputMode="numeric" value={grams} maxLength={3} placeholder="g" aria-label="Grams of protein" onChange={e => setGrams(e.target.value.replace(/\D/g, ''))} />
        <button className="btn" disabled={busy || !Number(grams)}>Add</button>
      </form>
      <div className="tr-photo">
        <input ref={file} type="file" accept="image/*" hidden onChange={e => photo(e.target.files?.[0])} />
        <button className="btn ghost" disabled={busy || reading || board.photosLeft <= 0} onClick={() => file.current?.click()}>{reading ? 'Looking…' : 'Food photo'}</button>
      </div>
      {bad && <p className="tr-next down" role="alert">{bad}</p>}
      {guess && (
        <div className="tr-guess">
          <b>{guess.name}</b>
          <p>About {guess.p} g protein, {guess.kcal} kcal, {guess.c} g carbs, {guess.f} g fat</p>
          {guess.tip && <p className="tr-fine">{guess.tip}</p>}
          <div className="tr-actions">
            <button className="btn" disabled={busy} onClick={async () => { if ((await add({ what: guess.name, p: guess.p, kcal: guess.kcal, c: guess.c, f: guess.f })).ok) { setGuess(null); setNote('') } }}>Add to {old ? day(old.date) : 'today'}</button>
            <button className="btn ghost" onClick={() => setGuess(null)}>Not right</button>
          </div>
        </div>
      )}
      <FoodList eats={old?.eats ?? board.eats} total={food.p} tz={board.day.tz} on={old ? day(old.date) : ''} busy={busy} send={b => send({ ...b, ...(old ? { date: old.date } : {}) })} />
      <p className="tr-fine">Photo numbers are rough guesses. Photos aren&apos;t saved.{crew ? ' Know the amount? Send Ginger “protein 40 chicken” on Telegram.' : ' This button uses a little API credit. Free way: send the photo to Ginger on Telegram with the caption “food”.'}</p>
    </section>
  )
}

// What was added on that day and when, newest first. Something added afterwards has no time.
function FoodList({ eats, total, tz, on, busy, send }: { eats: Eat[]; total: number; tz: string; on: string; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const unknown = total - eats.reduce((n, e) => n + e.p, 0)
  if (!eats.length && unknown <= 0) return null
  return (
    <div className="tr-eats">
      <h3>{on ? `Added for ${on}` : 'Added today'}</h3>
      <ul>
        {[...eats].reverse().map(e => (
          <li key={e.at}>
            <time>{e.late ? '–' : at(e.at, tz)}</time>
            <span>{e.what || (e.p < 0 ? 'Taken off' : 'Quick add')}{e.kcal > 0 && <small>{e.kcal} kcal</small>}{e.late && <small>Added later</small>}</span>
            <b>{e.p < 0 ? `−${-e.p}` : e.p} g</b>
            <button className="tr-link" aria-label={`Remove ${e.what || 'quick add'}, ${e.p} grams`} disabled={busy} onClick={() => send({ op: 'uneat', at: e.at })}>Remove</button>
          </li>
        ))}
        {unknown > 0 && <li><time>–</time><span>Earlier, no time saved</span><b>{unknown} g</b></li>}
      </ul>
    </div>
  )
}

// --------------------------------------------------------- report card
const monthBefore = (date: string) => new Date(Date.parse(date.slice(0, 7) + '-01T00:00:00Z') - 1).toISOString().slice(0, 7)
const monthName = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const GRADE = { A: 'Great', B: 'Good', C: 'Room to grow' }
function ReportCard({ list, crew, folded }: { list: Report[]; crew: boolean; folded?: boolean }) {
  const [open, setOpen] = useState(!folded)
  const [i, setI] = useState(0)
  const r = list[Math.min(i, list.length - 1)]
  return (
    <section className="tr-card tr-report">
      <div className="tr-title"><h2>{monthName(r.month)} report card</h2>{folded && <button className="tr-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Open'}</button>}</div>
      {open && <>
        <p className="tr-big">{r.title}</p>
        <ul>
          {r.subjects.map(s => (
            <li key={s.name}>
              <i className={`g-${s.grade ?? 'none'}`} aria-label={s.grade ? `Grade ${s.grade}, ${GRADE[s.grade]}` : 'No grade yet'}>{s.grade ?? '–'}</i>
              <div><b>{s.name}</b><span>{s.text}</span></div>
            </li>
          ))}
        </ul>
        {r.best.length > 0 && <><h3>Your best moves</h3>{r.best.map(x => <p key={x}>{x}</p>)}</>}
        <h3>Next month</h3>
        <p><b>{r.aim}</b></p>
        {r.tips.map(x => <p key={x}>{x}</p>)}
        <blockquote><b>{crew ? HER_TRAINER : 'Ginger 🐺'}</b>{r.cheer}</blockquote>
        {list.length > 1 && <div className="tr-more">{list.map((x, k) => k !== i && <button key={x.month} className="tr-link" onClick={() => setI(k)}>{monthName(x.month)}</button>)}</div>}
      </>}
    </section>
  )
}

// --------------------------------------------------------------- weight
// One weigh-in a week is enough. The calories only move on a two-week trend.
function WeightCard({ board, busy, send }: { board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const w = board.weight!, list = w.list, last = list[list.length - 1], today = board.day.date
  const ago = last ? Math.round((Date.parse(today) - Date.parse(last.date)) / (24 * HOUR)) : null
  const [open, setOpen] = useState(ago === null || ago >= 7)
  const [kg, setKg] = useState('')
  const [ask, setAsk] = useState('')
  const r1 = (n: number) => Math.round(n * 10) / 10
  const pace = w.perWeek === null ? null : r1(w.perWeek)
  const lo = Math.min(...list.map(x => x.kg)), hi = Math.max(...list.map(x => x.kg))
  const t0 = list.length ? Date.parse(list[0].date) : 0, span = last ? Date.parse(last.date) - t0 || 1 : 1
  const pts = list.map(x => [4 + ((Date.parse(x.date) - t0) / span) * 292, hi === lo ? 30 : 8 + ((hi - x.kg) / (hi - lo)) * 44])
  const step = board.targets!.kcal - w.base
  return (
    <section className="tr-card">
      <div className="tr-title"><h2>Weight</h2><span>{ago === null ? 'Once a week' : ago === 0 ? 'Weighed today' : `Last weighed ${day(last.date)}`}</span></div>
      {last && <div className="tr-protein">
        <p><strong>{last.kg}</strong> kg{pace !== null && <> · {Math.abs(pace) < 0.1 ? 'steady' : `${pace > 0 ? '+' : '−'}${Math.abs(pace)} kg a week`}</>}</p>
        {!open && <button className="btn ghost" disabled={busy} onClick={() => setOpen(true)}>{ago === 0 ? 'Change' : 'Weigh in'}</button>}
      </div>}
      {list.length >= 3 && <svg className="tr-line" viewBox="0 0 300 60" role="img" aria-label={`Weight from ${list[0].kg} to ${last.kg} kg since ${day(list[0].date)}`}>
        <polyline points={pts.map(p => p.join()).join(' ')} /><circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="4" />
      </svg>}
      {open && <form className="tr-inputs" onSubmit={async e => {
        e.preventDefault()
        const r = await send({ op: 'weigh', kg, sure: ask === kg })
        if (r.check) setAsk(kg)
      }}>
        <label>My weight today, kg<input id="weigh-kg" inputMode="decimal" value={kg} placeholder={String(last?.kg ?? w.now)} onChange={e => { setKg(e.target.value.replace(',', '.').replace(/[^\d.]/g, '')) }} /></label>
        <button className="btn" disabled={busy || !kg}>Save</button>
      </form>}
      {open && ago === 0 && <button className="tr-link" disabled={busy} onClick={() => send({ op: 'weigh', undo: true })}>Remove today&apos;s weigh-in</button>}
      {w.tune && step !== 0 && <p className="tr-note"><b>{board.targets!.kcal.toLocaleString('en-US')} kcal a day</b>, {Math.abs(step)} {step < 0 ? 'less' : 'more'} than your starting plan. Last changed {day(w.tune.on)} because {w.tune.why}.</p>}
      <p className="tr-fine">{pace === null
        ? `Weigh once a week, in the morning before eating. After 3 weigh-ins over 2 weeks, Ginger checks the trend${w.goal === 'fit' ? '' : ' and adjusts your calories if needed'}.`
        : 'One day can be off from salt, sleep or flying, so only the trend counts.'} Only your login shows this.</p>
    </section>
  )
}

// -------------------------------------------------------------- results
// What the latest workouts mean for the next ones. Worked out again after every save.
function ResultsCard({ board, days }: { board: Board; days: number }) {
  const [all, setAll] = useState(false)
  const r = board.review
  const n = (w: string) => r.items.filter(x => x.word === w).length
  const ARROW = { Up: '↑', Same: '=', Down: '↓' }
  return (
    <section className="tr-card">
      <div className="tr-title"><h2>Your results</h2><span>Last 7 days</span></div>
      <p className="tr-note">
        {r.workouts} of {days} workouts done{r.extra > 0 && `, plus ${r.extra} extra`}{r.avg !== null && `, ${r.avg} min on average`}{r.hard > 0 && `, ${r.hard} felt hard`}{r.easy > 0 && `, ${r.easy} felt easy`}.
        {r.protein && ` Protein on target ${r.protein.hit} of ${r.protein.of} ${r.protein.of === 1 ? 'day' : 'days'}.`}
        {r.easier && ' Your last 3 workouts felt hard, so your next lifting day has one set less.'}
      </p>
      {r.items.length === 0
        ? <p className="tr-fine">Save a workout and say how it felt. Your next targets will show here.</p>
        : <>
          <p className="tr-note"><b>Next time:</b> {[[n('Up'), 'going up'], [n('Same'), 'staying'], [n('Down'), 'lighter']].filter(x => x[0]).map(x => x.join(' ')).join(', ')}</p>
          <ul className="tr-res">
            {(all ? r.items : r.items.slice(0, 5)).map(x => (
              <li key={x.name + x.date}>
                <i className={`w-${x.word.toLowerCase()}`} aria-label={{ Up: 'Going up', Same: 'Staying', Down: 'Lighter' }[x.word]}>{ARROW[x.word]}</i>
                <div><b>{x.name}</b><span>{x.word === 'Same' && x.was === x.next ? `Stay at ${x.next}` : `${x.was} → ${x.next}`}</span><span>Because {x.why}</span></div>
              </li>
            ))}
          </ul>
          {r.items.length > 5 && <button className="tr-link" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${r.items.length}`}</button>}
        </>}
      <p className="tr-fine">Updates by itself each time you save a workout. “Go easy” days don&apos;t count against you. Next report card: {day(board.nextReport)}.</p>
    </section>
  )
}

// ----------------------------------------------------------------- week
function Week({ board, busy, send }: { board: Board; busy: boolean; send: (b: Record<string, unknown>) => Promise<Reply> }) {
  const [fix, setFix] = useState<string | null>(null)
  const past = board.past.find(x => x.date === fix)
  return (
    <section className="tr-card">
      <div className="tr-title"><h2>Next days</h2></div>
      <ul className="tr-week">
        {board.week.map(d => {
          const s = d.sleeps.filter(b => b.end - b.start >= 1.5 * HOUR)
          return (
            <li key={d.date} className={board.rosterEnd && d.date > board.rosterEnd ? 'dim' : ''}>
              <div><b>{day(d.date)}</b><span>{d.headline}{d.event && `, ${d.event.label.toLowerCase()} ${d.event.about ? '~' : ''}${at(d.event.at, d.tz)}`}{d.standby && `, ${d.standby.toLowerCase()}`}{d.tz !== 'Asia/Qatar' && ' · local time'}</span></div>
              <div><b>{d.session === 'Recovery' && d.why && !/^(Recovering|You reached|A rest day)/.test(d.why) ? 'No gym' : d.session}</b><span>{d.gym ? at(d.gym, d.tz) : d.fresh ? 'No sweat before duty' : d.why ?? 'Rest'}{d.together ? ', both free' : d.pre && ', before you fly'}</span></div>
              <div className="sl">{s.map((b, i) => <span key={i}><i className={b.kind} /><b>{b.kind === 'early' ? 'Nap before work' : b.end - b.start < 4 * HOUR ? 'Nap' : 'Sleep'}</b> {at(b.start, b.tz)}–{at(b.end, b.tz)}{dateIn(b.start, b.tz) > d.date && ` (${day(dateIn(b.start, b.tz)).slice(0, 3)} morning)`}{b.tz !== d.tz && ` ${b.city}`}</span>)}</div>
            </li>
          )
        })}
      </ul>
      <p className="tr-fine">Roster changed? <a className="tr-link" href="/trips#duty">Add or change a duty</a></p>
      <p className="tr-fine">Times are local to where you are. “~” means estimated. Add your pick-up on the Trips page and your sleep moves with it.{board.rosterEnd && board.week.some(d => d.date > board.rosterEnd!) && ' Grey days are after your saved roster.'}</p>
      {board.recent.length > 0 && <p className="tr-note">Lately: {board.recent.map(x => `${day(x.date)} ${x.name}${x.feel ? ` (${x.feel})` : ''}`).join(' · ')}</p>}
      {!past && board.past.map(x => <button key={x.date} className="tr-link tr-fix" onClick={() => setFix(x.date)}>Edit {day(x.date)}, {x.name}{x.time && `, ${at(x.time[0], x.tz)}–${at(x.time[1], x.tz)}`}</button>)}
      {past && <><div className="tr-title tr-fix"><h2>{past.name}</h2><span>{day(past.date)}</span></div><Review key={past.date} s={past} library={past.id === 'M' ? board.library : undefined} busy={busy} onCancel={() => setFix(null)} onSave={async b => { if ((await send({ ...b, date: past.date, place: past.place, session: past.id })).ok) setFix(null) }} /></>}
    </section>
  )
}

// ---------------------------------------------------------------- setup
function Pick({ label, value, set, options }: { label: string; value: string; set: (v: string) => void; options: [string, string][] }) {
  return (
    <fieldset className="tr-pick">
      <legend>{label}</legend>
      <div>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => set(v)}>{t}</button>)}</div>
    </fieldset>
  )
}

const hhmm = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`
function Setup({ profile, name, crew, busy, error, onSave, onCancel, onForget }: { profile: Profile | null; name: string | null; crew: boolean; busy: boolean; error: string; onSave: (p: Record<string, unknown>) => void; onCancel: (() => void) | null; onForget: (() => void) | null }) {
  const [f, setF] = useState<Record<string, string>>({
    sex: profile?.sex ?? '', age: String(profile?.age ?? ''), height: String(profile?.height ?? ''), weight: String(profile?.weight ?? ''),
    goal: profile?.goal ?? 'fit', days: String(profile?.days ?? 3), home: profile?.home ?? 'gym', away: profile?.away ?? 'body',
    bed: hhmm(profile?.bed ?? USUAL_NIGHT.bed), up: hhmm(profile?.up ?? USUAL_NIGHT.up), gymAt: profile?.gymAt ?? 'any',
  })
  const [careful, setCareful] = useState(profile?.careful ?? false)
  const [sure, setSure] = useState(false)
  const set = (k: string) => (v: string) => setF(x => ({ ...x, [k]: v }))
  const num = (k: string, label: string) => (
    <label>{label}<input id={`tr-${k}`} inputMode="decimal" value={f[k]} onChange={e => set(k)(e.target.value.replace(',', '.').replace(/[^\d.]/g, ''))} /></label>
  )
  return (
    <form className={`tr tr-setup${crew ? ' tr-blue' : ''}`} onSubmit={e => { e.preventDefault(); onSave({ ...f, careful }) }}>
      <h1 className="ph">{profile ? 'My details' : `${name ? `Hi ${name}, ` : ''}meet ${crew ? `${HER_TRAINER}, ` : ''}your trainer`}</h1>
      <p className="tr-sub">{profile ? 'Change anything and your plan updates.' : 'One minute of questions, then you get a plan for your gym, sleep and food that fits around your flights.'}</p>
      <div className="tr-card">
        <Pick label="I am" value={f.sex} set={set('sex')} options={[['female', 'Female'], ['male', 'Male']]} />
        <div className="tr-inputs">{num('age', 'Age')}{num('height', 'Height, cm')}{num('weight', 'Weight, kg')}</div>
        <Pick label="My goal" value={f.goal} set={set('goal')} options={[['fit', 'Get fit and strong'], ['lose', 'Lose fat, keep muscle'], ['build', 'Build muscle']]} />
        <Pick label="Training days a week" value={f.days} set={set('days')} options={[['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']]} />
        <Pick label="At home I train with" value={f.home} set={set('home')} options={[['gym', 'A gym'], ['dumbbells', 'Dumbbells'], ['body', 'Body weight']]} />
        <Pick label="On layovers" value={f.away} set={set('away')} options={[['gym', 'Full gym'], ['dumbbells', 'Hotel dumbbells'], ['body', 'In my room']]} />
        <div className="tr-inputs tr-hours">
          <label>On a free day I sleep at<input type="time" value={f.bed} onChange={e => set('bed')(e.target.value)} required /></label>
          <label>and get up at<input type="time" value={f.up} onChange={e => set('up')(e.target.value)} required /></label>
        </div>
        <Pick label="I like to train" value={f.gymAt} set={set('gymAt')} options={[['any', 'Any time'], ['morning', 'Morning'], ['midday', 'Midday'], ['evening', 'Evening']]} />
        {/* Hers is a daily tick on the workout instead (only shown here if it was ever saved, so it can be unticked). */}
        {(!crew || profile?.careful) && <label className="tr-check">
          <input type="checkbox" checked={careful} onChange={e => setCareful(e.target.checked)} />
          <span><b>Go gentle with me</b>Turn this on if you&apos;re pregnant or breastfeeding, have an injury or health condition, or food tracking isn&apos;t good for you. You get easy sessions and no food numbers. Check with your doctor before training harder.</span>
        </label>}
      </div>
      {error && <div className="banner" role="alert">{error}</div>}
      <div className="tr-actions">
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : profile ? 'Save' : 'Make my plan'}</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
      </div>
      <p className="tr-fine">Only your login shows this page{crew ? '. It is saved in Ginger’s database, which is run by the app’s owner' : '. It is saved in your Ginger database'}. This is general guidance, not medical advice.</p>
      {onForget && (sure
        ? <p className="tr-note">Delete your details and all logged workouts for good? <button type="button" className="tr-link danger" disabled={busy} onClick={onForget}>Yes, delete</button> <button type="button" className="tr-link" onClick={() => setSure(false)}>Keep</button></p>
        : <button type="button" className="tr-link" onClick={() => setSure(true)}>Delete my trainer data</button>)}
    </form>
  )
}
