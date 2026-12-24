import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { sendMessage } from '@/lib/telegram'
import { reportOf, pickupFromClock, pickupOf, wakeOf, wakeLeadMs, dohaMs, standbyList, standbyTimes, type Body } from '@/lib/duty'
import { backDuty, flightMs } from '@/lib/trainer-plan'
import { rosterChecks } from '@/lib/roster-check'
import { deliver } from '@/lib/notify'

// 🚐 Pick-up times (and the wide/narrow choice) for flights out of Doha.
// One write path for the app (Trips page) and Ginger (Telegram), so both sides
// always show the same thing. Each change is also messaged to the other person.

type Result = { ok: boolean; message: string }
const HOUR = 3_600_000

const when = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Qatar' })
const qr = (f: unknown) => (f ? `QR${String(f).replace(/^QR/i, '')}` : '')

// Telegram chats: the owner, and the other allowed user (the wife).
export function chats(rows: Rec[]) {
  const allowed = (process.env.TELEGRAM_ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
  const ownerId = Number((process.env.OWNER_CHAT_ID || '').trim() || allowed[0] || 0)
  const partnerId = Number(allowed.find(id => Number(id) !== ownerId) || 0)
  const ownerName = rows.find(r => r.category === 'roster' && r.meta?.person && !r.meta?.role)?.meta?.person
  const partnerName = rows.find(r => r.category === 'roster' && r.meta?.person && r.meta?.role)?.meta?.person
  return { chatOf: (person: string) => (person === ownerName ? ownerId : partnerId), ownerName: ownerName as string | undefined, partnerName: partnerName as string | undefined }
}

// A trip's duty times in one line, for messages and Ginger.
export function dutyLine(t: Rec): string {
  const m = t.meta ?? {}
  const rep = reportOf(m, t.status)
  const p = pickupOf(m), w = wakeOf(m)
  return [
    `${qr(m.flight_out)} → ${m.city ?? m.iata}`.trim(),
    rep ? `🧾 report ${when(rep.ms)}${rep.source === 'roster' ? '' : ' (est.)'}` : '',
    `✈️ departs ${time(dohaMs(m.leave_doh))}`,
    p ? `🚐 pick-up ${time(p)}` : '🚐 pick-up not set',
    w ? `⏰ wake ${time(w)}` : '',
  ].filter(Boolean).join(' · ')
}

async function load(id: unknown): Promise<{ rows: Rec[]; trip: Rec | null }> {
  const rows = await getRecords()
  const trip = rows.find(r => r.id === Number(id) && r.category === 'trip' && r.meta?.leave_doh) ?? null
  return { rows, trip }
}

// time: "HH:MM" (or "" / null to clear). by: who made the change (not messaged).
export async function setPickup(id: unknown, clock: unknown, by?: string | null): Promise<Result & { pickup?: string | null }> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const { rows, trip } = await load(id)
  if (!trip) return { ok: false, message: 'That flight was not found.' }
  const m = trip.meta
  const raw = String(clock ?? '').trim()
  let pickup: string | null = null
  if (raw) {
    pickup = pickupFromClock(m.leave_doh, raw)
    if (!pickup) return { ok: false, message: 'Use a time like 21:30, within 12 hours before the flight.' }
    const rep = reportOf(m, trip.status)
    if (rep && dohaMs(pickup) > rep.ms) return { ok: false, message: `That's after the report time (${time(rep.ms)}).` }
  }
  const meta = { ...m, pickup: pickup ?? undefined }
  if (!pickup) delete meta.pickup
  const { error } = await supabase.from('records').update({ meta }).eq('id', trip.id)
  if (error) return { ok: false, message: 'Could not save the pick-up time.' }

  const who = String(m.person ?? '')
  const updated = { ...trip, meta }
  const msg = pickup
    ? `🐺 Awoo! ${by && by.toLowerCase() !== who.toLowerCase() ? `${by} set ` : ''}<b>${who}'s pick-up: ${when(dohaMs(pickup))}</b>\n${dutyLine(updated)}`
    : `🐺 ${who}'s pick-up for ${qr(m.flight_out)} was cleared${by ? ` by ${by}` : ''}.`
  // Tell everyone except whoever made the change.
  const { chatOf } = chats(rows)
  const people = [...new Set(rows.filter(r => r.category === 'roster' && r.meta?.person).map(r => String(r.meta.person)))]
  for (const p of people) {
    if (by && p.toLowerCase() === by.toLowerCase()) continue
    const chat = chatOf(p)
    if (chat) await deliver(chat, msg, { url: '/trips' })
  }
  const lead = wakeLeadMs(m) / HOUR
  return {
    ok: true,
    pickup,
    message: pickup
      ? `Pick-up ${when(dohaMs(pickup))} · wake-up ${time(dohaMs(pickup) - lead * HOUR)} (${lead}h before).`
      : 'Pick-up cleared.',
  }
}

