import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { supabase } from '@/lib/supabase'
import { PHOTO_BUCKET } from '@/lib/couple'

// 📷 Upload one travel-map photo to the private "memories" bucket. The page
// shrinks it in the browser first (≤1600px JPEG), so it fits Vercel's limit.
// Returns the storage path, which the memory row then keeps.
export const dynamic = 'force-dynamic'
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export async function POST(req: Request) {
  const passcodeSet = !!(process.env.APP_PASSCODE ?? '').trim()
  const role = passcodeSet ? await verifyToken((await cookies()).get(SESSION_COOKIE)?.value) : 'owner'
  if (!role) return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 })

  const form = await req.formData().catch(() => null)
  const file = form?.get('photo')
  if (!(file instanceof File) || !TYPES.has(file.type) || file.size > 4 * 1024 * 1024) {
    return Response.json({ ok: false, message: 'Pick a photo (JPEG/PNG, under 4 MB).' }, { status: 400 })
  }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, await file.arrayBuffer(), { contentType: file.type })
  if (error) return Response.json({ ok: false, message: 'Upload failed. Try again.' }, { status: 500 })
  return Response.json({ ok: true, path })
}
