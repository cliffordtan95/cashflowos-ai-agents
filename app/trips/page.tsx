// ✈️ Trips — each crew member's roster side by side, when you're both in Doha
// (with full days and a suggested sleep plan), and the weather at every layover.
// Reads category 'trip' + 'roster' rows (written by the Layover Weather agent).
import type { CSSProperties } from 'react'
import { getRecords, todayISO, type Rec } from '@/lib/records'
import {
  HOME_AFTER_LANDING_MS,
  tripForecast, upcomingTogether, planWindow, awaySpans, rosterPeople,
  fmtHours, fmtWhen, fmtTime, fmtSleep, fmtDay,
} from '@/lib/layover-weather'
import { describe, packingTip, type DayForecast } from '@/lib/weather'
import Stat from '@/app/_components/Stat'
import CrewGlobe from '@/app/_components/CrewGlobe'
import { globeData, personLabel } from '@/lib/globe'
import { getRole } from '@/lib/role'
import { reportOf, pickupOf, wakeOf, wakeLeadMs, leaveHomeOf, dohaMs } from '@/lib/duty'
import DutyBoard, { type DutyItem } from './DutyBoard'

export const dynamic = 'force-dynamic'

const HOUR = 3_600_000
const PERSON_COLOURS = ['#6E96C4', '#C27BA0', '#8A6BB0', '#B6802A']
const dayStart = (iso: string) => Date.parse(`${iso}T00:00:00+03:00`)
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const fmtD = (iso?: string) =>
  iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—'
const fmtDT = (s?: string | null) => (s ? fmtWhen(Date.parse(`${s}:00+03:00`)) : '—')
// Door-to-door: home 1h30 after landing (leaving is the pick-up time, see lib/duty.ts).
const homeTime = (s: string, shift: number) => fmtTime(Date.parse(`${s}:00+03:00`) + shift)

const h2: CSSProperties = { fontSize: '1.1rem', marginTop: '1.75rem', marginBottom: '.6rem' }
const card: CSSProperties = {
  background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 13, padding: '14px 16px', marginBottom: 12,
}
const soft: CSSProperties = { color: 'var(--ink-soft)', fontSize: 13 }

function Weather({ days, turnaround }: { days: DayForecast[]; turnaround: boolean }) {
  if (turnaround) return <>Turnaround</>
  if (!days.length) return <>Forecast closer to the date</>
  return (
    <>
      {days.map(d => (
        <div key={d.date}>
          {fmtD(d.date)}: {describe(d.code).icon} {d.min}–{d.max}°C{d.rain !== null ? ` · rain ${d.rain}%` : ''}
        </div>
      ))}
      <div style={{ opacity: 0.75 }}>{packingTip(days)}</div>
    </>
  )
}

