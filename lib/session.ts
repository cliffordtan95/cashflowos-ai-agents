// 🔒 Signed login sessions with a role. Shared by proxy.ts (the gate), the login
// route (mints tokens) and server pages (read the role). Web Crypto only, so it
// runs anywhere Next runs.
//
// Token = `<role>.<nonce>.<HMAC-SHA256(APP_PASSCODE, "<role>.<nonce>")>`
//   role "owner" → everything.   role "crew" → the Trips page only (a spouse).
// Older tokens (`<nonce>.<HMAC(nonce)>`, from before roles) still count as owner,
// so nobody gets logged out by this change. A token that doesn't verify is
// rejected — the cookie merely existing is NOT enough.

export type Role = 'owner' | 'crew'
export const SESSION_COOKIE = 'cfo_session'
// What a crew login may open: the globe home page, Trips, the shared "Us" page
// (goals, split expenses, travel map) and its API, and the Ask Ginger bar (which
// gives crew the roster + couple tools only). Everything else redirects home.
export const CREW_HOME = '/'
export const crewMayOpen = (path: string) =>
  path === '/' || path === '/api/ask' || path === '/trips' || path.startsWith('/trips/') ||
  path === '/us' || path === '/us/wrapped' || path === '/api/us' || path === '/api/us/photo' ||
  path === '/tasks' || path === '/api/tasks' || path === '/brief' || path === '/calendar' || path === '/api/calendar' ||
  path === '/farm' || path === '/api/farm' || path === '/api/farm/photo' || path === '/farm/ride.mp4' || path === '/farm/santa.mp4' || // her own farm game
  path === '/rest' || // crew rest sums, and her own rest only
  path === '/trainer' || path === '/api/trainer' || // her own trainer page only (lib/trainer.ts)
  path === '/api/roster' || // her own roster upload, filed under her name
  path === '/notifications' || path === '/api/push' || // her own phone notifications
  path === '/api/passkey' || // her own Face ID
  path === '/api/shortcuts' // her own bottom bar

const enc = new TextEncoder()
const secret = () => (process.env.APP_PASSCODE ?? '').trim()

async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))
  return Array.from(sig, b => b.toString(16).padStart(2, '0')).join('')
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function mintToken(role: Role): Promise<string> {
  const nonce = crypto.randomUUID()
  return `${role}.${nonce}.${await hmacHex(secret(), `${role}.${nonce}`)}`
}

export async function verifyToken(token: string | undefined | null): Promise<Role | null> {
  const key = secret()
  if (!token || !key) return null
  const parts = token.split('.')
  if (parts.length === 3 && (parts[0] === 'owner' || parts[0] === 'crew')) {
    const ok = sameText(parts[2], await hmacHex(key, `${parts[0]}.${parts[1]}`))
    return ok ? (parts[0] as Role) : null
  }
  if (parts.length === 2) {
    return sameText(parts[1], await hmacHex(key, parts[0])) ? 'owner' : null
  }
  return null
}
