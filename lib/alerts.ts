import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { sendMessage } from '@/lib/telegram'
import { deliver } from '@/lib/notify'
import { upcomingTogether, fmtHours } from '@/lib/layover-weather'
import { describe } from '@/lib/weather'
import { LEAVE_HOME_BEFORE_MS, HOME_AFTER_LANDING_MS } from '@/lib/commute'
import { reportOf, pickupOf, wakeOf, leaveHomeOf, standbyList, standbyTimes } from '@/lib/duty'
import { globeData } from '@/lib/globe'
import { refreshLive } from '@/lib/flight-live'
import { liveOf, outLand, withLiveLandings } from '@/lib/live-times'
import { backDuty } from '@/lib/trainer-plan'
import { reportsReady } from '@/lib/trainer-ready'
import { morningFor } from '@/lib/morning'
import { wishes, tripMatchesCity, memories, PHOTO_BUCKET } from '@/lib/couple'

// 🔔 Trip alerts to Telegram. Pure roster maths + free Open-Meteo weather, NO AI,
// so it costs no API credit. Called every ~10 minutes by a GitHub Actions
// schedule (.github/workflows/alerts.yml → /api/alerts). Each alert is sent once
// (remembered in bot_memory under a reserved chat id), so extra calls are harmless.
//
//   ⏰ wake-up · 🚐 pick-up in 15 min (Ginger the husky talking) → to the person flying
//   ✈️ "She's landed in Bangkok, 31°C"  → to the other person (estimated landing)
//   🛬 "Landing in Doha now, home 22:30"→ to the other person
//   🏠 "You're both home!"              → to both, when a together window starts
//   🛬🛬 "You're both in London 3 Jan"   → to both, as soon as the rosters show it
//   🛍️ "Tomorrow in Tokyo: matcha KitKats" → to whoever has that layover, the day before
//   🏅 "Your report card is ready"      → to each about their own, last day of the month
//   ☀️ Her own morning message            → to the crew login only (lib/morning.ts)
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
type Alert = { key: string; due: number; until?: number; to: number[]; text: () => Promise<string>; photo?: () => Promise<string | null>; url?: string }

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

// 🐺 Ginger the husky's own words for the wake-up and pick-up alerts. A different
// line for each flight (picked from the trip id, so it never changes on a resend).
const WAKE_LINES = [
  'Aloha {name}! 🌺 Time to wake up and earn money to buy me treats. 🦴',
  'AWOOOO! 🐺 Rise and shine, {name}! Those treats won\'t buy themselves.',
  'Paws up, {name}! 🐾 I\'ve been staring at you for 10 minutes. It\'s wake-up time.',
  'Wakey wakey, {name}! ☀️ {city} is waiting, and so is my snack budget. 💸',
  'Boop! 👃 That was my nose on your face, {name}. Up you get!',
  'Husky alarm activated! 🚨 Awoo-awoo-AWOOO! Good morning, {name}!',
  '{name}, I licked the alarm clock. It says GET UP. 🐶',
  'No more snoozing, {name}! 💤 Captain Ginger says: shower, uniform, treats for me later.',
  'Good morning, sky hero {name}! ✈️ Fly to {city}, come back with a souvenir for the fluffiest girl.',
  'Awoo! It\'s go time, {name}! 🎉 Remember: every flight = 1,000 treats. I did the maths.',
  'Rise and grind, {name}! 🐺 I\'d help you pack, but I only pack fur. Everywhere.',
  'Wake up, {name}! 🌙 The moon told me you have a flight to {city}. Huskies know these things.',
]
const PICKUP_LINES = [
  '🚐 Zoom zoom, {name}! Your ride is almost here. Shoes on, passport in, kiss Ginger goodbye. 😘',
  '🐺 Awoo! 15 minutes to pick-up, {name}! Grab your bag, I\'ll guard the sofa.',
  '🧳 Ding ding! Pick-up soon, {name}. Off to {city}. Bring me back something squeaky!',
  '🐾 {name}, the van is on its way! Double-check: ID ✅ passport ✅ belly rub for Ginger ✅',
  '✈️ Time to head out, {name}! Go earn those treats. I\'ll be here, looking cute.',
  '🚨 Husky dispatch: pick-up in 15, {name}! Lipstick/tie check, then out the door!',
  '🦴 Paws on the pedal, {name}! Your ride is close. Fly safe to {city} and come home to me.',
  '🌟 Last call from Ginger: pick-up in 15 minutes, {name}! Go be amazing up there.',
  '🐶 I already heard the van in my dreams, {name}. Hurry hurry, {city} is waiting!',
  '💼 Work mode ON, {name}! Pick-up soon. Ginger will hold the fort (and your pillow).',
]
const gingerSays = (lines: string[], id: number, name: string, city: string) =>
  `🐺 <i>Ginger says:</i> ` + lines[Math.abs(Number(id) * 7 + 3) % lines.length].replaceAll('{name}', name).replaceAll('{city}', city)

