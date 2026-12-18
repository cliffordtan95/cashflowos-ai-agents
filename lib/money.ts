import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { rm } from '@/lib/records'

// 💸 Cash In / Cash Out written straight from the app (owner only). Tapping Save
// in the app IS the approval, so there are no Telegram Approve buttons here —
// Ginger's Telegram path still asks first, as before.
//   cash_in  status 'pending' = still owed to you, 'paid' = money is back
//   cash_out status 'paid'    = money already spent

type Result = { ok: boolean; message: string; id?: number }

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, n)
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
const amt = (n: unknown) => Math.round(Number(n) * 100) / 100
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10) // Doha date

export async function addMoney(input: {
  kind?: unknown; who?: unknown; what?: unknown; amount?: unknown; received?: unknown; date?: unknown; label?: unknown
}): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const kind = input.kind === 'cash_out' ? 'cash_out' : 'cash_in'
  const amount = amt(input.amount)
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, message: 'Enter an amount above 0.' }
  const who = clean(input.who, 60)
  const what = clean(input.what, 120)
  const title = what || who || (kind === 'cash_in' ? 'Money in' : 'Spending')
  if (kind === 'cash_in' && !who && !what) return { ok: false, message: 'Who is it from?' }
  if (kind === 'cash_out' && !what) return { ok: false, message: 'What was it for?' }
  const received = kind === 'cash_out' || input.received === true
  const meta: Record<string, unknown> = { via: 'app' }
  if (kind === 'cash_in' && who) meta.customer = who
  if (kind === 'cash_out' && clean(input.label, 40)) meta.category = clean(input.label, 40)
  const { data, error } = await supabase
    .from('records')
    .insert({
      title, category: kind, amount, status: received ? 'paid' : 'pending',
      due_date: isDate(input.date) ? input.date : today(), meta,
    })
    .select('id')
    .single()
  if (error) return { ok: false, message: 'Could not save it.' }
  return {
    ok: true, id: data.id,
    message: kind === 'cash_out' ? `Logged ${rm(amount)} spent.` : received ? `Logged ${rm(amount)} received.` : `Logged ${rm(amount)} owed${who ? ` by ${who}` : ''}.`,
  }
}

// Someone paid you back. Full amount → the entry becomes 'paid'. Part of it →
// the paid part becomes its own 'paid' row and the entry keeps what's still owed.
export async function markReturned(id: unknown, part?: unknown): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const { data: r } = await supabase.from('records').select('*').eq('id', Number(id)).eq('category', 'cash_in').maybeSingle()
  if (!r) return { ok: false, message: 'Entry not found.' }
  if (r.status === 'paid') return { ok: true, message: 'Already marked as returned.' }
  const owed = Number(r.amount || 0)
  const got = part === undefined || part === null || part === '' ? owed : amt(part)
  if (!Number.isFinite(got) || got <= 0) return { ok: false, message: 'Enter an amount above 0.' }
  if (got >= owed - 0.005) {
    const { error } = await supabase.from('records').update({ status: 'paid', meta: { ...(r.meta ?? {}), returned_on: today() } }).eq('id', r.id)
    return error ? { ok: false, message: 'Could not update it.' } : { ok: true, message: `${rm(owed)} marked as returned.` }
  }
  const { error: e1 } = await supabase.from('records').insert({
    title: r.title, category: 'cash_in', amount: got, status: 'paid', due_date: today(),
    meta: { ...(r.meta ?? {}), via: 'app', part_of: r.id },
  })
  if (e1) return { ok: false, message: 'Could not save it.' }
  const left = amt(owed - got)
  await supabase.from('records').update({ amount: left }).eq('id', r.id)
  return { ok: true, message: `${rm(got)} returned, ${rm(left)} still owed.` }
}

export async function undoReturned(id: unknown): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const { error } = await supabase.from('records').update({ status: 'pending' }).eq('id', Number(id)).eq('category', 'cash_in')
  return error ? { ok: false, message: 'Could not update it.' } : { ok: true, message: 'Moved back to still owed.' }
}

export async function removeMoney(id: unknown): Promise<Result> {
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const { error } = await supabase.from('records').delete().eq('id', Number(id)).in('category', ['cash_in', 'cash_out'])
  return error ? { ok: false, message: 'Could not delete it.' } : { ok: true, message: 'Deleted.' }
}
