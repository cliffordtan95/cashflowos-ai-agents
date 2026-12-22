import './globals.css'
import type { Metadata, Viewport } from 'next'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import Offline from './_components/Offline'
import Lock from './_components/Lock'
import { getPendingCount } from '@/lib/records'
import { getRole } from '@/lib/role'
import { openTaskCount } from '@/lib/tasks'
import { getBar } from '@/lib/settings'

export const metadata: Metadata = {
  title: 'Ginger',
  description: 'Ginger: rosters, sleep, training and time together for cabin crew.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Ginger', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export const viewport: Viewport = {
  themeColor: '#FBEFE3',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // A crew login (e.g. a spouse) sees the Trips page only: no money, no counts.
  const crew = (await getRole()) === 'crew'
  const [pending, openTasks, bar] = await Promise.all([crew ? 0 : getPendingCount(), openTaskCount(crew ? 'crew' : 'owner'), crew ? undefined : getBar()])
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Lock />
        <Offline />
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand"><span className="logo" aria-hidden="true">🐺</span> Ginger</div>
            <Nav pendingCount={pending} crew={crew} openTasks={openTasks} />
          </aside>
          <main className="main">{!crew && <ConnStatus />}{children}</main>
        </div>
        {/* Phone bottom bar — hidden on desktop. */}
        <BottomNav crew={crew} openTasks={openTasks} pending={pending} bar={bar} />
      </body>
    </html>
  )
}
