import { healthText } from '@/lib/health'
import { sendMessage } from '@/lib/telegram'

// 🩺 Weekly "Ginger is OK" to the owner (Vercel cron, Sunday 10:00 Doha). Runs on
// Vercel, not GitHub, so it still arrives when the GitHub alert job has stopped.
// Same fail-closed Bearer check as the morning brief.
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('forbidden', { status: 401 })
  const owner = process.env.OWNER_CHAT_ID?.trim()
  if (!owner) return Response.json({ ok: false })
  const text = await healthText().catch(() => '🐺 <b>Ginger needs a look</b>\n⚠️ The weekly check could not read the database')
  await sendMessage(owner, text)
  return Response.json({ ok: true })
}
