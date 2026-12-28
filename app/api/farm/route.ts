import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { getFarm, playFarm } from '@/lib/farm-store'

// 🌱 The farm belongs to the crew login only; the signed cookie is checked here.
export const dynamic = 'force-dynamic'
const hers = async () => (await verifyToken((await cookies()).get(SESSION_COOKIE)?.value)) === 'crew'
const no = () => Response.json({ ok: false }, { status: 401 })

export async function GET() {
  if (!(await hers())) return no()
  try { return Response.json({ ok: true, farm: await getFarm(), now: Date.now() }) } catch { return Response.json({ ok: false }, { status: 500 }) }
}
export async function POST(req: Request) {
  if (!(await hers())) return no()
  const b = await req.json().catch(() => ({}))
  try {
    const farm = await playFarm(b?.ops)
    return Response.json({ ok: !!farm, farm, now: Date.now() })
  } catch { return Response.json({ ok: false }, { status: 500 }) }
}
