'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { act, cropOf, decos, dayIn, giftCoins, levelAt, levelOf, orderPay, plotCost, readyAt, ripe, seeds, settle, DECOS, type Farm, type Op } from '@/lib/farm'
import type { Season } from '@/lib/season'
import { quizDone, wordsAgain, wordsToday, WORDS } from '@/lib/malay'
import Malay from './Malay'
import Ride from './Ride'
import { DECO, Husky, Plant, pineTree } from './art'
import { hasPhoto, Photo } from './photo'
import santa from './santa.webp'
import norway from './ride.webp'

const left = (ms: number) => { const m = Math.ceil(ms / 60_000); return ms < 60_000 ? `${Math.max(1, Math.ceil(ms / 1000))}s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` }
const grow = (mins: number) => (mins < 60 ? `${mins} min` : `${mins / 60} h`)
// Where each bought thing stands in the picture: x, y, size.
const SPOT: Record<string, [number, number, number]> = { gifts: [176, 196, 0.8], snowman: [36, 170, 0.9], lights: [196, 158, 0.9], pup: [140, 202, 1.05], sleigh: [92, 84, 0.75], drum: [176, 198, 0.8], goat: [36, 172, 0.9], lamps: [196, 158, 0.9], arch: [140, 164, 0.8], bench: [240, 164, 0.8], balloon: [186, 84, 0.8], plane: [92, 60, 0.8] }

// Real pictures for the Christmas things, the drawings for the rest of the year.
const Pic = ({ id }: { id: string }) => hasPhoto(id) ? <span className="fm-pic photo"><Photo id={id} /></span> : <span className="fm-pic">{DECO[id] ? <svg viewBox="-34 -70 68 72" aria-hidden="true">{DECO[id]}</svg> : <Plant id={id} />}</span>

