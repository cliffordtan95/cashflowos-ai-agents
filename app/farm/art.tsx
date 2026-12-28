// 🎨 Every drawing on the farm, made of simple shapes. Plants stand in a 64 x 64 box with their feet at y = 58.
const G = '#2F8F5B', GD = '#1F6B43', R = '#D8343A', RD = '#A81F27', Y = '#F5BE3B', W = '#FFFFFF', B = '#7A4A2B'
const leafy = <path d="M32 58V34M32 50q-10-1-13-10 11-1 13 10M32 45q9-2 12-11-11 0-12 11" fill={G} stroke={GD} strokeWidth="2" strokeLinejoin="round" />
const pine = (c = G) => <><rect x="28" y="50" width="8" height="9" fill={B} /><path d="M32 6L46 26H40L51 40H44L55 53H9L20 40H13L24 26H18Z" fill={c} /></>
const starAt = (x: number, y: number, r: number, c = Y) => <path fill={c} d={`M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; return `${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}` }).join('L')}Z`} />
const flower = (c: string, d: string, n = 6, r = 14, y = 22) => <>{leafy}{Array.from({ length: n }, (_, i) => <ellipse key={i} cx="32" cy={y - r * 0.62} rx={r * 0.36} ry={r * 0.62} fill={i % 2 ? c : d} transform={`rotate(${(360 / n) * i} 32 ${y})`} />)}<circle cx="32" cy={y} r={r * 0.32} fill={Y} /></>
const gift = (x: number, y: number, s: number, c: string, d: string) => <g transform={`translate(${x} ${y}) scale(${s})`}><rect x="0" y="6" width="20" height="16" rx="2" fill={c} /><rect x="-1" y="3" width="22" height="6" rx="1.5" fill={c} /><path d="M10 3v19M-1 9h22" stroke={d} strokeWidth="3" /><path d="M10 3q-8-8-7 0h14q1-8-7 0" fill="none" stroke={d} strokeWidth="2.4" /></g>
const lamp = (x: number, y: number, s: number) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M0-9v5M0 8v8" stroke={Y} strokeWidth="2" /><ellipse rx="9" ry="7.5" fill={R} /><path d="M-3.5-7q-3 7 0 14M3.5-7q3 7 0 14" stroke={Y} strokeWidth="1" fill="none" /><rect x="-4" y="-8.5" width="8" height="2.5" fill={Y} /><rect x="-4" y="6" width="8" height="2.5" fill={Y} /></g>

