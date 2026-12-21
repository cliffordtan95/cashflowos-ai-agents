import 'server-only'
import webpush from 'web-push'
import { sendMessage } from '@/lib/telegram'
import { getSetting, saveSetting } from '@/lib/settings'

// 🔔 One way out for every message Ginger sends you two. Each person picks where it
// goes: 'app' (a phone notification from the Ginger app), 'telegram', or 'both'.
// Phone notifications are Web Push: free, no AI. Only the public half of the key
// lives here; the private half is the VAPID_PRIVATE_KEY secret in Vercel.
export const VAPID_PUBLIC_KEY = 'BAVHO-lXl3AG54Zzy2ascPEUrffa3QIjHKIecxy3GQfM9BNX86tLJQqFhx95RMWr7lYJSsaeLT6MHRSomnsXUQg'
export type Who = 'owner' | 'crew'
export type Mode = 'app' | 'telegram' | 'both'
type Sub = { endpoint: string; keys: { p256dh: string; auth: string } }

const ids = () => {
  const allowed = (process.env.TELEGRAM_ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
  const owner = Number((process.env.OWNER_CHAT_ID || '').trim() || allowed[0] || 0)
  const crew = Number(allowed.find(id => Number(id) !== owner) || 0)
  return { owner, crew }
}
// Which of you a Telegram chat belongs to (null = a team chat or someone else).
export function whoOfChat(chat: number | string): Who | null {
  const n = Number(chat), { owner, crew } = ids()
  return n && n === owner ? 'owner' : n && n === crew ? 'crew' : null
}

export async function modeOf(who: Who): Promise<Mode> {
  const m = ((await getSetting('notify').catch(() => null)) ?? {}) as Partial<Record<Who, Mode>>
  return m[who] === 'app' || m[who] === 'telegram' ? m[who]! : 'both'
}
export async function setMode(who: Who, mode: unknown): Promise<boolean> {
  if (mode !== 'app' && mode !== 'telegram' && mode !== 'both') return false
  const m = ((await getSetting('notify').catch(() => null)) ?? {}) as Record<string, Mode>
  return saveSetting('notify', { ...m, [who]: mode })
}

async function subsOf(): Promise<Partial<Record<Who, Sub[]>>> {
  return ((await getSetting('push').catch(() => null)) ?? {}) as Partial<Record<Who, Sub[]>>
}
export async function hasPhone(who: Who): Promise<number> { return (await subsOf())[who]?.length ?? 0 }
export async function addPhone(who: Who, sub: any): Promise<boolean> {
  if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') return false
  const all = await subsOf(), list = (all[who] ?? []).filter(s => s.endpoint !== sub.endpoint)
  return saveSetting('push', { ...all, [who]: [...list, { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }].slice(-5) })
}
export async function removePhone(who: Who, endpoint: unknown): Promise<boolean> {
  const all = await subsOf()
  return saveSetting('push', { ...all, [who]: (all[who] ?? []).filter(s => s.endpoint !== endpoint) })
}

// Telegram's HTML → plain words: the first line is the notification's title.
function plain(html: string): { title: string; body: string } {
  const t = html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
  const [first, ...rest] = t.split('\n').map(s => s.trim()).filter(Boolean)
  return { title: (first ?? 'Ginger').slice(0, 90), body: rest.join('\n').slice(0, 400) }
}

// Send to every phone this person allowed. Gone phones (uninstalled) are dropped.
export async function pushTo(who: Who, html: string, url = '/', image?: string | null): Promise<number> {
  const key = process.env.VAPID_PRIVATE_KEY?.trim()
  if (!key) return 0
  const all = await subsOf(), list = all[who] ?? []
  if (!list.length) return 0
  webpush.setVapidDetails('https://ginger-ai-agents.vercel.app', VAPID_PUBLIC_KEY, key)
  const payload = JSON.stringify({ ...plain(html), url, ...(image ? { image } : {}) })
  let ok = 0
  const gone: string[] = []
  await Promise.all(list.map(s => webpush.sendNotification(s, payload, { TTL: 6 * 3600 }).then(() => { ok++ }).catch((e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(s.endpoint) })))
  if (gone.length) await saveSetting('push', { ...all, [who]: list.filter(s => !gone.includes(s.endpoint)) })
  return ok
}

async function telegramPhoto(chat: number | string, photo: string, caption: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) return
  const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, photo, caption, parse_mode: 'HTML' }),
  }).catch(() => null)
  if (!r?.ok) await sendMessage(Number(chat), caption)
}

// 📣 Use this in place of sendMessage for anything Ginger tells you two on her own.
// The phone gets it if that person chose 'app' or 'both' (and allowed notifications);
// Telegram gets it on 'telegram' or 'both', or if no phone took it, so nothing is lost.
export async function deliver(chat: number | string, html: string, opts: { url?: string; photo?: string | null } = {}): Promise<void> {
  if (!chat) return
  const who = whoOfChat(chat), mode = who ? await modeOf(who) : 'telegram'
  const pushed = who && mode !== 'telegram' ? await pushTo(who, html, opts.url ?? '/', opts.photo).catch(() => 0) : 0
  if (mode === 'telegram' || mode === 'both' || !pushed) {
    await (opts.photo ? telegramPhoto(chat, opts.photo, html) : sendMessage(Number(chat), html)).catch(() => {})
  }
}
