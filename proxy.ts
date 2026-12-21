import { NextResponse, type NextRequest } from 'next/server'
import { verifyToken, SESSION_COOKIE, CREW_HOME, crewMayOpen } from '@/lib/session'

// 🔒 Don't edit — this keeps your robot safe.
// The passcode gate. In Next 16 this file is called `proxy.ts` (the old name
// `middleware.ts` is deprecated and would print scary warnings for beginners).
//
// It's "a lock on the door, not bank-grade auth": if APP_PASSCODE is set, every
// page needs a SIGNED session cookie (lib/session.ts) — a cookie that merely
// exists, or was typed in by hand, is rejected and sent to /login. Two roles:
//   • owner — the full app.
//   • crew  — logged in with CREW_PASSCODE (e.g. a spouse): the Trips page only.
//     Every other page redirects to /trips, and server actions are refused.
// If APP_PASSCODE is NOT set, we DON'T gate anything — the app shows a calm setup
// banner instead, so a half-configured clone never locks you out of your own HQ.
export async function proxy(req: NextRequest) {
  const passcode = (process.env.APP_PASSCODE ?? '').trim()
  if (!passcode) return NextResponse.next()          // no lock installed → open door

  const role = await verifyToken(req.cookies.get(SESSION_COOKIE)?.value)
  if (!role) {
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    const res = NextResponse.redirect(url)
    if (req.cookies.get(SESSION_COOKIE)) res.cookies.delete(SESSION_COOKIE) // drop a bad/forged cookie
    return res
  }

  if (role === 'crew') {
    // Server actions (Approve buttons etc.) are owner-only, whatever page they come from.
    if (req.headers.get('next-action')) return new NextResponse('Not allowed', { status: 403 })
    if (!crewMayOpen(req.nextUrl.pathname)) {
      const url = req.nextUrl.clone()
      url.pathname = CREW_HOME
      url.search = ''
      return NextResponse.redirect(url)
    }
  }
  return NextResponse.next()
}

// The matcher protects every page EXCEPT the ones below, which must stay reachable
// without the cookie:
//   • /login, /api/login      — you can't log in through a locked login page
//   • /api/telegram           — Telegram's webhook (has its own secret-header guard)
//   • /api/cron-daily         — the daily cron (has its own fail-closed Bearer guard)
//   • /api/alerts             — trip alerts; idempotent, no AI, only sends what's due
//   • /api/feed              — a phone's calendar subscription; the long secret in the address is its key
//   • /manifest.webmanifest   — the REAL PWA manifest (app/manifest.ts serves HERE);
//     /manifest.json          — belt-and-braces extra so install never silently breaks
//   • /icons/*, /favicon.ico, /_next/* — static assets the install/render needs
// A single missed exclusion here = a locked webhook on class day, so this list is tested.
export const config = {
  matcher: [
    '/((?!login|api/login|api/telegram|api/cron-daily|api/alerts|api/feed/|manifest\\.webmanifest|manifest\\.json|icons|_next|favicon\\.ico|sw\\.js).*)',
  ],
}