export async function runAlerts(now = Date.now(), dry = false): Promise<{ sent: string[]; skipped: number; upcoming?: { key: string; due: string }[] }> {
  if (!supabaseConfigured) return { sent: [], skipped: 0 }
  const allowed = (process.env.TELEGRAM_ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
  const ownerId = Number((process.env.OWNER_CHAT_ID || '').trim() || allowed[0] || 0)
  const partnerId = Number(allowed.find(id => Number(id) !== ownerId) || 0)

  const rows: Rec[] = await getRecords()
  if (!dry) await refreshLive(rows, now).catch(() => 0) // live take-off / landing times (FlightAware)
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
    const live = liveOf(m), lo = live.out ?? {}, lb = live.back ?? {}
    const tracking = !!process.env.FLIGHTAWARE_API_KEY?.trim()
    if (m.leave_doh) {
      const dep = dohaMs(m.leave_doh)
      const pickup = pickupOf(m)
      const wake = wakeOf(m)
      const rep = reportOf(m, t.status)
      const leave = pickup ?? leaveHomeOf(m, t.status)!
      const fl = m.flight_out ? `QR${String(m.flight_out).replace(/^QR/i, '')} ` : ''
      const times = `🧾 report ${rep ? hhmm(rep.ms) : '?'}${rep && rep.source !== 'roster' ? ' (est.)' : ''} · ✈️ departs ${hhmm(dep)}`
      const me = chatOf(who)
      if (me) alerts.push({
        key: `leave:${t.id}:${m.leave_doh}:${m.pickup ?? 'est'}`,
        // With a pick-up: ~15 min before (alerts run every 10 min, so sent 20–10 min before). Without: 30 min before the estimate.
        due: pickup ? pickup - 20 * 60_000 : leave - 30 * 60_000,
        until: leave,
        to: [me],
        text: async () => pickup
          ? `${gingerSays(PICKUP_LINES, t.id, who, city)}\n\n🚐 <b>Pick-up ${hhmm(pickup)}</b> for ${fl}to ${city}.\n${times}${est ? await weatherNow(lat, lon) : ''}`
          : `${gingerSays(PICKUP_LINES, t.id, who, city)}\n\n🚪 <b>Leave home in 30 min</b> (about ${hhmm(leave)}) for ${fl}to ${city}.\n${times}${est ? await weatherNow(lat, lon) : ''}`,
      })
      // ⏰ Wake-up from the keyed-in pick-up (2h before for the wife, 1h for the owner).
      // Sent up to 10 min early, since alerts run every 10 minutes. Not held back by quiet hours.
      if (me && wake) alerts.push({
        key: `wake:${t.id}:${m.pickup}`,
        due: wake - 10 * 60_000,
        until: pickup!,
        to: [me],
        text: async () => `${gingerSays(WAKE_LINES, t.id, who, city)}\n\n⏰ <b>Wake up ${hhmm(wake)}</b> · 🚐 pick-up ${hhmm(pickup!)} for ${fl}to ${city}.\n${times}`,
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
      // With live tracking: sent once FlightAware shows the landing (or 30 min after its estimate).
      if (est && t.status !== 'turnaround') alerts.push({
        key: `landed:${t.id}:${m.leave_doh}`,
        due: polite(lo.on ?? (outLand(m) ?? dep + est) + (tracking ? 30 * 60_000 : 0)),
        to: othersOf(who),
        text: async () => lo.on
          ? `✈️ <b>${who} has landed in ${city}</b> (${hhmm(lo.on)} Doha time)${await weatherNow(lat, lon)}`
          : `✈️ <b>${who} should have landed in ${city}</b> (about ${hhmm(outLand(m) ?? dep + est)} Doha time)${await weatherNow(lat, lon)}`,
      })
    }
    if (m.return_doh) {
      // ❓ No departure time for the flight home: ask once, days ahead. Never guessed.
      const me = chatOf(who), home0 = dohaMs(m.return_doh)
      if (me && t.status !== 'turnaround' && backDuty(m)?.dep === null) alerts.push({
        key: `askdep:${t.id}:${m.return_doh}`,
        due: polite(home0 - 96 * HOUR),
        until: home0 - 12 * HOUR,
        to: [me],
        text: async () => `❓ <b>What time does ${m.flight_back ? `QR${String(m.flight_back).replace(/^QR/i, '')}` : 'your flight home'} leave ${city}?</b> It is not saved, and I won't guess it. Add it in Trips and your wake-up call and pick-up follow.`,
      })
      const land = lb.on ?? lb.eon ?? dohaMs(m.return_doh)
      // 🛬 Landed for real (FlightAware): the actual time and home by +1h30.
      if (lb.on) alerts.push({
        key: `landedhome:${t.id}:${m.return_doh}`,
        due: polite(lb.on),
        until: polite(lb.on) + 2 * HOUR,
        to: othersOf(who),
        text: async () => `🛬 <b>${who} has landed in Doha</b> at ${hhmm(lb.on!)} from ${city} · 🏠 home by about ${hhmm(lb.on! + HOME_AFTER_LANDING_MS)}`,
      })
      alerts.push({
        key: `home:${t.id}:${m.return_doh}`,
        due: polite(land - 20 * 60_000),
        to: othersOf(who),
        text: async () => `🛬 <b>${who} lands in Doha at ${hhmm(land)}</b> from ${city} · 🏠 home by about ${hhmm(land + HOME_AFTER_LANDING_MS)}`,
      })
    }
  }

  // 📟 Standby: wake-up, and for airport standby the pick-up too, as for a flight.
  for (const r of rosters) for (const sb of standbyList(r.meta)) {
    const t = standbyTimes(sb, r.meta), who = String(r.meta.person), me = chatOf(who)
    if (!me || t.start === null) continue
    const what = `${t.airport ? 'airport standby' : 'standby'} at ${hhmm(t.start)}`
    if (t.keyed && t.wake !== null) alerts.push({
      key: `sbwake:${who}:${sb.date}:${t.wake}`, due: t.wake - 10 * 60_000, until: t.pickup ?? t.start, to: [me],
      text: async () => `⏰ <b>Wake up ${hhmm(t.wake!)}</b>${t.pickup ? ` · 🚐 pick-up ${hhmm(t.pickup)}` : ''} for your ${what}.`,
    })
    if (t.pickup !== null) alerts.push({
      key: `sbpick:${who}:${sb.date}:${t.pickup}`, due: t.pickup - 20 * 60_000, until: t.pickup, to: [me],
      text: async () => `🚐 <b>Pick-up ${hhmm(t.pickup!)}</b> for your ${what}.`,
    })
    if (t.airport && t.pickup === null) alerts.push({
      key: `sbask:${who}:${sb.date}:${sb.start}`, due: polite(t.start - 24 * HOUR), until: t.start - 4 * HOUR, to: [me],
      text: async () => `🚐 <b>What's your pick-up time</b> for your ${what}? Add it in Trips and your wake-up is set.`,
    })
  }

  // 🏠 A together window starts (both at home).
  for (const w of upcomingTogether(rows).windows) {
    const hours = (w.end - w.start) / HOUR
    if (hours < 3) continue
    // The live landing can shift a little between runs: name the alert by the roster time so it's sent once.
    const arr = rows.find(r => r.category === 'trip' && r.meta?.return_doh && dohaMs(withLiveLandings([r])[0].meta.return_doh) + HOME_AFTER_LANDING_MS === w.start)
    const id = arr ? dohaMs(arr.meta.return_doh) + HOME_AFTER_LANDING_MS : w.start
    alerts.push({
      key: `together:${id}`,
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

  // 🏅 Monthly Trainer report card: each person is only told about their own.
  for (const r of await reportsReady(rows, now))
    alerts.push({ key: r.key, due: r.due, until: r.until, to: [r.role === 'crew' ? partnerId : ownerId].filter(Boolean), text: async () => r.text })

  // ☀️ The crew login's own morning message. A hiccup here never holds up the other alerts.
  const morning = partnerId ? await morningFor(rows, now).catch(e => { console.error('[CFO] morning message skipped:', e instanceof Error ? e.message : e); return null }) : null
  if (morning) alerts.push({ ...morning, to: [partnerId], url: '/brief', text: () => morning.text().catch(() => '☀️ <b>Good morning!</b>\nYour day is ready in Ginger.') })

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
    for (const chat of [...new Set(a.to)]) await deliver(chat, text, { url: a.url ?? '/trips', photo })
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
