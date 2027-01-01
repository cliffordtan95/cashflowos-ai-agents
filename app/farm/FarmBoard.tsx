'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { act, cropOf, decos, dayIn, giftCoins, levelAt, levelOf, orderPay, plotCost, readyAt, ripe, seeds, settle, DECOS, type Farm, type Op } from '@/lib/farm'
import type { Season } from '@/lib/season'
import { quizDone, wordsAgain, wordsToday, WORDS } from '@/lib/malay'
import Malay from './Malay'
import Ride from './Ride'
import Taipei from '@/app/_components/Taipei'
import { Photo } from './photo'
import santa from './santa.webp'
import norway from './ride.webp'

const left = (ms: number) => { const m = Math.ceil(ms / 60_000); return ms < 60_000 ? `${Math.max(1, Math.ceil(ms / 1000))}s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` }
const grow = (mins: number) => (mins < 60 ? `${mins} min` : `${mins / 60} h`)
const Pic = ({ id }: { id: string }) => <span className="fm-pic photo"><Photo id={id} /></span>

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
  const own = (d: string) => (DECOS.find(x => x.id === d)?.season === 'xmas') === xmas // what belongs to this time of year
  const stage = (p: Farm['plots'][number], part: number, ready: boolean) => (p && ready ? p.c : (!p ? 'soil' : part < 0.45 ? 'sprout' : 'leaf') + (xmas ? '' : '2'))
  const boss = xmas ? 'Santa' : farm.done % 2 === 0 ? 'The fire goat' : 'Ginger' // after Christmas Ginger and the fire goat take turns

  return (
    <div className={`fm ${xmas ? 'xmas' : 'cny'}`}>
      <div className="fm-top">
        <h1>{xmas ? 'Christmas farm' : 'Ginger’s farm'}</h1>
        <span className="fm-coins"><i aria-hidden="true" />{farm.coins.toLocaleString('en')}<span className="fm-sr"> coins</span></span>
      </div>
      <div className="fm-level"><b>Level {level}</b><span className="fm-bar"><i style={{ width: `${Math.min(100, ((farm.xp - from) / (to - from)) * 100)}%` }} /></span></div>

      <div className="fm-scene">
        {xmas ? <video ref={film} src="/farm/santa.mp4" poster={santa.src} muted loop playsInline autoPlay preload="auto" aria-label="Santa waves beside a husky in the snow" /> : <Taipei at="meadow" />}
        {gift && <button type="button" className="fm-gift" onClick={learnt ? open : learn}><Pic id="box" />{learnt ? 'Open today’s present' : '5 words for a present'}</button>}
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
              <span key={stage(p, part, ready)} className="fm-tile"><Photo id={stage(p, part, ready)} /></span>
              {!p && <span className="fm-plus">+</span>}
              {ready && <span className="fm-spark" />}
              {p && !ready && <span className="fm-time">{left(wait)}</span>}
              {pop?.i === i && <span key={pop.k} className="fm-pop">{pop.t}</span>}
            </button>
          )
        })}
      </div>
      {done > 1 && <button type="button" className="fm-all" onClick={() => { const t = Date.now() + skew.current; cur.current.plots.forEach((p, i) => { if (p && readyAt(p) <= t) reap(i) }) }}>Harvest all {done}</button>}

      {farm.deco.some(own) && <><h2>Around the farm</h2><div className="fm-yard">{farm.deco.filter(own).map(d => <span key={d} className="fm-tile" role="img" aria-label={DECOS.find(x => x.id === d)?.name}><Photo id={d} /></span>)}</div></>}

      {xmas && <button type="button" className="fm-norway" onClick={() => setRide(true)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={norway.src} alt="" /><i aria-hidden="true">▶</i>
        <span><b>Our Norway ride</b><small>Northern lights, huskies, and the two of us</small></span>
      </button>}

      <button type="button" className="fm-shop" aria-expanded={shop} onClick={() => setShop(!shop)}>{shop ? 'Close the shop' : 'Decorate the farm'}</button>
      {shop && <div className="fm-seeds wrap">
        {more !== null && <button type="button" disabled={more > farm.coins} onClick={() => play({ op: 'plot', n: farm.plots.length })}><Pic id={xmas ? 'soil' : 'soil2'} /><b>One more field</b><small>{more} coins</small></button>}
        {[...decos(season), ...DECOS.filter(d => farm.deco.includes(d.id) && !decos(season).includes(d))].map(d => { const own = farm.deco.includes(d.id); return (
          <button key={d.id} type="button" disabled={own || d.cost > farm.coins} onClick={() => play({ op: 'deco', d: d.id })}>
            <Pic id={d.id} /><b>{d.name}</b><small>{own ? 'On your farm' : `${d.cost} coins`}</small>
          </button>) })}
      </div>}

      {ride && <Ride paid={farm.ride === dayIn(now)} onDone={n => play({ op: 'ride', hearts: n })} onClose={() => setRide(false)} />}
      {malay && <Malay {...malay} gift={gift} onDone={miss => play({ op: 'quiz', miss })} onGift={() => { setMalay(null); open() }} onClose={closeMalay} />}
      {up > 0 && <div className="fm-up" role="dialog" aria-modal="true" aria-label={`Level ${up}`} onClick={() => setUp(0)}><div>
        <Pic id={xmas ? 'pup' : 'husky'} />
        <h2>Level {up}!</h2><p>{(() => { const n = seeds(season).filter(c => c.level === up); return n.length ? `New seeds: ${n.map(c => c.name).join(', ')}.` : 'Ginger is very proud of you.' })()}</p>
        <button type="button" className="fm-go">Lovely</button></div></div>}
    </div>
  )
}
