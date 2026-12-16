import Link from 'next/link'
import { getRecords } from '@/lib/records'
import { togetherWindows, planWindow, rosterPeople } from '@/lib/layover-weather'
import { couple, memories, photoUrls } from '@/lib/couple'
import { globeData } from '@/lib/globe'
import { travelStats } from '@/lib/travel-stats'

export const dynamic = 'force-dynamic'

// 🎁 "Our year Wrapped": a year-in-review for the two of you. All maths over
// what Ginger already has (travel map + saved rosters), no AI, no writes.
// In January it shows the year that just ended.

const HOUR = 3_600_000
const yearOf = (ms: number) => Number(new Date(ms + 3 * HOUR).toISOString().slice(0, 4))
function km(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180
  const d = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(d))
}
const n = (v: number) => Math.round(v).toLocaleString('en-GB')
const monthName = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })

export default async function Wrapped() {
  const now = Date.now()
  const today = new Date(now + 3 * HOUR)
  const Y = today.getUTCMonth() === 0 ? today.getUTCFullYear() - 1 : today.getUTCFullYear()
  const rows = await getRecords()
  const { owner, partner } = couple(rows)

  // ❤️ Places together this year (travel map).
  const allMem = memories(rows)
  const mem = allMem.filter(m => m.date.startsWith(String(Y)))
  const t = travelStats(mem)
  const photoCount = mem.reduce((s, m) => s + m.photos.length, 0)
  const covers = await photoUrls(mem.length ? mem : allMem)
  const favourites = (mem.length ? mem : allMem)
    .filter(m => covers[m.id]?.[0])
    .slice(0, 6)
    .map(m => ({ id: m.id, city: m.city, date: m.date, url: covers[m.id][0] }))

  // ✈️ Flying this year (saved rosters only).
  const g = await globeData(rows)
  const legs = g.legs.filter(l => yearOf(l.start) === Y && l.start <= now)
  const people = [owner, partner].map(name => {
    const mine = legs.filter(l => l.person === name)
    const stays = g.stays.filter(s => s.person === name && yearOf(s.start) === Y && s.start <= now)
    const count = new Map<string, number>()
    for (const s of stays) count.set(s.city, (count.get(s.city) ?? 0) + 1)
    const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0]
    return {
      name,
      flights: mine.length,
      km: mine.reduce((s, l) => s + km(l.from, l.to), 0),
      hours: mine.reduce((s, l) => s + (l.end - l.start) / HOUR, 0),
      cities: count.size,
      top: top ? `${top[0]}${top[1] > 1 ? ` ×${top[1]}` : ''}` : null,
    }
  })
  const totalKm = people.reduce((s, p) => s + p.km, 0)
  const rp = rosterPeople(rows)
  const covered = rp.length ? `${monthName(rp.reduce((a, p) => (p.start < a ? p.start : a), rp[0].start))} – ${monthName(rp.reduce((a, p) => (p.end > a ? p.end : a), rp[0].end))}` : null

  // 🏠 Time together at home this year (so far, from the saved rosters).
  const wins = togetherWindows(rows).windows.filter(w => yearOf(w.start) === Y && w.start <= now)
  const togetherHours = wins.reduce((s, w) => s + (Math.min(w.end, now) - w.start) / HOUR, 0)
  const fullDays = wins.reduce((s, w) => s + planWindow(w, rows).fullDays.filter(d => Date.parse(d + 'T22:00:00+03:00') <= now).length, 0)
  const shared = g.overlaps.filter(o => yearOf(o.start) === Y)

  const laps = totalKm / 40_075

  return (
    <div className="wr">
      <style>{CSS}</style>
      <Link href="/us" className="wr-back">← Us</Link>
      <header className="wr-card wr-hero">
        <div className="wr-kicker">🎁 {owner} &amp; {partner}</div>
        <h1>Our {Y}<br />Wrapped</h1>
        <p>Your year together, by Ginger 🐾</p>
      </header>

      <section className="wr-card wr-c1">
        <div className="wr-kicker">❤️ Places we went together</div>
        {mem.length ? (
          <>
            <div className="wr-big">{t.countries} <span>{t.countries === 1 ? 'country' : 'countries'}</span></div>
            <div className="wr-row"><b>{t.cities}</b> {t.cities === 1 ? 'city' : 'cities'} · <b>{t.trips}</b> {t.trips === 1 ? 'trip' : 'trips'} · <b>{photoCount}</b> photos</div>
            <ul className="wr-flags">{t.list.map(c => <li key={c.code || c.name}>{c.flag} {c.name}<span>{c.cities.map(x => x.city).join(', ')}</span></li>)}</ul>
          </>
        ) : (
          <p className="wr-soft">No places pinned for {Y} yet. Add your trips on the Us page travel map and they&apos;ll show here.</p>
        )}
      </section>

      {favourites.length > 0 && (
        <section className="wr-card wr-c2">
          <div className="wr-kicker">📸 {mem.length ? 'Favourite moments' : 'Our moments'}</div>
          <div className="wr-photos">
            {favourites.map(f => (
              <figure key={f.id}>
                <img src={f.url} alt={f.city} loading="lazy" />
                <figcaption>{f.city}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="wr-card wr-c3">
        <div className="wr-kicker">✈️ In the air</div>
        <div className="wr-big">{n(totalKm)} <span>km flown</span></div>
        <div className="wr-row">{laps >= 0.1 ? <>That&apos;s <b>{laps.toFixed(1)}×</b> around the Earth 🌍</> : 'Just getting started 🌍'}</div>
        <div className="wr-people">
          {people.map(p => (
            <div key={p.name}>
              <b>{p.name}</b>
              <span>{p.flights} flights · {n(p.km)} km · {n(p.hours)} h in the air</span>
              <span>{p.cities} layover cities{p.top ? ` · most visited: ${p.top}` : ''}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="wr-card wr-c4">
        <div className="wr-kicker">🏠 Home together</div>
        <div className="wr-big">{n(togetherHours)} <span>hours</span></div>
        <div className="wr-row"><b>{fullDays}</b> full {fullDays === 1 ? 'day' : 'days'} together · <b>{wins.length}</b> times both home{shared.length ? <> · <b>{shared.length}</b> shared {shared.length === 1 ? 'layover' : 'layovers'} 💞</> : null}</div>
      </section>

      <p className="wr-foot">
        Flights and time together come from the rosters you&apos;ve sent Ginger{covered ? ` (${covered})` : ''}; send more months and this grows.
        Places and photos come from your travel map.
      </p>
    </div>
  )
}

const CSS = `
.wr { max-width: 560px; margin: 0 auto; padding: 8px 0 40px; display: flex; flex-direction: column; gap: 14px; }
.wr-back { align-self: flex-start; text-decoration: none; color: var(--clay, #C9703F); font-size: 14px; }
.wr-card { border-radius: 24px; padding: 24px 22px; color: #FBF3EA; box-shadow: 0 10px 28px rgba(20,20,50,.18); }
.wr-hero { background: linear-gradient(160deg,#0C172C 0%,#1E3258 40%,#6B4E7A 75%,#D39762 100%); text-align: center; padding: 40px 22px; }
.wr-hero h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-size: 44px; line-height: 1.05; margin: 10px 0; color: #fff; }
.wr-hero p { margin: 0; opacity: .85; }
.wr-c1 { background: linear-gradient(150deg,#C9566F,#E08A6B); }
.wr-c2 { background: linear-gradient(150deg,#2E4A7A,#4D5F88); }
.wr-c3 { background: linear-gradient(150deg,#1E3258,#3F86D6); }
.wr-c4 { background: linear-gradient(150deg,#6B4E7A,#C9703F); }
.wr-kicker { font-size: 13px; letter-spacing: .04em; text-transform: uppercase; opacity: .85; }
.wr-big { font-family: Georgia, serif; font-size: 52px; line-height: 1.1; margin: 8px 0 4px; color: #fff; }
.wr-big span { font-family: -apple-system, system-ui, sans-serif; font-size: 18px; opacity: .9; }
.wr-row { font-size: 15px; opacity: .95; }
.wr-row b { font-size: 17px; }
.wr-soft { opacity: .85; font-size: 14px; }
.wr-flags { list-style: none; padding: 0; margin: 14px 0 0; display: flex; flex-direction: column; gap: 6px; font-size: 16px; }
.wr-flags span { display: block; font-size: 12.5px; opacity: .8; margin-left: 28px; }
.wr-photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-top: 12px; }
.wr-photos figure { margin: 0; position: relative; border-radius: 14px; overflow: hidden; aspect-ratio: 4/5; }
.wr-photos img { width: 100%; height: 100%; object-fit: cover; display: block; }
.wr-photos figcaption { position: absolute; left: 8px; bottom: 8px; font-size: 12px; background: rgba(0,0,0,.5); padding: 2px 8px; border-radius: 999px; }
.wr-people { display: flex; flex-direction: column; gap: 10px; margin-top: 14px; }
.wr-people div { background: rgba(255,255,255,.12); border-radius: 14px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
.wr-people b { font-size: 15px; }
.wr-foot { font-size: 12px; color: var(--ink-soft, #8A7D77); text-align: center; margin: 4px 12px 0; }
`
