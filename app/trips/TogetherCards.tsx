// 🏠 "Together in Doha" as tidy cards: when, how long, who arrives / leaves,
// awake hours, full days, a short sleep plan and any standby days.
import { HOME_AFTER_LANDING_MS, fmtHours, fmtTime, type Plan, type Window } from '@/lib/layover-weather'

const DAY = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' })
const dohaDate = (ms: number) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10)
const isoDay = (iso: string) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const short = (iso: string) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

export default function TogetherCards({ windows, plans }: { windows: Window[]; plans: Plan[] }) {
  const today = dohaDate(new Date().getTime())
  return (
    <div className="tg">
      <style>{CSS}</style>
      {windows.map((w, i) => {
        const p = plans[i]
        const days = p.days.filter(d => d.date >= today)
        const sameDay = dohaDate(w.start) === dohaDate(w.end - 1)
        const nights = p.sleep.filter(b => b.label === 'Sleep').length
        const extras = p.sleep.filter(b => b.label !== 'Sleep')
        return (
          <article key={w.start} className="tg-card">
            <header className="tg-head">
              <div>
                <p className="tg-when">
                  {DAY(w.start)} <span>{fmtTime(w.start)}</span>
                  <i>→</i>
                  {sameDay ? null : <>{DAY(w.end)} </>}
                  <span>{w.rosterEnd ? 'end of roster' : fmtTime(w.end)}</span>
                </p>
                <div className="tg-chips">
                  {p.fullDays.length > 0 && (
                    <span className="tg-chip love">❤️ {p.fullDays.length === 1 ? 'Full day' : `${p.fullDays.length} full days`} · {p.fullDays.map(short).join(', ')}</span>
                  )}
                  {w.standby.length > 0 && <span className="tg-chip warn">Standby</span>}
                </div>
              </div>
              <p className="tg-total">{fmtHours(w.hours)}{w.rosterEnd ? '+' : ''}<small>both home</small></p>
            </header>

            <div className="tg-legs">
              <div className="tg-leg">
                <p className="tg-k">Home together from</p>
                {p.arrivedBy ? (
                  <>
                    <p className="tg-v">{fmtTime(w.start)}</p>
                    <p className="tg-s">{p.arrivedBy} lands {fmtTime(w.start - HOME_AFTER_LANDING_MS)}</p>
                  </>
                ) : (
                  <>
                    <p className="tg-v">{fmtTime(w.start)}</p>
                    <p className="tg-s">Start of the roster</p>
                  </>
                )}
              </div>
              <div className="tg-leg">
                <p className="tg-k">Until</p>
                {p.leavesBy ? (
                  <>
                    <p className="tg-v">{fmtTime(w.end)}</p>
                    <p className="tg-s">
                      {p.leavesBy} {p.pickup ? 'pick-up' : 'leaves (est.)'}
                      {p.wakeUp ? ` · wake ${fmtTime(p.wakeUp)}` : ''}
                    </p>
                    <p className="tg-s">
                      Report {p.signOn ? fmtTime(p.signOn) : '—'}{p.signOnEstimated ? ' (est.)' : ''} · departs {p.departs ? fmtTime(p.departs) : '—'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="tg-v">{w.rosterEnd ? 'Open' : fmtTime(w.end)}</p>
                    <p className="tg-s">{w.rosterEnd ? 'Next roster not saved yet' : ''}</p>
                  </>
                )}
              </div>
            </div>

            {days.length > 0 && (
              <>
                <p className="tg-k tg-days">Awake together each day</p>
                <ul className="tg-list">
                  {days.slice(0, 7).map(d => (
                    <li key={d.date} className="day">
                      <span>{isoDay(d.date)}{d.duty.length > 0 && <small>{d.duty.join(', ')}</small>}</span>
                      <b>{d.hours > 0 ? fmtHours(d.hours) : '—'}</b>
                    </li>
                  ))}
                  {days.length > 7 && <li className="day"><span>And {days.length - 7} more days at home</span></li>}
                </ul>
              </>
            )}

            {p.sleep.length > 0 && (
              <ul className="tg-list">
                {extras.map(b => (
                  <li key={b.start}>
                    <span className="tg-ico">😴</span>
                    <span>{b.label}</span>
                    <em>{DAY(b.start)} · {fmtTime(b.start)}–{fmtTime(b.end)}</em>
                  </li>
                ))}
                {nights > 0 && (
                  <li>
                    <span className="tg-ico">🌙</span>
                    <span>{nights === 1 ? 'One night' : `${nights} nights`} of sleep</span>
                    <em>Usually 02:00–10:00</em>
                  </li>
                )}
              </ul>
            )}
          </article>
        )
      })}
      <details className="tg-how">
        <summary>How these times are worked out</summary>
        <p>
          Door to door: together from when the one landing gets home (landing + 1h30) until the pick-up of the one
          leaving (about 1h before report until a pick-up is keyed in). Sleep plan: nights 02:00–10:00, extra sleep or a nap before standby, a 4h nap before
          a night flight, a 5h recovery sleep after a night landing. A full day = 10+ waking hours at home between 08:00
          and 22:00 with no standby. Airport standby is taken off your hours together. Rules of thumb, not company rules.
        </p>
      </details>
    </div>
  )
}

const CSS = `
.tg{display:flex;flex-direction:column;gap:12px;max-width:760px}
.tg-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-20);padding:16px 18px}
.tg-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px}
.tg-when{margin:0;font-size:15px;font-weight:600;color:var(--ink);line-height:1.4}
.tg-when span{font-variant-numeric:tabular-nums}
.tg-when i{font-style:normal;color:var(--ink-faint);margin:0 6px}
.tg-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.tg-chip{font-size:12px;padding:3px 9px;border-radius:999px;background:var(--paper-2);color:var(--ink-soft)}
.tg-chip.love{background:rgba(217,90,120,.10);color:#B0405F}
.tg-chip.warn{background:rgba(212,151,15,.14);color:#8A6206}
.tg-total{margin:0;text-align:right;font-size:22px;font-weight:700;letter-spacing:-.02em;color:var(--clay);white-space:nowrap;font-variant-numeric:tabular-nums;line-height:1.1}
.tg-total small{display:block;font-size:11px;font-weight:500;letter-spacing:0;color:var(--ink-faint)}
.tg-legs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
.tg-leg{background:var(--paper);border-radius:12px;padding:10px 12px}
.tg-k{margin:0;font-size:11px;color:var(--ink-faint)}
.tg-v{margin:2px 0 2px;font-size:18px;font-weight:650;color:var(--ink);font-variant-numeric:tabular-nums}
.tg-s{margin:0;font-size:12px;color:var(--ink-soft);line-height:1.45}
.tg-list{list-style:none;margin:12px 0 0;padding:0}
.tg-list li{display:grid;grid-template-columns:22px 1fr auto;align-items:baseline;gap:8px;padding:7px 0;border-top:1px solid var(--line);font-size:13px;color:var(--ink)}
.tg-list li em{font-style:normal;color:var(--ink-faint);font-size:12px;text-align:right;font-variant-numeric:tabular-nums}
.tg-list li.day{grid-template-columns:1fr auto}
.tg-list li.day small{display:block;font-size:12px;color:#8A6206}
.tg-list li.day b{font-variant-numeric:tabular-nums}
.tg-days{margin-top:14px}
.tg-days+.tg-list{margin-top:4px}
.tg-ico{font-size:13px}
.tg-how{font-size:12.5px;color:var(--ink-faint)}
.tg-how summary{cursor:pointer;list-style:none;padding:2px 2px}
.tg-how summary::-webkit-details-marker{display:none}
.tg-how summary::before{content:'ⓘ ';}
.tg-how p{margin:6px 2px 0;line-height:1.55}
@media (max-width:560px){
  .tg-card{padding:14px}
  .tg-total{font-size:19px}
  .tg-list li{grid-template-columns:22px 1fr;}
  .tg-list li em{grid-column:2;text-align:left}
}
`
