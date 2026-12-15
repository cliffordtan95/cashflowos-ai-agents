import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { mintToken, SESSION_COOKIE, CREW_HOME, type Role } from '@/lib/session'

// 🔒 Don't edit — this keeps your robot safe.
// Checks the passcode and, on success, hands back an opaque session cookie.
//
// Two safety details worth knowing:
//  1) TIMING-SAFE compare. We hash BOTH the submitted code and APP_PASSCODE to
//     fixed 32-byte SHA-256 digests, then crypto.timingSafeEqual them. Hashing
//     first guarantees equal length (timingSafeEqual throws on length mismatch)
//     AND means the comparison time never leaks the passcode's length.
//  2) The cookie is NEVER the raw passcode. It's `role.nonce.HMAC(role.nonce)` —
//     a token signed with your passcode as the server secret (lib/session.ts).
//     Nobody can read your passcode out of it, and proxy.ts rejects any cookie
//     whose signature doesn't check out, so it can't be forged.

export const runtime = 'nodejs'   // needs Node crypto, not the edge runtime

export async function POST(req: Request) {
  const passcode = (process.env.APP_PASSCODE ?? '').trim()

  // No passcode configured → nothing to check. Tell the client calmly; the app
  // isn't gated in this state anyway (see proxy.ts).
  if (!passcode) {
    return NextResponse.json({ ok: false, reason: 'no_passcode_set' }, { status: 200 })
  }

  // Accept either JSON {passcode} or a posted form field, so the login page can be
  // simple. Never throw on a malformed body — just treat it as an empty attempt.
  let submitted = ''
  try {
    const ct = req.headers.get('content-type') || ''
    if (ct.includes('application/json')) {
      const body = await req.json().catch(() => null)
      if (body && typeof body.passcode === 'string') submitted = body.passcode
    } else {
      const form = await req.formData().catch(() => null)
      const v = form?.get('passcode')
      if (typeof v === 'string') submitted = v
    }
  } catch {
    submitted = ''
  }

  // Owner passcode → full app. CREW_PASSCODE (optional, e.g. a spouse) → Trips only.
  const same = (x: string, y: string) =>
    crypto.timingSafeEqual(crypto.createHash('sha256').update(x).digest(), crypto.createHash('sha256').update(y).digest())
  const crewCode = (process.env.CREW_PASSCODE ?? '').trim()
  const role: Role | null = same(submitted.trim(), passcode)
    ? 'owner'
    : crewCode && crewCode !== passcode && same(submitted.trim(), crewCode)
      ? 'crew'
      : null

  if (!role) {
    return NextResponse.json({ ok: false, reason: 'wrong_passcode' }, { status: 401 })
  }

  // Mint the signed cookie: role + nonce + HMAC(role.nonce, passcode). See lib/session.ts.
  const token = await mintToken(role)

  const res = NextResponse.json({ ok: true, home: role === 'crew' ? CREW_HOME : '/' })
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 days
  })
  return res
}
