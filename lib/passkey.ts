import 'server-only'
import crypto from 'crypto'
import { cookies } from 'next/headers'
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { getSetting, saveSetting } from '@/lib/settings'
import type { Role } from '@/lib/session'

// 🙂 Face ID sign-in (passkeys). The phone keeps the secret half and only uses it after
// Face ID; we keep the public half, filed under the login that added it. No face data and
// nothing secret is ever stored here. The passcode always keeps working as the backup.
type Key = { id: string; pub: string; counter: number; transports?: string[]; at: string }
type Keys = Partial<Record<Role, Key[]>>

const LIVE = 'ginger-ai-agents.vercel.app'
// Fixed addresses only: a look-alike site can never use these keys.
const site = () =>
  process.env.NODE_ENV === 'production'
    ? { rpID: LIVE, origin: `https://${LIVE}` }
    : { rpID: 'localhost', origin: `http://localhost:${process.env.PORT || 3000}` }

const CHALLENGE = 'ginger_pk'
const FIVE_MIN = 300
const passcode = () => (process.env.APP_PASSCODE ?? '').trim()
// Its own key, made from the passcode: a signature made here can never pass as a login token.
const sign = (msg: string) => {
  const key = crypto.createHmac('sha256', passcode()).update('ginger|passkey|challenge|v1').digest()
  return crypto.createHmac('sha256', key).update(msg).digest('hex')
}

async function keep(purpose: string, challenge: string) {
  const body = `${purpose}.${Date.now() + FIVE_MIN * 1000}.${challenge}`
  ;(await cookies()).set(CHALLENGE, `${body}.${sign(body)}`, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: FIVE_MIN })
}
// Reads the question we asked this phone, once.
async function take(purpose: string): Promise<string | null> {
  const jar = await cookies(), raw = jar.get(CHALLENGE)?.value ?? ''
  jar.delete(CHALLENGE)
  const [p, exp, challenge, sig] = raw.split('.')
  if (!sig || p !== purpose || !(Number(exp) > Date.now())) return null
  const want = Buffer.from(sign(`${p}.${exp}.${challenge}`)), got = Buffer.from(sig)
  return want.length === got.length && crypto.timingSafeEqual(want, got) ? challenge : null
}

// Throws if the database can't be read, so a hiccup never wipes saved keys.
const all = async (): Promise<Keys> => ((await getSetting('passkeys')) ?? {}) as Keys
export const passkeyReady = () => !!passcode()
export const countKeys = async (role: Role) => (await all())[role]?.length ?? 0
export const removeKeys = async (role: Role) => saveSetting('passkeys', { ...(await all()), [role]: [] })

export async function addOptions(role: Role) {
  const { rpID } = site(), mine = (await all())[role] ?? []
  const o = await generateRegistrationOptions({
    rpName: 'Ginger', rpID,
    userName: role === 'owner' ? 'Ginger' : 'Ginger crew',
    userID: new Uint8Array(crypto.createHash('sha256').update(`ginger|${role}`).digest()),
    attestationType: 'none',
    excludeCredentials: mine.map(k => ({ id: k.id, transports: k.transports as any })),
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
  })
  await keep(`add-${role}`, o.challenge)
  return o
}

export async function addKey(role: Role, response: any): Promise<boolean> {
  const expectedChallenge = await take(`add-${role}`)
  if (!expectedChallenge || !response) return false
  const { rpID, origin } = site()
  const v = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null)
  if (!v?.verified || !v.registrationInfo) return false
  const c = v.registrationInfo.credential, keys = await all()
  // One key belongs to one login only.
  if ((['owner', 'crew'] as const).some(r => keys[r]?.some(k => k.id === c.id))) return false
  const key: Key = { id: c.id, pub: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter, transports: c.transports, at: new Date().toISOString() }
  return saveSetting('passkeys', { ...keys, [role]: [...(keys[role] ?? []), key].slice(-6) })
}

export async function loginOptions() {
  const o = await generateAuthenticationOptions({ rpID: site().rpID, userVerification: 'required' })
  await keep('login', o.challenge)
  return o
}

// Which login this Face ID belongs to, or null.
export async function loginWith(response: any): Promise<Role | null> {
  const expectedChallenge = await take('login')
  if (!expectedChallenge || typeof response?.id !== 'string') return null
  const keys = await all()
  const role = (['owner', 'crew'] as const).find(r => keys[r]?.some(k => k.id === response.id))
  const key = role && keys[role]!.find(k => k.id === response.id)
  if (!role || !key) return null
  const { rpID, origin } = site()
  const v = await verifyAuthenticationResponse({
    response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.pub, 'base64url')), counter: key.counter, transports: key.transports as any },
  }).catch(() => null)
  if (!v?.verified) return null
  const counter = v.authenticationInfo.newCounter
  if (counter > key.counter) await saveSetting('passkeys', { ...keys, [role]: keys[role]!.map(k => (k.id === key.id ? { ...k, counter } : k)) })
  return role
}
