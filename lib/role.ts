import 'server-only'
import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE, type Role } from '@/lib/session'

// The signed-in role for server pages and layouts. With no APP_PASSCODE set the
// app isn't locked at all (see proxy.ts), so everyone is the owner.
export async function getRole(): Promise<Role> {
  if (!(process.env.APP_PASSCODE ?? '').trim()) return 'owner'
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  return (await verifyToken(token)) ?? 'crew' // unverified never gets owner powers
}

// Only a real, signed-in crew login gets the blue theme. The login page, where
// nobody is known yet, stays cream.
export async function isCrewLogin(): Promise<boolean> {
  if (!(process.env.APP_PASSCODE ?? '').trim()) return false
  return (await verifyToken((await cookies()).get(SESSION_COOKIE)?.value)) === 'crew'
}