export default async function Trips() {
  const today = todayISO()
  const all = await getRecords()
  const crew = (await getRole()) === 'crew'
  const people = rosterPeople(all)
  const label = (p: { person: string; role: string | null }, i: number) => personLabel(p, i, crew, people)
  const away = awaySpans(all)
  const together = upcomingTogether(all)
  const plans = together.windows.map(w => planWindow(w, all))
  const fullDays = new Set(plans.flatMap(p => p.fullDays))

  const trips = all
    .filter(r => r.category === 'trip' && String(r.meta?.depart_date ?? r.due_date) >= today)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
  const forecasts = new Map<number, DayForecast[]>(
    await Promise.all(trips.map(async r => [r.id, r.status === 'turnaround' ? [] : await tripForecast(r)] as [number, DayForecast[]])),
  )
  const byPerson = (p: string | null) => trips.filter(r => (r.meta?.person ?? null) === p)
  const unassigned = byPerson(null)

  // At a glance: today → the end of the latest roster.
  const lastDay = people.reduce((m, p) => (p.end > m ? p.end : m), today)
  const days: string[] = []
  for (let d = today; d <= lastDay && days.length < 62; d = addDays(d, 1)) days.push(d)
  // One day for one person. A day spent fully away shows the airport code; a day
  // with any time at home shows 🏠 plus "back 06:55" (landing) and/or "→ HEL 22:38"
  // (pick-up, or ~estimate); a same-day turnaround shows its code with out–back times.
  type DayInfo = { hours: number; iata: string; full: boolean; turn: { iata: string; out: string; back: string } | null; back: string | null; out: { iata: string; at: string; est: boolean } | null }
  const awayOn = (person: string, d: string): DayInfo => {
    const s = dayStart(d), e = s + 24 * HOUR
    const info: DayInfo = { hours: 0, iata: '', full: false, turn: null, back: null, out: null }
    for (const a of away.get(person) ?? []) {
      const o = Math.min(e, a.end) - Math.max(s, a.start)
      if (o <= 0) continue
      info.hours += o / HOUR; info.iata = info.iata || a.iata
      const startsToday = a.start >= s, endsToday = a.end <= e
      // Not back before the saved roster ends (no landing time): still away, not "back".
      if (endsToday && a.land === null) { if (startsToday) info.out = { iata: a.iata, at: fmtTime(a.start), est: !a.pickup }; else info.full = true }
      else if (!startsToday && !endsToday) info.full = true
      else if (startsToday && endsToday) info.turn = { iata: a.iata, out: (a.pickup ? '' : '~') + fmtTime(a.start), back: fmtTime(a.land ?? a.end) }
      else if (endsToday) info.back = fmtTime(a.land !== null && a.land >= s ? a.land : a.end) // landed today, else home time after a late landing
      else info.out = { iata: a.iata, at: fmtTime(a.start), est: !a.pickup }
    }
    return info
  }
  // 📟 Standby days from the rosters (PSBY, PASB…): person|date → code.
  const standby = new Map<string, string>()
  const standbyAt = new Map<string, string>() // standby start = its report time, when the roster shows it
  for (const r of all.filter(x => x.category === 'roster' && x.meta?.person))
    for (const sb of Array.isArray(r.meta.standby) ? r.meta.standby : [])
      if (sb?.date) {
        standby.set(`${r.meta.person}|${sb.date}`, String(sb.code || 'SBY'))
        if (typeof sb.start === 'string' && sb.start) standbyAt.set(`${r.meta.person}|${sb.date}`, sb.start)
      }

  // 🧾 Duty times: every upcoming flight out of Doha, soonest first.
  const nowMs = Date.now()
  const duty: DutyItem[] = all
    .filter(r => r.category === 'trip' && r.meta?.person && r.meta?.leave_doh && dohaMs(r.meta.leave_doh) > nowMs)
    .sort((a, b) => String(a.meta.leave_doh).localeCompare(String(b.meta.leave_doh)))
    .map(r => {
      const m = r.meta, rep = reportOf(m, r.status)!
      const i = Math.max(0, people.findIndex(p => p.person === m.person))
      return {
        id: r.id, person: String(m.person), label: people[i] ? label(people[i], i) : String(m.person), color: PERSON_COLOURS[i % 4],
        flight: m.flight_out ? `QR${String(m.flight_out).replace(/^QR/i, '')}` : '', city: String(m.city ?? m.iata), iata: String(m.iata ?? ''),
        dep: dohaMs(m.leave_doh), report: rep.ms, reportFrom: rep.source, guessed: rep.guessed, body: rep.body,
        aircraft: m.aircraft ? String(m.aircraft) : null, pickup: pickupOf(m), wake: wakeOf(m), wakeLeadH: wakeLeadMs(m) / HOUR,
      }
    })
  const standbyOn = (d: string) => people.some(p => standby.has(`${p.person}|${d}`))
  const togetherOn = (d: string) => {
    const s = dayStart(d), e = s + 24 * HOUR
    return together.windows.reduce((n, w) => n + Math.max(0, Math.min(e, w.end) - Math.max(s, w.start)), 0) / HOUR
  }
  const cell: CSSProperties = { padding: '6px 4px', textAlign: 'center', fontSize: 11, minWidth: 38, borderBottom: '1px solid var(--line)' }
  const sticky: CSSProperties = { ...cell, position: 'sticky', left: 0, background: 'var(--card)', textAlign: 'left', minWidth: 96, fontWeight: 600 }

  return (
    <>
      <h1 className="ph">Trips ✈️</h1>
      <p className="cap">
        Each roster side by side, when you&apos;re both in Doha, and the weather where you&apos;re going. Send a roster to
        Ginger with the caption &quot;roster&quot; (or &quot;wife roster&quot; for hers). All times are Doha time.
      </p>

      <CrewGlobe data={await globeData(all, { crew })} />

      <div className="grid">
        {people.map((p, i) => (
          <Stat key={p.person} label={`${label(p, i)} · trips`} value={byPerson(p.person).length} />
        ))}
        {people.length >= 2 && <Stat label="Times together in Doha" value={together.windows.length} />}
        {people.length >= 2 && <Stat label="Full days together" value={fullDays.size} />}
      </div>

      <DutyBoard items={duty} now={nowMs} />

      {people.length > 0 && days.length > 1 && (
        <>
          <h2 className="ph" style={h2}>At a glance 🗓️</h2>
          <p style={soft}>
            Airport code = away all day · 🏠 = home; “back 06:55” = lands that day, “→ HEL 22:38” = pick-up that day (~ =
            estimate until a pick-up is keyed in); a code with two times = same-day turnaround · 🏃 = standby (at home, could be
            called out) · ❤️ = full day together (10+ waking hours at home, 8am–10pm) · 💙 = some hours together ·
            💛 / yellow = together, but one of you is on standby (hours shown assume no call-out).
          </p>
          <div style={{ overflowX: 'auto', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 13 }}>
            <table style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={sticky} />
                  {days.map(d => (
                    <th key={d} style={{ ...cell, fontWeight: 600, color: 'var(--ink-soft)' }}>
                      {fmtD(d).split(' ')[0]}
                      <br />
                      {Number(d.slice(8))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {people.map((p, i) => (
                  <tr key={p.person}>
                    <td style={{ ...sticky, color: PERSON_COLOURS[i % 4] }}>{label(p, i)}</td>
                    {days.map(d => {
                      if (d < p.start || d > p.end) return <td key={d} style={{ ...cell, color: 'var(--ink-faint)' }}>·</td>
                      const a = awayOn(p.person, d)
                      const sb = standby.get(`${p.person}|${d}`)
                      if (!a.full && !a.turn && !a.out && sb)
                        return (
                          <td key={d} style={{ ...cell, background: '#FFF3C4' }} title={`Standby (${sb})${standbyAt.get(`${p.person}|${d}`) ? `, report ${standbyAt.get(`${p.person}|${d}`)}` : ''}: at home, could be called out`}>
                            🏃<div style={{ fontSize: 8.5, color: '#8A6A00', fontWeight: 600, lineHeight: 1.1 }}>{sb}</div>
                            {standbyAt.get(`${p.person}|${d}`) && <div style={{ fontSize: 8.5, color: '#8A6A00', lineHeight: 1.1 }}>{standbyAt.get(`${p.person}|${d}`)}</div>}
                          </td>
                        )
                      if (a.hours === 0) return <td key={d} style={cell}>🏠</td>
                      const tiny: CSSProperties = { fontSize: 8.5, lineHeight: 1.15, whiteSpace: 'nowrap' }
                      if (a.turn)
                        return (
                          <td key={d} style={{ ...cell, color: '#fff', background: PERSON_COLOURS[i % 4], opacity: 0.8 }} title={`Turnaround to ${a.turn.iata}: out ${a.turn.out}, lands back ${a.turn.back}`}>
                            <b>{a.turn.iata}</b>
                            <div style={tiny}>{a.turn.out}</div>
                            <div style={tiny}>↩ {a.turn.back}</div>
                          </td>
                        )
                      if (!a.full)
                        return (
                          <td
                            key={d}
                            style={cell}
                            title={[a.back && `Back in Doha ${a.back}`, a.out && `${a.out.est ? 'Leaves home about' : 'Pick-up'} ${a.out.at} for ${a.out.iata}`].filter(Boolean).join(' · ')}
                          >
                            🏠
                            {a.back && <div style={{ ...tiny, color: 'var(--ink-soft)' }}>back {a.back}</div>}
                            {a.out && (
                              <div style={{ ...tiny, color: PERSON_COLOURS[i % 4], fontWeight: 700 }}>
                                → {a.out.iata} {a.out.est ? '~' : ''}{a.out.at}
                              </div>
                            )}
                          </td>
                        )
                      return (
                        <td
                          key={d}
                          style={{ ...cell, fontWeight: 700, color: '#fff', background: PERSON_COLOURS[i % 4] }}
                        >
                          {a.iata}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {people.length >= 2 && (
                  <tr>
                    <td style={sticky}>Together</td>
                    {days.map(d => {
                      const h = togetherOn(d)
                      // 💛 Together, but someone is on standby that day: could be cut short.
                      const caution = h >= 1 && standbyOn(d)
                      return (
                        <td
                          key={d}
                          title={caution ? 'Together, but one of you is on standby and could be called out' : undefined}
                          style={{ ...cell, fontWeight: 600, background: caution ? '#FFF3C4' : fullDays.has(d) ? 'var(--clay-tint)' : undefined, color: caution && !fullDays.has(d) ? '#8A6A00' : undefined }}
                        >
                          {h >= 1 && (
                            <>
                              {caution ? '💛' : fullDays.has(d) ? '❤️' : '💙'}
                              {/* Hours together that day (on standby: if no call-out). A plain full day needs no number. */}
                              {(caution || !fullDays.has(d)) && <div style={{ fontSize: 10, lineHeight: 1.2 }}>{Math.round(h)}h</div>}
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {people.length >= 2 && (
        <>
          <h2 className="ph" style={h2}>Together in Doha 🏠</h2>
          {together.windows.length === 0 ? (
            <p className="cap">No overlap in the saved rosters.</p>
          ) : (
            <>
              <p style={soft}>
                Times are door to door: out at the pick-up time (about 3h before the flight until a pick-up is keyed in), home 1h30
                after landing. Suggested sleep: up at the wake-up time, nights 23:00–07:00, a 4h nap before a night
                flight, a 5h recovery sleep after a night landing. Rules of thumb, not company rules.
              </p>
              {together.windows.map((w, i) => {
                const p = plans[i]
                return (
                  <div key={w.start} style={card}>
                    <div style={{ fontWeight: 700 }}>
                      {fmtWhen(w.start)} → {w.rosterEnd ? `end of roster (${fmtWhen(w.end)})` : fmtWhen(w.end)}
                      <span style={{ color: 'var(--clay-deep)' }}> · {fmtHours(w.hours)}{w.rosterEnd ? '+' : ''}</span>
                    </div>
                    <div style={soft}>
                      {p.arrivedBy ? `${p.arrivedBy} lands ${fmtTime(w.start - HOME_AFTER_LANDING_MS)}, home ${fmtTime(w.start)}` : 'From the start of the roster'}
                      {p.leavesBy
                        ? ` · ${p.leavesBy}: ${p.wakeUp ? `⏰ wake ${fmtTime(p.wakeUp)}, ` : ''}${p.pickup ? `🚐 pick-up ${fmtTime(p.pickup)}` : `🚪 leaves ~${fmtTime(w.end)}`}, 🧾 report ${p.signOn ? fmtTime(p.signOn) : '—'}${p.signOnEstimated ? ' (est.)' : ''}, ✈️ ${p.departs ? fmtTime(p.departs) : '—'}`
                        : ''}
                    </div>
                    <div style={{ marginTop: 8 }}>
                      ⏰ Awake together at home: <b>{fmtHours(p.awakeHours)}</b>
                      {p.fullDays.length > 0 && (
                        <>
                          {' '}· ❤️ Full day{p.fullDays.length > 1 ? 's' : ''}: <b>{p.fullDays.map(fmtDay).join(', ')}</b>
                        </>
                      )}
                    </div>
                    {p.sleep.length > 0 && (
                      <div style={{ marginTop: 6 }}>
                        😴 Sleep:
                        <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                          {p.sleep.map(b => (
                            <li key={b.start}>
                              {fmtSleep(b)} · {b.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {w.standby.length > 0 && <div style={{ marginTop: 6 }}>⚠️ Standby (could be called out): {w.standby.join(', ')}</div>}
                  </div>
                )
              })}
            </>
          )}
        </>
      )}

      {people.map((p, i) => (
        <section key={p.person}>
          <h2 className="ph" style={{ ...h2, color: PERSON_COLOURS[i % 4] }}>
            {label(p, i)} · roster ✈️
          </h2>
          <p style={soft}>
            {fmtD(p.start)} – {fmtD(p.end)}
          </p>
          <TripTable rows={byPerson(p.person)} forecasts={forecasts} />
        </section>
      ))}

      {unassigned.length > 0 && (
        <section>
          <h2 className="ph" style={h2}>Other trips</h2>
          <TripTable rows={unassigned} forecasts={forecasts} />
        </section>
      )}

      {people.length === 0 && unassigned.length === 0 && (
        <p className="cap">No trips yet. Send a roster to Ginger with the caption &quot;roster&quot;.</p>
      )}
    </>
  )
}

function TripTable({ rows, forecasts }: { rows: Rec[]; forecasts: Map<number, DayForecast[]> }) {
  if (!rows.length) return <p className="cap">No upcoming trips.</p>
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th>Where</th>
          <th>Leaves Doha</th>
          <th>Back in Doha</th>
          <th>Flights</th>
          <th>Weather</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id}>
            <td data-label="Where">{r.title}</td>
            <td data-label="Leaves Doha">
              {r.meta?.leave_doh ? fmtDT(r.meta.leave_doh) : fmtD(r.meta?.arrive_date)}
              {r.meta?.leave_doh && (
                <div style={soft}>
                  🧾 report {fmtTime(reportOf(r.meta, r.status)!.ms)}
                  {pickupOf(r.meta) ? ` · 🚐 pick-up ${fmtTime(pickupOf(r.meta)!)}` : ` · 🚪 leave ~${fmtTime(leaveHomeOf(r.meta)!)}`}
                </div>
              )}
            </td>
            <td data-label="Back in Doha">
              {r.meta?.return_doh ? fmtDT(r.meta.return_doh) : fmtD(r.meta?.depart_date)}
              {r.meta?.return_doh && <div style={soft}>🏠 home by {homeTime(r.meta.return_doh, HOME_AFTER_LANDING_MS)}</div>}
            </td>
            <td data-label="Flights">{[r.meta?.flight_out, r.meta?.flight_back].filter(Boolean).join(' / ') || '—'}</td>
            <td data-label="Weather">
              <Weather days={forecasts.get(r.id) ?? []} turnaround={r.status === 'turnaround'} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
