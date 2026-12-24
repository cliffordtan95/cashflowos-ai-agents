import 'server-only'
import { randomUUID } from 'node:crypto'
import { cache } from 'react'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getRecords, type Rec } from '@/lib/records'
import { sendMessage } from '@/lib/telegram'
import { chats } from '@/lib/pickup'
import { deliver } from '@/lib/notify'

// ✅ Tasks with three lists (category 'task', meta.for):
//   'owner'   → only the owner sees it (the default, incl. older tasks)
//   'both'    → both of you see it
//   'partner' → the wife's own list: she sees it; the owner can see and add to it
// One write path for the app and Ginger. A "Bring me back" wish adds a task too
// (meta.wish_id), and ticking either one ticks the other.

export type Who = 'owner' | 'both' | 'partner'
export type Role = 'owner' | 'crew'
type Result = { ok: boolean; message: string; id?: number }

export const whoOf = (r: Rec): Who => (r.meta?.for === 'both' || r.meta?.for === 'partner' ? r.meta.for : 'owner')
export const canSee = (role: Role) => (r: Rec) => role === 'owner' || whoOf(r) !== 'owner'
export const isDone = (r: Rec) => /^(done|closed|cancelled|canceled)$/i.test(r.status || '')

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, n)
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

// "me" means the speaker's own list; "her"/"wife" the partner's.
export function listFor(word: unknown, role: Role): Who {
  const w = String(word ?? '').toLowerCase().trim()
  if (/^(both|us|we|our|shared|together)/.test(w)) return 'both'
  if (/^(her|wife|partner|she|chiung)/.test(w)) return 'partner'
  if (/^(him|husband|clifford|owner)/.test(w)) return role === 'owner' ? 'owner' : 'both' // she can't write to his private list
  return role === 'crew' ? 'partner' : 'owner' // "me" / empty
}

// 🔁 Every month: meta.monthly is the day of the month (1-31) and meta.series ties the copies together. Each month
// is its own task, so an unpaid one stays on the list. The next one is made when this one is ticked, or by the
// daily job a week ahead when nobody ticked it. Only the newest copy ever makes the next one.
export function nextMonth(due: string, day: number): string {
  const y = Number(due.slice(0, 4)), m = Number(due.slice(5, 7)) // m is already "next month" for Date.UTC
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate() // the 31st becomes the 30th or the 28th, never the 1st
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10)
}
export const monthlyOf = (r: Rec): number | null => (r.meta?.series && r.due_date && Number.isInteger(r.meta.monthly) && r.meta.monthly >= 1 && r.meta.monthly <= 31 ? r.meta.monthly : null)
const inSeries = (r: Rec, all: Rec[]) => all.filter(x => x.category === 'task' && r.meta?.series && x.meta?.series === r.meta.series)
const newest = (r: Rec, all: Rec[]) => inSeries(r, all).every(x => x.id <= r.id) // by when it was made: a day can be changed

async function addNext(r: Rec, all: Rec[], ticked: boolean): Promise<Rec | null> {
  const day = monthlyOf(r)
  if (!day || !newest(r, all)) return null
  const { wish_id: _w, from: _f, ...keep } = r.meta
  const row = { title: r.title, category: 'task', status: 'open', amount: 0, due_date: nextMonth(String(r.due_date).slice(0, 10), day), meta: { ...keep, ...(ticked ? { from: r.id } : {}) } }
  const { data, error } = await supabase.from('records').insert(row).select('id').single()
  return error ? null : ({ ...row, id: data.id } as unknown as Rec)
}

// For the daily job: whatever is due within a week is on the list, ticked or not.
export async function rollMonthly(today: string): Promise<number> {
  if (!supabaseConfigured) return 0
  const all = await getRecords(), soon = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  let made = 0
  for (const first of all.filter(r => r.category === 'task' && monthlyOf(r) && newest(r, all))) {
    let r: Rec | null = first
    for (let i = 0; r && i < 12 && nextMonth(String(r.due_date).slice(0, 10), monthlyOf(r)!) <= soon; i++) {
      r = await addNext(r, all, false)
      if (r) { all.push(r); made++ }
    }
  }
  return made
}

// Stop repeating: every copy forgets it, so no older one can start it again.
async function stopMonthly(r: Rec, all: Rec[]) {
  for (const x of inSeries(r, all)) {
    if (x.id === r.id) continue
    const { monthly: _m, series: _s, from: _f, ...meta } = x.meta
    await supabase.from('records').update({ meta }).eq('id', x.id)
  }
}

