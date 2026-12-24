// ❤️ "17 full days" that opens to the dates. Days in a row are shown as one range,
// so a long stay at home never fills the screen.
const DAY_MS = 86_400_000
const at = (iso: string) => Date.parse(iso + 'T12:00:00Z')
const name = (iso: string) => new Date(at(iso)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export function dayRanges(days: string[]): string[] {
  const runs: [string, string][] = []
  for (const d of [...new Set(days)].sort()) {
    const last = runs[runs.length - 1]
    if (last && at(d) - at(last[1]) === DAY_MS) last[1] = d
    else runs.push([d, d])
  }
  return runs.map(([a, b]) => (a === b ? name(a) : `${name(a)} to ${name(b)}`))
}

export default function FullDays({ days }: { days: string[] }) {
  if (!days.length) return null
  if (days.length === 1) return <div className="fd">❤️ Full day: {name(days[0])}</div>
  return (
    <details className="fd">
      <summary>❤️ {days.length} full days</summary>
      <ul>{dayRanges(days).map(r => <li key={r}>{r}</li>)}</ul>
    </details>
  )
}
