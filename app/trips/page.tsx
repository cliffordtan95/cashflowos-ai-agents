// ✈️ Trips — your layovers from the roster, with the weather at each one.
// Reads category==='trip' rows (written by the Layover Weather agent).
import { getRecords, todayISO } from '@/lib/records'
import { tripForecast } from '@/lib/layover-weather'
import { describe, packingTip } from '@/lib/weather'
import Empty from '@/app/_components/Empty'
import Stat from '@/app/_components/Stat'

export const dynamic = 'force-dynamic'

const fmt = (iso?: string) =>
  iso
    ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    : '—'

export default async function Trips() {
  const today = todayISO()
  const rows = (await getRecords())
    .filter(r => r.category === 'trip')
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
  const upcoming = rows.filter(r => String(r.meta?.depart_date ?? r.due_date) >= today)
  const past = rows.length - upcoming.length
  const forecasts = await Promise.all(upcoming.map(r => (r.status === 'turnaround' ? [] : tripForecast(r))))

  return (
    <>
      <h1 className="ph">Trips ✈️</h1>
      <p className="cap">
        Your layovers and the weather there. Send your roster to the bot with the caption &quot;roster&quot; to add them.
      </p>

      <div className="grid">
        <Stat label="Upcoming" value={upcoming.length} />
        <Stat label="Layovers" value={upcoming.filter(r => r.status !== 'turnaround').length} />
        <Stat label="Flown" value={past} />
      </div>

      {upcoming.length === 0 ? (
        <Empty label="upcoming trips" />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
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
