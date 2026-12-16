import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { sendMessage } from '@/lib/telegram'
import { reportOf, pickupFromClock, pickupOf, wakeOf, wakeLeadMs, dohaMs, type Body } from '@/lib/duty'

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
    if (chat) await sendMessage(chat, msg).catch(() => {})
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
