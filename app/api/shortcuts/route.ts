import { getRole } from '@/lib/role'
import { saveBar } from '@/lib/settings'

// 📌 Saves the owner's three bottom-bar shortcuts. Owner only (proxy.ts also
// keeps crew out; the signed cookie is re-checked here).
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if ((await getRole()) !== 'owner') return Response.json({ ok: false, message: 'Not allowed.' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  return Response.json(await saveBar(b?.bar))
}
