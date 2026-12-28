import { cookies } from 'next/headers'
import { verifyToken, SESSION_COOKIE } from '@/lib/session'
import { supabase, supabaseConfigured } from '@/lib/supabase'

// 📷 The picture at the end of the Norway ride. It lives in the private database, never in the code, and only her login gets it.
export const dynamic = 'force-dynamic'
export async function GET() {
  if ((await verifyToken((await cookies()).get(SESSION_COOKIE)?.value)) !== 'crew') return new Response(null, { status: 401 })
  const { data } = supabaseConfigured ? await supabase.from('records').select('meta').eq('category', 'farm_photo').order('id').limit(1) : { data: null }
  const jpg = data?.[0]?.meta?.jpg
  if (typeof jpg !== 'string') return new Response(null, { status: 404 })
  return new Response(Buffer.from(jpg, 'base64'), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } })
}
