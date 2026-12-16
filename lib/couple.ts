import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { rosterPeople } from '@/lib/layover-weather'
import { geocode } from '@/lib/weather'
import { travelStats } from '@/lib/travel-stats'
import { globeData } from '@/lib/globe'
import { addTask, syncWishTask } from '@/lib/tasks'

// ❤️ "Us" — the things the two of you share: savings goals, split expenses and
// a travel map of places you've been together. Plain rows in `records`:
//   goal   → title, amount = target, meta { emoji, saved, history[{who,amount,at}] }
//   split  → title, amount = total, status open|settled, meta { paid_by, share }
//            share = the part of the bill the OTHER person owes (0.5 = 50/50)
//   memory → title = city, due_date = date, meta { lat, lon, country, note, photos[] (≤10) }
//            (older rows may have a single meta.photo instead; both are read)
//   wish   → title = the thing ("matcha KitKats"), status open|done, meta { city, by }
//            "Bring me back…": whoever lands in that city next gets reminded the day before.
//   bucket → title = city, meta { lat, lon, country, note } — places you WANT to go.
//            It counts as visited as soon as the travel map has a pin within 60 km.
// Both logins (owner and crew) may read and write these. No AI anywhere here.

export const PHOTO_BUCKET = 'memories'
const round2 = (n: number) => Math.round(n * 100) / 100
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, max)
const money = (n: unknown) => {
  const v = round2(Number(n))
  return Number.isFinite(v) && v > 0 && v < 10_000_000 ? v : null
}

// The two of you, from the saved rosters: owner (no role) first, partner second.
export function couple(rows: Rec[]): { owner: string; partner: string } {
  const p = rosterPeople(rows)
  const owner = p.find(x => !x.role)?.person ?? 'Me'
  const partner = p.find(x => x.role)?.person ?? 'Partner'
  return { owner, partner }
}

export type Goal = { id: number; title: string; target: number; saved: number; emoji: string; history: { who: string; amount: number; at: string }[]; done: boolean }
export type Split = { id: number; title: string; amount: number; paidBy: string; share: number; date: string; settled: boolean }
export type Memory = { id: number; city: string; country: string; date: string; lat: number; lon: number; note: string; photos: string[] }

export const goals = (rows: Rec[]): Goal[] =>
  rows
    .filter(r => r.category === 'goal')
    .map(r => ({
      id: r.id,
      title: r.title,
      target: Number(r.amount) || 0,
      saved: Number(r.meta?.saved) || 0,
      emoji: String(r.meta?.emoji || '🎯'),
      history: Array.isArray(r.meta?.history) ? r.meta.history : [],
      done: r.status === 'done',
    }))
    .sort((a, b) => Number(a.done) - Number(b.done) || a.id - b.id)

export const splits = (rows: Rec[]): Split[] =>
  rows
    .filter(r => r.category === 'split')
    .map(r => ({
      id: r.id,
      title: r.title,
      amount: Number(r.amount) || 0,
      paidBy: String(r.meta?.paid_by ?? ''),
      share: Number.isFinite(Number(r.meta?.share)) ? Number(r.meta.share) : 0.5,
      date: String(r.due_date ?? r.created_at.slice(0, 10)),
      settled: r.status === 'settled',
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)

export type Wish = { id: number; item: string; city: string; by: string; done: boolean; date: string }
export type Bucket = { id: number; city: string; country: string; lat: number; lon: number; note: string; visited: boolean }

export const wishes = (rows: Rec[]): Wish[] =>
  rows
    .filter(r => r.category === 'wish')
    .map(r => ({ id: r.id, item: r.title, city: String(r.meta?.city ?? ''), by: String(r.meta?.by ?? ''), done: r.status === 'done', date: String(r.created_at).slice(0, 10) }))
    .sort((a, b) => Number(a.done) - Number(b.done) || b.id - a.id)

// Does a roster trip go to this wish's city? Matches the city name or airport code
// ("Tokyo" matches both HND and NRT trips, "NRT" only Narita).
export const tripMatchesCity = (trip: Rec, city: string) => {
  const c = city.trim().toLowerCase()
  if (!c) return false
  const tc = String(trip.meta?.city ?? '').toLowerCase()
  return tc === c || String(trip.meta?.iata ?? '').toLowerCase() === c || (c.length > 3 && (tc.startsWith(c) || c.startsWith(tc)) && !!tc)
}

// The next layover (not a turnaround) in a city, for "next chance: Clifford, 28 Dec".
export function nextChance(rows: Rec[], city: string): { person: string; date: string; leave: string | null } | null {
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)
  const t = rows
    // Only trips that haven't left Doha yet: a reminder for one already under way is too late.
    .filter(r => r.category === 'trip' && r.status !== 'turnaround' && tripMatchesCity(r, city) &&
      (r.meta?.leave_doh ? Date.parse(`${r.meta.leave_doh}:00+03:00`) > Date.now() : String(r.meta?.arrive_date ?? r.due_date) > today))
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0]
  return t ? { person: String(t.meta?.person ?? ''), date: String(t.meta?.arrive_date ?? t.due_date), leave: t.meta?.leave_doh ?? null } : null
}

