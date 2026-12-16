// 🌏 Travel counts for the "Us" travel map: how many countries, and how many
// trips to each country and city. Used by the Us page and by Ginger.
//
// Counting rule: every pin is a visit, but pins in the same place within
// TRIP_GAP_DAYS of each other are ONE trip — so five photos from one Tokyo
// week count once, and Tokyo + Kyoto in the same week is one Japan trip
// (Tokyo 1, Kyoto 1). Pins without a date each count as their own trip.

export const TRIP_GAP_DAYS = 14
type Pin = { city: string; country: string; date: string }
export type CountryStat = { code: string; name: string; flag: string; trips: number; cities: { city: string; trips: number }[] }
export type TravelStats = { countries: number; cities: number; trips: number; list: CountryStat[] }

const day = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(iso + 'T00:00:00Z') / 86_400_000 : NaN)

// Count trips in a list of dates: a gap over TRIP_GAP_DAYS starts a new trip.
function countTrips(dates: string[]): number {
  const known = dates.map(day).filter(Number.isFinite).sort((a, b) => a - b)
  let trips = dates.length - known.length // undated pins: one trip each
  for (let i = 0; i < known.length; i++) if (i === 0 || known[i] - known[i - 1] > TRIP_GAP_DAYS) trips++
  return trips
}

export const flagOf = (code: string) =>
  /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)) : '📍'

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code
  } catch {
    return code || 'Somewhere'
  }
}

export function travelStats(pins: Pin[]): TravelStats {
  const byCountry = new Map<string, Pin[]>()
  for (const p of pins) {
    const code = (p.country || '').toUpperCase()
    byCountry.set(code, [...(byCountry.get(code) ?? []), p])
  }
  const list: CountryStat[] = [...byCountry].map(([code, ps]) => {
    const byCity = new Map<string, Pin[]>()
    for (const p of ps) byCity.set(p.city, [...(byCity.get(p.city) ?? []), p])
    return {
      code,
      name: code ? countryName(code) : 'Somewhere',
      flag: flagOf(code),
      trips: countTrips(ps.map(p => p.date)),
      cities: [...byCity].map(([city, cs]) => ({ city, trips: countTrips(cs.map(c => c.date)) })).sort((a, b) => b.trips - a.trips || a.city.localeCompare(b.city)),
    }
  })
  list.sort((a, b) => b.trips - a.trips || a.name.localeCompare(b.name))
  return {
    countries: list.filter(c => c.code).length,
    cities: list.reduce((n, c) => n + c.cities.length, 0),
    trips: list.reduce((n, c) => n + c.trips, 0),
    list,
  }
}
