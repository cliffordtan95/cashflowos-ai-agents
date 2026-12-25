'use client'
// 🗓️ At a glance: one quiet line per person, trips drawn by their real hours, and the time together under
// them. The exact times are in words below, for the day that is tapped, so nothing has to be tiny.
import { useState } from 'react'

export type GlanceBar = { start: number; end: number; label: string }
export type GlancePerson = { label: string; color: string; bars: GlanceBar[]; standby: { date: string; airport: boolean }[]; until: number | null; from: number | null }
export type GlanceDay = { date: string; start: number; people: string[]; together: string | null; full: boolean; maybe: boolean }
const W = 46, DAY = 86_400_000
const px = (ms: number) => (ms / DAY) * W
const show = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o })

export default function RosterGlance({ days, people, together }: { days: GlanceDay[]; people: GlancePerson[]; together: { start: number; end: number }[] }) {
  const [on, setOn] = useState(0)
  const t0 = days[0].start, t1 = days[days.length - 1].start + DAY, day = days[Math.min(on, days.length - 1)], two = people.length > 1
  const place = (a: number, b: number, least = 0) => ({ left: px(Math.max(a, t0) - t0) + 1.5, width: Math.max(least, px(Math.min(b, t1) - Math.max(a, t0)) - 3) })
  const inside = (x: { start: number; end: number }) => x.end > t0 && x.start < t1
  return (
    <section className="gl">
      <style>{CSS}</style>
      <div className="gl-scroll">
        <div className="gl-in" style={{ width: days.length * W }}>
          <div className="gl-days">
            {days.map((d, i) => (
              <button type="button" key={d.date} aria-pressed={i === on} aria-label={`${show(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}${i === 0 ? ', today' : ''}`} onClick={() => setOn(i)}>
                <small>{i === 0 || d.date.endsWith('-01') ? show(d.date, { month: 'short' }) : show(d.date, { weekday: 'short' }).slice(0, 1)}</small>
                <b className={i === 0 ? 'now' : ''}>{Number(d.date.slice(8))}</b>
              </button>
            ))}
          </div>
          <div className="gl-lanes" aria-hidden="true">
            {people.map(p => (
              <div key={p.label} className="gl-row" style={{ ['--pc' as string]: p.color }}>
                <p><i />{p.label}</p>
                <div className="gl-lane">
                  {p.standby.map(s => { const a = Date.parse(`${s.date}T00:00:00+03:00`); return a >= t0 && a < t1 ? <span key={s.date} className="gl-sb" style={place(a, a + DAY)}>SBY</span> : null })}
                  {p.bars.filter(inside).map(b => <span key={b.start} className="gl-bar" style={place(b.start, b.end, 29)}>{b.label}</span>)}
                  {p.from !== null && p.from > t0 && <span className="gl-none" style={place(t0, p.from)}>No roster</span>}
                  {p.until !== null && p.until < t1 && <span className="gl-none" style={place(p.until, t1)}><em>No roster yet</em></span>}
                </div>
              </div>
            ))}
            {two && (
              <div className="gl-row">
                <p><i className="tog" />Together</p>
                <div className="gl-lane">
                  {together.filter(inside).map(w => <span key={w.start} className="gl-tog" style={place(w.start, w.end, 6)} />)}
                  {days.map(d => d.full ? <span key={d.date} className="gl-heart" style={place(d.start, d.start + DAY)}>♥</span> : null)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="gl-info" aria-live="polite">
        <b>{on === 0 ? 'Today, ' : ''}{show(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
        <dl>
          {people.map((p, i) => <div key={p.label}><dt><i style={{ background: p.color }} />{p.label.replace(/ \(.*\)$/, '')}</dt><dd>{day.people[i]}</dd></div>)}
          {two && day.together && <div><dt><i className="tog" />Together</dt><dd>{day.together}{day.maybe && ', if nobody is called out'}</dd></div>}
        </dl>
      </div>
    </section>
  )
}

const CSS = `
.gl{--tog:#E58C8A;background:var(--card);border:1px solid var(--line);border-radius:var(--r-20);overflow:hidden;color:var(--ink)}
.gl-scroll{overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}
.gl-scroll::-webkit-scrollbar{display:none}
.gl-in{position:relative;padding:0 0 14px;overflow:clip}
.gl-days{display:flex}
.gl-days button{position:relative;flex:none;width:${W}px;height:62px;padding:10px 0 0;border:0;background:none;font:inherit;color:var(--ink);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px}
.gl-days small{font-size:11px;line-height:14px;color:var(--ink-soft)}
.gl-days b{width:30px;height:30px;border-radius:999px;display:grid;place-items:center;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.gl-days b.now{box-shadow:inset 0 0 0 1.5px var(--clay)}
.gl-days button[aria-pressed=true] b{background:var(--btn);color:var(--btn-ink);box-shadow:none}
/* The whole column of a day can be tapped, trips too. */
.gl-days button::after{content:"";position:absolute;inset:0 0 auto;height:400px}
.gl-days button[aria-pressed=true]::after{background:var(--clay-tint)}
.gl-days small,.gl-days b{position:relative;z-index:1}
.gl-lanes{position:relative;pointer-events:none}
.gl-row+.gl-row{margin-top:10px}
.gl-row p{position:sticky;left:14px;width:max-content;margin:0 0 4px;font-size:12px;font-weight:600;color:var(--ink-soft);display:flex;align-items:center;gap:6px}
.gl i{width:8px;height:8px;border-radius:99px;background:var(--pc);flex:none}
.gl i.tog{background:var(--tog)}
.gl-lane{position:relative;height:28px;background:linear-gradient(var(--line),var(--line)) center/100% 1px no-repeat}
.gl-lane>span{position:absolute;top:0;height:28px;box-sizing:border-box;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:650;white-space:nowrap;overflow:hidden;color:var(--ink)}
.gl-lane>.gl-bar{background:color-mix(in srgb,var(--pc) 42%,var(--card))}
.gl-lane>.gl-sb{background:var(--card);border:1.5px dashed var(--honey);font-weight:600}
.gl-lane>.gl-none{background:var(--card);color:var(--ink-soft);font-weight:400;justify-content:flex-start;overflow:visible;border:1px dashed var(--line-2)}
.gl-none em{position:sticky;left:14px;font-style:normal;padding:0 10px}
.gl-lane>.gl-tog{top:9px;height:10px;border-radius:99px;background:color-mix(in srgb,var(--tog) 55%,var(--card))}
.gl-lane>.gl-heart{color:#B23A3C;font-size:15px}
.gl-info{border-top:1px solid var(--line);padding:14px 16px 16px}
.gl-info>b{font-size:15px;font-weight:650}
.gl-info dl{margin:8px 0 0;display:grid;gap:8px}
.gl-info dl div{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px;font-size:15px;line-height:1.45}
.gl-info dt{display:flex;align-items:center;gap:7px;color:var(--ink-soft);align-self:start}
.gl-info dd{margin:0;font-variant-numeric:tabular-nums}
@media (min-width:760px){.gl-info dl div{grid-template-columns:130px 1fr}}
`