const PLANT: Record<string, React.ReactNode> = {
  candy: <><g transform="rotate(-8 32 40)"><path d="M26 58V22a10 10 0 0 1 20 0v5" fill="none" stroke={W} strokeWidth="9" strokeLinecap="round" /><path d="M26 58V22a10 10 0 0 1 20 0v5" fill="none" stroke={R} strokeWidth="9" strokeDasharray="6 7" /></g><path d="M18 46q9-5 14 1 5-6 13-1-6 8-13 2-7 6-14-2" fill={G} /><circle cx="32" cy="47" r="3.5" fill={Y} /></>,
  holly: <><path d="M32 36Q26 24 14 24q1 6-4 9 6 3 6 9 10 2 16-6M32 36q6-12 18-12-1 6 4 9-6 3-6 9-10 2-16-6" fill={G} stroke={GD} strokeWidth="2" /><path d="M32 58V38" stroke={GD} strokeWidth="3" /><circle cx="26" cy="38" r="6" fill={R} /><circle cx="38" cy="38" r="6" fill={R} /><circle cx="32" cy="29" r="6" fill={R} /><circle cx="30" cy="27" r="1.6" fill={W} /><circle cx="24" cy="36" r="1.6" fill={W} /><circle cx="36" cy="36" r="1.6" fill={W} /></>,
  ginger: <><path d="M32 6a12 12 0 0 1 9 20q12-1 12 5t-12 6l5 15q0 7-6 6t-8-11q-2 10-8 11t-6-6l5-15q-12 0-12-6t12-5A12 12 0 0 1 32 6" fill="#B87333" stroke="#8F5524" strokeWidth="1.5" /><circle cx="28" cy="16" r="1.8" fill="#3B2314" /><circle cx="36" cy="16" r="1.8" fill="#3B2314" /><path d="M27 20q5 5 10 0M14 32q3-3 5 1M50 32q-3-3-5 1M22 53q4 2 6-2M42 53q-4 2-6-2" stroke={W} strokeWidth="2" fill="none" strokeLinecap="round" /><circle cx="32" cy="31" r="2.2" fill={R} /><circle cx="32" cy="39" r="2.2" fill={G} /></>,
  present: <>{leafy}{gift(20, 34, 1.15, R, Y)}{gift(7, 20, 0.85, '#2E7FB8', W)}{gift(38, 16, 0.95, '#2E9E63', Y)}</>,
  poin: <>{leafy}{[0, 60, 120, 180, 240, 300].map(a => <path key={a} d="M32 24q-9-9 0-20 9 11 0 20" fill={R} transform={`rotate(${a} 32 24)`} />)}{[30, 90, 150, 210, 270, 330].map(a => <path key={a} d="M32 24q-5-6 0-13 5 7 0 13" fill={RD} transform={`rotate(${a} 32 24)`} />)}<circle cx="30" cy="23" r="2.2" fill={Y} /><circle cx="34" cy="23" r="2.2" fill={Y} /><circle cx="32" cy="26.5" r="2.2" fill={Y} /></>,
  sock: <><path d="M32 58V14M32 18H14M32 18h18" stroke={B} strokeWidth="4" strokeLinecap="round" fill="none" />{[[8, 20, R], [36, 20, G], [22, 30, '#2E7FB8']].map(([x, y, c]) => <g key={String(x)} transform={`translate(${x} ${y})`}><path d="M4 4h11v13q8 2 7 7-1 4-9 3Q3 26 4 18Z" fill={c as string} /><rect x="2" y="0" width="15" height="6" rx="3" fill={W} /></g>)}</>,
  tree: <>{pine()}<path d="M20 27q12 6 24 0M14 41q18 8 36 0" stroke={Y} strokeWidth="2" fill="none" />{[[27, 21, R], [38, 34, '#4C9BE0'], [24, 36, Y], [18, 49, R], [33, 48, Y], [46, 49, '#4C9BE0']].map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="3" fill={c as string} />)}{starAt(32, 7, 7)}</>,
  pudding: <><path d="M10 36a22 21 0 0 0 44 0Z" fill="#6B3A22" /><path d="M10 37a22 21 0 0 1 44 0q-4 8-9 2-4 9-10 2-6 7-10-1-6 7-15-3" fill={W} stroke="#E4DCD2" /><path d="M31 16q-9-7-14 0 7 5 14 0M33 16q9-7 14 0-7 5-14 0" fill={G} /><circle cx="32" cy="16" r="4.5" fill={R} />{[[22, 48], [33, 50], [42, 46]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.8" fill="#2C160C" />)}</>,
  star: <>{leafy}<circle cx="32" cy="22" r="20" fill="#FFE9A8" opacity=".6" />{starAt(32, 22, 18)}{starAt(32, 22, 9, '#FFF0BF')}</>,
  mandarin: <><rect x="29" y="40" width="6" height="19" fill={B} /><circle cx="32" cy="26" r="21" fill={G} />{[[24, 18], [38, 15], [44, 28], [31, 28], [20, 32], [37, 39]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="#F58A1F" />)}</>,
  berry: <>{leafy}{[[20, 40], [42, 38], [32, 50]].map(([x, y]) => <g key={x}><path d={`M${x - 8} ${y - 7}q8-5 16 0 1 10-8 16-9-6-8-16`} fill={R} /><path d={`M${x - 6} ${y - 9}l6 4 6-4`} stroke={G} strokeWidth="3" fill="none" /></g>)}</>,
  plum: <><path d="M30 58Q28 40 34 30T46 8M32 36Q20 32 16 18" stroke={B} strokeWidth="4" fill="none" strokeLinecap="round" />{[[46, 10], [38, 22], [17, 18], [24, 32], [36, 40]].map(([x, y]) => <g key={x}>{[0, 72, 144, 216, 288].map(a => <circle key={a} cx={x} cy={y - 4.5} r="4" fill="#F08CA6" transform={`rotate(${a} ${x} ${y})`} />)}<circle cx={x} cy={y} r="2" fill={Y} /></g>)}</>,
  tulip: <>{leafy}<path d="M20 12l6 5 6-8 6 8 6-5q4 24-12 24T20 12" fill="#E8619A" /></>,
  bamboo: <>{[[22, 14], [32, 6], [42, 18]].map(([x, y]) => <g key={x}><path d={`M${x} 56V${y}`} stroke="#4FA866" strokeWidth="7" strokeLinecap="round" /><path d={`M${x - 4} ${y + 13}h8M${x - 4} ${y + 26}h8`} stroke={GD} strokeWidth="1.5" /></g>)}<rect x="15" y="40" width="34" height="8" rx="2" fill={R} /><circle cx="32" cy="44" r="4" fill={Y} /></>,
  sun: <>{leafy}{Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="32" cy="9" rx="4" ry="8" fill={Y} transform={`rotate(${i * 30} 32 22)`} />)}<circle cx="32" cy="22" r="9" fill="#6B3A22" /></>,
  lantern: <><path d="M32 58V14M32 18H14M32 18h18M32 32H20" stroke={B} strokeWidth="4" strokeLinecap="round" fill="none" />{lamp(14, 32, 0.95)}{lamp(50, 32, 0.95)}{lamp(32, 44, 0.95)}</>,
  pumpkin: <><path d="M32 26q1-9 8-11" stroke={GD} strokeWidth="4" fill="none" /><ellipse cx="20" cy="42" rx="12" ry="15" fill="#E57A1F" /><ellipse cx="44" cy="42" rx="12" ry="15" fill="#E57A1F" /><ellipse cx="32" cy="42" rx="12" ry="17" fill="#F59332" /></>,
  rose: flower('#E0466A', '#C22F55', 8, 17),
}
export const Plant = ({ id, stage = 3 }: { id: string; stage?: number }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    {stage === 0 ? <g fill="#5B3520"><ellipse cx="22" cy="54" rx="5" ry="3" /><ellipse cx="42" cy="54" rx="5" ry="3" /><path d="M32 56v-7q-6 0-7-5 7-1 7 5 1-7 8-6-1 6-8 6" fill={G} /></g>
      : stage === 1 ? <g transform="translate(9.6 17.4) scale(.7)">{leafy}</g>
        : stage === 2 ? <g transform="translate(14.4 26.1) scale(.55)" style={{ filter: 'saturate(.55)' }}>{PLANT[id]}</g> : PLANT[id]}
  </svg>
)

