import { feedFor } from '@/lib/calendar'

// 📅 Ginger's calendar for a phone. A phone cannot log in, so proxy.ts leaves this path
// open and the long secret in the address is the key. Read only: roster and dated tasks.
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const text = await feedFor((await params).token.replace(/\.ics$/, '')).catch(() => undefined)
  if (text === undefined) return new Response('try again later', { status: 503 })
  if (text === null) return new Response('not found', { status: 404 })
  return new Response(text, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } })
}
