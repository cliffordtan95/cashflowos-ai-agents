// ✈️ Trips — everyone's layovers from their rosters, the weather there, and when
// you're all in Doha together. Reads category 'trip' + 'roster' rows (written by
// the Layover Weather agent).
import { getRecords, todayISO } from '@/lib/records'
import { tripForecast, upcomingTogether, fmtHours } from '@/lib/layover-weather'
import { describe, packingTip } from '@/lib/weather'
import Empty from '@/app/_components/Empty'
import Stat from '@/app/_components/Stat'

export const dynamic = 'force-dynamic'

const fmt = (iso?: string) =>
  iso
    ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    : '—'
const fmtWhen = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })

export default async function Trips() {
  const today = todayISO()
  const all = await getRecords()
  const rows = all
    .filter(r => r.category === 'trip')
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
  const upcoming = rows.filter(r => String(r.meta?.depart_date ?? r.due_date) >= today)
  const multi = new Set(rows.map(r => r.meta?.person ?? '')).size > 1
  const forecasts = await Promise.all(upcoming.map(r => (r.status === 'turnaround' ? [] : tripForecast(r))))
  const together = upcomingTogether(all)

  return (
    <>
      <h1 className="ph">Trips ✈️</h1>
      <p className="cap">
        Layovers from your rosters, the weather there, and when you&apos;re both in Doha. Send a roster to the bot with
        the caption &quot;roster&quot; (or &quot;roster &lt;name&gt;&quot; for someone else).
      </p>

      <div className="grid">
        <Stat label="Upcoming" value={upcoming.length} />
        <Stat label="Layovers" value={upcoming.filter(r => r.status !== 'turnaround').length} />
        <Stat label="Together in Doha" value={together.windows.length} />
      </div>

      {together.people.length >= 2 && (
        <>
          <h2 className="ph" style={{ fontSize: '1.1rem', marginTop: '1.5rem' }}>
            Together in Doha 🏠 ({together.people.join(' & ')})
          </h2>
          {together.windows.length === 0 ? (
            <p className="cap">No overlap in the saved rosters.</p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>From (Doha time)</th>
                  <th>Until</th>
                  <th>Hours</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {together.windows.map(w => (
                  <tr key={w.start}>
                    <td data-label="From">{fmtWhen(w.start)}</td>
                    <td data-label="Until">{w.rosterEnd ? `end of roster (${fmtWhen(w.end)})` : fmtWhen(w.end)}</td>
                    <td data-label="Hours">{fmtHours(w.hours)}{w.rosterEnd ? '+' : ''}</td>
                    <td data-label="Note">{w.standby.length ? `⚠️ standby: ${w.standby.join(', ')}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <h2 className="ph" style={{ fontSize: '1.1rem', marginTop: '1.5rem' }}>Layovers 🌤️</h2>
      {upcoming.length === 0 ? (
        <Empty label="upcoming trips" />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              {multi && <th>Who</th>}
              <th>Where</th>
              <th>Dates</th>
              <th>Flights</th>
              <th>Weather</th>
            </tr>
          </thead>
          <tbody>
            {upcoming.map((r, i) => {
              const days = forecasts[i]
              return (
                <tr key={r.id}>
                  {multi && <td data-label="Who">{r.meta?.person ?? '—'}</td>}
                  <td data-label="Where">{r.title}</td>
                  <td data-label="Dates">
                    {fmt(r.meta?.arrive_date)}
                    {r.meta?.depart_date !== r.meta?.arrive_date ? ` – ${fmt(r.meta?.depart_date)}` : ''}
                  </td>
                  <td data-label="Flights">
                    {[r.meta?.flight_out, r.meta?.flight_back].filter(Boolean).join(' / ') || '—'}
                  </td>
                  <td data-label="Weather">
                    {r.status === 'turnaround' ? (
                      'Turnaround'
                    ) : days.length === 0 ? (
                      'Forecast closer to the date'
                    ) : (
                      <>
                        {days.map(d => (
                          <div key={d.date}>
                            {fmt(d.date)}: {describe(d.code).icon} {d.min}–{d.max}°C
                            {d.rain !== null ? ` · rain ${d.rain}%` : ''}
                          </div>
                        ))}
                        <div style={{ opacity: 0.75 }}>{packingTip(days)}</div>
                      </>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}
