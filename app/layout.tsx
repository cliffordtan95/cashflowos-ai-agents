import './globals.css'
import type { Metadata, Viewport } from 'next'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import Offline from './_components/Offline'
import Lock from './_components/Lock'
import { getPendingCount } from '@/lib/records'
import { getRole, isCrewLogin } from '@/lib/role'
import { openTasks as countTasks } from '@/lib/tasks'
import { getBar } from '@/lib/settings'
import { seasonOf } from '@/lib/season'
import { farmReady } from '@/lib/farm-store'
import SeasonDeco from './_components/SeasonDeco'

export const metadata: Metadata = {
  title: 'Ginger',
  description: 'Ginger: rosters, sleep, training and time together for cabin crew.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Ginger', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export async function generateViewport(): Promise<Viewport> {
  const crew = await isCrewLogin()
  return { themeColor: { xmas: '#F3F8F3', cny: '#FFF5EC', none: crew ? '#EFF7FD' : '#FBEFE3' }[seasonOf(crew, Date.now()) ?? 'none'], width: 'device-width', initialScale: 1 }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // A crew login (e.g. a spouse) sees the Trips page only: no money, no counts.
  const crew = (await getRole()) === 'crew'
  const [blue, pending, openTasks, bar, farm] = await Promise.all([isCrewLogin(), crew ? 0 : getPendingCount(), countTasks(crew ? 'crew' : 'owner'), getBar(crew), crew ? farmReady() : 0])
  const season = seasonOf(blue, Date.now())
  return (
    <html lang="en" data-theme={blue ? 'blue' : undefined} data-season={season ?? undefined} suppressHydrationWarning>
      <body>
        <Lock />
        <Offline crew={crew} />
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand"><span className="logo" aria-hidden="true">🐺</span> Ginger</div>
            <Nav pendingCount={pending} crew={crew} openTasks={openTasks} />
          </aside>
          <main className="main">{season === 'xmas' && <SeasonDeco season={season} />}{!crew && <ConnStatus />}{children}</main>
        </div>
        {/* Phone bottom bar — hidden on desktop. */}
        <BottomNav crew={crew} farm={farm} openTasks={openTasks} pending={pending} bar={bar} />
      </body>
    </html>
  )
}
