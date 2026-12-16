import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { sendMessage } from '@/lib/telegram'
import { upcomingTogether, fmtHours } from '@/lib/layover-weather'
import { describe } from '@/lib/weather'
import { LEAVE_HOME_BEFORE_MS, HOME_AFTER_LANDING_MS } from '@/lib/commute'
import { reportOf, pickupOf, wakeOf } from '@/lib/duty'
import { globeData } from '@/lib/globe'
import { wishes, tripMatchesCity, memories, PHOTO_BUCKET } from '@/lib/couple'

// 🔔 Trip alerts to Telegram. Pure roster maths + free Open-Meteo weather, NO AI,
// so it costs no API credit. Called every ~10 minutes by a GitHub Actions
// schedule (.github/workflows/alerts.yml → /api/alerts). Each alert is sent once
// (remembered in bot_memory under a reserved chat id), so extra calls are harmless.
//
//   🚪 "Leave home in 30 min"          → to the person flying
//   ✈️ "She's landed in Bangkok, 31°C"  → to the other person (estimated landing)
//   🛬 "Landing in Doha now, home 22:30"→ to the other person
//   🏠 "You're both home!"              → to both, when a together window starts
//   🛬🛬 "You're both in London 3 Jan"   → to both, as soon as the rosters show it
//   🛍️ "Tomorrow in Tokyo: matcha KitKats" → to whoever has that layover, the day before
//   📸 "On this day" photo               → to both, 08:00 Doha, from the travel map
// Night-time (00:00–07:00 Doha) landing / together alerts wait until 07:00.

const HOUR = 3_600_000
const LOG_ID = -42 // bot_memory row that remembers which alerts went out
const LATE = 3 * HOUR // an alert more than 3h overdue is skipped, not sent late
const dohaMs = (s: string) => Date.parse(`${s}:00+03:00`)
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })
const dohaHour = (ms: number) => new Date(ms + 3 * HOUR).getUTCHours()

// Quiet hours: anything due 00:00–07:00 Doha (except leave-home) waits for 07:00.
function polite(due: number): number {
  const h = dohaHour(due)
  if (h >= 7) return due
  const d = new Date(due + 3 * HOUR).toISOString().slice(0, 10)
  return dohaMs(`${d}T07:00`)
}

// Great-circle block time estimate, same rule as the globe (830 km/h + 40 min).
function flightMs(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180
  const d = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return ((2 * 6371 * Math.asin(Math.sqrt(d))) / 830 + 0.66) * HOUR
}