// 🛎️ The wake-up call at a layover, for the flight home. time = "HH:MM" local time there ("" clears).
// Pick-up is 1h after it. Saved as Doha time in meta.wake_back; the other person is messaged.
export async function setWakeBack(id: unknown, clock: unknown, by?: string | null): Promise<Result & { wake?: string | null }> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const rows = await getRecords()
  const trip = rows.find(r => r.id === Number(id) && r.category === 'trip' && r.meta?.return_doh && r.status !== 'turnaround')
  if (!trip) return { ok: false, message: 'That flight home was not found.' }
  const m = trip.meta, city = String(m.city ?? m.iata ?? 'the layover')
  let tz = 'Asia/Qatar'; try { if (m.tz) { new Intl.DateTimeFormat('en', { timeZone: m.tz }); tz = m.tz } } catch {}
  const local = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString('en-GB', { ...o, hour12: false, timeZone: tz })
  const raw = String(clock ?? '').trim()
  let wake: string | null = null
  if (raw) {
    const hm = raw.match(/^(\d{1,2})[:.h]?(\d{2})$/)
    if (!hm || Number(hm[1]) > 23 || Number(hm[2]) > 59) return { ok: false, message: 'Use a time like 17:10.' }
    const est = backDuty({ ...m, wake_back: undefined })?.wake ?? null, want = Number(hm[1]) * 60 + Number(hm[2])
    if (est === null) return { ok: false, message: `I don't have the departure time of ${qr(m.flight_back) || 'the flight home'} from ${city}. Tell me that first: I won't guess it.` }
    let best = NaN
    for (let x = Math.floor((est - 14 * HOUR) / 60_000) * 60_000; x <= est + 14 * HOUR; x += 60_000) {
      const [h, mi] = local(x, { hour: '2-digit', minute: '2-digit' }).split(':').map(Number)
      if (h * 60 + mi === want && (isNaN(best) || Math.abs(x - est) < Math.abs(best - est))) best = x
    }
    if (isNaN(best) || Math.abs(best - est) > 12 * HOUR) return { ok: false, message: 'That time is too far from this flight.' }
    if (best >= dohaMs(m.return_doh)) return { ok: false, message: 'That is after the landing time.' }
    wake = new Date(best + 3 * HOUR).toISOString().slice(0, 16)
  }
  const meta = { ...m, wake_back: wake ?? undefined }
  if (!wake) delete meta.wake_back
  const { error } = await supabase.from('records').update({ meta }).eq('id', trip.id)
  if (error) return { ok: false, message: 'Could not save the wake-up call.' }
  const who = String(m.person ?? ''), w = wake ? dohaMs(wake) : 0
  const say = (ms: number) => local(ms, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
  const msg = wake
    ? `🐺 Awoo! ${by && by.toLowerCase() !== who.toLowerCase() ? `${by} set ` : ''}<b>${who}'s wake-up call in ${city}: ${say(w)}</b> local time\n🚐 pick-up ${say(w + HOUR)} · ✈️ ${qr(m.flight_back)} home, lands ${when(dohaMs(m.return_doh))} Doha time`
    : `🐺 ${who}'s wake-up call in ${city} was cleared${by ? ` by ${by}` : ''}.`
  const { chatOf } = chats(rows)
  const people = [...new Set(rows.filter(r => r.category === 'roster' && r.meta?.person).map(r => String(r.meta.person)))]
  for (const p of people) {
    if (by && p.toLowerCase() === by.toLowerCase()) continue
    const chat = chatOf(p)
    if (chat) await deliver(chat, msg, { url: '/trips' })
  }
  return { ok: true, wake, message: wake ? `Wake-up call ${say(w)}, pick-up ${say(w + HOUR)}, ${city} time.` : 'Wake-up call cleared.' }
}