const kmBetween = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180
  const d = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(d))
}

export function buckets(rows: Rec[]): Bucket[] {
  const pins = memories(rows)
  return rows
    .filter(r => r.category === 'bucket')
    .map(r => {
      const lat = Number(r.meta?.lat), lon = Number(r.meta?.lon)
      const visited = pins.some(m => m.city.toLowerCase() === r.title.toLowerCase() || kmBetween([lat, lon], [m.lat, m.lon]) < 60)
      return { id: r.id, city: r.title, country: String(r.meta?.country ?? ''), lat, lon, note: String(r.meta?.note ?? ''), visited }
    })
    .filter(b => Number.isFinite(b.lat) && Number.isFinite(b.lon))
    .sort((a, b) => Number(a.visited) - Number(b.visited) || a.id - b.id)
}

export const MAX_PHOTOS = 10
const photosOf = (meta: any): string[] =>
  Array.isArray(meta?.photos) ? meta.photos.map(String) : meta?.photo ? [String(meta.photo)] : []
const cleanPhotos = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((p): p is string => typeof p === 'string' && /^[a-z0-9/_.-]{5,120}$/i.test(p)).slice(0, MAX_PHOTOS)

export const memories = (rows: Rec[]): Memory[] =>
  rows
    .filter(r => r.category === 'memory' && Number.isFinite(Number(r.meta?.lat)) && Number.isFinite(Number(r.meta?.lon)))
    .map(r => ({
      id: r.id,
      city: r.title,
      country: String(r.meta?.country ?? ''),
      date: String(r.due_date ?? ''),
      lat: Number(r.meta.lat),
      lon: Number(r.meta.lon),
      note: String(r.meta?.note ?? ''),
      photos: photosOf(r.meta),
    }))
    .sort((a, b) => b.date.localeCompare(a.date))

// Who owes whom across all open splits. owes = the person who owes, null = square.
export function balance(rows: Rec[]): { owes: string | null; to: string | null; amount: number } {
  const { owner, partner } = couple(rows)
  let partnerOwesOwner = 0
  for (const s of splits(rows).filter(x => !x.settled)) {
    const part = s.amount * s.share
    if (s.paidBy === owner) partnerOwesOwner += part
    else if (s.paidBy === partner) partnerOwesOwner -= part
  }
  partnerOwesOwner = round2(partnerOwesOwner)
  if (Math.abs(partnerOwesOwner) < 0.01) return { owes: null, to: null, amount: 0 }
  return partnerOwesOwner > 0
    ? { owes: partner, to: owner, amount: partnerOwesOwner }
    : { owes: owner, to: partner, amount: -partnerOwesOwner }
}

