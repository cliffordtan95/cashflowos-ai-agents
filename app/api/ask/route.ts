import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { answerWithTools } from '@/lib/ginger-answer'
import { appendTurn } from '@/lib/bot-memory'

// 💬 The home page's "Ask Ginger" bar. Same brain as the Telegram bot
// (lib/ginger-answer.ts) and the SAME chat memory, so the web and Telegram are
// one conversation:
//   • owner login → the owner's Telegram chat (full Ginger: money, tasks, rosters)
//   • crew login  → the partner's Telegram chat, roster/weather tools only
// proxy.ts already blocks anyone without a signed cookie; we re-check the role
// here so a crew login can never reach the owner's tools.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ALLOWED = (process.env.TELEGRAM_ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
const OWNER_ID = Number((process.env.OWNER_CHAT_ID || '').trim() || ALLOWED[0] || 0)
const PARTNER_ID = Number(ALLOWED.find(id => Number(id) !== OWNER_ID) || 0)

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (!role) return Response.json({ ok: false, answer: 'Please log in again.' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const text = String(body?.text ?? '').trim().slice(0, 1000)
  if (!text) return Response.json({ ok: false, answer: 'Type a question first.' }, { status: 400 })

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) return Response.json({ ok: false, answer: "I can't think yet: the ANTHROPIC_API_KEY isn't set." })

  const crew = role === 'crew'
  const chatId = crew ? PARTNER_ID : OWNER_ID
  if (!chatId) return Response.json({ ok: false, answer: 'Ginger is not set up for this login yet.' })

  let answer = await answerWithTools(chatId, text, apiKey, crew)
  await appendTurn(chatId, text, answer)
  // Approve buttons for bigger money actions are sent to Telegram, not shown here.
  answer = answer.replace(/Tap ✅ Approve above/g, 'Tap ✅ Approve in Telegram')
  return Response.json({ ok: true, answer })
}
