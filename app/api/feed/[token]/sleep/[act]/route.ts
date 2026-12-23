import { roleOfToken } from '@/lib/alarm'
import { trainerWrite } from '@/lib/trainer'

// 😴 The iPhone tells Ginger when Sleep Focus goes on or off, so nobody has to tap. The long secret in
// the address is the key and says whose sleep it is. It can only start or end a sleep, never read one.
export const dynamic = 'force-dynamic'
const headers = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' }

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; act: string }> }) {
  const { token, act } = await params
  if (act !== 'on' && act !== 'off') return new Response('not found', { status: 404, headers })
  try {
    const role = await roleOfToken(token)
    if (!role) return new Response('not found', { status: 404, headers })
    const r = await trainerWrite(role, { op: 'sleep', act: act === 'on' ? 'start' : 'end', phone: true, date: new Date().toISOString().slice(0, 10) })
    return new Response(r.ok ? 'ok' : 'nothing to save', { headers })
  } catch { return new Response('try again', { status: 503, headers }) }
}
// A link checker only looks, so it must not start a sleep.
export const HEAD = () => new Response(null, { status: 204, headers })