// Signed URLs for the photos (the bucket is private), valid for a day.
export async function photoUrls(list: Memory[]): Promise<Record<number, string[]>> {
  const paths = list.flatMap(m => m.photos)
  if (!paths.length || !supabaseConfigured) return {}
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 86_400)
  const url = new Map((data ?? []).map(d => [d.path, d.signedUrl]))
  const out: Record<number, string[]> = {}
  // Same order as m.photos (the first one is the cover); '' where a link could not be made.
  for (const m of list) out[m.id] = m.photos.map(p => url.get(p) ?? '')
  return out
}

// ---------------------------------------------------------------------------
// Writes. Every input is checked here, whoever calls (web form or Ginger).
// ---------------------------------------------------------------------------
type Result = { ok: true; message: string; id?: number } | { ok: false; message: string }
const fail = (message: string): Result => ({ ok: false, message })

export async function addGoal(input: { title?: unknown; target?: unknown; emoji?: unknown }): Promise<Result> {
  const title = clean(input.title, 60)
  const target = money(input.target)
  if (!title || !target) return fail('A goal needs a name and a target amount.')
  const emoji = clean(input.emoji, 4) || '🎯'
  const { data, error } = await supabase
    .from('records')
    .insert({ title, category: 'goal', status: 'active', amount: target, meta: { emoji, saved: 0, history: [] } })
    .select('id')
    .single()
  return error ? fail('Could not save the goal.') : { ok: true, id: data.id, message: `Goal "${title}" added: QAR ${target}.` }
}

export async function addToGoal(input: { id?: unknown; goal?: unknown; amount?: unknown; who?: unknown }): Promise<Result> {
  const rows = await getRecords()
  const list = goals(rows)
  const want = String(input.goal ?? '').toLowerCase().trim()
  const g = list.find(x => x.id === Number(input.id)) ?? (want ? list.find(x => x.title.toLowerCase().includes(want)) : undefined)
  if (!g) return fail(want ? `No goal matches "${want}". Goals: ${list.map(x => x.title).join(', ') || 'none yet'}.` : 'Which goal?')
  const amount = Number(input.amount)
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 10_000_000) return fail('How much should I add?')
  const who = clean(input.who, 40)
  const saved = round2(Math.max(0, g.saved + amount))
  const history = [...g.history, { who, amount: round2(amount), at: new Date().toISOString() }].slice(-100)
  const { error } = await supabase
    .from('records')
    .update({ meta: { emoji: g.emoji, saved, history }, status: saved >= g.target ? 'done' : 'active' })
    .eq('id', g.id)
  if (error) return fail('Could not update the goal.')
  const pct = Math.min(100, Math.round((saved / g.target) * 100))
  return { ok: true, id: g.id, message: `${g.emoji} ${g.title}: QAR ${saved} of QAR ${g.target} (${pct}%)${saved >= g.target ? ' 🎉 Goal reached!' : ''}` }
}

export async function addSplit(input: { title?: unknown; amount?: unknown; paid_by?: unknown; share?: unknown; date?: unknown }): Promise<Result> {
  const rows = await getRecords()
  const { owner, partner } = couple(rows)
  const title = clean(input.title, 80) || 'Shared expense'
  const amount = money(input.amount)
  if (!amount) return fail('How much was it?')
  const who = String(input.paid_by ?? '').toLowerCase().trim()
  const is = (name: string) => !!who && (name.toLowerCase() === who || name.toLowerCase().startsWith(who.slice(0, 3)) || who.startsWith(name.toLowerCase().slice(0, 3)))
  const paidBy = /^(wife|she|her)$/.test(who) || is(partner) ? partner : /^(husband|he|him)$/.test(who) || is(owner) ? owner : null
  if (!paidBy) return fail(`Who paid: ${owner} or ${partner}?`)
  let share = Number(input.share ?? 0.5)
  if (!Number.isFinite(share)) share = 0.5
  if (share > 1) share = share / 100 // "70" → 0.7
  share = Math.min(1, Math.max(0, share))
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? '')) ? String(input.date) : new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)
  const { data, error } = await supabase
    .from('records')
    .insert({ title, category: 'split', status: 'open', amount, due_date: date, meta: { paid_by: paidBy, share } })
    .select('id')
    .single()
  if (error) return fail('Could not save it.')
  const b = balance(await getRecords())
  const now = b.owes ? `${b.owes} owes ${b.to} QAR ${b.amount.toFixed(2)}` : 'You are all square'
  return { ok: true, id: data.id, message: `Added "${title}" QAR ${amount} paid by ${paidBy}. ${now}.` }
}

