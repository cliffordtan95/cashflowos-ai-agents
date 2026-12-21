// 🔔 Notifications: allow them on this phone, and choose App / Telegram / Both.
import { getRole } from '@/lib/role'
import { VAPID_PUBLIC_KEY } from '@/lib/notify'
import NotifyBoard from './NotifyBoard'

export const dynamic = 'force-dynamic'

export default async function Notifications() {
  return <NotifyBoard publicKey={VAPID_PUBLIC_KEY} crew={(await getRole()) === 'crew'} />
}
