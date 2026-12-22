// Draws one pose from moves.ts as a small picture.
import type { Frame, Gear, P } from './moves'

const SKIN = '#D99A74', SKIN2 = '#B97E5B', SHIRT = '#2F6FA8', SHORT = '#223A5E', SHORT2 = '#182B47', HAIR = '#3A2A22', IRON = '#5B6776', PAD = '#C9B7A3'
// The knee or elbow between two points, for two bones of these lengths.
function joint(a: P, b: P, l1: number, l2: number, way: number): P {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(l1 + l2 - 0.01, Math.max(1, Math.hypot(dx, dy))), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  const u = [dx / Math.hypot(dx, dy || 0.001), dy / Math.hypot(dx || 0.001, dy)]
  return [a[0] + u[0] * k + u[1] * h * way, a[1] + u[1] * k - u[0] * h * way]
}
const L = ({ a, b, w, c }: { a: P; b: P; w: number; c: string }) => <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={w} strokeLinecap="round" />

export default function Figure({ frame, title }: { frame: Frame; title: string }) {
  const { pose: p, gear = [] } = frame
  const arm = (s: P, h: P, way: number, far = false, key = 'a') => { const e = joint(s, h, 13.5, 13.5, way); return <g key={key}><L a={s} b={e} w={6.5} c={far ? SKIN2 : SKIN} /><L a={e} b={h} w={5.5} c={far ? SKIN2 : SKIN} /></g> }
  const leg = (h: P, f: P, way: number, toe: P, far = false, key = 'l') => { const k = joint(h, f, 19.5, 19.5, way); return <g key={key}><L a={k} b={f} w={7} c={far ? SKIN2 : SKIN} /><L a={h} b={k} w={9.5} c={far ? SHORT2 : SHORT} /><L a={f} b={toe} w={5} c={HAIR} /></g> }
  const mirror = ([x, y]: P): P => [120 - x, y]
  const spot = (g: Gear): P[] => (g.at === 'hand' ? (p.front ? [p.hand, mirror(p.hand)] : [p.hand]) : g.at === 'sh' ? [[p.sh[0] - 3, p.sh[1] + 1]] : g.at === 'hip' ? [[p.hip[0], p.hip[1] - 8]] : [g.a!])
  const draw = (g: Gear, i: number) => {
    if (g.k === 'pad') return <L key={i} a={g.a!} b={g.b!} w={g.w ?? 6} c={g.w ? '#E9DCCB' : PAD} />
    if (g.k === 'line') return <L key={i} a={g.a!} b={g.b!} w={3} c="#9AA5B1" />
    if (g.k === 'bar') return <L key={i} a={g.a!} b={g.b!} w={3} c={IRON} />
    if (g.k === 'cable') return <g key={i}>{(g.at ? spot(g).map((s, j): [P, P] => [s, j ? mirror(g.a!) : g.a!]) : [[g.a!, g.b!] as [P, P]]).map(([a, b], j) => <line key={j} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={IRON} strokeWidth={1.2} />)}</g>
    return <g key={i}>{spot(g).map(([x, y], j) => (g.k === 'plate'
      ? <g key={j}><circle cx={x} cy={y} r={g.r ?? 10} fill={IRON} /><circle cx={x} cy={y} r={(g.r ?? 10) * 0.32} fill="#DDE3EA" /></g>
      : <g key={j}><rect x={x - 7} y={y - 2} width={14} height={4} rx={1} fill="#8A95A3" /><rect x={x - 8.5} y={y - 4.5} width={5} height={9} rx={1.5} fill={IRON} /><rect x={x + 3.5} y={y - 4.5} width={5} height={9} rx={1.5} fill={IRON} /></g>))}</g>
  }
  const back = gear.filter(g => ['pad', 'line', 'cable'].includes(g.k)), front = gear.filter(g => !['pad', 'line', 'cable'].includes(g.k))
  const len = Math.hypot(p.sh[0] - p.hip[0], p.sh[1] - p.hip[1]) || 1
  const head: P = p.head ?? [p.sh[0] + ((p.sh[0] - p.hip[0]) / len) * 11.5, p.sh[1] + ((p.sh[1] - p.hip[1]) / len) * 11.5]
  const mid: P = [(p.sh[0] + p.hip[0]) / 2, (p.sh[1] + p.hip[1]) / 2 + (p.bow ?? 0) * 2]
  const toe = p.toe ?? [p.foot[0] + 7, p.foot[1] + 2] as P
  return (
    <svg viewBox="0 -5 120 105" role="img" aria-label={title}>
      <line x1="4" y1="95.5" x2="116" y2="95.5" stroke="#D8C9B8" strokeWidth="1.5" strokeLinecap="round" />
      {back.map(draw)}
      {p.front ? (() => {
        const s: P = [p.sh[0] + 7.5, p.sh[1] + 1], h: P = [p.hip[0] + 4.5, p.hip[1]], t: P = [p.foot[0] + 3, p.foot[1] + 2]
        return <>
          {leg(h, p.foot, 1, t)}{leg(mirror(h), mirror(p.foot), -1, mirror(t), false, 'l2')}
          <path d={`M${p.sh[0] - 8} ${p.sh[1]}H${p.sh[0] + 8}L${p.hip[0] + 5} ${p.hip[1]}H${p.hip[0] - 5}Z`} fill={SHIRT} stroke={SHIRT} strokeWidth={5} strokeLinejoin="round" />
          <circle cx={head[0]} cy={head[1]} r={7} fill={SKIN} /><path d={`M${head[0] - 7} ${head[1]}a7 7 0 0 1 14 0q-7 -4 -14 0`} fill={HAIR} />
          {front.filter(g => g.k === 'bar').map(draw)}
          {arm(s, p.hand, p.hand[1] < p.sh[1] ? -1 : 1)}{arm(mirror(s), mirror(p.hand), p.hand[1] < p.sh[1] ? 1 : -1, false, 'a2')}
          {front.filter(g => g.k !== 'bar').map(draw)}
        </>
      })() : <>
        {p.hand2 && arm(p.sh, p.hand2, p.eb2 ?? 1, true, 'a2')}
        {p.foot2 && leg(p.hip, p.foot2, p.kb2 ?? 1, p.toe2 ?? [p.foot2[0] + 7, p.foot2[1] + 2], true, 'l2')}
        {front.filter(g => g.at === 'sh').map(draw)}
        {leg(p.hip, p.foot, p.kb ?? 1, toe)}
        <path d={`M${p.hip[0]} ${p.hip[1]}Q${mid[0]} ${mid[1]} ${p.sh[0]} ${p.sh[1]}`} fill="none" stroke={SHIRT} strokeWidth={12} strokeLinecap="round" />
        <circle cx={head[0]} cy={head[1]} r={7} fill={SKIN} />
        <circle cx={head[0]} cy={head[1]} r={7} fill={HAIR} clipPath="inset(0 0 55% 0)" />
        {arm(p.sh, p.hand, p.eb ?? 1)}
        {front.filter(g => g.at !== 'sh').map(draw)}
      </>}
    </svg>
  )
}
