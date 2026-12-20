// 📷 Food photos sent to Ginger on Telegram with the caption "food". Runs on the
// owner's Mac. It only fetches and saves; Claude (his plan, no API credit) looks at
// the photos in between.
//   npx -y tsx --conditions=react-server --env-file=.env scripts/food-photos.ts list <empty folder>
//   npx -y tsx --conditions=react-server --env-file=.env scripts/food-photos.ts add <answers.json>
// answers.json: [{"id": 12, "name": "Chicken rice", "p": 40, "kcal": 650, "c": 70, "f": 18}]
//   name "" = no food in the photo. Each photo is counted once, then forgotten.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { supabase } from '@/lib/supabase'
import { downloadFileBytes, getFilePath, sendMessage } from '@/lib/telegram'
import { addOwnerFood } from '@/lib/trainer'

const waiting = () => supabase.from('records').select('id,meta').eq('category', 'trainer').eq('status', 'waiting').eq('meta->>photoFor', 'owner').order('id').limit(10)
const OWNER = (process.env.OWNER_CHAT_ID || process.env.TELEGRAM_ALLOWED_USER_IDS?.split(',')[0] || '').trim()
const tell = async (text: string) => { if (OWNER) await sendMessage(OWNER, text) }
// Taking the row away first means a photo can never be counted twice.
const take = async (id: number) => (await supabase.from('records').delete().eq('id', id).eq('category', 'trainer').eq('status', 'waiting').select('meta')).data?.[0]?.meta ?? null

async function list(dir: string) {
  const { data, error } = await waiting()
  if (error) throw new Error('could not read the waiting photos')
  const out: object[] = []
  for (const r of data ?? []) {
    if (Date.now() - Date.parse(r.meta.date) > 2.9 * 86_400_000) {
      if (await take(r.id)) await tell(`📷 Your food photo from ${r.meta.date} waited too long, so I didn’t count it.`)
      continue
    }
    const info = await getFilePath(r.meta.file), bytes = info && await downloadFileBytes(info.file_path)
    if (!bytes?.length) continue // try again next time
    const file = join(dir, `${r.id}.${bytes[0] === 0x89 ? 'png' : 'jpg'}`)
    writeFileSync(file, bytes)
    out.push({ id: r.id, file, note: r.meta.note })
  }
  console.log(`OK: ${out.length} photo(s)\n${JSON.stringify(out, null, 1)}`)
}

async function add(src: string) {
  const answers = JSON.parse(readFileSync(src, 'utf8'))
  if (!Array.isArray(answers)) throw new Error('answers must be a list')
  const n = (v: unknown, max: number) => Math.round(Math.min(max, Math.max(0, Number(v) || 0)))
  let added = 0
  for (const a of answers.slice(0, 10)) {
    const meta = await take(Number(a.id))
    if (!meta) continue
    const name = String(a.name ?? '').replace(/[<>&]/g, '').trim().slice(0, 60)
    if (!name) { await tell('📷 I couldn’t see any food in one of your photos, so I didn’t count it.'); continue }
    const f = { p: n(a.p, 200), kcal: n(a.kcal, 3000), c: n(a.c, 400), f: n(a.f, 200) }
    const total = await addOwnerFood(meta.date, f)
    if (!total) { // put it back for the next run
      await supabase.from('records').insert({ title: 'Food photo (private)', category: 'trainer', status: 'waiting', amount: 0, meta })
      throw new Error('could not save the food')
    }
    added++
    await tell(`🍗 ${name}: about ${f.p} g protein, ${f.kcal} kcal. Total for ${meta.date}: ${total.p} g, ${total.kcal} kcal. Wrong? Change it with − and + in Trainer.`)
  }
  console.log(`OK: ${added} photo(s) added`)
}

const [cmd, path] = process.argv.slice(2)
;(cmd === 'list' && path ? list(path) : cmd === 'add' && path ? add(path) : Promise.reject(new Error('usage: food-photos.ts list <folder> | add <answers.json>')))
  .catch(e => { console.error('FAILED:', e instanceof Error ? e.message : e); process.exit(1) })