export default function FarmBoard({ first, now0, season }: { first: Farm; now0: number; season: Season }) {
  const xmas = season === 'xmas'
  const [farm, setFarm] = useState(first), [now, setNow] = useState(now0)
  const [seed, setSeed] = useState(seeds(season)[0].id), [shop, setShop] = useState(false)
  const [say, setSay] = useState(''), [unsaved, setUnsaved] = useState(false), [pop, setPop] = useState<{ i: number; t: string; k: number } | null>(null), [up, setUp] = useState(0), [ride, setRide] = useState(false), [malay, setMalay] = useState<{ words: number[]; again: number[]; done: boolean } | null>(null)
  const skew = useRef(0), queue = useRef<Op[]>([]), busy = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined), cur = useRef(first), film = useRef<HTMLVideoElement>(null)

  const put = useCallback((f: Farm) => { cur.current = f; setFarm(f) }, [])
  const send = useCallback(async () => {
    if (busy.current || !queue.current.length) return
    busy.current = true
    const ops = queue.current.slice(0, 60)
    let ok = false
    try {
      const j = await (await fetch('/api/farm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops }), keepalive: true })).json()
      if (j.ok) { ok = true; queue.current = queue.current.slice(ops.length); if (!queue.current.length) put(j.farm) }
    } catch {}
    busy.current = false
    setUnsaved(!ok)
    if (queue.current.length) timer.current = setTimeout(send, ok ? 50 : 5000)
  }, [put])
  useEffect(() => { const v = film.current; if (!v) return; if (ride || matchMedia('(prefers-reduced-motion: reduce)').matches) v.pause(); else v.play().catch(() => {}) }, [ride])
  // Fresh from the server on opening and on coming back; the clock ticks once a second.
  useEffect(() => {
    skew.current = now0 - Date.now()
    const load = async () => {
      if (document.visibilityState === 'hidden') { clearTimeout(timer.current); void send(); return }
      if (queue.current.length || busy.current) return
      try { const j = await (await fetch('/api/farm', { cache: 'no-store' })).json(); if (j.ok && !queue.current.length && !busy.current) { skew.current = j.now - Date.now(); put(j.farm) } } catch {}
    }
    void load()
    const t = setInterval(() => setNow(Date.now() + skew.current), 1000)
    document.addEventListener('visibilitychange', load)
    return () => { clearInterval(t); clearTimeout(timer.current); document.removeEventListener('visibilitychange', load); void send() }
  }, [now0, put, send])

  const play = (o: Op): boolean => {
    const was = cur.current, next = act(was, o, Date.now() + skew.current, season)
    if (!next) return false
    put(settle(next, season)); queue.current.push(o)
    clearTimeout(timer.current); timer.current = setTimeout(send, 500)
    if (levelOf(next.xp) > levelOf(was.xp)) setUp(levelOf(next.xp))
    return true
  }
  const level = levelOf(farm.xp), from = levelAt(level), to = levelAt(level + 1), done = ripe(farm, now), gift = farm.gift !== dayIn(now)
  const want = cropOf(farm.order.c)!, full = farm.order.have >= farm.order.n, pay = orderPay(farm.order), more = plotCost(farm.plots.length)
  const reap = (i: number) => { const c = cropOf(cur.current.plots[i]?.c ?? ''); if (c && play({ op: 'harvest', i })) setPop({ i, t: `+${c.sell}`, k: Date.now() }) }
  const tap = (i: number) => {
    const p = cur.current.plots[i]
    if (!p) { const c = cropOf(seed)!; setSay(play({ op: 'plant', i, c: seed }) ? '' : `A ${c.name.toLowerCase()} costs ${c.cost} coins. Harvest something first, or pick a cheaper seed.`); return }
    if (readyAt(p) <= Date.now() + skew.current) { setSay(''); reap(i) } else setSay(`${cropOf(p.c)!.name}: ready in ${left(readyAt(p) - now)}.`)
  }
  const today = dayIn(now), learnt = quizDone(farm.malay, today), five = wordsToday(farm.malay, today)
  const learn = () => { const f = cur.current, d = dayIn(Date.now() + skew.current); setMalay({ words: wordsToday(f.malay, d), again: wordsAgain(f.malay, d), done: quizDone(f.malay, d) }) }
  const closeMalay = useCallback(() => setMalay(null), [])
  const open = () => { const n = giftCoins(cur.current.visits); if (play({ op: 'gift' })) setSay(`${boss} brought you ${n} coins. Come back tomorrow for another present.`) }
  // The card on her home page leads straight to the words.
  useEffect(() => { if (location.hash === '#malay') { history.replaceState(history.state, '', '/farm'); learn() } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const boss = xmas ? 'Santa' : 'Ginger'

  return (
    <div className={`fm ${season ?? ''}`}>
      <div className="fm-top">
        <h1>{xmas ? 'Christmas farm' : 'Ginger’s farm'}</h1>
        <span className="fm-coins"><i aria-hidden="true" />{farm.coins.toLocaleString('en')}<span className="fm-sr"> coins</span></span>
      </div>
      <div className="fm-level"><b>Level {level}</b><span className="fm-bar"><i style={{ width: `${Math.min(100, ((farm.xp - from) / (to - from)) * 100)}%` }} /></span></div>

      <div className="fm-scene">
        {xmas ? <video ref={film} src="/farm/santa.mp4" poster={santa.src} muted loop playsInline autoPlay preload="auto" aria-label="Santa waves beside a husky in the snow" /> :
        <svg viewBox="0 0 360 210" role="img" aria-label="Ginger the husky on the farm">
          <defs><linearGradient id="fmsky" x1="0" y1="0" x2="0" y2="1">{(xmas ? ['#12304F', '#3F6F9A', '#F2C6B4'] : ['#7A1A22', '#D9573A', '#FBD08A']).map((c, i) => <stop key={c} offset={i / 2} stopColor={c} />)}</linearGradient></defs>
          <rect width="360" height="210" fill="url(#fmsky)" />
          <circle cx="300" cy="38" r="17" fill="#FFF3CF" />{[[30, 26], [70, 48], [120, 20], [166, 40], [228, 22], [262, 58], [340, 74]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.5" fill="#fff" className="blink" />)}
          <path d="M0 128q60-40 130-12t130-10 100 6v98H0Z" fill={xmas ? '#C9DDEB' : '#C97B3E'} />
          {[[14, 0.62], [54, 0.8], [232, 0.72], [336, 0.85]].map(([x, s]) => <g key={x} transform={`translate(${x - 32 * s} ${136 - 58 * s}) scale(${s})`}>{pineTree(xmas ? '#2B6E57' : '#5E7F3C')}{xmas && <path d="M32 6L40 18q-8 5-16 0ZM24 26h16l5 7q-13 6-26 0Z" fill="#fff" />}</g>)}
          <g transform="translate(92 86)"><rect y="26" width="62" height="38" fill={xmas ? '#9C4A32' : '#B4231F'} /><path d="M-9 28L31-2 71 28Z" fill={xmas ? '#fff' : '#5E1417'} /><rect x="46" y="-2" width="9" height="18" fill="#6B3A22" />{xmas && <rect x="44" y="-4" width="13" height="5" rx="2" fill="#fff" />}<rect x="25" y="40" width="14" height="24" rx="2" fill="#5B3520" /><rect x="7" y="36" width="12" height="12" fill="#FFD873" /><rect x="45" y="36" width="12" height="12" fill="#FFD873" /></g>
          <path d="M0 150q90-22 180-6t180-8v74H0Z" fill={xmas ? '#F4F9FC' : '#E6A254'} />
          {farm.deco.map(d => SPOT[d] && <g key={d} transform={`translate(${SPOT[d][0]} ${SPOT[d][1]}) scale(${SPOT[d][2]})`} className={d === 'pup' ? 'hop' : undefined}>{DECO[d]}</g>)}
          <Husky x={292} y={202} s={1.2} flip />
        </svg>}
        {gift && <button type="button" className="fm-gift" onClick={learnt ? open : learn}>{xmas ? <Pic id="box" /> : <svg viewBox="0 0 64 64" aria-hidden="true"><Gift /></svg>}{learnt ? 'Open today’s present' : '5 words for a present'}</button>}
      </div>

      <div className="fm-order">
        <Pic id={want.id} />
        <div><b>{boss} would like {farm.order.n} {want.many}</b><p>{full ? 'All here. Thank you!' : `${farm.order.have} of ${farm.order.n} harvested`} · {pay.coins} coins</p></div>
        <button type="button" className="fm-go" disabled={!full} onClick={() => { if (play({ op: 'order' })) setSay(`${boss} is so happy. You got ${pay.coins} coins.`) }}>Give</button>
      </div>

      <button type="button" className="fm-words" onClick={learn}><span><b>{learnt ? 'Today’s Malay words, all done' : 'Today’s 5 Malay words'}</b><small lang="ms">{five.map(i => WORDS[i].w).join(', ')}</small></span><i aria-hidden="true">›</i></button>

      <div className="fm-seeds pick" role="group" aria-label="Seeds">
        {seeds(season).map(c => { const shut = c.level > level; return (
          <button key={c.id} type="button" aria-pressed={seed === c.id} disabled={shut} onClick={() => { setSeed(c.id); setSay('') }}>
            <Pic id={c.id} /><b>{c.name}</b><small>{shut ? `Level ${c.level}` : `${c.cost} coins · ${grow(c.mins)}`}</small>
          </button>) })}
      </div>

      <p className="fm-say" role="status">{unsaved ? 'Not saved yet. It saves by itself when you are back online.' : say || (done ? `${done} ready to harvest. Tap ${done > 1 ? 'them' : 'it'}.` : 'Pick a seed, then tap an empty field.')}</p>

      <div className="fm-field">
        {farm.plots.map((p, i) => {
          const c = p && cropOf(p.c), wait = p ? readyAt(p) - now : 0, part = p && c ? 1 - wait / (c.mins * 60_000) : 0, ready = !!p && wait <= 0
          return (
            <button key={i} type="button" className={`fm-plot${ready ? ' ready' : ''}`} onClick={() => tap(i)} aria-label={c ? `${c.name}, ${ready ? 'ready to harvest' : `ready in ${left(wait)}`}` : 'Empty field'}>
              {xmas && (!c || hasPhoto(c.id)) ? <span key={!p ? 'soil' : ready ? p.c : part < 0.45 ? 'sprout' : 'leaf'} className="fm-tile"><Photo id={!p ? 'soil' : ready ? p.c : part < 0.45 ? 'sprout' : 'leaf'} /></span> : <span className="fm-soil" />}
              {p && c && !(xmas && hasPhoto(c.id)) && <span className="fm-crop"><Plant id={p.c} stage={ready ? 3 : part < 0.3 ? 0 : part < 0.65 ? 1 : 2} /></span>}
              {!p && <span className="fm-plus">+</span>}
              {ready && <span className="fm-spark" />}
              {p && !ready && <span className="fm-time">{left(wait)}</span>}
              {pop?.i === i && <span key={pop.k} className="fm-pop">{pop.t}</span>}
            </button>
          )
        })}
      </div>
      {done > 1 && <button type="button" className="fm-all" onClick={() => { const t = Date.now() + skew.current; cur.current.plots.forEach((p, i) => { if (p && readyAt(p) <= t) reap(i) }) }}>Harvest all {done}</button>}

      {xmas && farm.deco.some(hasPhoto) && <><h2>Around the farm</h2><div className="fm-yard">{farm.deco.filter(hasPhoto).map(d => <span key={d} className="fm-tile" role="img" aria-label={DECOS.find(x => x.id === d)?.name}><Photo id={d} /></span>)}</div></>}

      {xmas && <button type="button" className="fm-norway" onClick={() => setRide(true)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={norway.src} alt="" /><i aria-hidden="true">▶</i>
        <span><b>Our Norway ride</b><small>Northern lights, huskies, and the two of us</small></span>
      </button>}

      <button type="button" className="fm-shop" aria-expanded={shop} onClick={() => setShop(!shop)}>{shop ? 'Close the shop' : 'Decorate the farm'}</button>
      {shop && <div className="fm-seeds wrap">
        {more !== null && <button type="button" disabled={more > farm.coins} onClick={() => play({ op: 'plot', n: farm.plots.length })}>{xmas ? <Pic id="soil" /> : <span className="fm-pic"><span className="fm-soil" /></span>}<b>One more field</b><small>{more} coins</small></button>}
        {[...decos(season), ...DECOS.filter(d => farm.deco.includes(d.id) && !decos(season).includes(d))].map(d => { const own = farm.deco.includes(d.id); return (
          <button key={d.id} type="button" disabled={own || d.cost > farm.coins} onClick={() => play({ op: 'deco', d: d.id })}>
            <Pic id={d.id} /><b>{d.name}</b><small>{own ? 'On your farm' : `${d.cost} coins`}</small>
          </button>) })}
      </div>}

      {ride && <Ride paid={farm.ride === dayIn(now)} onDone={n => play({ op: 'ride', hearts: n })} onClose={() => setRide(false)} />}
      {malay && <Malay {...malay} gift={gift} onDone={miss => play({ op: 'quiz', miss })} onGift={() => { setMalay(null); open() }} onClose={closeMalay} />}
      {up > 0 && <div className="fm-up" role="dialog" aria-modal="true" aria-label={`Level ${up}`} onClick={() => setUp(0)}><div>
        {xmas ? <Pic id="pup" /> : <svg viewBox="-50 -92 100 96" aria-hidden="true"><Husky x={0} y={0} /></svg>}
        <h2>Level {up}!</h2><p>{(() => { const n = seeds(season).filter(c => c.level === up); return n.length ? `New seeds: ${n.map(c => c.name).join(', ')}.` : 'Ginger is very proud of you.' })()}</p>
        <button type="button" className="fm-go">Lovely</button></div></div>}
    </div>
  )
}
const Gift = () => <><rect x="10" y="28" width="44" height="30" rx="4" fill="#D8343A" /><rect x="7" y="20" width="50" height="12" rx="3" fill="#B3262E" /><path d="M32 20v38" stroke="#F5BE3B" strokeWidth="8" /><path d="M32 20Q14 2 14 14q0 7 18 6 18 1 18-6 0-12-18 6" fill="none" stroke="#F5BE3B" strokeWidth="5" /></>