export async function settleUp(): Promise<Result> {
  const { error } = await supabase.from('records').update({ status: 'settled' }).eq('category', 'split').eq('status', 'open')
  return error ? fail('Could not settle up.') : { ok: true, message: 'All settled 🤝' }
}

export async function addMemory(input: { city?: unknown; country?: unknown; date?: unknown; note?: unknown; photos?: unknown }): Promise<Result> {
  const city = clean(input.city, 60)
  if (!city) return fail('Which city?')
  const place = await geocode(city, clean(input.country, 2).toUpperCase() || undefined)
  if (!place) return fail(`I couldn't find "${city}" on the map. Try the city's English name.`)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? '')) ? String(input.date) : new Date().toISOString().slice(0, 10)
  const photos = cleanPhotos(input.photos)
  const { data, error } = await supabase
    .from('records')
    .insert({
      title: place.name || city,
      category: 'memory',
      status: 'saved',
      amount: 0,
      due_date: date,
      meta: { lat: place.lat, lon: place.lon, country: place.country, note: clean(input.note, 200), photos },
    })
    .select('id')
    .single()
  return error ? fail('Could not save the memory.') : { ok: true, id: data.id, message: `📍 ${place.name} added to your map.` }
}

// Add more photos to an existing pin (up to MAX_PHOTOS in total).
export async function addPhotos(id: unknown, input: unknown): Promise<Result> {
  const n = Number(id)
  const { data } = await supabase.from('records').select('id,category,meta').eq('id', n).maybeSingle()
  if (!data || data.category !== 'memory') return fail('Not found.')
  const have = photosOf(data.meta)
  const add = cleanPhotos(input)
  const photos = [...have, ...add].slice(0, MAX_PHOTOS)
  const dropped = add.length - (photos.length - have.length)
  if (dropped > 0) await supabase.storage.from(PHOTO_BUCKET).remove(add.slice(add.length - dropped))
  const { photo: _old, ...rest } = data.meta ?? {}
  const { error } = await supabase.from('records').update({ meta: { ...rest, photos } }).eq('id', n)
  if (error) return fail('Could not add the photos.')
  return { ok: true, message: `📷 ${photos.length - have.length} photo${photos.length - have.length === 1 ? '' : 's'} added${dropped > 0 ? ` (max ${MAX_PHOTOS} per place)` : ''}.` }
}

// Fix a place after posting: its name, date or note. A new name is looked up on the map again.
export async function editMemory(id: unknown, input: { city?: unknown; date?: unknown; note?: unknown }): Promise<Result> {
  const n = Number(id)
  const { data } = await supabase.from('records').select('id,title,category,due_date,meta').eq('id', n).maybeSingle()
  if (!data || data.category !== 'memory') return fail('Not found.')
  const city = clean(input.city, 60)
  if (!city) return fail('Which city?')
  const date = String(input.date ?? '')
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('That date looks wrong.')
  const meta = { ...(data.meta ?? {}), note: clean(input.note, 200) }
  let title = data.title
  if (city.toLowerCase() !== String(data.title).toLowerCase()) {
    const place = await geocode(city)
    if (!place) return fail(`I couldn't find "${city}" on the map. Try the city's English name.`)
    title = place.name || city
    Object.assign(meta, { lat: place.lat, lon: place.lon, country: place.country })
  }
  const { error } = await supabase.from('records').update({ title, due_date: date || data.due_date, meta }).eq('id', n)
  return error ? fail('Could not save the changes.') : { ok: true, message: `✏️ ${title} updated.` }
}

