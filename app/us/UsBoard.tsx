'use client'
// ❤️ The shared "Us" page: countdown to the next time you're both home, savings
// goals with progress rings, split expenses with a running balance, and a
// travel map (a little globe with a heart for every city, plus photos).
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LAND_DOTS } from '@/lib/land-dots'
import { travelStats } from '@/lib/travel-stats'
import FullDays from '@/app/_components/FullDays'

type Window = { start: number; end: number; rosterEnd: boolean; fullDays: string[] }
type Goal = { id: number; title: string; target: number; saved: number; emoji: string; history: { who: string; amount: number; at: string }[]; done: boolean }
type Split = { id: number; title: string; amount: number; paidBy: string; share: number; date: string; settled: boolean }
type Memory = { id: number; city: string; country: string; date: string; lat: number; lon: number; note: string; photos: string[] }
type P2 = [number, number]
type Wish = { id: number; item: string; city: string; by: string; done: boolean; date: string; next: { person: string; date: string; leave: string | null } | null }
type Bucket = { id: number; city: string; country: string; lat: number; lon: number; note: string; visited: boolean }
type Overlap = { code: string; city: string; at: P2; tz: string; start: number; end: number; people: string[] }

const D = Math.PI / 180
const LAND: P2[] = LAND_DOTS.split(';').flatMap(row => {
  const [lat, lons] = row.split(':')
  return lons ? lons.split(',').map(lo => [Number(lat), Number(lo)] as P2) : []
})
const rm = (n: number) => `QAR ${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
const when = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })
const day = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDay = (iso: string) => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '')
const localWhen = (ms: number, tz: string) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)) : '📍')
const hrs = (ms: number) => {
  const h = ms / 3_600_000
  return h >= 48 ? `${Math.floor(h / 24)}d ${Math.round(h % 24)}h` : `${Math.round(h * 2) / 2}h`
}
function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 }
}

async function post(body: object) {
  const r = await fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return (await r.json().catch(() => ({ ok: false, message: 'Something went wrong.' }))) as { ok: boolean; message: string }
}

// Shrink a photo in the browser (≤1600px JPEG) before uploading.
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise(res => c.toBlob(b => res(b!), 'image/jpeg', 0.85))
}

const MAX_PHOTOS = 10

// Shrink + upload several photos one after another; returns their storage paths.
async function uploadAll(files: File[], progress: (done: number, total: number) => void): Promise<{ paths: string[]; error?: string }> {
  const paths: string[] = []
  for (const [i, file] of files.entries()) {
    progress(i, files.length)
    try {
      const fd = new FormData()
      fd.append('photo', new File([await shrink(file)], 'photo.jpg', { type: 'image/jpeg' }))
      const r = await fetch('/api/us/photo', { method: 'POST', body: fd }).then(x => x.json())
      if (!r.ok) return { paths, error: r.message }
      paths.push(r.path)
    } catch {
      return { paths, error: `Could not read photo ${i + 1}. Try a JPEG.` }
    }
  }
  progress(files.length, files.length)
  return { paths }
}
const imageFiles = (v: FormDataEntryValue[] | FileList | null) => [...(v ?? [])].filter((f): f is File => f instanceof File && f.size > 0)

export default function UsBoard(props: {
  me: string; owner: string; partner: string
  together: Window[]; goals: Goal[]; splits: Split[]
  balance: { owes: string | null; to: string | null; amount: number }
  memories: Memory[]; photos: Record<number, string[]>
  wishes: Wish[]; buckets: Bucket[]; overlaps: Overlap[]
  now: number // server time when the page was made
}) {
  const { me, owner, partner, together, goals, splits, balance, memories, photos, wishes, buckets, overlaps } = props
  const router = useRouter()
  const [now, setNow] = useState(props.now)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  // New-place form: the photos picked so far (with previews) and which one is the cover.
  const [chosen, setChosen] = useState<{ file: File; url: string }[]>([])
  const [coverIdx, setCoverIdx] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  // 🕯️ Date ideas: which window they're for, and the list (null = loading).
  const [ideas, setIdeas] = useState<{ start: number; list: string[] | null } | null>(null)
  async function getIdeas(start: number) {
    setIdeas({ start, list: null })
    const r = (await post({ op: 'ideas', start })) as { ok: boolean; message: string; ideas?: string[] }
    if (r.ok && r.ideas) setIdeas({ start, list: r.ideas })
    else { setIdeas(null); setNote(r.message) }
  }
  const ideasFor = (start: number) => (
    <>
      <button className="us-ideas-btn" disabled={ideas?.start === start && !ideas.list} onClick={() => getIdeas(start)}>
        {ideas?.start === start && !ideas.list ? '🕯️ Thinking…' : ideas?.start === start ? '🕯️ More ideas' : '🕯️ Date ideas'}
      </button>
      {ideas?.start === start && ideas.list && (
        <ul className="us-ideas">{ideas.list.map((t, i) => <li key={i}>{t}</li>)}</ul>
      )}
    </>
  )
  const pickFiles = (list: FileList | null) => {
    chosen.forEach(c => URL.revokeObjectURL(c.url))
    const files = imageFiles(list)
    if (files.length > MAX_PHOTOS) setNote(`Up to ${MAX_PHOTOS} photos per place: using the first ${MAX_PHOTOS}.`)
    setChosen(files.slice(0, MAX_PHOTOS).map(file => ({ file, url: URL.createObjectURL(file) })))
    setCoverIdx(0)
  }
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  async function act(body: object, reset?: HTMLFormElement) {
    setBusy(true)
    const r = await post(body)
    setBusy(false)
    setNote(r.message)
    if (r.ok) { reset?.reset(); router.refresh() }
  }

  const next = together.find(w => w.end > now)
  const isNow = next && next.start <= now
  const cd = next ? parts((isNow ? next.end : next.start) - now) : null
  const other = me === owner ? partner : owner
  const travel = travelStats(memories)

  return (
    <div className="us">
      <style>{CSS}</style>
      <h1 className="ph">Us</h1>
      <p className="cap">Time together, goals, money and places.</p>
      {note && <div className="us-note" role="status" onClick={() => setNote(null)}>{note}</div>}
      <a href="/us/wrapped" className="us-wrapped-link">🎁 <b>Our {new Date(now).getMonth() === 0 ? new Date(now).getFullYear() - 1 : new Date(now).getFullYear()} Wrapped</b> <span>→</span></a>

      {/* 1 · Together countdown */}
      <section className="us-hero">
        <div className="us-hero-label">{!next ? 'Together at home' : isNow ? "You're both home right now 🏠" : 'Next time you’re both home'}</div>
        {cd ? (
          <>
            <div className="us-count" aria-live="off">
              {[['d', cd.d], ['h', cd.h], ['m', cd.m], ['s', cd.s]].map(([k, v]) => (
                <span key={k as string}><b>{String(v).padStart(2, '0')}</b><i>{k === 'd' ? 'days' : k === 'h' ? 'hrs' : k === 'm' ? 'min' : 'sec'}</i></span>
              ))}
            </div>
            <div className="us-hero-sub">
              {isNow ? `left together · until ${when(next!.end)}` : `${when(next!.start)} → ${next!.rosterEnd ? 'end of roster' : when(next!.end)} · ${hrs(next!.end - next!.start)}${next!.rosterEnd ? '+' : ''}`}
            </div>
            <div className="us-hero-sub"><FullDays days={next!.fullDays} /></div>
            <div className="us-hero-ideas">{ideasFor(next!.start)}</div>
          </>
        ) : (
          <div className="us-hero-sub">Send both rosters to Ginger (caption &quot;roster&quot; / &quot;wife roster&quot;) to see this.</div>
        )}
        {together.filter(w => w !== next && w.end > now).length > 0 && (
          <ul className="us-windows">
            {together.filter(w => w !== next && w.end > now).slice(0, 4).map(w => (
              <li key={w.start}>
                <div className="us-win-row">
                  <span>{when(w.start)}</span>
                  <span>{hrs(w.end - w.start)}{w.rosterEnd ? '+' : ''}{w.fullDays.length ? ` · ❤️ ${w.fullDays.length} full day${w.fullDays.length > 1 ? 's' : ''}` : ''}</span>
                </div>
                {ideasFor(w.start)}
              </li>
            ))}
          </ul>
        )}
        {overlaps.length > 0 && (
          <div className="us-overlaps">
            {overlaps.map(o => (
              <div key={`${o.code}${o.start}`} className="us-overlap">
                🛬🛬 <b>You&apos;re both in {o.city}</b> · {localWhen(o.start, o.tz)} → {localWhen(o.end, o.tz)} <span>({o.city} time, estimated) · {hrs(o.end - o.start)} together. Dinner? 🍽️</span>
              </div>
            ))}
          </div>
        )}
        <div className="us-hero-foot">Door to door: you leave home 3h before the flight and get home 1h30 after landing. Date ideas use a little of Ginger&apos;s AI credit (about 1 cent each).</div>
      </section>

      <div className="us-cols">
        {/* 2 · Shared goals */}
        <section className="us-card">
          <h2>Shared goals 🎯</h2>
          {goals.length === 0 && <p className="us-soft">Save up for something together: a trip, a house deposit, a new sofa.</p>}
          {goals.map(g => {
            const pct = Math.min(1, g.target ? g.saved / g.target : 0)
            const last = g.history[g.history.length - 1]
            return (
              <div key={g.id} className="us-goal">
                <svg viewBox="0 0 44 44" className="us-ring" aria-hidden="true">
                  <circle cx="22" cy="22" r="18" fill="none" stroke="var(--line)" strokeWidth="5" />
                  <circle cx="22" cy="22" r="18" fill="none" stroke={g.done ? 'var(--sage)' : 'var(--clay)'} strokeWidth="5" strokeLinecap="round"
                    strokeDasharray={`${pct * 113.1} 113.1`} transform="rotate(-90 22 22)" />
                  <text x="22" y="26" textAnchor="middle" fontSize="12">{g.emoji}</text>
                </svg>
                <div className="us-goal-body">
                  <div className="us-goal-title">{g.title} {g.done && <span className="pill">🎉 reached</span>}</div>
                  <div className="us-soft">{rm(g.saved)} of {rm(g.target)} · {Math.round(pct * 100)}%{last ? ` · last: ${last.who || 'someone'} ${last.amount > 0 ? '+' : ''}${rm(last.amount)}` : ''}</div>
                  <form className="us-inline" onSubmit={e => { e.preventDefault(); const f = e.currentTarget; act({ op: 'contribute', id: g.id, amount: Number(new FormData(f).get('amount')) }, f) }}>
                    <input name="amount" type="number" step="0.01" placeholder="QAR" required aria-label={`Add to ${g.title}`} />
                    <button disabled={busy}>Add</button>
                    <button type="button" className="us-x" title="Delete goal" onClick={() => confirm(`Delete the goal "${g.title}"?`) && act({ op: 'remove', id: g.id })}>×</button>
                  </form>
                </div>
              </div>
            )
          })}
          <details className="us-new">
            <summary>+ New goal</summary>
            <form onSubmit={e => { e.preventDefault(); const f = e.currentTarget; const d = new FormData(f); act({ op: 'goal', title: d.get('title'), target: Number(d.get('target')), emoji: d.get('emoji') }, f) }}>
              <input name="emoji" placeholder="🗾" maxLength={4} style={{ width: 52 }} aria-label="Emoji" />
              <input name="title" placeholder="Japan trip" required maxLength={60} aria-label="Goal name" />
              <input name="target" type="number" step="0.01" min="1" placeholder="Target QAR" required aria-label="Target" />
              <button disabled={busy}>Save</button>
            </form>
          </details>
        </section>

        {/* 3 · Split expenses */}
        <section className="us-card">
          <h2>Split expenses 🤝</h2>
          <div className={`us-balance${balance.owes ? '' : ' us-square'}`}>
            {balance.owes ? <><b>{balance.owes === me ? 'You' : balance.owes}</b> {balance.owes === me ? 'owe' : 'owes'} <b>{balance.to === me ? 'you' : balance.to}</b> <span>{rm(balance.amount)}</span></> : <>All square ✨</>}
            {balance.owes && <button disabled={busy} onClick={() => confirm('Mark everything as settled?') && act({ op: 'settle' })}>Settle up</button>}
          </div>
          <form className="us-split" onSubmit={e => { e.preventDefault(); const f = e.currentTarget; const d = new FormData(f); act({ op: 'split', title: d.get('title'), amount: Number(d.get('amount')), paid_by: d.get('paid_by'), share: Number(d.get('share')) }, f) }}>
            <input name="title" placeholder="Dinner at Nobu" maxLength={80} aria-label="What for" />
            <input name="amount" type="number" step="0.01" min="0.01" placeholder="QAR" required aria-label="Amount" />
            <select name="paid_by" defaultValue={me} aria-label="Who paid">
              <option value={owner}>{owner} paid</option>
              <option value={partner}>{partner} paid</option>
            </select>
            <select name="share" defaultValue="0.5" aria-label="How to split">
              <option value="0.5">split 50/50</option>
              <option value="1">all for the other</option>
            </select>
            <button disabled={busy}>Add</button>
          </form>
          <ul className="us-list">
            {splits.map(s => (
              <li key={s.id} className={s.settled ? 'us-settled' : ''}>
                <span>{s.title}<em>{day(s.date)} · {s.paidBy} paid{s.share !== 0.5 ? ' · all for ' + (s.paidBy === owner ? partner : owner) : ''}</em></span>
                <span>{rm(s.amount)}{!s.settled && <button className="us-x" title="Delete" onClick={() => act({ op: 'remove', id: s.id })}>×</button>}</span>
              </li>
            ))}
            {splits.length === 0 && <li className="us-soft">Nothing yet. Tip: tell Ginger “I paid QAR 120 for groceries, split it”.</li>}
          </ul>
        </section>
      </div>

      <div className="us-cols">
        {/* 4 · Bring me back… */}
        <section className="us-card">
          <h2>Bring me back… 🛍️</h2>
          <p className="us-soft" style={{ marginTop: -4 }}>Whoever has the next layover there gets a Telegram reminder the day before.</p>
          <ul className="us-wishes">
            {wishes.map(w => (
              <li key={w.id} className={w.done ? 'done' : ''}>
                <button className="us-check" aria-label={w.done ? 'Mark not bought' : 'Mark bought'} disabled={busy} onClick={() => act({ op: 'wish-done', id: w.id, done: !w.done })}>{w.done ? '✅' : '⬜'}</button>
                <div className="us-wish-body">
                  <b>{w.item}</b> · {w.city}{w.by ? <span className="us-soft"> · for {w.by === me ? 'you' : w.by}</span> : null}
                  {!w.done && (
                    <div className="us-soft" style={{ fontSize: 12 }}>
                      {w.next ? `✈️ next chance: ${w.next.person === me ? 'you' : w.next.person}, ${day(w.next.date)}` : 'No layover there in the saved rosters yet'}
                    </div>
                  )}
                </div>
                <button className="us-x" title="Delete" onClick={() => confirm(`Delete "${w.item}"?`) && act({ op: 'remove', id: w.id })}>×</button>
              </li>
            ))}
            {wishes.length === 0 && <li className="us-soft">Nothing yet. Try “matcha KitKats” from Tokyo.</li>}
          </ul>
          <form className="us-inline us-wish-form" onSubmit={e => { e.preventDefault(); const f = e.currentTarget; const d = new FormData(f); act({ op: 'wish', item: d.get('item'), city: d.get('city') }, f) }}>
            <input name="item" placeholder="Matcha KitKats" required maxLength={80} aria-label="What to bring back" />
            <input name="city" placeholder="Tokyo" required maxLength={40} aria-label="From which city" style={{ maxWidth: 120 }} />
            <button disabled={busy}>Add</button>
          </form>
        </section>

        {/* 5 · Bucket list */}
        <section className="us-card">
          <h2>Bucket list 🌍</h2>
          <p className="us-soft" style={{ marginTop: -4 }}>Places you want to go together. They show as 🤍 on the globe below and turn ❤️ once you pin a trip there.</p>
          <ul className="us-wishes">
            {buckets.map(b => (
              <li key={b.id} className={b.visited ? 'done' : ''}>
                <span className="us-check" aria-hidden="true">{b.visited ? '❤️' : '🤍'}</span>
                <div className="us-wish-body">
                  <b>{flag(b.country)} {b.city}</b>{b.visited ? <span className="us-soft"> · been there together ✨</span> : null}
                  {b.note && <div className="us-soft" style={{ fontSize: 12 }}>{b.note}</div>}
                </div>
                <button className="us-x" title="Delete" onClick={() => confirm(`Remove ${b.city} from the bucket list?`) && act({ op: 'remove', id: b.id })}>×</button>
              </li>
            ))}
            {buckets.length === 0 && <li className="us-soft">Dream big: Santorini, Iceland, the Maldives…</li>}
          </ul>
          <form className="us-inline us-wish-form" onSubmit={e => { e.preventDefault(); const f = e.currentTarget; const d = new FormData(f); act({ op: 'bucket', city: d.get('city'), note: d.get('note') }, f) }}>
            <input name="city" placeholder="Santorini" required maxLength={60} aria-label="Place" style={{ maxWidth: 140 }} />
            <input name="note" placeholder="Sunset in Oia" maxLength={120} aria-label="Why" />
            <button disabled={busy}>Add</button>
          </form>
        </section>
      </div>

      {/* 6 · Travel map */}
      <section className="us-card">
        <h2>Our travel map 🗺️</h2>
        {memories.length === 0 && <p className="us-soft">Pin every city you’ve been to together, with a photo.</p>}
        {memories.length > 0 && (
          <div className="us-travel">
            <div className="us-travel-totals">
              <span><b>{travel.countries}</b>{travel.countries === 1 ? 'country' : 'countries'}</span>
              <span><b>{travel.cities}</b>{travel.cities === 1 ? 'city' : 'cities'}</span>
              <span><b>{travel.trips}</b>{travel.trips === 1 ? 'trip' : 'trips'}</span>
            </div>
            <ul className="us-countries">
              {travel.list.map(c => (
                <li key={c.code || c.name}>
                  <span className="us-flag" aria-hidden="true">{c.flag}</span>
                  <span className="us-cname"><b>{c.name}</b> · {c.trips} {c.trips === 1 ? 'trip' : 'trips'}</span>
                  <span className="us-cities">{c.cities.map(x => `${x.city} ${x.trips}×`).join(' · ')}</span>
                </li>
              ))}
            </ul>
            <p className="us-soft" style={{ fontSize: 12 }}>Places in the same country within 2 weeks count as one trip. Tap a heart or a card to see its photos.</p>
          </div>
        )}
        <div className="us-map">
          <MemoryGlobe memories={memories} picked={picked} onPick={setPicked} buckets={buckets.filter(b => !b.visited)} overlaps={overlaps} />
          <div className="us-photos">
            {memories.map(m => (
              <button key={m.id} className={`us-photo${picked === m.id ? ' on' : ''}`} onClick={() => setPicked(picked === m.id ? null : m.id)}>
                {photos[m.id]?.[0] ? <img src={photos[m.id][0]} alt={m.city} loading="lazy" /> : <span className="us-nophoto">📍</span>}
                {(photos[m.id]?.length ?? 0) > 1 && <span className="us-count-badge">📷 {photos[m.id].length}</span>}
                <span className="us-cap"><b>{m.city}</b>{m.date ? ` · ${longDay(m.date)}` : ''}{m.note ? <em>{m.note}</em> : null}</span>
              </button>
            ))}
          </div>
        </div>
        {(() => {
          const m = memories.find(x => x.id === picked)
          if (!m) return null
          const isEditing = editing === m.id
          const urls = (photos[m.id] ?? []).map((u, index) => ({ u, index })).filter(x => x.u)
          const room = MAX_PHOTOS - m.photos.length
          return (
            <div className="us-gallery">
              <div className="us-gallery-head">
                <b>{m.city}</b>{m.date ? ` · ${longDay(m.date)}` : ''} · {urls.length} photo{urls.length === 1 ? '' : 's'}
                {!isEditing && <button className="us-edit-btn" onClick={() => setEditing(m.id)}>✏️ Edit</button>}
                <button className="us-x" aria-label="Close" onClick={() => { setPicked(null); setEditing(null) }}>×</button>
              </div>
              {isEditing ? (
                <form className="us-edit"
                  onSubmit={async e => {
                    e.preventDefault()
                    const d = new FormData(e.currentTarget)
                    await act({ op: 'edit', id: m.id, city: d.get('city'), date: d.get('date'), note: d.get('note') })
                    setEditing(null)
                  }}>
                  <label>Place<input name="city" defaultValue={m.city} required maxLength={60} /></label>
                  <label>Date<input name="date" type="date" defaultValue={m.date} /></label>
                  <label className="us-edit-note">Description<textarea name="note" defaultValue={m.note} maxLength={200} rows={2} /></label>
                  <div className="us-edit-actions">
                    <button disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
                    <button type="button" className="us-ghost" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </form>
              ) : m.note && <p className="us-soft" style={{ margin: '0 0 8px' }}>{m.note}</p>}
              {urls.length > 0 && (
                <div className="us-strip">
                  {urls.map(({ u, index }) => (
                    <figure key={u} className="us-shot">
                      <img src={u} alt={`${m.city} photo ${index + 1}`} loading="lazy" />
                      {index === 0
                        ? <span className="us-cover-tag">⭐ Cover</span>
                        : <button className="us-cover-btn" disabled={busy} onClick={() => act({ op: 'cover', id: m.id, index })}>☆ Make cover</button>}
                    </figure>
                  ))}
                </div>
              )}
              <div className="us-gallery-actions">
                {room > 0 ? (
                  <label className="us-addphotos">
                    {uploading ?? `+ Add photos (${room} left)`}
                    <input type="file" accept="image/*" multiple hidden disabled={busy}
                      onChange={async e => {
                        const input = e.currentTarget
                        const files = imageFiles(input.files).slice(0, room)
                        input.value = ''
                        if (!files.length) return
                        setBusy(true)
                        const up = await uploadAll(files, (d, t) => setUploading(`Uploading ${Math.min(d + 1, t)}/${t}…`))
                        setUploading(null)
                        if (up.paths.length) await act({ op: 'photos', id: m.id, photos: up.paths })
                        else setBusy(false)
                        if (up.error) setNote(up.error)
                      }} />
                  </label>
                ) : <span className="us-soft">10 photos max per place</span>}
                <button className="us-ghost" onClick={() => { if (confirm(`Remove ${m.city} and its photos from the map?`)) { act({ op: 'remove', id: m.id }); setPicked(null) } }}>Remove place</button>
              </div>
            </div>
          )
        })()}
        <details className="us-new">
          <summary>+ Add a place</summary>
          <form
            onSubmit={async e => {
              e.preventDefault()
              const f = e.currentTarget
              const d = new FormData(f)
              // The cover goes first; the rest keep the order they were picked in.
              const files = chosen.length ? [chosen[coverIdx], ...chosen.filter((_, k) => k !== coverIdx)].map(c => c.file) : []
              setBusy(true)
              const up = await uploadAll(files, (n, t) => setUploading(`Uploading ${Math.min(n + 1, t)}/${t}…`))
              setUploading(null)
              if (up.error && !up.paths.length) { setBusy(false); setNote(up.error); return }
              await act({ op: 'memory', city: d.get('city'), date: d.get('date'), note: d.get('note'), photos: up.paths }, f)
              pickFiles(null)
              if (up.error) setNote(up.error)
            }}
          >
            <input name="city" placeholder="Kyoto" required maxLength={60} aria-label="City" />
            <input name="date" type="date" aria-label="When" />
            <input name="note" placeholder="Cherry blossoms, our anniversary" maxLength={200} aria-label="Note" />
            <label className="us-pick">📷 Photos (up to {MAX_PHOTOS})<input name="photo" type="file" accept="image/*" multiple aria-label="Photos, up to 10" onChange={e => pickFiles(e.currentTarget.files)} /></label>
            {chosen.length > 0 && (
              <div className="us-chosen">
                <p className="us-soft" style={{ margin: 0, fontSize: 12 }}>{chosen.length > 1 ? 'Tap a photo to make it the cover.' : 'This will be the cover.'}</p>
                <div className="us-chosen-grid">
                  {chosen.map((c, k) => (
                    <button type="button" key={c.url} className={`us-thumb${k === coverIdx ? ' on' : ''}`} onClick={() => setCoverIdx(k)} aria-label={`Photo ${k + 1}${k === coverIdx ? ', cover' : ''}`}>
                      <img src={c.url} alt="" />
                      {k === coverIdx && <span className="us-cover-tag">⭐ Cover</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button disabled={busy}>{uploading ?? (busy ? 'Saving…' : 'Save')}</button>
          </form>
        </details>
      </section>
      <p className="us-soft" style={{ textAlign: 'center', marginTop: 18 }}>Signed in as {me}. {other} sees the same page.</p>
    </div>
  )
}

// A small draggable globe with a heart on every city you've been to together.
function MemoryGlobe({ memories, picked, onPick, buckets = [], overlaps = [] }: { memories: Memory[]; picked: number | null; onPick: (id: number) => void; buckets?: Bucket[]; overlaps?: Overlap[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const state = useRef({ memories, picked, onPick, buckets, overlaps })
  state.current = { memories, picked, onPick, buckets, overlaps }
  const view = useRef({ lon: 51.6, lat: 20, drag: false, x: 0, y: 0, moved: 0, idle: 0 })

  useEffect(() => {
    const p = memories.find(m => m.id === picked)
    if (p) { view.current.lon = p.lon; view.current.lat = Math.max(-50, Math.min(50, p.lat)); view.current.idle = performance.now() }
  }, [picked, memories])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const x = c.getContext('2d')!
    let raf = 0
    let pins: { id: number; x: number; y: number }[] = []
    const frame = (ts: number) => {
      const W = c.clientWidth
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(W * dpr) }
      x.setTransform(dpr, 0, 0, dpr, 0, 0)
      const C = W / 2, R = W * 0.46, v = view.current
      if (!v.drag && performance.now() - v.idle > 5000) v.lon += 0.04
      const P = ([la, lo]: P2) => {
        const l = (lo - v.lon) * D, p = la * D, p0 = v.lat * D
        return { x: C + R * Math.cos(p) * Math.sin(l), y: C - R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)), z: Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l) }
      }
      x.clearRect(0, 0, W, W)
      const g = x.createRadialGradient(C - R * 0.3, C - R * 0.4, R * 0.1, C, C, R)
      g.addColorStop(0, '#4A6FA6'); g.addColorStop(0.7, '#223F6E'); g.addColorStop(1, '#13274A')
      x.fillStyle = g
      x.beginPath(); x.arc(C, C, R, 0, 7); x.fill()
      const dot = Math.max(1, R / 130)
      for (const ll of LAND) {
        const p = P(ll)
        if (p.z <= 0) continue
        x.fillStyle = `rgba(255,236,210,${0.25 + 0.6 * p.z})`
        x.beginPath(); x.arc(p.x, p.y, dot, 0, 7); x.fill()
      }
      pins = []
      const { memories: ms, picked: pk, buckets: bs, overlaps: os } = state.current
      // 🤍 Bucket list (not visited yet) and 💞 upcoming shared layovers.
      x.textAlign = 'center'
      for (const b of bs) {
        const p = P([b.lat, b.lon])
        if (p.z <= 0) continue
        const s = Math.max(12, R * 0.075)
        x.globalAlpha = 0.5 + 0.5 * p.z
        x.font = `${s}px system-ui`
        x.fillText('🤍', p.x, p.y + s * 0.35)
        x.globalAlpha = 1
      }
      for (const o of os) {
        const p = P(o.at)
        if (p.z <= 0) continue
        const s = Math.max(14, R * 0.09) * (1 + 0.12 * Math.sin(ts / 250))
        x.font = `${s}px system-ui`
        x.fillText('💞', p.x, p.y + s * 0.35)
      }
      for (const m of ms) {
        const p = P([m.lat, m.lon])
        if (p.z <= 0) continue
        const s = (m.id === pk ? 1.5 : 1) * Math.max(14, R * 0.09) * (1 + 0.06 * Math.sin(ts / 400 + m.id))
        x.font = `${s}px system-ui`
        x.textAlign = 'center'
        x.fillText('❤️', p.x, p.y + s * 0.35)
        if (m.id === pk) {
          x.font = `600 ${Math.max(11, R * 0.06)}px system-ui`
          x.fillStyle = '#fff'
          x.fillText(m.city, p.x, p.y - s * 0.6)
        }
        pins.push({ id: m.id, x: p.x, y: p.y })
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    const down = (e: PointerEvent) => { Object.assign(view.current, { drag: true, x: e.clientX, y: e.clientY, moved: 0 }); c.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      const v = view.current
      if (!v.drag) return
      v.lon -= (e.clientX - v.x) * 0.4
      v.lat = Math.max(-60, Math.min(60, v.lat + (e.clientY - v.y) * 0.4))
      v.moved += Math.abs(e.clientX - v.x) + Math.abs(e.clientY - v.y)
      v.x = e.clientX; v.y = e.clientY; v.idle = performance.now()
    }
    const up = (e: PointerEvent) => {
      const v = view.current
      v.drag = false; v.idle = performance.now()
      if (v.moved < 6) {
        const r = c.getBoundingClientRect()
        const px = e.clientX - r.left, py = e.clientY - r.top
        const hit = pins.map(p => ({ ...p, d: Math.hypot(p.x - px, p.y - py) })).sort((a, b) => a.d - b.d)[0]
        if (hit && hit.d < 26) state.current.onPick(hit.id)
      }
    }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up)
    return () => { cancelAnimationFrame(raf); c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up) }
  }, [])

  return <canvas ref={ref} className="us-globe" role="img" aria-label="Globe with a heart on every place you've been together" />
}

const CSS = `
.us { max-width: 980px; }
.us-note { background: var(--clay-tint); color: var(--clay-deep); border-radius: 12px; padding: 10px 14px; margin-bottom: 14px; font-size: 14px; cursor: pointer; }
.us-hero { border-radius: 22px; padding: 22px 22px 16px; color: #F7EEE4; margin-bottom: 18px;
  background: linear-gradient(160deg,#0C172C 0%,#26406B 45%,#8C6A78 78%,#D39762 100%); box-shadow: 0 10px 30px rgba(30,30,60,.18); }
.us-hero-label { font-size: 13px; letter-spacing: .06em; text-transform: uppercase; opacity: .8; }
.us-count { display: flex; gap: 14px; margin: 10px 0 6px; flex-wrap: wrap; }
.us-count span { display: flex; flex-direction: column; align-items: center; background: rgba(255,255,255,.1); border-radius: 14px; padding: 8px 12px; min-width: 64px; }
.us-count b { font-weight: 650; letter-spacing: -.02em; font-size: clamp(30px, 6vw, 44px); line-height: 1.05; font-variant-numeric: tabular-nums; }
.us-count i { font-style: normal; font-size: 11px; opacity: .75; }
.us-hero-sub { font-size: 14px; opacity: .92; }
.us-windows { list-style: none; padding: 0; margin: 14px 0 0; border-top: 1px solid rgba(255,255,255,.15); }
.us-windows li { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; padding: 7px 0; border-bottom: 1px solid rgba(255,255,255,.08); }
.us-hero-foot { font-size: 11.5px; opacity: .65; margin-top: 10px; }
.us-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.us-card { background: var(--card); border: 1px solid var(--line); border-radius: var(--r-20); padding: 16px 18px; margin-bottom: 16px; }
.us-card h2 { font-size: 16px; margin: 0 0 10px; }
.us-soft { color: var(--ink-soft); font-size: 13px; }
.us-goal { display: flex; gap: 12px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid var(--line); }
.us-ring { width: 52px; height: 52px; flex: none; }
.us-goal-body { flex: 1; min-width: 0; }
.us-goal-title { font-weight: 650; }
.us-inline, .us-new form, .us-split { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.us input, .us select { border: 1px solid var(--line); background: var(--paper); border-radius: 10px; padding: 7px 9px; font-size: 14px; min-width: 0; color: var(--ink); }
.us-inline input { width: 110px; }
.us-split input[name=title] { flex: 1 1 140px; } .us-split input[name=amount] { width: 90px; }
.us-new form input[name=title], .us-new form input[name=city], .us-new form input[name=note] { flex: 1 1 150px; }
.us button { border: 0; background: var(--btn); color: var(--btn-ink); border-radius: var(--r-13); padding: 10px 16px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.us button:disabled { opacity: .5; }
.us .us-x { background: none; color: var(--ink-faint); padding: 2px 8px; font-size: 18px; line-height: 1; }
.us-new { margin-top: 10px; } .us-new summary { cursor: pointer; color: var(--clay-deep); font-weight: 600; font-size: 14px; }
.us-balance { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--clay-tint); border-radius: 12px; padding: 12px 14px; font-size: 15px; }
.us-balance span { font-weight: 700; font-size: 18px; color: var(--clay-deep); }
.us-balance button { margin-left: auto; }
.us-square { background: rgba(75,122,90,.12); color: var(--sage); }
.us-list { list-style: none; padding: 0; margin: 10px 0 0; max-height: 320px; overflow: auto; }
.us-list li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
.us-list em { display: block; font-style: normal; font-size: 12px; color: var(--ink-faint); }
.us-settled { opacity: .45; }
.us-travel-totals { display: flex; gap: 10px; margin: 4px 0 10px; }
.us-travel-totals span { flex: 1; background: var(--clay-tint); border-radius: 12px; padding: 8px 10px; text-align: center; font-size: 12px; color: var(--ink-soft); display: flex; flex-direction: column; }
.us-travel-totals b { font-weight: 650; letter-spacing: -.02em; font-size: 26px; color: var(--clay-deep); line-height: 1.1; }
.us-countries { list-style: none; padding: 0; margin: 0 0 6px; }
.us-countries li { display: grid; grid-template-columns: 30px 1fr; column-gap: 8px; padding: 7px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
.us-flag { grid-row: span 2; font-size: 22px; line-height: 1.2; }
.us-cities { color: var(--ink-soft); font-size: 12.5px; }
.us-map { display: grid; grid-template-columns: minmax(220px, 340px) 1fr; gap: 16px; align-items: start; margin-top: 8px; }
.us-globe { width: 100%; aspect-ratio: 1; touch-action: none; cursor: grab; }
.us-photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; }
.us .us-photo { position: relative; font-weight: 400; background: var(--paper); color: var(--ink); border: 2px solid transparent; border-radius: 12px; padding: 0; overflow: hidden; text-align: left; display: flex; flex-direction: column; }
.us .us-photo.on { border-color: var(--clay); }
.us-photo img { width: 100%; aspect-ratio: 4/3; object-fit: cover; display: block; }
.us-nophoto { aspect-ratio: 4/3; display: grid; place-items: center; font-size: 28px; background: var(--clay-tint); }
.us-cap { padding: 6px 8px; font-size: 12.5px; }
.us-cap em { display: block; font-style: normal; color: var(--ink-soft); font-size: 12px; }
.us-wrapped-link { display: flex; align-items: center; gap: 8px; text-decoration: none; margin: 0 0 14px; padding: 14px 18px; border-radius: var(--r-20); color: var(--ink);
  background: var(--card); border: 1px solid var(--line); font-size: 14px; }
.us-wrapped-link span { margin-left: auto; font-size: 18px; }
.us-hero-ideas { margin-top: 10px; }
.us .us-ideas-btn { background: rgba(255,240,225,.16); color: #FBE9DA; border: 1px solid rgba(255,220,190,.3); border-radius: 999px; padding: 5px 12px; font-size: 12.5px; }
.us-ideas { list-style: none; margin: 8px 0 0; padding: 10px 12px; background: rgba(255,245,235,.12); border-radius: 12px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 1.45; }
.us-windows .us-win-row { display: flex; justify-content: space-between; gap: 10px; }
.us-windows li { flex-direction: column; align-items: stretch; }
.us-windows .us-ideas-btn { align-self: flex-start; margin-top: 4px; padding: 3px 10px; font-size: 11.5px; }
.us-overlaps { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }
.us-overlap { background: rgba(255,214,107,.16); border: 1px solid rgba(255,214,107,.35); border-radius: 12px; padding: 8px 12px; font-size: 13px; }
.us-overlap span { opacity: .85; }
.us-wishes { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.us-wishes li { display: flex; align-items: flex-start; gap: 8px; font-size: 14px; }
.us-wishes li.done .us-wish-body b { text-decoration: line-through; opacity: .6; }
.us-wish-body { flex: 1; min-width: 0; }
.us .us-check { background: none; border: 0; padding: 0; font-size: 17px; line-height: 1.2; cursor: pointer; }
.us-wish-form { display: flex; gap: 6px; }
.us-wish-form input { flex: 1; min-width: 0; }
.us-count-badge { position: absolute; top: 6px; right: 6px; background: rgba(0,0,0,.55); color: #fff; font-size: 11px; border-radius: 999px; padding: 2px 7px; }
.us-gallery { margin-top: 14px; border: 1px solid var(--line); border-radius: 14px; padding: 12px; background: var(--paper); }
.us-gallery-head { display: flex; align-items: center; gap: 6px; font-size: 14px; margin-bottom: 6px; }
.us-gallery-head .us-x { margin-left: 4px; }
.us .us-edit-btn { margin-left: auto; background: none; color: var(--clay); border: 1px solid var(--line); font-size: 13px; padding: 4px 10px; }
.us-edit { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.us-edit label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--ink-soft); flex: 1 1 140px; }
.us-edit .us-edit-note { flex: 1 1 100%; }
.us-edit textarea { font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--line); resize: vertical; }
.us-edit-actions { display: flex; gap: 8px; }
.us-strip { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 6px; }
.us-shot { position: relative; margin: 0; flex: none; scroll-snap-align: center; max-width: 88%; }
.us-shot img { max-width: 100% !important; }
.us-cover-tag { position: absolute; left: 8px; bottom: 8px; background: rgba(0,0,0,.6); color: #FFD66B; font-size: 12px; border-radius: 999px; padding: 3px 9px; pointer-events: none; }
.us .us-cover-btn { position: absolute; left: 8px; bottom: 8px; background: rgba(0,0,0,.55); color: #fff; font-size: 12px; border-radius: 999px; padding: 3px 10px; border: 0; }
.us-chosen { flex: 1 1 100%; display: flex; flex-direction: column; gap: 6px; }
.us-chosen-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 6px; }
.us .us-thumb { position: relative; padding: 0; border: 2px solid transparent; border-radius: 10px; overflow: hidden; background: none; aspect-ratio: 1; }
.us .us-thumb.on { border-color: #E0A93B; }
.us-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.us-thumb .us-cover-tag { left: 4px; bottom: 4px; font-size: 10px; padding: 1px 6px; }
.us-strip img { height: min(320px, 56vw); width: auto; max-width: 88%; object-fit: cover; border-radius: 10px; scroll-snap-align: center; flex: none; }
.us-gallery-actions { display: flex; align-items: center; gap: 10px; margin-top: 10px; flex-wrap: wrap; }
.us-addphotos { background: var(--btn); color: var(--btn-ink); border-radius: var(--r-13); padding: 10px 16px; font-size: 14px; font-weight: 600; cursor: pointer; }
.us .us-ghost { background: none; color: var(--rust); border: 1px solid var(--line); }
.us-pick { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--ink-soft); flex: 1 1 200px; }
.us .us-del { position: absolute; top: 4px; right: 4px; background: rgba(0,0,0,.5); color: #fff; border-radius: 50%; width: 24px; height: 24px; display: grid; place-items: center; padding: 0; }
@media (max-width: 760px) {
  .us-cols, .us-map { grid-template-columns: 1fr; }
  .us-globe { max-width: 320px; margin: 0 auto; }
  .us-count span { min-width: 56px; padding: 6px 8px; }
}
`
