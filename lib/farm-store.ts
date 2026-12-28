import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { herSeason } from '@/lib/season'
import { act, newFarm, ripe, settle, type Farm, type Op } from '@/lib/farm'

// 🌱 Her farm: one `records` row (category 'farm'). getRecords() leaves it out, so no other page or robot sees it.
const row = async () => {
  const { data, error } = await supabase.from('records').select('id,meta').eq('category', 'farm').order('id').limit(1)
  if (error) throw new Error('farm read failed')
  return data?.[0] as { id: number; meta: { farm?: Farm } } | undefined
}
export async function getFarm(): Promise<Farm> {
  const season = herSeason(Date.now())
  return settle((supabaseConfigured ? (await row())?.meta?.farm : null) ?? newFarm(season), season)
}
// How many fields are ready, for the dot in the menu. Never holds up a page.
export async function farmReady(): Promise<number> {
  try { const f = supabaseConfigured ? (await row())?.meta?.farm : null; return f ? ripe(f, Date.now()) : 0 } catch { return 0 }
}
export async function playFarm(ops: unknown): Promise<Farm | null> {
  if (!supabaseConfigured) return null
  const old = await row(), now = Date.now(), season = herSeason(now)
  let f = settle(old?.meta?.farm ?? newFarm(season), season)
  // 5 seconds of patience: her phone's clock and the road here are never exactly right.
  for (const o of Array.isArray(ops) ? ops.slice(0, 60) : []) f = settle(act(f, o as Op, (o as Op)?.op === 'harvest' ? now + 5000 : now, season) ?? f, season)
  const { error } = old
    ? await supabase.from('records').update({ meta: { farm: f } }).eq('id', old.id).eq('category', 'farm')
    : await supabase.from('records').insert({ title: 'Farm (private)', category: 'farm', status: 'private', amount: 0, meta: { farm: f } })
  return error ? null : f
}
