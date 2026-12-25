// ✈️ One person's upcoming trips as tidy cards: where, when they leave home,
// when they're home again, and the layover weather in a small strip.
import type { Rec } from '@/lib/records'
import { describe, packingTip, type DayForecast } from '@/lib/weather'
import DutyEdit from './DutyEdit'
import { isAirportStandby } from '@/lib/duty'
import StandbyCard, { type Standby } from './StandbyCard'
import { liveOf } from '@/lib/live-times'
import { reportOf, pickupOf, leaveHomeOf, dohaMs, HOME_AFTER_LANDING_MS } from '@/lib/duty'

const TZ = 'Asia/Qatar'
const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ })
const isoDay = (iso?: string) =>
  iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—'
const isoShort = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

// A time in the layover city's own clock (falls back to Doha if the zone is unknown).
const local = (ms: number, tz?: string) => { try { return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz || TZ }) } catch { return time(ms) } }
const mins = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)}h${n % 60 ? ` ${n % 60}m` : ''}`)

const qr = (f: unknown) => (f ? `QR${String(f).replace(/^QR/i, '')}` : '')
// The same moment as the form shows it, on the layover's clock: "2026-12-28T17:55".
const there = (ms: number, tz?: string) => { try { return new Date(ms).toLocaleString('sv-SE', { timeZone: tz || TZ }).slice(0, 16).replace(' ', 'T') } catch { return '' } }

// "Helsinki (HEL)" → ["Helsinki", "HEL"]
const splitTitle = (t: string): [string, string | null] => {
  const m = t.match(/^(.*?)\s*\(([A-Z]{3})\)\s*$/)
  return m ? [m[1], m[2]] : [t, null]
}

export default function TripCards({ rows, forecasts, color, standby = [], person = '', mine = false }: { rows: Rec[]; forecasts: Map<number, DayForecast[]>; color: string; standby?: Standby[]; person?: string; mine?: boolean }) {
  // Flights and standby days in roster order.
  const list: { on: string; r?: Rec; s?: Standby }[] = [...rows.map(r => ({ on: String(r.meta?.leave_doh ?? r.due_date), r })), ...standby.map(s => ({ on: `${s.date}T${s.start ?? '00:00'}`, s }))].sort((a, b) => a.on.localeCompare(b.on))
  if (!list.length) return <p className="cap">No upcoming trips.</p>
  return (
    <div className="tc" style={{ ['--pc' as string]: color }}>
      <style>{CSS}</style>
      {list.map(({ r, s }) => {
        if (s) return <div key={`${s.date}-${s.code}-${s.start ?? ''}-${s.end ?? ''}`}><StandbyCard s={s} person={person} />
          {mine && <DutyEdit plain label="Change or remove this standby" edit={{ was: s.date, kind: 'standby', date: s.date, at: isAirportStandby(s.code) ? 'airport' : 'home', start: s.start, end: s.end }} />}</div>
        if (!r) return null
        const [city, code] = splitTitle(r.title)
        const turn = r.status === 'turnaround'
        const m = r.meta ?? {}
        const leave = m.leave_doh ? leaveHomeOf(m, r.status) : null
        const pick = pickupOf(m)
        const rep = m.leave_doh ? reportOf(m, r.status) : null
        const dep = m.leave_doh ? dohaMs(m.leave_doh) : null
        // Live FlightAware times when there are any, else the roster's.
        const { out = {}, back = {} } = liveOf(m)
        const rosterLand = m.return_doh ? dohaMs(m.return_doh) : null
        const land = rosterLand !== null ? back.on ?? back.eon ?? rosterLand : null
        const landDiff = land !== null && (back.on || back.eon) ? Math.round((land - rosterLand!) / 60_000) : 0
        // Take-off is always a bit after the roster's departure (taxiing), so only 30+ min counts as late.
        const off = out.off ?? out.eoff
        const offLate = off && dep !== null ? Math.round((off - dep) / 60_000) : 0
        const home = land !== null ? land + HOME_AFTER_LANDING_MS : null
        const flights = [m.flight_out, m.flight_back].filter(Boolean).join(' · ')
        const days = forecasts.get(r.id) ?? []
        const nights = dep !== null && land !== null ? Math.max(0, Math.round((dohaMs(new Date(land + 3 * 3_600_000).toISOString().slice(0, 10) + 'T12:00') - dohaMs(new Date(dep + 3 * 3_600_000).toISOString().slice(0, 10) + 'T12:00')) / 86_400_000)) : null
        // The layover itself: landing there to leaving again, only from times that are really known.
        const inn = turn ? null : out.on ?? (m.land_out ? dohaMs(m.land_out) : null), gone = !turn && m.depart_back ? dohaMs(m.depart_back) : null
        const stay = inn && gone && gone > inn ? Math.round((gone - inn) / 60_000) : null
        const when = (ms: number) => { try { return new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', timeZone: m.tz || TZ }) } catch { return day(ms).slice(0, 3) } }
        return (
          <article key={r.id} className="tc-card">
            <header className="tc-head">
              <div className="tc-where">
                <p className="tc-city">{city}{code ? <span className="tc-code">{code}</span> : null}</p>
                <p className="tc-sub">
                  {flights || 'Flight numbers not saved'}
                </p>
              </div>
              <span className={`tc-tag${turn ? ' turn' : ''}`}>
                {turn ? 'Turnaround' : nights === null ? 'Layover' : nights === 0 ? 'Same day' : `${nights} night${nights > 1 ? 's' : ''}`}
              </span>
            </header>

            <div className="tc-legs">
              <div className="tc-leg">
                <p className="tc-k">{leave !== null ? (pick ? 'Pick-up' : 'Leave home (est.)') : 'Leaves'}{leave !== null && <span className="tc-tz"> · Doha time</span>}</p>
                {leave !== null ? (
                  <>
                    <p className="tc-v">{time(leave)}<small>{day(leave)}</small></p>
                    <p className="tc-s">Report {rep ? time(rep.ms) : '—'}{rep && rep.source !== 'roster' ? ' (est.)' : ''} · departs {dep !== null ? time(dep) : '—'}</p>
                    {off && (out.off || offLate >= 30) ? (
                      <p className={`tc-live${offLate >= 30 ? ' late' : ''}`}>{out.off ? 'Took off' : 'Now expected'} {time(off)}{offLate >= 30 ? ` · ${mins(offLate)} late` : ''}</p>
                    ) : null}
                    {out.on || (out.off && out.eon) ? (
                      <p className="tc-live">{out.on ? 'Landed' : 'Landing'} {city} {local((out.on ?? out.eon)!, m.tz)} local · {time((out.on ?? out.eon)!)} Doha</p>
                    ) : null}
                  </>
                ) : (
                  <p className="tc-v sm">{isoDay(m.arrive_date ?? r.due_date)}</p>
                )}
              </div>
              <div className="tc-arrow" aria-hidden="true">→</div>
              <div className="tc-leg">
                <p className="tc-k">Home{home !== null && <span className="tc-tz"> · Doha time</span>}</p>
                {home !== null ? (
                  <>
                    <p className="tc-v">{time(home)}<small>{day(home)}</small></p>
                    <p className="tc-s">{back.on ? 'Landed' : 'Lands'} {time(land!)}</p>
                    {Math.abs(landDiff) >= 10 ? (
                      <p className={`tc-live${landDiff > 0 ? ' late' : ''}`}>{mins(Math.abs(landDiff))} {landDiff > 0 ? 'late' : 'early'} · roster {time(rosterLand!)}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="tc-v sm">{isoDay(m.depart_date)}</p>
                )}
              </div>
            </div>

            {!turn && (
              <p className="tc-stay">
                {stay !== null ? <><b>{mins(stay)} layover</b><span>{when(inn!)} {local(inn!, m.tz)} to {when(gone!)} {local(gone!, m.tz)}{m.tz ? ', local time' : ', Doha time'}</span></>
                  : <span>Layover length shows once the {!inn && !gone ? `landing and departure times in ${city} are` : !inn ? `landing time in ${city} is` : `flight home’s departure time is`} added</span>}
              </p>
            )}

            {!turn && (
              days.length ? (
                <div className="tc-wx">
                  <div className="tc-days">
                    {days.map(d => (
                      <span key={d.date} className="tc-day">
                        <b>{isoShort(d.date)}</b>
                        <span className="tc-ico">{describe(d.code).icon}</span>
                        {d.min}–{d.max}°
                        {d.rain !== null && d.rain >= 30 ? <em>{d.rain}%</em> : null}
                      </span>
                    ))}
                  </div>
                  <p className="tc-pack">{packingTip(days)}</p>
                </div>
              ) : (
                <p className="tc-pack muted">Weather shows closer to the date</p>
              )
            )}
            {mine && (m.leave_doh || m.return_doh) && <DutyEdit key={JSON.stringify([m.leave_doh, m.land_out, m.depart_back, m.return_doh, m.flight_out, r.status])} plain label="Change" edit={{
              id: r.id, kind: turn ? 'turnaround' : 'layover', code: String(m.iata ?? ''), city: String(m.city ?? city), flightOut: qr(m.flight_out), flightBack: qr(m.flight_back),
              leave: m.leave_doh ?? '', land: m.land_out ? there(dohaMs(m.land_out), m.tz) : '', dep: m.depart_back ? there(dohaMs(m.depart_back), m.tz) : '', ret: m.return_doh ?? '',
            }} />}
          </article>
        )
      })}
    </div>
  )
}

const CSS = `
.tc{display:flex;flex-direction:column;gap:10px;max-width:760px}
.tc-card{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--pc);border-radius:var(--r-20);padding:14px 16px}
.tc-sb{background:#FFF8E1;border:1px solid #EFDDA6;border-left:3px solid #D9A928;border-radius:var(--r-20);padding:6px 16px;color:#4A3B08}
.tc-sbrow{display:flex;align-items:center;gap:12px;min-height:44px}
.tc-sb b{font-size:14px;font-weight:650}
.tc-sb small{display:block;font-size:12px;font-weight:400;color:#6F5A14}
.tc-sbt{margin-left:auto;text-align:right;font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.tc-sb button{min-height:44px;background:none;border:0;padding:0 2px;font:inherit;font-size:14px;font-weight:600;color:#6B4E00;cursor:pointer;white-space:nowrap}
.tc-sb form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px;padding:4px 0 10px}
.tc-sb label{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;font-size:12px}
.tc-sb input{font:inherit;font-size:16px;width:100%;min-width:0;min-height:44px;box-sizing:border-box;padding:6px 8px;border:1px solid #DCC67F;border-radius:9px;background:#fff;color:#33290A}
.tc-sb form .save{background:#6B4E00;color:#fff;border-radius:9px;padding:0 16px}
.tc-sb form p{flex-basis:100%;margin:0;font-size:12px}
.tc-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.tc-city{margin:0;font-size:16px;font-weight:650;color:var(--ink);letter-spacing:-.01em;display:flex;align-items:center;gap:8px}
.tc-code{font-size:11px;font-weight:600;letter-spacing:.04em;padding:2px 7px;border-radius:6px;background:var(--paper-2);color:var(--ink-soft)}
.tc-sub{margin:3px 0 0;font-size:12px;color:var(--ink-faint);font-variant-numeric:tabular-nums}
.tc-tag{font-size:12px;padding:3px 9px;border-radius:999px;background:var(--paper-2);color:var(--ink-soft);white-space:nowrap}
.tc-tag.turn{background:rgba(61,90,148,.10);color:var(--clay-deep)}
.tc-legs{display:grid;grid-template-columns:1fr auto 1fr;align-items:stretch;gap:6px;margin-top:12px}
.tc-leg{background:var(--paper);border-radius:12px;padding:10px 12px}
.tc-arrow{display:grid;place-items:center;color:var(--ink-faint);font-size:14px}
.tc-k{margin:0;font-size:11px;color:var(--ink-faint)}
.tc-tz{font-weight:400;opacity:.85}
.tc-v{margin:2px 0;font-size:18px;font-weight:650;color:var(--ink);font-variant-numeric:tabular-nums;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.tc-v small{font-size:12px;font-weight:500;color:var(--ink-soft)}
.tc-v.sm{font-size:14px}
.tc-s{margin:0;font-size:12px;color:var(--ink-soft);line-height:1.45}
.tc-live{margin:4px 0 0;font-size:12px;font-weight:600;color:var(--sage);font-variant-numeric:tabular-nums}
.tc-live.late{color:var(--rust)}
.tc-stay{margin:10px 2px 0;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;font-size:12.5px;color:var(--ink-soft);font-variant-numeric:tabular-nums}
.tc-stay b{font-size:15px;font-weight:650;color:var(--ink)}
.tc-wx{margin-top:10px}
.tc-days{display:flex;flex-wrap:wrap;gap:6px}
.tc-day{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;padding:4px 10px;border-radius:999px;border:1px solid var(--line);color:var(--ink);font-variant-numeric:tabular-nums}
.tc-day b{font-weight:600;color:var(--ink-soft)}
.tc-day em{font-style:normal;color:#2C6FB0;font-size:11.5px}
.tc-ico{font-size:13px}
.tc-pack{margin:8px 2px 0;font-size:12.5px;color:var(--ink-soft)}
.tc-pack.muted{color:var(--ink-faint);margin-top:10px}
@media (max-width:560px){
  .tc-card{padding:12px 13px}
  .tc-legs{grid-template-columns:1fr 1fr}
  .tc-arrow{display:none}
}
`
