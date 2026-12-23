import { alarmFor } from '@/lib/alarm'

// ⏰ The next wake-up for the iPhone's alarm, as plain text. The long secret in the address is the key.
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const text = await alarmFor((await params).token).catch(() => undefined)
  const headers = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' }
  if (text === undefined) return new Response('none', { status: 503, headers })
  return new Response(text ?? 'none', { status: text === null ? 404 : 200, headers })
}