// ✈️ A flight time at the layover that the roster did not give: 'dep' = take-off of the flight home,
// 'land' = landing of the flight out. clock = "HH:MM" local time there. Saved as Doha time. It has to fit
// the flight's other end and the distance, so a slip of the finger is refused instead of saved.
export async function setFlightTime(id: unknown, what: unknown, clock: unknown): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  if (what !== 'dep' && what !== 'land') return { ok: false, message: 'Unknown time.' }
  const trip = (await getRecords()).find(r => r.id === Number(id) && r.category === 'trip' && r.status !== 'turnaround' && (what === 'dep' ? r.meta?.return_doh : r.meta?.leave_doh))
  if (!trip) return { ok: false, message: 'That flight was not found.' }
  const m = trip.meta, city = String(m.city ?? m.iata ?? 'the layover'), hm = String(clock ?? '').trim().match(/^(\d{1,2})[:.h]?(\d{2})$/)
  if (!hm || Number(hm[1]) > 23 || Number(hm[2]) > 59) return { ok: false, message: 'Use a time like 16:55.' }
  let tz = ''; try { if (m.tz) { new Intl.DateTimeFormat('en', { timeZone: m.tz }); tz = m.tz } } catch {}
  if (!tz) return { ok: false, message: `I don't know the time zone of ${city}, so I can't save this safely.` }
  const est = flightMs(m.lat, m.lon), want = Number(hm[1]) * 60 + Number(hm[2]), end = dohaMs(what === 'dep' ? m.return_doh : m.leave_doh), way = what === 'dep' ? -1 : 1
  const hits: number[] = []
  for (let d = 0.65 * est; d <= 1.45 * est + HOUR; d += 60_000) {
    const x = Math.round((end + way * d) / 60_000) * 60_000
    const [h, mi] = new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).split(':').map(Number)
    if (h * 60 + mi === want && !hits.includes(x)) hits.push(x)
  }
  const other = what === 'dep' ? `landing in Doha at ${time(end)}` : `leaving Doha at ${time(end)}`
  if (hits.length !== 1) return { ok: false, message: `${clock} in ${city} does not fit ${other}. Check that it is ${city} time.` }
  const meta = { ...m, [what === 'dep' ? 'depart_back' : 'land_out']: new Date(hits[0] + 3 * HOUR).toISOString().slice(0, 16) }
  const { error } = await supabase.from('records').update({ meta }).eq('id', trip.id)
  return error ? { ok: false, message: 'Could not save the time.' } : { ok: true, message: 'Saved.' }
}

// 📋 "All correct": the person compared the saved times with their real roster. Only for the exact times they saw.
export async function markRosterChecked(rows: Rec[], me: string | null | undefined, id: unknown, sig: unknown): Promise<Result> {
  if (!supabaseConfigured || !me) return { ok: false, message: 'Could not save.' }
  const c = rosterChecks(rows, me, Date.now()).find(x => x.id === Number(id)), row = rows.find(r => r.id === c?.id)
  if (!c || !row) return { ok: false, message: 'This was already checked.' }
  if (c.sig !== sig) return { ok: false, message: 'A time changed while you were looking. Please check again.' }
  const { error } = await supabase.from('records').update({ meta: { ...row.meta, checked: c.sig } }).eq('id', row.id)
  return error ? { ok: false, message: 'Could not save.' } : { ok: true, message: 'Checked.' }
}

export async function setBody(id: unknown, body: unknown): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const { trip } = await load(id)
  if (!trip) return { ok: false, message: 'That flight was not found.' }
  const b: Body | null = body === 'wide' || body === 'narrow' ? body : null
  const meta = { ...trip.meta, body: b ?? undefined }
  if (!b) delete meta.body
  const { error } = await supabase.from('records').update({ meta }).eq('id', trip.id)
  return error ? { ok: false, message: 'Could not save.' } : { ok: true, message: b ? `Set to ${b}-body.` : 'Reset.' }
}

// Ginger: which upcoming Doha departure is meant? By flight number, city or
// departure date; else the person's next one.
export function findFlight(rows: Rec[], q: { person?: string; flight?: string; city?: string; date?: string }): Rec | null {
  const now = Date.now()
  let list = rows
    .filter(r => r.category === 'trip' && r.meta?.leave_doh && dohaMs(r.meta.leave_doh) > now)
    .sort((a, b) => String(a.meta.leave_doh).localeCompare(String(b.meta.leave_doh)))
  if (q.person) list = list.filter(r => String(r.meta.person ?? '').toLowerCase() === q.person!.toLowerCase())
  const f = String(q.flight ?? '').replace(/\D/g, '')
  if (f) list = list.filter(r => String(r.meta.flight_out ?? '').replace(/\D/g, '') === f)
  const c = String(q.city ?? '').trim().toLowerCase()
  if (c) list = list.filter(r => String(r.meta.city ?? '').toLowerCase().startsWith(c) || String(r.meta.iata ?? '').toLowerCase() === c)
  // A date may name the departure day or the evening before (pick-ups are often the night before).
  const d = String(q.date ?? '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const next = new Date(Date.parse(d + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10)
    const exact = list.filter(r => String(r.meta.leave_doh).startsWith(d))
    list = exact.length ? exact : list.filter(r => String(r.meta.leave_doh).startsWith(next) && Number(String(r.meta.leave_doh).slice(11, 13)) < 8)
  }
  return list[0] ?? null
}