// 🐺 Ginger the husky, sitting. `hat` = Santa hat, otherwise a red scarf. Feet at 0,0.
export const Husky = ({ x, y, s = 1, hat, flip, cls = '' }: { x: number; y: number; s?: number; hat?: boolean; flip?: boolean; cls?: string }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}><g className={cls}>
    <path className="wag" d="M15-9q17 1 15-15-1-9-9-7 5 8-2 11-5 2-8 3" fill="#5D6B7C" stroke="#F3F6F9" strokeWidth="1.5" />
    <path d="M-17 0q-4-26 8-36h18q12 10 8 36Z" fill="#5D6B7C" />
    <path d="M-9 0q-4-22 9-31Q13-22 9 0Z" fill="#F7F9FB" /><ellipse cx="-9" cy="-2" rx="6.5" ry="4" fill="#F7F9FB" /><ellipse cx="9" cy="-2" rx="6.5" ry="4" fill="#F7F9FB" />
    <path d="M-17-51l-2-20 14 10M17-51l2-20-14 10" fill="#4B5868" stroke="#4B5868" strokeWidth="2" strokeLinejoin="round" /><path d="M-15-56l-1-10 7 6M15-56l1-10-7 6" fill="#EBB3AE" />
    <path d="M0-66q19 0 19 17T0-30t-19-19T0-66" fill="#5D6B7C" />
    <path d="M0-30q-17-1-17-14 0-9 7-10 7 0 10 8 3-8 10-8 7 1 7 10 0 13-17 14" fill="#F7F9FB" /><circle cx="-8" cy="-56.5" r="2" fill="#F7F9FB" /><circle cx="8" cy="-56.5" r="2" fill="#F7F9FB" />
    <g className="eyes"><ellipse cx="-8" cy="-49" rx="3" ry="3.4" fill="#3E9BE0" /><ellipse cx="8" cy="-49" rx="3" ry="3.4" fill="#3E9BE0" /><circle cx="-8" cy="-49" r="1.7" fill="#16202B" /><circle cx="8" cy="-49" r="1.7" fill="#16202B" /><circle cx="-7.2" cy="-50.2" r=".8" fill={W} /><circle cx="8.8" cy="-50.2" r=".8" fill={W} /></g>
    <path d="M-3.5-42q3.5-2 7 0-1 4-3.5 4t-3.5-4" fill="#1D2630" /><path d="M0-38v2M-5-36q2.5 2.5 5 0 2.5 2.5 5 0" stroke="#1D2630" strokeWidth="1.4" fill="none" strokeLinecap="round" /><path d="M-2-34.5h4v3q-2 3-4 0Z" fill="#EE7F88" />
    <path d="M-15-32q15 8 30 0l1 5q-16 9-32 0Z" fill={R} />{hat ? <circle cy="-24" r="3" fill={Y} /> : <path d="M5-27l9 13-7 2-6-13Z" fill={RD} />}
    {hat && <><path d="M-14-62q4-18 20-19 12 0 14 12-7-5-9 0l3 7Z" fill={R} /><path d="M-16-61q16-8 32 0" stroke={W} strokeWidth="6" strokeLinecap="round" fill="none" /><circle cx="20" cy="-67" r="4.5" fill={W} /></>}
  </g></g>
)