async function weatherNow(lat: number, lon: number): Promise<string> {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`, { signal: AbortSignal.timeout(4000) })
    const c = (await r.json())?.current
    if (!c) return ''
    const w = describe(Number(c.weather_code))
    return ` · ${w.icon} ${Math.round(c.temperature_2m)}°C, ${w.text.toLowerCase()}`
  } catch {
    return ''
  }
}

// until = the alert may still go out up to this time (default: 3h after it's due).
type Alert = { key: string; due: number; until?: number; to: number[]; text: () => Promise<string>; photo?: () => Promise<string | null> }

const dayLabel = (ms: number, tz: string) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })

// Telegram photo by URL (a short-lived signed link from the private memories bucket).
async function sendPhoto(chatId: number, photoUrl: string, caption: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) return
  const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption, parse_mode: 'HTML' }),
  }).catch(() => null)
  if (!r?.ok) await sendMessage(chatId, caption) // photo failed: still send the words
}

export async function runAlerts(now = Date.now(), dry = false): Promise<{ sent: string[]; skipped: number; upcoming?: { key: string; due: string }[] }> {
  if (!supabaseConfigured) return { sent: [], skipped: 0 }
  const allowed = (process.env.TELEGRAM_ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
  const ownerId = Number((process.env.OWNER_CHAT_ID || '').trim() || allowed[0] || 0)
  const partnerId = Number(allowed.find(id => Number(id) !== ownerId) || 0)

  const rows: Rec[] = await getRecords()
  const rosters = rows.filter(r => r.category === 'roster' && r.meta?.person)
  const ownerName = rosters.find(r => !r.meta.role)?.meta.person
  const chatOf = (person: string) => (person === ownerName ? ownerId : partnerId)
  const othersOf = (person: string) => [person === ownerName ? partnerId : ownerId].filter(Boolean)

  const alerts: Alert[] = []
  for (const t of rows.filter(r => r.category === 'trip' && r.meta?.person && (r.meta.leave_doh || r.meta.return_doh))) {
    const m = t.meta
    const who = String(m.person)
    const city = String(m.city ?? m.iata)
    const lat = Number(m.lat), lon = Number(m.lon)
    const est = Number.isFinite(lat) && Number.isFinite(lon) ? flightMs([25.273, 51.608], [lat, lon]) : null
    if (m.leave_doh) {
      const dep = dohaMs(m.leave_doh)
      const pickup = pickupOf(m)
      const wake = wakeOf(m)
      const rep = reportOf(m, t.status)
      const leave = pickup ?? dep - LEAVE_HOME_BEFORE_MS
      const fl = m.flight_out ? `QR${String(m.flight_out).replace(/^QR/i, '')} ` : ''
      const times = `🧾 report ${rep ? hhmm(rep.ms) : '?'}${rep && rep.source !== 'roster' ? ' (est.)' : ''} · ✈️ departs ${hhmm(dep)}`
      const me = chatOf(who)
      if (me) alerts.push({
        key: `leave:${t.id}:${m.leave_doh}:${m.pickup ?? 'est'}`,
        due: leave - 30 * 60_000,
        until: leave,
        to: [me],
        text: async () => pickup
          ? `🚐 <b>Pick-up in 30 min</b> (${hhmm(pickup)}) for ${fl}to ${city}.\n${times}${est ? await weatherNow(lat, lon) : ''}`
          : `🚪 <b>Leave home in 30 min</b> (about ${hhmm(leave)}) for ${fl}to ${city}.\n${times}${est ? await weatherNow(lat, lon) : ''}`,
      })
      // ⏰ Wake-up from the keyed-in pick-up (2h before for the wife, 1h for the owner).
      // Sent up to 10 min early, since alerts run every 10 minutes. Not held back by quiet hours.
      if (me && wake) alerts.push({
        key: `wake:${t.id}:${m.pickup}`,
        due: wake - 10 * 60_000,
        until: pickup!,
        to: [me],
        text: async () => `⏰ <b>Time to wake up</b> (${hhmm(wake)}) · 🚐 pick-up ${hhmm(pickup!)} for ${fl}to ${city}.\n${times}`,
      })
      // 🚐 No pick-up keyed in yet: one nudge the day before (waking hours).
      if (me && !pickup) alerts.push({
        key: `askpickup:${t.id}:${m.leave_doh}`,
        due: polite(dep - 24 * HOUR),
        until: dep - 4 * HOUR,
        to: [me],
        text: async () => `🚐 <b>What's your pick-up time</b> for ${fl}to ${city}? ${times}.\nReply e.g. <i>pick up 21:30</i> and I'll set your wake-up and tell the app.`,
      })
      // Landed at the outstation (estimated) — a layover only, not a turnaround.
      if (est && t.status !== 'turnaround') alerts.push({
        key: `landed:${t.id}:${m.leave_doh}`,
        due: polite(dep + est),
        to: othersOf(who),
        text: async () => `✈️ <b>${who} should have landed in ${city}</b> (about ${hhmm(dep + est)} Doha time)${await weatherNow(lat, lon)}`,
      })
    }
    if (m.return_doh) {
      const land = dohaMs(m.return_doh)
      alerts.push({
        key: `home:${t.id}:${m.return_doh}`,
        due: polite(land - 20 * 60_000),
        to: othersOf(who),
        text: async () => `🛬 <b>${who} lands in Doha at ${hhmm(land)}</b> from ${city} · 🏠 home by about ${hhmm(land + HOME_AFTER_LANDING_MS)}`,
      })
    }
  }

  // 🏠 A together window starts (both at home).
  for (const w of upcomingTogether(rows).windows) {
    const hours = (w.end - w.start) / HOUR
    if (hours < 3) continue
    alerts.push({
      key: `together:${w.start}`,
      due: polite(w.start),
      to: [ownerId, partnerId].filter(Boolean),
      text: async () => `🏠❤️ <b>You're both home!</b> Together until ${new Date(w.end).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })}${w.rosterEnd ? '+' : ''} · ${fmtHours(hours)}`,
    })
  }

  const both = [ownerId, partnerId].filter(Boolean)

  // 🛬🛬 Shared layover: both in the same city at the same time. Sent once, as
  // soon as a roster shows it (any time before it starts), during waking hours.
  const g = await globeData(rows)
  for (const o of g.overlaps) {
    alerts.push({
      key: `overlap:${o.code}:${o.start}`,
      due: polite(Math.max(now, o.start - 30 * 86_400_000)),
      until: o.start,
      to: both,
      text: async () =>
        `🛬🛬 <b>You're both in ${o.city}!</b>
${dayLabel(o.start, o.tz)} → ${dayLabel(o.end, o.tz)} (${o.city} time, estimated) · about ${fmtHours((o.end - o.start) / HOUR)} together.
Dinner date? 🍽️`,
    })
  }

  // 🛍️ "Bring me back…": the day before a layover in that city, at 10:00 Doha.
  const open = wishes(rows).filter(w => !w.done)
  if (open.length) {
    for (const t of rows.filter(r => r.category === 'trip' && r.status !== 'turnaround' && r.meta?.person && r.meta?.leave_doh)) {
      const list = open.filter(w => tripMatchesCity(t, w.city))
      const me = chatOf(String(t.meta.person))
      if (!list.length || !me) continue
      const depDay = String(t.meta.leave_doh).slice(0, 10)
      const prev = new Date(Date.parse(depDay + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10)
      const city = String(t.meta.city ?? t.meta.iata)
      alerts.push({
        key: `wish:${t.id}:${list.map(w => w.id).join('-')}`,
        due: dohaMs(`${prev}T10:00`),
        until: dohaMs(String(t.meta.leave_doh)),
        to: [me],
        text: async () =>
          `🛍️ <b>Tomorrow you're off to ${city}</b>. On the "bring me back" list:
` +
          list.map(w => `• ${w.item}${w.by && w.by !== t.meta.person ? ` (for ${w.by})` : ''}`).join('\n') +
          `
Tick it off on the Us page once it's in your bag ✅`,
      })
    }
  }

  // 📸 On this day: a travel-map photo from this date in an earlier year, 08:00 Doha.
  const todayDoha = new Date(now + 3 * HOUR).toISOString().slice(0, 10)
  const thisYear = Number(todayDoha.slice(0, 4))
  const past = memories(rows).filter(m => m.date.slice(5) === todayDoha.slice(5) && Number(m.date.slice(0, 4)) < thisYear).slice(0, 3)
  for (const m of past) {
    const yrs = thisYear - Number(m.date.slice(0, 4))
    alerts.push({
      key: `onthisday:${todayDoha}:${m.id}`,
      due: dohaMs(`${todayDoha}T08:00`),
      until: dohaMs(`${todayDoha}T21:00`),
      to: both,
      text: async () => `📸 <b>On this day, ${yrs} year${yrs > 1 ? 's' : ''} ago</b>: ${m.city}${m.note ? `
<i>${m.note.replace(/[<>&]/g, '')}</i>` : ''} ❤️`,
      photo: async () => {
        if (!m.photos[0]) return null
        const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(m.photos[0], 3600)
        return data?.signedUrl ?? null
      },
    })
  }

  // What's due now and not sent yet.
  const { data } = await supabase.from('bot_memory').select('counters').eq('chat_id', LOG_ID).maybeSingle()
  const sentLog = (data?.counters ?? {}) as Record<string, number>
  const due = alerts.filter(a => a.due <= now && now < (a.until ?? a.due + LATE) && !sentLog[a.key] && a.to.length)
  if (dry) {
    const upcoming = alerts.filter(a => a.due > now - LATE && a.due < now + 3 * 86_400_000).sort((a, b) => a.due - b.due)
      .map(a => ({ key: a.key.split(':')[0] + ` → ${a.to.length} chat(s)`, due: new Date(a.due).toLocaleString('en-GB', { timeZone: 'Asia/Qatar' }) + (sentLog[a.key] ? ' (sent)' : '') }))
    return { sent: [], skipped: alerts.length, upcoming }
  }
  const sent: string[] = []
  // Very first run: remember what's already due without sending it (no stale alerts).
  if (!data) {
    for (const a of due) sentLog[a.key] = now
    await supabase.from('bot_memory').upsert({ chat_id: LOG_ID, counters: sentLog, updated_at: new Date().toISOString() })
    return { sent, skipped: alerts.length }
  }
  for (const a of due) {
    const text = await a.text()
    const photo = a.photo ? await a.photo() : null
    for (const chat of [...new Set(a.to)]) await (photo ? sendPhoto(chat, photo, text) : sendMessage(chat, text))
    sentLog[a.key] = now
    sent.push(a.key)
  }
  if (sent.length || Object.keys(sentLog).length) {
    // Keep the log small: forget anything older than 3 days (40 for shared-layover
    // and wishlist alerts, which can go out weeks before their trip).
    const keep = Object.fromEntries(Object.entries(sentLog).filter(([k, at]) => now - at < (/^(overlap|wish):/.test(k) ? 40 : 3) * 86_400_000))
    await supabase.from('bot_memory').upsert({ chat_id: LOG_ID, counters: keep, updated_at: new Date().toISOString() })
  }
  return { sent, skipped: alerts.length - due.length }
}
