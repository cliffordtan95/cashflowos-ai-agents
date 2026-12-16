import './globals.css'
import type { Metadata, Viewport } from 'next'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import { getPendingCount } from '@/lib/records'
import { getRole } from '@/lib/role'
import { openTaskCount } from '@/lib/tasks'

export const metadata: Metadata = {
  title: 'Ginger',
  description: 'Your Money Robot — one AI HQ for the whole business.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Ginger', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export const viewport: Viewport = {
  themeColor: '#FAF7F2',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // A crew login (e.g. a spouse) sees the Trips page only: no money, no counts.
  const crew = (await getRole()) === 'crew'
  const [pending, openTasks] = await Promise.all([crew ? 0 : getPendingCount(), openTaskCount(crew ? 'crew' : 'owner')])
  return (
    <html lang="en">
      <body>
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand"><span className="logo" aria-hidden="true">🤖</span> Ginger</div>
            <Nav pendingCount={pending} crew={crew} openTasks={openTasks} />
            {!crew && <p className="hint">One <code>records</code> table behind every tab. Your robots live in <code>agents/</code>.</p>}
          </aside>
          <main className="main">{!crew && <ConnStatus />}{children}</main>
        </div>
        {/* Phone bottom bar — hidden on desktop. */}
        <BottomNav crew={crew} openTasks={openTasks} />
      </body>
    </html>
  )
}
