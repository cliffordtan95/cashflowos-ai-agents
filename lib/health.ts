import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'

// 🩺 "Ginger is OK": counts the background jobs per day so a weekly Telegram
// line can say whether they are still running. No AI, so no API credit.
// Kept in bot_memory row -45 as { "alerts:2026-12-20": 31, "brief:2026-12-20": 1, "last:alerts": ms }.
// The weekly backup on the Mac writes its own row, -46: { "last": ms, "rows": n, "photos": n }.
const HEALTH_ID = -45
const BACKUP_ID = -46
const HOUR = 3_600_000
const DAY = 24 * HOUR
const dohaDay = (ms: number) => new Date(ms + 3 * HOUR).toISOString().slice(0, 10)

async function counters(id: number): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('bot_memory').select('counters').eq('chat_id', id).maybeSingle()
  if (error) throw error // never mistake "couldn't read" for "nothing there"
  return (data?.counters ?? {}) as Record<string, number>
}

// Note that a job ran. Never throws: a failed count must not stop the job itself.
export async function markRun(job: 'alerts' | 'brief', now = Date.now()): Promise<void> {
  if (!supabaseConfigured) return
  try {
    const c = await counters(HEALTH_ID)
    const key = `${job}:${dohaDay(now)}`
    c[key] = (c[key] ?? 0) + 1
    c[`last:${job}`] = now
    c.since ??= now // when counting began, so the first week isn't called broken
    const oldest = dohaDay(now - 14 * DAY)
    const keep = Object.fromEntries(Object.entries(c).filter(([k]) => !/^(alerts|brief):/.test(k) || k.split(':')[1] >= oldest))
    await supabase.from('bot_memory').upsert({ chat_id: HEALTH_ID, counters: keep, updated_at: new Date(now).toISOString() })
  } catch (e) {
    console.error('[health] markRun failed:', e)
  }
}

// The weekly message, covering the last 7 full days.
export async function healthText(now = Date.now()): Promise<string> {
  const [c, b] = await Promise.all([counters(HEALTH_ID), counters(BACKUP_ID)])
  const days = Array.from({ length: 7 }, (_, i) => dohaDay(now - (i + 1) * DAY)).filter(d => c.since && d > dohaDay(c.since))
  const total = (job: string) => days.reduce((s, d) => s + (c[`${job}:${d}`] ?? 0), 0)
  const missed = (job: string) => days.filter(d => !c[`${job}:${d}`]).length
  const stale = !c['last:alerts'] || now - c['last:alerts'] > 3 * HOUR
  const lines: [boolean, string][] = [
    [!stale && missed('alerts') === 0, stale
      ? 'Trip alerts have not run in the last 3 hours'
      : `Trip alerts ran ${total('alerts')} times${missed('alerts') ? `, but not at all on ${missed('alerts')} day(s)` : ''}`],
    [missed('brief') === 0, days.length ? `Morning brief ran ${days.length - missed('brief')} of ${days.length} days` : 'Morning brief: counting starts this week'],
    [!!b.last && now - b.last < 8 * DAY, b.last
      ? `Last backup ${new Date(b.last).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' })}`
      : 'No backup yet'],
  ]
  const ok = lines.every(l => l[0])
  return `🐺 <b>${ok ? 'Ginger is OK' : 'Ginger needs a look'}</b>\n` + lines.map(([good, t]) => `${good ? '✅' : '⚠️'} ${t}`).join('\n')
}