export const PICKUP_TOOLS = [
  {
    name: 'set_pickup',
    description:
      'Save (or clear) the PICK-UP time for a flight out of Doha. Pick-up is not on the roster, the couple key it in. ' +
      'Wake-up is worked out from it (2h before for the wife, 1h for the owner) and the other person is messaged. ' +
      'Identify the flight by flight number, city or departure date (YYYY-MM-DD; the evening before also works); ' +
      'with none, the person\'s next flight. person = whose flight (omit for the speaker). time = "HH:MM" Doha time, ' +
      'or "" to clear. Use for "pick up 21:30", "my pickup for Kathmandu is 22:00", "her pickup tomorrow is 5am".',
    input_schema: {
      type: 'object' as const,
      properties: {
        time: { type: 'string', description: 'HH:MM 24h Doha time, or "" to clear' },
        person: { type: 'string' },
        flight: { type: 'string' },
        city: { type: 'string' },
        date: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['time'],
    },
  },
  {
    name: 'set_layover_wakeup',
    description:
      'Save (or clear) the WAKE-UP CALL at a layover hotel for the flight home to Doha. Pick-up is 1h after it. Until one is ' +
      'saved the guide is: wake-up call 3h and pick-up 2h before the roster take-off. If the take-off is not saved it says so: ask for it, never guess. person = whose (omit for the speaker); city ' +
      'optional (else their current or next layover). time = "HH:MM" LOCAL time at the layover, or "" to clear. Use for ' +
      '"my wake up call is 17:10", "wake-up call in Sao Paulo 5.10pm". The other person is messaged.',
    input_schema: {
      type: 'object' as const,
      properties: { time: { type: 'string', description: 'HH:MM 24h local time at the layover, or "" to clear' }, person: { type: 'string' }, city: { type: 'string' } },
      required: ['time'],
    },
  },
  {
    name: 'duty_times',
    description:
      'Report (sign-on), departure, pick-up and wake-up times for upcoming flights out of Doha, for one or both people. ' +
      'Report = RPT on the roster, else 110 min before departure (wide-body) or 120 min (narrow-body). ' +
      'Use for "when do I report", "what time is her pick-up", "when should I wake up".',
    input_schema: { type: 'object' as const, properties: { person: { type: 'string' } } },
  },
]
export const PICKUP_TOOL_NAMES = new Set(PICKUP_TOOLS.map(t => t.name))

export async function runPickupTool(name: string, input: any, speaker?: string): Promise<string> {
  try {
    const rows = await getRecords()
    const self = (v: unknown) => (!v || /^(me|i|myself|you)$/i.test(String(v).trim()) ? speaker : String(v))
    if (name === 'set_pickup') {
      const trip = findFlight(rows, { person: self(input?.person), flight: input?.flight, city: input?.city, date: input?.date })
      if (!trip) return JSON.stringify({ ok: false, message: 'No matching upcoming flight out of Doha in the saved rosters.' })
      const r = await setPickup(trip.id, input?.time, speaker)
      const fresh = (await getRecords()).find(x => x.id === trip.id)
      return JSON.stringify({ ...r, flight: fresh ? dutyLine(fresh) : undefined, note: r.ok ? 'Saved. The app shows it too, and the other person was messaged.' : undefined })
    }
    if (name === 'set_layover_wakeup') {
      const who = String(self(input?.person) ?? '').toLowerCase(), c = String(input?.city ?? '').toLowerCase().trim(), now = Date.now()
      const trip = rows
        .filter(r => r.category === 'trip' && r.status !== 'turnaround' && r.meta?.return_doh && dohaMs(r.meta.return_doh) > now)
        .filter(r => !who || String(r.meta.person ?? '').toLowerCase() === who)
        .filter(r => !c || `${r.meta.city} ${r.meta.iata}`.toLowerCase().includes(c))
        .sort((a, b) => String(a.meta.return_doh).localeCompare(String(b.meta.return_doh)))[0]
      if (!trip) return JSON.stringify({ ok: false, message: 'No matching layover with a flight home in the saved rosters.' })
      return JSON.stringify({ ...(await setWakeBack(trip.id, input?.time, speaker)), note: 'Saved. The app and the sleep plan use it, and the other person was messaged.' })
    }
    if (name === 'duty_times') {
      const who = input?.person ? self(input.person) : null
      const list = rows
        .filter(r => r.category === 'trip' && r.meta?.leave_doh && dohaMs(r.meta.leave_doh) > Date.now())
        .filter(r => !who || String(r.meta.person ?? '').toLowerCase() === String(who).toLowerCase())
        .sort((a, b) => String(a.meta.leave_doh).localeCompare(String(b.meta.leave_doh)))
        .slice(0, 6)
      if (!list.length) return JSON.stringify({ ok: false, message: 'No upcoming flights out of Doha saved.' })
      return JSON.stringify({ ok: true, times_are: 'Doha time', flights: list.map(r => ({ person: r.meta.person, duty: dutyLine(r) })) })
    }
    return JSON.stringify({ ok: false, message: `unknown tool ${name}` })
  } catch {
    return JSON.stringify({ ok: false, message: 'lookup failed, try again' })
  }
}

// 📟 Standby times, typed in when the roster photo did not show them. Empty times clear them.
export async function setStandby(person: unknown, date: unknown, start: unknown, end: unknown): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const hm = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v), clear = !start && !end
  if (!clear && (!hm(start) || !hm(end))) return { ok: false, message: 'Enter when the standby starts and ends.' }
  if (!clear && start === end) return { ok: false, message: 'The start and end are the same.' }
  const has = (r: { meta: any }) => Array.isArray(r.meta?.standby) && r.meta.standby.some((s: any) => s?.date === date)
  const rosters = (await getRecords()).filter(r => r.category === 'roster' && r.meta?.person === person && has(r))
  if (!rosters.length) return { ok: false, message: 'That standby day was not found.' }
  for (const r of rosters) {
    const standby = r.meta.standby.map((s: any) => (s?.date !== date ? s : clear ? { date: s.date, code: s.code } : { ...s, start, end, ...(s.start !== start ? { pickup: undefined } : {}) })) // a new start time needs a new pick-up
    const { error } = await supabase.from('records').update({ meta: { ...r.meta, standby } }).eq('id', r.id)
    if (error) return { ok: false, message: 'Could not save the standby times.' }
  }
  return { ok: true, message: clear ? 'Standby times cleared.' : 'Standby times saved.' }
}