// 🎅 Santa, standing. Feet at 0,0.
export const Santa = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><g className="bob">
    <path d="M-14-8h11V0h-14q-1-6 3-8M14-8H3V0h14q1-6-3-8" fill="#2A2322" /><path d="M-14-22h28l-2 15H2l-2-8-2 8h-10Z" fill={RD} />
    <path d="M-20-14Q-26-52-10-56h20q16 4 10 42Q0-7-20-14" fill={R} /><path d="M-20-15q20 7 40 0" stroke={W} strokeWidth="6" strokeLinecap="round" fill="none" /><path d="M-22-28q22 6 44 0v6q-22 6-44 0Z" fill="#2A2322" /><rect x="-5" y="-28" width="10" height="8" rx="1.5" fill="none" stroke={Y} strokeWidth="2.4" />
    <path d="M17-52q12 4 11 18" stroke={R} strokeWidth="10" strokeLinecap="round" fill="none" /><circle cx="28" cy="-32" r="5" fill={W} /><circle cx="28" cy="-27" r="4.5" fill="#2F6B4A" />
    <g className="wave"><path d="M-17-51q-14-3-15-19" stroke={R} strokeWidth="10" strokeLinecap="round" fill="none" /><circle cx="-32" cy="-71" r="5" fill={W} /><circle cx="-33" cy="-77" r="5" fill="#2F6B4A" /></g>
    <circle cy="-69" r="14" fill="#F6CDB0" /><path d="M-15-72q-4 28 15 30 19-2 15-30-4 9-15 9t-15-9" fill={W} /><path d="M0-63q-7-3-10 2 6 4 10 0 4 4 10 0-3-5-10-2" fill="#EDEDED" /><path d="M-4-57q4 4 8 0" stroke="#B5494B" strokeWidth="2" fill="none" strokeLinecap="round" />
    <circle cx="-5" cy="-71" r="1.7" fill="#2A2322" /><circle cx="5" cy="-71" r="1.7" fill="#2A2322" /><circle cy="-67" r="3" fill="#EE9A88" /><circle cx="-9" cy="-66" r="2.5" fill="#F2A698" /><circle cx="9" cy="-66" r="2.5" fill="#F2A698" />
    <path d="M-14-79q3-20 20-20 13 2 14 17-7-6-9 0l3 4Z" fill={R} /><path d="M-15-78q15-7 30 0" stroke={W} strokeWidth="7" strokeLinecap="round" fill="none" /><circle cx="20" cy="-81" r="5" fill={W} />
  </g></g>
)

