// ⚙️ Settings: Face ID and the lock, then phone notifications: allow them on this phone, and choose App / Telegram / Both.
import { getRole } from '@/lib/role'
import { VAPID_PUBLIC_KEY } from '@/lib/notify'
import NotifyBoard from './NotifyBoard'
import FaceIdCard from './FaceIdCard'

export const dynamic = 'force-dynamic'

export default async function Notifications() {
  return (
    <>
      <h1 className="ph" style={{ marginBottom: 14 }}>Settings</h1>
      <FaceIdCard />
      <NotifyBoard publicKey={VAPID_PUBLIC_KEY} crew={(await getRole()) === 'crew'} />
    </>
  )
}