// 🛍️ "Bring me back…" — something to buy on a layover in a city.
export async function addWish(input: { item?: unknown; city?: unknown; by?: unknown }): Promise<Result> {
  const item = clean(input.item, 80)
  const city = clean(input.city, 40)
  if (!item) return fail('What should we bring back?')
  if (!city) return fail('From which city?')
  const { data, error } = await supabase
    .from('records')
    .insert({ title: item, category: 'wish', status: 'open', amount: 0, meta: { city, by: clean(input.by, 30) } })
    .select('id')
    .single()
  if (error) return fail('Could not save the wish.')
  const rows = await getRecords()
  const next = nextChance(rows, city)
  // ✅ Also a task, on the list of whoever flies there next (else both of you).
  const { owner } = couple(rows)
  const forWho = next ? (next.person === owner ? 'owner' : 'partner') : 'both'
  await addTask({ title: `🛍️ Bring back ${item} from ${city}`, due: next?.date ?? null, for: forWho, by: input.by, wishId: data.id }, 'owner')
  return {
    ok: true, id: data.id,
    message: `🛍️ Added: ${item} from ${city}.` + (next ? ` Next chance: ${next.person}'s layover on ${new Date(next.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}.` : ' No layover there in the saved rosters yet; Ginger will remind whoever gets one.'),
  }
}

export async function setWishDone(id: unknown, done: unknown): Promise<Result> {
  const n = Number(id)
  const { data } = await supabase.from('records').select('id,category').eq('id', n).maybeSingle()
  if (!data || data.category !== 'wish') return fail('Not found.')
  const { error } = await supabase.from('records').update({ status: done ? 'done' : 'open' }).eq('id', n)
  if (!error) await syncWishTask(n, { done: !!done })
  return error ? fail('Could not update it.') : { ok: true, message: done ? '✅ Got it!' : 'Back on the list.' }
}

// 🌍 Bucket list: a place you want to go together.
export async function addBucket(input: { city?: unknown; country?: unknown; note?: unknown }): Promise<Result> {
  const city = clean(input.city, 60)
  if (!city) return fail('Which place?')
  const place = await geocode(city, clean(input.country, 2).toUpperCase() || undefined)
  if (!place) return fail(`I couldn't find "${city}" on the map. Try the city's English name.`)
  const { data, error } = await supabase
    .from('records')
    .insert({ title: place.name || city, category: 'bucket', status: 'open', amount: 0, meta: { lat: place.lat, lon: place.lon, country: place.country, note: clean(input.note, 120) } })
    .select('id')
    .single()
  return error ? fail('Could not save it.') : { ok: true, id: data.id, message: `🌍 ${place.name} is on your bucket list.` }
}

// Make one photo the cover of a place (the cover is simply the first photo).
export async function setCover(id: unknown, index: unknown): Promise<Result> {
  const n = Number(id), i = Number(index)
  const { data } = await supabase.from('records').select('id,category,meta').eq('id', n).maybeSingle()
  if (!data || data.category !== 'memory') return fail('Not found.')
  const photos = photosOf(data.meta)
  if (!Number.isInteger(i) || i < 0 || i >= photos.length) return fail('That photo is not there.')
  if (i === 0) return { ok: true, message: '⭐ Already the cover.' }
  const next = [photos[i], ...photos.filter((_, k) => k !== i)]
  const { photo: _old, ...rest } = data.meta ?? {}
  const { error } = await supabase.from('records').update({ meta: { ...rest, photos: next } }).eq('id', n)
  if (error) return fail('Could not change the cover.')
  return { ok: true, message: '⭐ New cover photo set.' }
}

// Remove one of the "Us" rows (never anything else).
export async function removeUs(id: unknown): Promise<Result> {
  const n = Number(id)
  if (!Number.isInteger(n)) return fail('Which one?')
  const { data } = await supabase.from('records').select('id,category,meta').eq('id', n).maybeSingle()
  if (!data || !['goal', 'split', 'memory', 'wish', 'bucket'].includes(String(data.category))) return fail('Not found.')
  if (data.category === 'memory' && photosOf(data.meta).length) await supabase.storage.from(PHOTO_BUCKET).remove(photosOf(data.meta))
  const { error } = await supabase.from('records').delete().eq('id', n)
  if (!error && data.category === 'wish') await syncWishTask(n, { removed: true })
  return error ? fail('Could not delete it.') : { ok: true, message: 'Removed.' }
}

