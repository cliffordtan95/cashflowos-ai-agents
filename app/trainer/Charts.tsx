'use client'
// 📊 The readiness ring, the small dials and the "My data" charts. Plain SVG, no library.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { Level, Point } from '@/lib/trainer-score'

const dayName = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
export const hm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` }
const WORD: Record<Level, string> = { green: 'Ready', amber: 'Go steady', red: 'Run down' }
export const levelOfScore = (s: number): Level => (s >= 70 ? 'green' : s >= 45 ? 'amber' : 'red')

// A ring that fills from the top. It draws itself once, unless the phone asks for less motion.
function Arc({ size, width, share, color }: { size: number; width: number; share: number; color: string }) {
  const r = (size - width) / 2, len = 2 * Math.PI * r, v = Math.min(1, Math.max(0, share))
  const [on, setOn] = useState(false)
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t) }, [])
  return (
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={width} className="tk" />
      {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={width} strokeLinecap="round" stroke={color} className="fill"
        strokeDasharray={len} strokeDashoffset={on ? len * (1 - v) : len} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
    </svg>
  )
}
export function Ring({ score, level }: { score: number | null; level: Level | null }) {
  return (
    <div className="dt-ring" role="img" aria-label={score === null ? 'Readiness: no score yet' : `Readiness ${score} of 100, ${WORD[level!]}`}>
      <Arc size={168} width={13} share={(score ?? 0) / 100} color={`var(--lv-${level ?? 'none'})`} />
      <div><strong>{score ?? '–'}</strong><span>{level ? WORD[level] : 'Readiness'}</span></div>
    </div>
  )
}
export function Dial({ name, value, of, share, color, onClick }: { name: string; value: string; of: string; share: number; color: string; onClick: () => void }) {
  return (
    <button type="button" className="dt-dial" onClick={onClick} aria-label={`${name}: ${value} ${of}. Open My data.`}>
      <span className="dt-dw"><Arc size={76} width={7} share={share} color={color} /><b>{value}</b></span>
      <span className="dt-dn">{name}</span><small>{of}</small>
    </button>
  )
}

// ---------------------------------------------------------------- charts
const W = 320, H = 132, L = 38, R = 4, T = 8, B = 20 // room for the axis numbers and the days
type Bar = { from: number; to: number; color: string }
type ChartProps = {
  title: string; days: Point[]; pick: number | null; setPick: (i: number | null) => void
  has: (p: Point) => boolean; bars?: (p: Point) => Bar[]; line?: { of: (p: Point) => number | null; color: string }
  lo: number; hi: number; ticks: [number, string][]; goal?: { at: number; text: string } | null
  value: (p: Point) => ReactNode; say: (p: Point) => string; note: string | null; empty: string; legend?: [string, string][]; flip?: boolean
}
function Chart(c: ChartProps) {
  const box = useRef<HTMLDivElement>(null)
  const n = c.days.length, slot = (W - L - R) / n, bw = Math.min(20, slot - 2)
  const y = (v: number) => { const s = (Math.min(c.hi, Math.max(c.lo, v)) - c.lo) / (c.hi - c.lo); return c.flip ? T + s * (H - T - B) : H - B - s * (H - T - B) }
  const mid = (i: number) => L + slot * (i + 0.5)
  let latest = -1; c.days.forEach((p, i) => { if (c.has(p)) latest = i })
  const i = c.pick ?? latest, p = i >= 0 ? c.days[i] : null
  const at = (e: PointerEvent) => { const b = box.current!.getBoundingClientRect(); c.setPick(Math.min(n - 1, Math.max(0, Math.floor((((e.clientX - b.left) / b.width) * W - L) / slot)))) }
  const key = (e: KeyboardEvent) => { const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (step) { e.preventDefault(); c.setPick(Math.min(n - 1, Math.max(0, i + step))) } }
  // A line stops where a day is missing, so it never invents one.
  const runs: [number, number][][] = [[]]
  if (c.line) c.days.forEach((d, k) => { const v = c.line!.of(d); if (v === null) runs.push([]); else runs[runs.length - 1].push([mid(k), y(v)]) })
  return (
    <section className="tr-card dt-chart">
      <header><h2>{c.title}</h2>{p && <span>{dayName(p.date)}</span>}</header>
      {latest < 0 ? <p className="tr-note">{c.empty}</p> : <>
        <p className="dt-val">{p && c.has(p) ? c.value(p) : <em>Not logged</em>}</p>
        <div ref={box} className="dt-plot" tabIndex={0} role="slider" aria-label={`${c.title}, day by day`} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i}
          aria-valuetext={p ? `${dayName(p.date)}: ${c.has(p) ? c.say(p) : 'not logged'}` : ''} onKeyDown={key} onPointerDown={at} onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) at(e) }}>
          <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            {c.ticks.map(([v, t]) => <g key={t}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="gl" /><text x={L - 6} y={y(v) + 3.5} textAnchor="end">{t}</text></g>)}
            {i >= 0 && <rect x={L + slot * i} y={T - 4} width={slot} height={H - T - B + 4} rx={4} className="sel" />}
            {c.bars && c.days.map((d, k) => c.has(d) && c.bars!(d).filter(b => b.to > b.from).map((b, j, all) => {
              const y1 = y(c.flip ? b.from : b.to), y2 = y(c.flip ? b.to : b.from) - (j > 0 && !c.flip ? 2 : 0), h = Math.max(2, y2 - y1), r = Math.min(4, bw / 2, h / 2), x = mid(k) - bw / 2, top = j === all.length - 1
              return c.flip ? <rect key={`${k}${j}`} x={x} y={y1} width={bw} height={h} rx={r} fill={b.color} opacity={c.pick === null || k === i ? 1 : 0.55} />
                : <path key={`${k}${j}`} fill={b.color} opacity={c.pick === null || k === i ? 1 : 0.55} d={top ? `M${x} ${y1 + h}V${y1 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y1 + h}Z` : `M${x} ${y1}h${bw}v${h}h${-bw}Z`} />
            }))}
            {c.days.map((d, k) => !c.has(d) && !c.line && <line key={k} x1={mid(k) - Math.min(4, bw / 2)} x2={mid(k) + Math.min(4, bw / 2)} y1={H - B - 1} y2={H - B - 1} className="gap" />)}
            {c.line && runs.map((r, k) => r.length > 1 && <polyline key={k} points={r.map(q => q.join()).join(' ')} fill="none" stroke={c.line!.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
            {c.line && c.days.map((d, k) => { const v = c.line!.of(d); return v !== null && <circle key={k} cx={mid(k)} cy={y(v)} r={k === i ? 5 : n > 7 ? 3 : 4} fill={c.line!.color} className="dot" /> })}
            {c.goal && <><line x1={L} x2={W - R} y1={y(c.goal.at)} y2={y(c.goal.at)} className="goal" /></>}
            {c.days.map((d, k) => (n <= 7 || (n - 1 - k) % 7 === 0) && <text key={d.date} x={mid(k)} y={H - 5} textAnchor={n > 7 && k === n - 1 ? 'end' : 'middle'} dx={n > 7 && k === n - 1 ? slot / 2 : 0} className={k === i ? 'on' : ''}>{n <= 7 ? dayName(d.date).slice(0, 3) : dayName(d.date).split(' ').slice(1).join(' ')}</text>)}
          </svg>
        </div>
        {(c.legend || c.goal) && <p className="dt-key">{c.legend?.map(([t, col]) => <span key={t}><i style={{ background: col }} />{t}</span>)}{c.goal && <span><i className="dash" />{c.goal.text}</span>}</p>}
        {c.note && <p className="tr-note">{c.note}</p>}
      </>}
    </section>
  )
}

const mean = (v: (number | null)[]) => { const x = v.filter((n): n is number => n !== null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null }
const clockAt = (m: number) => { const t = (Math.round(m) + 12 * 60) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
export default function Trends({ points, protein, children }: { points: Point[]; protein: number | null; children?: ReactNode }) {
  const [n, setN] = useState(7)
  const [pick, setPick] = useState<number | null>(null)
  const days = points.slice(-n), all = { days, pick, setPick }
  const slept = days.filter(p => p.night !== null), avgSleep = mean(slept.map(p => p.night! + p.nap)), avgScore = mean(days.map(p => p.score))
  const ate = days.filter(p => p.protein !== null), pulses = days.flatMap(p => (p.pulse ? [p.pulse] : []))
  const beds = slept.map(p => p.bed![0]), spread = beds.length >= 3 ? (Math.max(...beds) - Math.min(...beds)) / 60 : null
  const pLo = pulses.length ? Math.floor((Math.min(...pulses) - 4) / 10) * 10 : 50, pHi = pulses.length ? Math.max(pLo + 20, Math.ceil((Math.max(...pulses) + 4) / 10) * 10) : 80
  const aim = (p: Point) => p.goal ?? protein ?? 0
  const pTop = Math.max(protein ?? 0, ...ate.map(p => p.protein!), 60), pMax = Math.ceil(pTop / 50) * 50, sMax = Math.max(9, ...slept.map(p => p.night! + p.nap)) > 9 ? 15 : 9
  const busy = days.some(p => p.train + p.work > 0)
  const count = (k: number, what: string) => `${k} of ${n} days ${what}.`
  return (
    <div className="dt">
      <div className="dt-range seg" role="group" aria-label="How many days">{[7, 28].map(x => <button key={x} type="button" aria-pressed={n === x} onClick={() => { setN(x); setPick(null) }}>{x === 7 ? '7 days' : '4 weeks'}</button>)}</div>
      <Chart {...all} title="Readiness" has={p => p.score !== null} lo={0} hi={100} ticks={[[0, '0'], [50, '50'], [100, '100']]}
        bars={p => [{ from: 0, to: p.score!, color: `var(--lv-${levelOfScore(p.score!)})` }]}
        value={p => <>{p.score}<small>{WORD[levelOfScore(p.score!)]}</small></>} say={p => `${p.score} of 100, ${WORD[levelOfScore(p.score!)]}`}
        legend={[['Ready, 70+', 'var(--lv-green)'], ['Go steady', 'var(--lv-amber)'], ['Run down, under 45', 'var(--lv-red)']]}
        note={avgScore === null ? null : `Average ${Math.round(avgScore)}. ${count(days.filter(p => p.score !== null).length, 'have a score')}`} empty="Log a sleep to get your first score." />
      <Chart {...all} title="Sleep" has={p => p.night !== null || p.nap > 0} lo={0} hi={sMax} ticks={sMax === 9 ? [[0, '0h'], [3, '3h'], [6, '6h'], [9, '9h']] : [[0, '0h'], [5, '5h'], [10, '10h'], [15, '15h']]}
        bars={p => [{ from: 0, to: p.night ?? 0, color: 'var(--c-sleep)' }, { from: p.night ?? 0, to: (p.night ?? 0) + p.nap, color: 'var(--c-nap)' }]}
        goal={{ at: 7.5, text: 'Aim, 7h 30m' }} legend={[['Main sleep', 'var(--c-sleep)'], ['Naps', 'var(--c-nap)']]}
        value={p => <>{hm((p.night ?? 0) + p.nap)}{p.nap > 0 && p.night !== null && <small>with {hm(p.nap)} of naps</small>}</>} say={p => hm((p.night ?? 0) + p.nap)}
        note={avgSleep === null ? null : `Average ${hm(avgSleep)}. ${count(slept.length, 'have a main sleep logged')}`} empty="Tap “Going to sleep” and “I’m up”, or let your iPhone log it." />
      <Chart {...all} flip title="Bed and wake times" has={p => p.bed !== null} lo={0} hi={1800} ticks={[[0, '12:00'], [480, '20:00'], [960, '04:00'], [1440, '12:00']]}
        bars={p => [{ from: p.bed![0], to: p.bed![1], color: 'var(--c-sleep)' }]}
        value={p => <>{clockAt(p.bed![0])}–{clockAt(p.bed![1])}</>} say={p => `${clockAt(p.bed![0])} to ${clockAt(p.bed![1])}`}
        note={spread === null ? 'The clock is where you were. Three nights show how steady your bedtime is.' : spread <= 2 ? `Your bedtimes are within ${hm(spread)}. That is steady for crew.` : `Your bedtimes are up to ${hm(spread)} apart. Flying does that. Keep free nights close to each other.`} empty="Your main sleeps show here, on the clock where you were." />
      <Chart {...all} title="Effort" has={() => busy} lo={0} hi={100} ticks={[[0, '0'], [50, '50'], [100, '100']]}
        bars={p => [{ from: 0, to: p.train, color: 'var(--c-train)' }, { from: p.train, to: p.train + p.work, color: 'var(--c-work)' }]} legend={[['Workouts', 'var(--c-train)'], ['Flying', 'var(--c-work)']]}
        value={p => <>{p.train + p.work}<small>{[p.train && `workout ${p.train}`, p.work && `flying ${p.work}`].filter(Boolean).join(', ') || 'no workout or flight'}</small></>} say={p => `${p.train + p.work} of 100`}
        note="An estimate from your workout length and how hard it felt, and your working hours on board and how heavy they were." empty="Your workouts and flights show here." />
      <details className="tr-card dt-table dt-raise">
        <summary>How do I raise my effort?</summary>
        <p><b>Workouts: about 1 point a minute.</b> 50 minutes gives 50 points, 30% more if it felt hard and 20% less if it felt easy. Put in when you started and finished, so all your minutes count.</p>
        <p><b>To raise it safely,</b> change one thing at a time: add weight when an exercise says “Go up next time”, add one set, or add a 20-minute walk. Do it on days off when Readiness is 70 or more.</p>
        <p><b>Flying: about 5 points for each hour you work on board.</b> Your crew rest doesn’t count if you enter its times. A duty you rate Heavy under “How was it?” counts 40% more, and a Light one 30% less.</p>
        <p><b>Don’t try to raise flying.</b> It shows what work already took from you. After a big flying day, a small workout score is the right one.</p>
      </details>
      {protein !== null && <Chart {...all} title="Protein" has={p => p.protein !== null} lo={0} hi={pMax} ticks={[[0, '0'], [pMax / 2, String(pMax / 2)], [pMax, `${pMax}g`]]}
        bars={p => [{ from: 0, to: p.protein!, color: 'var(--c-food)' }]} goal={{ at: protein, text: `Target, ${protein} g` }}
        value={p => <>{p.protein} g<small>of {aim(p)} g{p.goal ? ', travel day' : ''}</small></>} say={p => `${p.protein} of ${aim(p)} grams${p.goal ? ', travel day' : ''}`}
        note={ate.length ? `On target ${ate.filter(p => p.protein! >= aim(p) * 0.9).length} of ${ate.length} logged ${ate.length === 1 ? 'day' : 'days'}.` : null} empty="Add food on Today and it shows here." />}
      <Chart {...all} title="Resting pulse" has={p => p.pulse !== null} lo={pLo} hi={pHi} ticks={[[pLo, String(pLo)], [(pLo + pHi) / 2, String((pLo + pHi) / 2)], [pHi, String(pHi)]]}
        line={{ of: p => p.pulse, color: 'var(--c-pulse)' }} value={p => <>{p.pulse}<small>beats a minute</small></>} say={p => `${p.pulse} beats a minute`}
        note="Lower than usual often means well rested. Higher can mean tired, unwell or alcohol." empty="Optional. Count your pulse below, right after a long sleep." />
      {children}
      <details className="tr-card dt-table">
        <summary>See the numbers as a table</summary>
        <div><table><thead><tr>{['Day', 'Ready', 'Sleep', 'Effort', ...(protein !== null ? ['Protein'] : []), 'Pulse'].map(x => <th key={x} scope="col">{x}</th>)}</tr></thead>
          <tbody>{[...days].reverse().map(p => <tr key={p.date}><th scope="row">{dayName(p.date)}</th><td>{p.score ?? '–'}</td><td>{p.night !== null || p.nap ? hm((p.night ?? 0) + p.nap) : '–'}</td><td>{p.train + p.work || '–'}</td>{protein !== null && <td>{p.protein ?? '–'}</td>}<td>{p.pulse ?? '–'}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  )
}
