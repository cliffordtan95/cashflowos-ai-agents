'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import TaskTick from './TaskTick'

// 👉 The desktop sidebar tabs, grouped under micro-cap section labels.
//    Adding a tab? Add ONE line to the right group here, add the SAME tab to
//    SECTIONS in lib/shortcuts.ts (so it shows on phones too),
//    and create app/<name>/page.tsx.
//    See docs/add-a-tab-prompt.md for the copy-paste prompt that does all three.
// The old business pages (Leads, Customers, Content, Approvals, AI Employees) still
// exist at their addresses, but are no longer in the menus.
export const NAV_GROUPS: { label: string; tabs: { href: string; label: string }[] }[] = [
  { label: 'Today', tabs: [
    { href: '/', label: 'Home' },
    { href: '/brief', label: "Today's brief" },
    { href: '/calendar', label: 'Calendar' },
    { href: '/tasks', label: 'Tasks' },
  ] },
  { label: 'Flying', tabs: [
    { href: '/trips', label: 'Trips' },
    { href: '/rest', label: 'Crew rest' },
    { href: '/trainer', label: 'Trainer' },
  ] },
  { label: 'Us', tabs: [
    { href: '/us', label: 'Us ❤️' },
  ] },
  { label: 'Money', tabs: [
    { href: '/dashboard', label: 'Overview' },
    { href: '/cash-in', label: 'Cash In' },
    { href: '/cash-out', label: 'Cash Out' },
    { href: '/vault', label: 'Vault' },
  ] },
  { label: 'Settings', tabs: [
    { href: '/notifications', label: 'Face ID & alerts' },
  ] },
]

// Flat list kept for anything that wants every tab in one array.
export const TABS = NAV_GROUPS.flatMap(g => g.tabs)

// `pendingCount` is an optional seam: pass it (from a server component that
// already knows the number) to show the clay 🙋 badge on Approvals. We never
// fetch here — a client nav must stay free of its own server round-trips.
// A crew login (e.g. a spouse) only ever sees this.
const CREW_GROUPS = [{ label: 'Our rosters', tabs: [{ href: '/', label: 'Home' }, { href: '/brief', label: "Today's brief" }, { href: '/calendar', label: 'Calendar' }, { href: '/us', label: 'Us ❤️' }, { href: '/trips', label: 'Trips' }, { href: '/tasks', label: 'Tasks' }, { href: '/rest', label: 'Crew rest' }, { href: '/trainer', label: 'Trainer' }, { href: '/farm', label: 'Farm' }, { href: '/notifications', label: 'Face ID & alerts' }] }]

export default function Nav({ pendingCount, crew, openTasks = 0 }: { pendingCount?: number; crew?: boolean; openTasks?: number }) {
  const path = usePathname()
  return (
    <nav className="nav">
      {(crew ? CREW_GROUPS : NAV_GROUPS).map(group => (
        <div className="nav-group" key={group.label}>
          <p className="nav-label">{group.label}</p>
          {group.tabs.map(t => (
            <Link key={t.href} href={t.href} className={path === t.href ? 'active' : ''}>
              <span>{t.label}{t.href === '/tasks' && <TaskTick open={openTasks} />}</span>
              {t.href === '/approvals' && pendingCount ? (
                <span className="nav-badge" aria-label={`${pendingCount} pending`}>{pendingCount}</span>
              ) : null}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )
}