export async function addTask(input: { title?: unknown; due?: unknown; time?: unknown; for?: Who; by?: unknown; wishId?: number; monthly?: unknown }, role: Role): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const title = clean(input.title, 140)
  if (!title) return { ok: false, message: 'What is the task?' }
  if (input.monthly === true && !isDate(input.due)) return { ok: false, message: 'Pick the first day, then it repeats every month.' }
  let who: Who = input.for ?? (role === 'crew' ? 'partner' : 'owner')
  if (role === 'crew' && who === 'owner') who = 'both'
  const { data, error } = await supabase
    .from('records')
    .insert({
      title, category: 'task', status: 'open', amount: 0,
      due_date: isDate(input.due) ? input.due : null,
      meta: { for: who, time: isDate(input.due) && typeof input.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time) ? input.time : undefined, by: clean(input.by, 30) || undefined, wish_id: input.wishId ?? undefined, ...(input.monthly === true ? { monthly: Number(String(input.due).slice(8)), series: randomUUID() } : {}) },
    })
    .select('id')
    .single()
  if (error) return { ok: false, message: 'Could not save the task.' }
  await notifyTask({ title, due: isDate(input.due) ? String(input.due) : null, who, by: clean(input.by, 30) || null, role })
  return { ok: true, id: data.id, message: `Added to ${who === 'both' ? 'both of you' : who === 'partner' ? 'her list' : 'your list'}.` }
}

// 📣 Tell the other person a task landed on a list they see. Nobody is told about
// the owner's own list, or about a task someone adds to their own list.
export async function notifyTask(t: { title: string; due: string | null; who: Who; by: string | null; role: Role }) {
  try {
    const rows = await getRecords()
    const { chatOf, ownerName, partnerName } = chats(rows)
    if (!ownerName) return
    const byName = t.by || (t.role === 'crew' ? partnerName : ownerName) || ''
    const targets = t.who === 'both' ? [ownerName, partnerName] : t.who === 'partner' ? [partnerName] : [ownerName]
    const due = t.due ? ` · due ${new Date(t.due + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}` : ''
    const list = t.who === 'both' ? 'our shared list' : 'your list'
    const safe = t.title.replace(/&/g, '&amp;')
    for (const p of targets) {
      if (!p || p.toLowerCase() === byName.toLowerCase()) continue
      const chat = chatOf(p)
      if (chat) await deliver(chat, `🐺 Woof! ${byName || 'Someone'} added a task to ${list}:\n☑️ <b>${safe}</b>${due}\n<i>See it in Tasks.</i>`, { url: '/tasks' })
    }
  } catch { /* a missed note never blocks the task */ }
}

// Open tasks this person is on the hook for: their own list + the shared one.
export async function openTaskCount(role: Role): Promise<number> {
  if (!supabaseConfigured) return 0
  const { data } = await supabase.from('records').select('status,meta').eq('category', 'task')
  return (data ?? []).filter(r => {
    if (/^(done|closed|cancelled|canceled)$/i.test(r.status || '')) return false
    const w = r.meta?.for === 'both' || r.meta?.for === 'partner' ? r.meta.for : 'owner'
    return w === 'both' || w === (role === 'crew' ? 'partner' : 'owner')
  }).length
}

// For pages: the menu and Home both need it, so ask the database once per page.
export const openTasks = cache(openTaskCount)

async function own(id: unknown, role: Role): Promise<Rec | null> {
  const r = (await getRecords()).find(x => x.id === Number(id) && x.category === 'task')
  return r && canSee(role)(r) ? r : null
}

