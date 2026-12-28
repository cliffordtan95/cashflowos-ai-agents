'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import MoreSheet, { type MoreTab } from './MoreSheet'
import Icon from './Icons'
import { SECTIONS, CREW_SECTIONS, DEFAULT_BAR, BAR_SIZE, CREW_BAR_SIZE } from '@/lib/shortcuts'

// 👉 The phone bottom bar (shown ≤768px): Home, the shortcuts each login
//    picks (three for the owner, four for crew), and a "More" button that opens the slide-up sheet with everything else.
//    The sections live in lib/shortcuts.ts. Icons are line icons from Icons.tsx.

// Tasks icon with a status dot: yellow = something open, green = all done.
function TasksIcon({ open }: { open: number }) {
  return (
    <span className="i-wrap">
      <Icon name="tasks" />
      <span className={`i-dot ${open > 0 ? 'warn' : 'ok'}`} aria-label={open > 0 ? `${open} open tasks` : 'All tasks done'} />
    </span>
  )
}

// Approvals icon: a yellow dot when a robot is waiting for a YES.
function ApprovalsIcon({ pending }: { pending: number }) {
  return (
    <span className="i-wrap">
      <Icon name="approvals" />
      {pending > 0 && <span className="i-dot warn" aria-label={`${pending} waiting for your yes`} />}
    </span>
  )
}

// Farm icon: a dot when something can be harvested.
function FarmIcon({ ready }: { ready: number }) {
  return <span className="i-wrap"><Icon name="farm" />{ready > 0 && <span className="i-dot warn" aria-label="Something is ready on the farm" />}</span>
}

function Tab({ href, label, ico, active, onClick }: { href: string; label: string; ico: React.ReactNode; active: boolean; onClick?: () => void }) {
  return (
    <Link href={href} className={active ? 'active' : ''} onClick={onClick}>
      <span className="ico">{ico}</span>
      {label}
    </Link>
  )
}

export default function BottomNav({ crew, farm = 0, openTasks = 0, pending = 0, bar: savedBar = DEFAULT_BAR }: { crew?: boolean; farm?: number; openTasks?: number; pending?: number; bar?: string[] }) {
  const path = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const [bar, setBar] = useState(savedBar)
  // iPhone home-screen apps can open a new page a little scrolled, which slides the
  // bar's labels off the bottom: put every new page back at the very top.
  useEffect(() => { const t = requestAnimationFrame(() => window.scrollTo(0, 0)); return () => cancelAnimationFrame(t) }, [path])
  const tabs: MoreTab[] = (crew ? CREW_SECTIONS : SECTIONS).map(t => ({
    ...t,
    ico: t.href === '/tasks' ? <TasksIcon open={openTasks} /> : t.href === '/approvals' ? <ApprovalsIcon pending={pending} /> : t.href === '/farm' ? <FarmIcon ready={farm} /> : <Icon name={t.ico} />,
  }))
  const on = (href: string) => path === href || path.startsWith(href + '/')
  const picked = bar.map(h => tabs.find(t => t.href === h)).filter((t): t is MoreTab => !!t)
  const more = tabs.filter(t => !bar.includes(t.href))
  const moreActive = more.some(t => on(t.href))
  // The dot on More speaks for whatever is tucked away inside it.
  const alert = (openTasks > 0 && !bar.includes('/tasks')) || (farm > 0 && path !== '/farm' && !bar.includes('/farm'))
  return (
    <>
      <nav className="bottomnav">
        <Tab href="/" label="Home" ico={<Icon name="home" />} active={path === '/'} onClick={() => setMoreOpen(false)} />
        {picked.map(t => (
          <Tab key={t.href} href={t.href} label={t.short ?? t.label} ico={t.ico} active={on(t.href)} onClick={() => setMoreOpen(false)} />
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
              {alert && <span className="i-dot warn" aria-label="Something is waiting in More" />}
            </span>
          </span>
          More
        </button>
      </nav>
      {moreOpen && <MoreSheet tabs={more} all={tabs} bar={bar} size={crew ? CREW_BAR_SIZE : BAR_SIZE} onSaved={setBar} onClose={() => setMoreOpen(false)} />}
    </>
  )
}
