import { getRole } from '@/lib/role'
import { saveBar } from '@/lib/settings'

// 📌 Saves the bottom-bar shortcuts of whoever is logged in. Each login only ever
// changes its own bar (the signed cookie is re-checked here).
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const role = await getRole()
  if (role !== 'owner' && role !== 'crew') return Response.json({ ok: false, message: 'Not allowed.' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  return Response.json(await saveBar(b?.bar, role === 'crew'))
}