// ---------------------------------------------------------------------------
// Ginger tools (Telegram + Ask bar), for BOTH of you. Shared couple things only.
// ---------------------------------------------------------------------------
export const COUPLE_TOOLS = [
  {
    name: 'split_expense',
    description:
      'Log a SHARED expense between the couple to split ("I paid QAR 240 for dinner, split it", "she paid the groceries 180"). ' +
      'paid_by = the first name of who paid. share = the fraction the OTHER person owes, 0.5 for 50/50 (default), 1 if it was entirely for the other person. ' +
      'Not for business expenses or money owed by customers.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' },
        amount: { type: 'number', description: 'QAR total of the bill' },
        paid_by: { type: 'string', description: 'First name of who paid' },
        share: { type: 'number', description: 'Fraction the other person owes. Default 0.5' },
      },
      required: ['amount', 'paid_by'],
    },
  },
  {
    name: 'couple_balance',
    description: 'Who owes whom between the couple from shared split expenses, plus the latest ones. Use for "who owes who", "how much do I owe her".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'couple_goals',
    description: 'The couple\'s shared savings goals with progress (e.g. Japan trip, house deposit).',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'travel_stats',
    description: 'How many countries / cities / trips the couple have been to together, with trips per country and per city, from their travel map. Use for "how many countries have we been to", "how many times have we been to Japan".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'create_goal',
    description: 'Create a NEW shared savings goal for the couple ("start a Japan trip goal of QAR 8000"). Ask for the target amount if not given.',
    input_schema: {
      type: 'object' as const,
      properties: { title: { type: 'string' }, target: { type: 'number', description: 'QAR target' }, emoji: { type: 'string', description: 'One fitting emoji' } },
      required: ['title', 'target'],
    },
  },
  {
    name: 'add_to_goal',
    description: 'Add (or with a negative amount, take out) money to a shared savings goal. goal = part of its name.',
    input_schema: {
      type: 'object' as const,
      properties: { goal: { type: 'string' }, amount: { type: 'number' }, who: { type: 'string', description: 'First name of who added it' } },
      required: ['goal', 'amount'],
    },
  },
  {
    name: 'add_memory',
    description: 'Pin a city the couple visited together on their travel map ("add Paris to our map, we went in May").',
    input_schema: {
      type: 'object' as const,
      properties: {
        city: { type: 'string' },
        country_code: { type: 'string', description: 'ISO 2-letter, if known' },
        date: { type: 'string', description: 'YYYY-MM-DD, if known' },
        note: { type: 'string' },
      },
      required: ['city'],
    },
  },
  {
    name: 'add_wish',
    description: '"Bring me back…" wishlist: something to buy on a layover ("bring me back matcha KitKats from Tokyo", "add Tim Tams from Sydney to our wishlist"). Whoever gets the next layover in that city is reminded on Telegram the day before.',
    input_schema: {
      type: 'object' as const,
      properties: { item: { type: 'string' }, city: { type: 'string', description: 'City (or airport code) to buy it in' } },
      required: ['item', 'city'],
    },
  },
  {
    name: 'add_bucket_place',
    description: 'Add a place the couple WANT to visit together to their bucket list ("add Santorini to our bucket list").',
    input_schema: {
      type: 'object' as const,
      properties: { city: { type: 'string' }, country_code: { type: 'string', description: 'ISO 2-letter, if known' }, note: { type: 'string' } },
      required: ['city'],
    },
  },
  {
    name: 'our_lists',
    description: 'The couple\'s "bring me back" wishlist (with the next layover chance for each) and their bucket list of places to visit (with which ones they have been to). Use for "what\'s on our wishlist", "what should I buy in Tokyo", "our bucket list".',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'shared_layovers',
    description: 'Layovers where BOTH of the couple are in the same city at the same time, from the saved rosters (estimated local times). Use for "are we ever in the same city", "can we meet on a layover".',
    input_schema: { type: 'object' as const, properties: {} },
  },
]
export const COUPLE_TOOL_NAMES = new Set(COUPLE_TOOLS.map(t => t.name))