export async function setTaskDone(id: unknown, done: unknown, role: Role): Promise<Result> {
  const r = await own(id, role)
  if (!r) return { ok: false, message: 'Task not found.' }
  const status = done ? 'done' : 'open'
  const { error } = await supabase.from('records').update({ status }).eq('id', r.id)
  if (error) return { ok: false, message: 'Could not update it.' }
  if (r.meta?.wish_id) await supabase.from('records').update({ status }).eq('id', Number(r.meta.wish_id)).eq('category', 'wish')
  if (monthlyOf(r)) {
    const all = await getRecords()
    if (done) {
      const next = await addNext(r, all, true)
      if (next) return { ok: true, message: `✅ Done! Next one: ${new Date(`${next.due_date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}.` }
    } else {
      // Ticked by mistake: the copy that tick made goes again, unless it was changed or ticked since.
      const copy = inSeries(r, all).find(x => x.meta.from === r.id && !isDone(x) && x.title === r.title && x.due_date === nextMonth(String(r.due_date).slice(0, 10), monthlyOf(r)!) && newest(x, all))
      if (copy) await supabase.from('records').delete().eq('id', copy.id)
    }
  }
  return { ok: true, message: done ? '✅ Done!' : 'Back on the list.' }
}

export async function moveTask(id: unknown, to: unknown, role: Role): Promise<Result> {
  const r = await own(id, role)
  if (!r) return { ok: false, message: 'Task not found.' }
  const who = (['owner', 'both', 'partner'] as const).find(w => w === to)
  if (!who || (role === 'crew' && who === 'owner')) return { ok: false, message: 'Not allowed.' }
  const { error } = await supabase.from('records').update({ meta: { ...r.meta, for: who } }).eq('id', r.id)
  return error ? { ok: false, message: 'Could not move it.' } : { ok: true, message: 'Moved.' }
}

// ✏️ Change a task's words, day, time or list (from the Calendar or Tasks). No message is sent.
export async function editTask(id: unknown, input: { title?: unknown; due?: unknown; time?: unknown; for?: unknown; monthly?: unknown }, role: Role): Promise<Result> {
  const r = await own(id, role)
  if (!r) return { ok: false, message: 'Task not found.' }
  const title = clean(input.title, 140)
  if (!title) return { ok: false, message: 'What is it?' }
  if (!isDate(input.due) && input.due !== null) return { ok: false, message: 'Pick a day.' } // null = no day (Tasks page)
  if (input.monthly === true && !input.due) return { ok: false, message: 'Pick a day, so it can repeat every month.' }
  let who: Who = input.for === 'both' ? 'both' : role === 'crew' ? 'partner' : input.for === 'owner' || input.for === 'partner' ? input.for : whoOf(r) === 'partner' ? 'partner' : 'owner'
  if (role === 'crew' && who === 'owner') who = 'both'
  const time = input.due && typeof input.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time) ? input.time : undefined
  const meta: Record<string, any> = { ...r.meta, for: who, time }
  if (!time) delete meta.time
  // Not mentioned (the Calendar) = as it was. No day, or switched off = it stops.
  const was = monthlyOf(r), on = !!input.due && (input.monthly === undefined ? !!was : input.monthly === true)
  if (on) Object.assign(meta, { monthly: was && input.due === r.due_date ? was : Number(String(input.due).slice(8)), series: r.meta?.series ?? randomUUID() })
  else if (r.meta?.series) { await stopMonthly(r, await getRecords()); delete meta.monthly; delete meta.series; delete meta.from }
  const { error } = await supabase.from('records').update({ title, due_date: input.due, meta }).eq('id', r.id)
  return error ? { ok: false, message: 'Could not save the change.' } : { ok: true, message: 'Saved.' }
}

export async function removeTask(id: unknown, role: Role): Promise<Result> {
  const r = await own(id, role)
  if (!r) return { ok: false, message: 'Task not found.' }
  // Deleting the newest copy stops the repeating. Clearing away an old one does not.
  if (monthlyOf(r)) { const all = await getRecords(); if (newest(r, all)) await stopMonthly(r, all) }
  const { error } = await supabase.from('records').delete().eq('id', r.id)
  return error ? { ok: false, message: 'Could not delete it.' } : { ok: true, message: 'Deleted.' }
}

// Keep a wish's task in step (ticked or removed from the Us page).
export async function syncWishTask(wishId: number, change: { done?: boolean; removed?: boolean }) {
  const rows = (await getRecords()).filter(r => r.category === 'task' && Number(r.meta?.wish_id) === wishId)
  for (const r of rows) {
    if (change.removed) await supabase.from('records').delete().eq('id', r.id)
    else if (change.done !== undefined) await supabase.from('records').update({ status: change.done ? 'done' : 'open' }).eq('id', r.id)
  }
}

// ---- Ginger ----------------------------------------------------------------
export const TASK_LIST_TOOL = {
  name: 'list_tasks',
  description:
    'The couple\'s task lists: the owner\'s own, "both of us", and the wife\'s own (the wife never sees the owner\'s own). ' +
    'Use for "what\'s on my list?", "what do we need to do?", "her tasks".',
  input_schema: { type: 'object' as const, properties: { list: { type: 'string', description: 'me, both or her; omit for all' } } },
}
// For the wife's chat (the owner adds tasks through add_task, which has the same "for" option).
export const CREW_TASK_TOOLS = [
  {
    name: 'add_task',
    description:
      'Add a to-do. for = "me" (her own list, default) or "both" (shared with her husband). due_date optional YYYY-MM-DD. ' +
      'Use for "add task buy milk", "remind us to book the dentist".',
    input_schema: {
      type: 'object' as const,
      properties: { title: { type: 'string' }, due_date: { type: 'string' }, for: { type: 'string', enum: ['me', 'both'] } },
      required: ['title'],
    },
  },
  TASK_LIST_TOOL,
]

export async function runTaskTool(name: string, input: any, role: Role, speaker?: string): Promise<string> {
  try {
    if (name === 'add_task') {
      const r = await addTask({ title: input?.title, due: input?.due_date, for: listFor(input?.for, role), by: speaker }, role)
      return JSON.stringify({ ...r, note: r.ok ? 'Saved. It shows on the Tasks page too.' : undefined })
    }
    if (name === 'list_tasks') {
      const want = input?.list ? listFor(input.list, role) : null
      const rows = (await getRecords())
        .filter(r => r.category === 'task' && canSee(role)(r) && !isDone(r))
        .filter(r => !want || whoOf(r) === want)
        .sort((a, b) => String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')))
      const name = (w: Who) => (w === 'both' ? 'both of us' : w === 'partner' ? (role === 'crew' ? 'mine' : 'hers') : 'mine')
      return JSON.stringify({
        ok: true,
        open: rows.slice(0, 25).map(r => ({ task: r.title, list: name(whoOf(r)), due: r.due_date ?? undefined })),
        note: 'Ticking off and deleting are on the Tasks page.',
      })
    }
    return JSON.stringify({ ok: false, message: `unknown tool ${name}` })
  } catch {
    return JSON.stringify({ ok: false, message: 'lookup failed, try again' })
  }
}