// 🚐 The pick-up for an airport standby: the same rules as for a flight, counted from its start.
export async function setStandbyPickup(person: unknown, date: unknown, clock: unknown, by?: string | null): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const rows = await getRecords(), rosters = rows.filter(r => r.category === 'roster' && r.meta?.person === person && standbyList(r.meta).some(s => s.date === date))
  const roster = rosters[0], day = roster && standbyList(roster.meta).find(s => s.date === date)
  if (!day) return { ok: false, message: 'That standby day was not found.' }
  const t = standbyTimes(day, roster.meta), raw = String(clock ?? '').trim()
  if (!t.airport) return { ok: false, message: 'Home standby has no pick-up.' }
  if (t.start === null) return { ok: false, message: 'Add the standby times first.' }
  const pickup = raw ? pickupFromClock(`${day.date}T${day.start}`, raw) : null
  if (raw && !pickup) return { ok: false, message: 'Use a time like 21:30, within 12 hours before the standby.' }
  for (const r of rosters) {
    const standby = r.meta.standby.map((s: any) => (s?.date === date ? { ...s, pickup: pickup ?? undefined } : s))
    const { error } = await supabase.from('records').update({ meta: { ...r.meta, standby } }).eq('id', r.id)
    if (error) return { ok: false, message: 'Could not save the pick-up time.' }
  }
  const who = String(person), fresh = standbyTimes({ ...day, pickup: pickup ?? undefined }, roster.meta)
  const msg = pickup
    ? `🐺 Awoo! ${by && by.toLowerCase() !== who.toLowerCase() ? `${by} set ` : ''}<b>${who}'s pick-up: ${when(fresh.pickup!)}</b>\n📟 airport standby ${when(t.start)} · ⏰ wake ${time(fresh.wake!)}`
    : `🐺 ${who}'s pick-up for the airport standby was cleared${by ? ` by ${by}` : ''}.`
  const { chatOf } = chats(rows)
  for (const p of new Set(rows.filter(r => r.category === 'roster' && r.meta?.person).map(r => String(r.meta.person)))) {
    if (by && p.toLowerCase() === by.toLowerCase()) continue
    const chat = chatOf(p)
    if (chat) await deliver(chat, msg, { url: '/trips' })
  }
  return { ok: true, message: pickup ? `Pick-up ${when(fresh.pickup!)} · wake-up ${time(fresh.wake!)}.` : 'Pick-up cleared.' }
}
