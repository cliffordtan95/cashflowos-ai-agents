import 'server-only'

// 🌤️ Weather helpers for the Layover Weather agent.
// Uses Open-Meteo (https://open-meteo.com): free, no account, no API key.
// Forecasts reach 16 days ahead; anything later returns null ("too far out").

export type DayForecast = {
  date: string          // YYYY-MM-DD (local to the city)
  code: number          // WMO weather code
  min: number           // °C
  max: number           // °C
  rain: number | null   // max chance of precipitation, %
}

export type Place = { lat: number; lon: number; name: string; country: string; tz: string }

const FORECAST_DAYS = 16

// Find a city's coordinates. countryCode (ISO-2, e.g. "FI") picks the right
// "Victoria" or "San Jose" when several places share a name.
export async function geocode(city: string, countryCode?: string): Promise<Place | null> {
  try {
    const url =
      'https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=' +
      encodeURIComponent(city)
    const res = await fetch(url, { next: { revalidate: 86_400 } })
    if (!res.ok) return null
    const body = await res.json()
    const list: any[] = body?.results ?? []
    if (!list.length) return null
    const cc = (countryCode || '').toUpperCase()
    const hit = (cc && list.find(r => (r.country_code || '').toUpperCase() === cc)) || list[0]
    return {
      lat: Number(hit.latitude),
      lon: Number(hit.longitude),
      name: String(hit.name),
      country: String(hit.country_code || cc || ''),
      tz: String(hit.timezone || 'auto'),
    }
  } catch {
    return null
  }
}

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// Daily forecast for [start, end] (inclusive). Days beyond the 16-day horizon
// are dropped; if none are left the result is [].
export async function forecast(lat: number, lon: number, start: string, end: string): Promise<DayForecast[]> {
  const today = new Date().toISOString().slice(0, 10)
  const horizon = addDays(today, FORECAST_DAYS - 1)
  const from = start < today ? today : start
  const to = end > horizon ? horizon : end
  if (from > to) return []
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=auto&start_date=${from}&end_date=${to}`
    const res = await fetch(url, { next: { revalidate: 3_600 } })
    if (!res.ok) return []
    const d = (await res.json())?.daily
    if (!d?.time) return []
    return (d.time as string[]).map((date, i) => ({
      date,
      code: Number(d.weather_code?.[i] ?? -1),
      min: Math.round(Number(d.temperature_2m_min?.[i])),
      max: Math.round(Number(d.temperature_2m_max?.[i])),
      rain: d.precipitation_probability_max?.[i] ?? null,
    }))
  } catch {
    return []
  }
}

// WMO weather code → emoji + words.
export function describe(code: number): { icon: string; text: string } {
  if (code === 0) return { icon: '☀️', text: 'clear' }
  if (code <= 2) return { icon: '🌤️', text: 'partly cloudy' }
  if (code === 3) return { icon: '☁️', text: 'overcast' }
  if (code === 45 || code === 48) return { icon: '🌫️', text: 'fog' }
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: 'drizzle' }
  if (code >= 61 && code <= 67) return { icon: '🌧️', text: 'rain' }
  if (code >= 71 && code <= 77) return { icon: '❄️', text: 'snow' }
  if (code >= 80 && code <= 82) return { icon: '🌦️', text: 'showers' }
  if (code === 85 || code === 86) return { icon: '🌨️', text: 'snow showers' }
  if (code >= 95) return { icon: '⛈️', text: 'thunderstorms' }
  return { icon: '🌡️', text: 'mixed' }
}

// A short packing tip from the whole layover's forecast.
export function packingTip(days: DayForecast[]): string {
  if (!days.length) return ''
  const lo = Math.min(...days.map(d => d.min))
  const hi = Math.max(...days.map(d => d.max))
  const wet = days.some(d => (d.rain ?? 0) >= 50 || [61, 63, 65, 80, 81, 82, 95].includes(d.code))
  const snow = days.some(d => (d.code >= 71 && d.code <= 77) || d.code === 85 || d.code === 86)
  const tips: string[] = []
  if (lo <= 0 || snow) tips.push('🧥 heavy coat, gloves and warm layers')
  else if (lo <= 10) tips.push('🧥 a warm jacket')
  else if (lo <= 17) tips.push('🧶 a light jacket for the evenings')
  if (hi >= 30) tips.push('🕶️ light clothes and sunscreen')
  if (wet) tips.push('☂️ an umbrella')
  return tips.length ? 'Pack: ' + tips.join(', ') : 'Pack: normal clothes, mild weather'
}

const fmtDay = (iso: string) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

// One day as a compact line: "Thu 17: 🌧️ rain, -2 to 1°C, rain 60%".
export function dayLine(d: DayForecast): string {
  const w = describe(d.code)
  const rain = d.rain !== null && d.rain !== undefined ? `, rain ${d.rain}%` : ''
  return `${fmtDay(d.date)}: ${w.icon} ${w.text}, ${d.min} to ${d.max}°C${rain}`
}
