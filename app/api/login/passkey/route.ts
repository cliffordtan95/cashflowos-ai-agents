import { NextResponse } from 'next/server'
import { mintToken, SESSION_COOKIE, CREW_HOME } from '@/lib/session'
import { loginOptions, loginWith, passkeyReady } from '@/lib/passkey'

// 🙂 Sign in with Face ID. Gives the same signed cookie as the passcode does.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!passkeyReady()) return NextResponse.json({ ok: false }, { status: 400 })
  const b = await req.json().catch(() => ({}))
  try {
    if (b?.op === 'options') return NextResponse.json({ ok: true, options: await loginOptions() })
    const role = await loginWith(b?.response)
    if (!role) return NextResponse.json({ ok: false }, { status: 401 })
    const res = NextResponse.json({ ok: true, home: role === 'crew' ? CREW_HOME : '/' })
    res.cookies.set(SESSION_COOKIE, await mintToken(role), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 })
    return res
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 })
  }
}
