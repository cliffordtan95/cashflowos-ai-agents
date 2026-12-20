import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { readBar, DEFAULT_BAR } from '@/lib/shortcuts'

// ⚙️ The owner's app settings: one `records` row (category 'settings',
// meta { bar }). getRecords() leaves it out, so no page or robot sees it.
const row = () => supabase.from('records').select('id,meta').eq('category', 'settings').order('id').limit(1)

export async function getBar(): Promise<string[]> {
  if (!supabaseConfigured) return DEFAULT_BAR
  const { data } = await row()
  return readBar(data?.[0]?.meta?.bar) ?? DEFAULT_BAR
}

export async function saveBar(v: unknown): Promise<{ ok: boolean; message?: string }> {
  const bar = readBar(v)
  if (!bar) return { ok: false, message: 'Pick three shortcuts.' }
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const fail = { ok: false, message: 'Could not save. Please try again.' }
  const { data, error } = await row()
  if (error) return fail
  const old = data?.[0]
  const { error: e } = old
    ? await supabase.from('records').update({ meta: { ...old.meta, bar } }).eq('id', old.id).eq('category', 'settings')
    : await supabase.from('records').insert({ title: 'App settings', category: 'settings', status: 'private', amount: 0, meta: { bar } })
  return e ? fail : { ok: true }
}

// Other private settings kept in the same row, by name.
export async function getSetting(name: string): Promise<unknown> {
  if (!supabaseConfigured) return undefined
  const { data, error } = await row()
  if (error) throw new Error('settings read failed')
  return data?.[0]?.meta?.[name]
}
export async function saveSetting(name: string, value: unknown): Promise<boolean> {
  const { data, error } = await row()
  if (error) return false
  const old = data?.[0]
  const { error: e } = old
    ? await supabase.from('records').update({ meta: { ...old.meta, [name]: value } }).eq('id', old.id).eq('category', 'settings')
    : await supabase.from('records').insert({ title: 'App settings', category: 'settings', status: 'private', amount: 0, meta: { [name]: value } })
  return !e
}