// The things she can buy. Drawn with their feet at 0,0, about 40 wide.
export const DECO: Record<string, React.ReactNode> = {
  gifts: <g transform="translate(-22 -24)">{gift(0, 2, 1, R, Y)}{gift(22, 4, 0.9, '#2E7FB8', W)}{gift(12, -14, 0.8, G, Y)}</g>,
  snowman: <><circle cy="-13" r="14" fill={W} stroke="#D5E3EC" /><circle cy="-34" r="10" fill={W} stroke="#D5E3EC" /><circle cx="-3.5" cy="-36" r="1.5" /><circle cx="3.5" cy="-36" r="1.5" /><path d="M0-34l9 2-9 1Z" fill="#F08A2C" /><path d="M-9-27q9 5 18 0v4q-9 5-18 0Z" fill={R} /><rect x="-7" y="-55" width="14" height="11" fill="#2A2322" /><rect x="-11" y="-46" width="22" height="3" fill="#2A2322" /><path d="M-13-18l-11-9M13-18l11-9" stroke={B} strokeWidth="2.4" /></>,
  lights: <><path d="M-24 0v-40M24 0v-40" stroke={B} strokeWidth="4" /><path d="M-24-38q24 22 48 0" stroke="#2F6B4A" strokeWidth="1.5" fill="none" />{[-16, -8, 0, 8, 16].map((x, i) => <circle key={x} className="blink" style={{ animationDelay: `${i * 0.4}s` }} cx={x} cy={-25 - (x * x) / 45} r="3.6" fill={[R, Y, G, '#4C9BE0', R][i]} />)}</>,
  pup: <Husky x={0} y={0} s={0.55} hat />,
  sleigh: <><path d="M-30-6h50q12 0 12-10M-20-6v-6M14-6v-6" stroke={Y} strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M-30-38q2 16 18 14h20q2-12 12-12 6 24-10 26h-26q-16 0-14-28" fill={R} /><path d="M-28-24q16 8 46 0" stroke={Y} strokeWidth="2" fill="none" /><g transform="translate(-16 -46)">{gift(0, 0, 0.9, G, Y)}</g></>,
  drum: <><ellipse cy="-6" rx="18" ry="7" fill={RD} /><rect x="-18" y="-28" width="36" height="22" fill={R} /><ellipse cy="-28" rx="18" ry="7" fill="#FFF0D2" stroke={Y} strokeWidth="2.5" /><path d="M-10-36l12-10M8-32l14-8" stroke={B} strokeWidth="3" strokeLinecap="round" /></>,
  goat: <><path d="M-14-10V0M-6-10V0M6-10V0M13-10V0" stroke="#E9DFD2" strokeWidth="5" /><ellipse cy="-18" rx="19" ry="12" fill={W} stroke="#E9DFD2" /><circle cx="18" cy="-31" r="9" fill={W} stroke="#E9DFD2" /><path d="M14-39q-8-8-12 1M21-39q0-9-9-9" stroke={Y} strokeWidth="3" fill="none" strokeLinecap="round" /><circle cx="21" cy="-32" r="1.6" /><path d="M20-22l1 7 4-6" fill="#E9DFD2" /><path d="M8-26q7 6 14 2" stroke={R} strokeWidth="4" fill="none" /></>,
  lamps: <><path d="M-24 0v-42h48V0" stroke={B} strokeWidth="4" fill="none" />{lamp(-13, -24, 0.9)}{lamp(0, -22, 0.9)}{lamp(13, -24, 0.9)}</>,
  arch: <><circle cy="-24" r="22" fill="none" stroke={R} strokeWidth="8" /><circle cy="-24" r="18" fill="none" stroke={Y} strokeWidth="1.5" /><rect x="-26" y="-4" width="52" height="5" rx="2" fill={RD} /></>,
  bench: <><path d="M-16-12V0M16-12V0" stroke="#4B5868" strokeWidth="3" /><rect x="-20" y="-15" width="40" height="5" rx="2" fill={B} /><rect x="-20" y="-26" width="40" height="6" rx="2" fill={B} /></>,
  balloon: <><path d="M-16-50a16 17 0 1 1 32 0q0 10-10 20H-6q-10-10-10-20" fill={R} /><path d="M-6-66q-6 16 0 36h12q6-20 0-36" fill={Y} /><path d="M-6-30l2 8M6-30l-2 8" stroke={B} /><rect x="-6" y="-22" width="12" height="8" rx="1.5" fill={B} /></>,
  plane: <g transform="rotate(-8)"><path d="M-26-20h40q12 0 14 6-4 5-14 5h-34Z" fill={W} stroke="#C9D4DE" /><path d="M-26-20l-5-13h7l9 13Z" fill="#7A1F3D" /><path d="M-4-14L-16-2h8L8-14Z" fill="#C9D4DE" /><path d="M-10-16h22" stroke="#7A1F3D" strokeWidth="2" strokeDasharray="2 3" /></g>,
}
export const pineTree = pine

