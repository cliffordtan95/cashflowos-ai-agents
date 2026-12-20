'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import MoreSheet, { type MoreTab } from './MoreSheet'
import Icon from './Icons'

// 👉 The phone bottom bar (shown ≤768px). Four thumb-size primary tabs + a
//    "More" button that opens the slide-up sheet with everything else, so all
//    sections stay reachable on a phone. Keep this in sync with Nav.tsx.
//    Icons are thin line icons from Icons.tsx.
const PRIMARY = [
  { href: '/', label: 'Home', ico: 'home' },
  { href: '/cash-in', label: 'Cash In', ico: 'cashIn' },
  { href: '/cash-out', label: 'Cash Out', ico: 'cashOut' },
  { href: '/approvals', label: 'Approvals', ico: 'approvals' },
]

// Everything not on the bottom bar lives in the More sheet.
const MORE = [
  { href: '/brief', label: "Today's brief", ico: 'sun' },
  { href: '/us', label: 'Us', ico: 'us' },
  { href: '/tasks', label: 'Tasks', ico: 'tasks' },
  { href: '/trips', label: 'Trips', ico: 'trips' },
  { href: '/trainer', label: 'Trainer', ico: 'trainer' },
  { href: '/dashboard', label: 'Dashboard', ico: 'dashboard' },
  { href: '/leads', label: 'Leads', ico: 'leads' },
  { href: '/customers', label: 'Customers', ico: 'customers' },
  { href: '/content', label: 'Content', ico: 'content' },
  { href: '/employees', label: 'AI Employees', ico: 'employees' },
  { href: '/vault', label: 'Vault', ico: 'vault' },
]

// Tasks icon with a status dot: yellow = something open, green = all done.
function TasksIcon({ open }: { open: number }) {
  return (
    <span className="i-wrap">
      <Icon name="tasks" />
      <span className={`i-dot ${open > 0 ? 'warn' : 'ok'}`} aria-label={open > 0 ? `${open} open tasks` : 'All tasks done'} />
    </span>
  )
}

function Tab({ href, label, ico, active, onClick }: { href: string; label: string; ico: React.ReactNode; active: boolean; onClick?: () => void }) {
  return (
    <Link href={href} className={active ? 'active' : ''} onClick={onClick}>
      <span className="ico">{ico}</span>
      {label}
    </Link>
  )
}

export default function BottomNav({ crew, openTasks = 0 }: { crew?: boolean; openTasks?: number }) {
  const path = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  // A crew login (e.g. a spouse) gets just her five sections.
  if (crew) {
    return (
      <nav className="bottomnav">
        <Tab href="/" label="Home" ico={<Icon name="home" />} active={path === '/'} />
        <Tab href="/us" label="Us" ico={<Icon name="us" />} active={path.startsWith('/us')} />
        <Tab href="/trips" label="Trips" ico={<Icon name="trips" />} active={path.startsWith('/trips')} />
        <Tab href="/tasks" label="Tasks" ico={<TasksIcon open={openTasks} />} active={path === '/tasks'} />
        <Tab href="/trainer" label="Trainer" ico={<Icon name="trainer" />} active={path === '/trainer'} />
      </nav>
    )
  }
  const more: MoreTab[] = MORE.map(t => ({ ...t, ico: t.href === '/tasks' ? <TasksIcon open={openTasks} /> : <Icon name={t.ico} /> }))
  const moreActive = MORE.some(t => path === t.href || path.startsWith(t.href + '/'))
  return (
    <>
      <nav className="bottomnav">
        {PRIMARY.map(t => (
          <Tab key={t.href} href={t.href} label={t.label} ico={<Icon name={t.ico} />} active={path === t.href} onClick={() => setMoreOpen(false)} />
        ))}
        <button
          type="button"
          className={`bn-more${moreActive || moreOpen ? ' active' : ''}`}
          onClick={() => setMoreOpen(v => !v)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
        >
          <span className="ico">
            <span className="i-wrap">
              <Icon name="more" />
              {openTasks > 0 && <span className="i-dot warn" aria-label={`${openTasks} open tasks`} />}
            </span>
          </span>
          More
        </button>
      </nav>
      <MoreSheet tabs={more} open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  )
}