// Results go back to the model WITHOUT row ids: shared things have no /undo
// command (they're edited on the Us page), so the model must never invent one.
const forModel = (r: Result) => JSON.stringify({ ok: r.ok, message: r.message, ...(r.ok ? { note: 'Done. No /undo command for this; it can be changed on the Us page.' } : {}) })

export async function runCoupleTool(name: string, input: any, speaker?: string): Promise<string> {
  try {
    const self = (v: unknown) => (!v || /^(me|i|myself|you)$/i.test(String(v).trim()) ? speaker : v)
    if (name === 'split_expense') return forModel(await addSplit({ ...input, paid_by: self(input?.paid_by) }))
    if (name === 'add_to_goal') return forModel(await addToGoal({ ...input, who: self(input?.who) }))
    if (name === 'create_goal') return forModel(await addGoal(input ?? {}))
    if (name === 'add_memory') return forModel(await addMemory({ ...input, country: input?.country_code }))
    if (name === 'add_wish') return forModel(await addWish({ ...input, by: speaker }))
    if (name === 'add_bucket_place') return forModel(await addBucket({ ...input, country: input?.country_code }))
    const rows = await getRecords()
    if (name === 'couple_balance') {
      const b = balance(rows)
      return JSON.stringify({
        balance: b.owes ? `${b.owes} owes ${b.to} QAR ${b.amount.toFixed(2)}` : 'All square',
        open: splits(rows).filter(s => !s.settled).slice(0, 10).map(s => ({ title: s.title, rm: s.amount, paid_by: s.paidBy, other_owes: round2(s.amount * s.share), date: s.date })),
      })
    }
    if (name === 'travel_stats') {
      const t = travelStats(memories(rows))
      return JSON.stringify({
        countries: t.countries, cities: t.cities, trips: t.trips,
        by_country: t.list.map(c => ({ country: `${c.flag} ${c.name}`, trips: c.trips, cities: c.cities.map(x => `${x.city} ${x.trips}x`).join(', ') })),
        rule: 'Pins in the same place within 14 days count as one trip.',
      })
    }
    if (name === 'our_lists') {
      return JSON.stringify({
        bring_me_back: wishes(rows).filter(w => !w.done).map(w => {
          const nx = nextChance(rows, w.city)
          return { item: w.item, city: w.city, for: w.by || null, next_chance: nx ? `${nx.person}, layover from ${nx.date}` : 'no layover there in the saved rosters yet' }
        }),
        bought: wishes(rows).filter(w => w.done).slice(0, 5).map(w => `${w.item} (${w.city})`),
        bucket_list: buckets(rows).map(b => ({ place: b.city, country: b.country, been_together: b.visited, note: b.note || undefined })),
        note: 'Ticking items off and deleting are done on the Us page.',
      })
    }
    if (name === 'shared_layovers') {
      const now = Date.now()
      const o = (await globeData(rows)).overlaps.filter(x => x.end > now)
      const f = (ms: number, tz: string) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })
      return JSON.stringify(o.length
        ? { shared: o.map(x => ({ city: x.city, from: f(x.start, x.tz), until: f(x.end, x.tz), hours: Math.round((x.end - x.start) / 3_600_000), times: `${x.city} local time, estimated from flight times` })) }
        : { shared: [], message: 'No shared layovers in the saved rosters. Ginger alerts you both on Telegram as soon as a new roster shows one.' })
    }
    if (name === 'couple_goals') {
      return JSON.stringify(goals(rows).map(g => ({ goal: `${g.emoji} ${g.title}`, saved: g.saved, target: g.target, percent: Math.min(100, Math.round((g.saved / g.target) * 100)) })))
    }
  } catch (e) {
    console.error('[CFO] couple tool failed:', e)
  }
  return JSON.stringify({ status: 'error', message: 'unknown tool' })
}
