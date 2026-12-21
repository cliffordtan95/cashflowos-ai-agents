import 'server-only'
import { supabase } from '@/lib/supabase'
import { sendMessage } from '@/lib/telegram'
import { chats } from '@/lib/pickup'
import { deliver } from '@/lib/notify'
import { PHOTO_BUCKET } from '@/lib/couple'
import type { Rec } from '@/lib/records'

// 📸 Tell the OTHER person on Telegram when a place or photos are added to the
// "Us" travel map. A normal bot message (no AI), so it costs no API credit.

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

const safe = (s: unknown) => String(s ?? '').replace(/[<>&]/g, '')

// kind 'place': a new pin (all its photos are new). kind 'photos': extra photos on
// an existing pin; `added` = the storage paths just uploaded.
export async function notifyPartner(rows: Rec[], by: string, other: string, id: unknown, kind: 'place' | 'photos', added: unknown = []) {
  try {
    const chat = chats(rows).chatOf(other)
    if (!chat || other.toLowerCase() === by.toLowerCase()) return
    const { data } = await supabase.from('records').select('title,category,meta').eq('id', Number(id)).maybeSingle()
    if (!data || data.category !== 'memory') return
    const all: string[] = Array.isArray(data.meta?.photos) ? data.meta.photos : []
    const fresh = kind === 'place' ? all : all.filter(p => Array.isArray(added) && added.includes(p))
    if (kind === 'photos' && !fresh.length) return
    const n = fresh.length
    const pics = `${n} photo${n === 1 ? '' : 's'}`
    const city = safe(data.title)
    const note = data.meta?.note ? `\n<i>${safe(data.meta.note)}</i>` : ''
    const text = kind === 'place'
      ? `📍 <b>${safe(by)} added ${city} to your map</b>${n ? ` with ${pics}` : ''} ❤️${note}\nSee it in the Ginger app → Us.`
      : `📸 <b>${safe(by)} added ${pics} to ${city}</b> ❤️\nSee them in the Ginger app → Us.`
    const first = fresh[0]
    const url = first ? (await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(first, 3600)).data?.signedUrl : null
    await deliver(chat, text, { url: '/us', photo: url })
  } catch {
    // a failed alert must never break saving the place
  }
}