// 🛷 Norway: two huskies running, the line, and the sled with the two of them. About 330 wide, runners at y = 0.
const Runner = ({ x, d }: { x: number; d: number }) => (
  <g transform={`translate(${x} 0)`}><g className="gallop" style={{ animationDelay: `${d}s` }}>
    <g className="leg a"><path d="M-16-16L-24-1M14-16L24-2" stroke="#4B5868" strokeWidth="5" strokeLinecap="round" /></g><g className="leg b"><path d="M-14-16L-6-1M16-16L10-1" stroke="#F3F6F9" strokeWidth="5" strokeLinecap="round" /></g>
    <path d="M-20-24q-16-2-14-15 1-7 9-4-5 7 2 9 5 2 8 4" fill="#5D6B7C" stroke="#F3F6F9" strokeWidth="1.5" />
    <path d="M-22-24q0-11 12-11h22q10 0 10 11T10-12H-12q-10 0-10-12" fill="#5D6B7C" /><path d="M-14-13q14 5 30-2 6-6 5-12-14 10-35 14" fill="#F7F9FB" />
    <path d="M14-30q-2-18 13-19 9 0 11 8l8 3q0 6-9 7-4 9-13 7-8 0-10-6" fill="#5D6B7C" /><path d="M27-39q8-4 11 0l8 1q0 6-9 7-3 7-11 6-2-7 1-14" fill="#F7F9FB" /><path d="M18-46l1-12 9 9" fill="#4B5868" /><circle cx="31" cy="-41" r="2" fill="#3E9BE0" /><circle cx="31.5" cy="-41" r="1" fill="#16202B" /><circle cx="46" cy="-37.5" r="2.2" fill="#1D2630" /><path d="M37-31q2 5 5 1" fill="#EE7F88" />
    <path d="M9-35q5 11 1 23M-22-24L9-28" stroke={R} strokeWidth="3" fill="none" />
  </g></g>
)
const INK = '#23272E', NEON = '#C6F432'
// She stands at the back in the fluffy grey hat; he sits in front in the black beanie.
const Her = () => (
  <g transform="translate(4 -6)"><path d="M-9 0l2-34h14L9 0H2L0-22-3 0Z" fill={INK} /><path d="M-13-28q-2-32 6-36H7q9 4 7 36Z" fill={INK} /><path d="M-13-36q6 3 6 10h-6ZM14-36q-6 3-6 10h6Z" fill={NEON} />
    <path d="M-12-76q-7 22-3 36l9 3 3-30M10-70q7 18 3 32l-7 2-3-30" fill="#2E1D17" /><path d="M7-58q12 6 18 22" stroke={INK} strokeWidth="8" strokeLinecap="round" fill="none" /><circle cx="26" cy="-34" r="4.5" fill="#11151A" />
    <circle cx="1" cy="-75" r="11" fill="#F6D3B8" /><path d="M-14-78q-1-20 15-20t16 20q-15-7-31 0" fill="#AEB4BD" /><path d="M-14-80q-6 6-4 18 3 6 8 3l1-17ZM16-80q6 6 3 17-3 5-6 3l-2-17Z" fill="#9AA1AB" /><path d="M-13-80q15-8 29 0" stroke="#C9CED5" strokeWidth="6" strokeLinecap="round" fill="none" />
    <circle cx="1" cy="-75" r="1.5" fill="#2A1B14" /><circle cx="8" cy="-75" r="1.5" fill="#2A1B14" /><path d="M2-69q3 3 6 0" stroke="#C2484F" strokeWidth="2" fill="none" strokeLinecap="round" /><circle cx="-2" cy="-71" r="2" fill="#F0A59A" /><circle cx="10" cy="-71" r="2" fill="#F0A59A" /></g>
)
const Him = () => (
  <g transform="translate(58 0)"><path d="M-13-14q-4-28 6-33H8q10 5 8 33Z" fill={INK} /><path d="M4-20h30q8 0 8 8H4Z" fill="#1A1E24" /><path d="M-13-28q9 4 27 0v5q-18 4-27 0Z" fill={NEON} /><path d="M6-39q10 6 17 15" stroke={INK} strokeWidth="8" strokeLinecap="round" fill="none" /><circle cx="24" cy="-24" r="4" fill="#11151A" /><path d="M-8-46q9 5 17 0v-4h-17Z" fill="#1B2440" />
    <circle cx="1" cy="-58" r="11.5" fill="#F3CDAF" /><path d="M-9-63q10 5 21-1l-2-5h-17Z" fill="#1E1714" /><path d="M-12-62q-1-15 13-15t13 15q-13-6-26 0" fill="#171A20" /><path d="M-11-63q12-6 24 0" stroke="#2B3038" strokeWidth="4.5" strokeLinecap="round" fill="none" /><g transform="translate(5 -71)"><rect width="3.5" height="4" fill={R} /><rect x="3.5" width="3.5" height="4" fill={W} /></g>
    <circle cx="4" cy="-57" r="1.5" fill="#2A1B14" /><circle cx="10" cy="-57" r="1.5" fill="#2A1B14" /><path d="M4-52q3 2 5 0" stroke="#A44A3F" strokeWidth="1.6" fill="none" strokeLinecap="round" /></g>
)
export const Team = ({ still }: { still?: boolean }) => (
  <g className={still ? 'still' : undefined}>
    <path d="M108-20L290-24" stroke={B} strokeWidth="2" /><Runner x={258} d={0} /><Runner x={184} d={-0.18} />
    <Her /><Him />
    <path d="M12-34q2 18 12 20h66q14 0 18-16" stroke={B} strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M14-26q4 14 14 15h60q10 0 14-12 2-3-8-4-40 6-80 1" fill="#9C5A33" /><path d="M20-20q34 6 78-2" stroke={R} strokeWidth="5" /><path d="M4-2h100q14 0 14-14M28-12v10M86-12v10" stroke="#5B3520" strokeWidth="4" fill="none" strokeLinecap="round" />
  </g>
)
