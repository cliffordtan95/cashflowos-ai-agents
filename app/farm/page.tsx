import { redirect } from 'next/navigation'
import { isCrewLogin } from '@/lib/role'
import { herSeason } from '@/lib/season'
import { getFarm } from '@/lib/farm-store'
import FarmBoard from './FarmBoard'
import './farm.css'

// 🌱 Her little farm: a small game with Ginger the husky (and Santa, at Christmas). Her login only.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Farm' }

export default async function FarmPage() {
  if (!(await isCrewLogin())) redirect('/')
  const now = Date.now()
  return <FarmBoard first={await getFarm()} now0={now} season={herSeason(now)} />
}
