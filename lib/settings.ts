import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { readBar, DEFAULT_BAR, CREW_BAR } from '@/lib/shortcuts'

// ⚙️ App settings: one `records` row (category 'settings', meta { bar, barCrew, … }).
// Each login has its own bottom bar. getRecords() leaves it out, so no page or robot sees it.
const row = () => supabase.from('records').select('id,meta').eq('category', 'settings').order('id').limit(1)

export async function getBar(crew = false): Promise<string[]> {
  const usual = crew ? CREW_BAR : DEFAULT_BAR
  if (!supabaseConfigured) return usual
  const { data } = await row()
  return readBar(data?.[0]?.meta?.[crew ? 'barCrew' : 'bar'], crew) ?? usual
}

export async function saveBar(v: unknown, crew = false): Promise<{ ok: boolean; message?: string }> {
  const bar = readBar(v, crew), name = crew ? 'barCrew' : 'bar'
  if (!bar) return { ok: false, message: `Pick ${crew ? 'four' : 'three'} shortcuts.` }
  if (!supabaseConfigured) return { ok: false, message: 'Database not connected.' }
  const fail = { ok: false, message: 'Could not save. Please try again.' }
  const { data, error } = await row()
  if (error) return fail
  const old = data?.[0]
  const { error: e } = old
    ? await supabase.from('records').update({ meta: { ...old.meta, [name]: bar } }).eq('id', old.id).eq('category', 'settings')
    : await supabase.from('records').insert({ title: 'App settings', category: 'settings', status: 'private', amount: 0, meta: { [name]: bar } })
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
