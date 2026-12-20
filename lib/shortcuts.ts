// 👉 Every section the owner can reach on a phone, besides Home. Three of them
//    sit on the bottom bar (the owner picks which); the rest go in "More".
//    Adding a tab? Add one line here and the same tab in Nav.tsx.
//    Safe for the browser: no database code in this file.
export const SECTIONS = [
  { href: '/brief', label: "Today's brief", short: 'Brief', ico: 'sun' },
  { href: '/us', label: 'Us', ico: 'us' },
  { href: '/calendar', label: 'Calendar', ico: 'calendar' },
  { href: '/tasks', label: 'Tasks', ico: 'tasks' },
  { href: '/trips', label: 'Trips', ico: 'trips' },
  { href: '/trainer', label: 'Trainer', ico: 'trainer' },
  { href: '/cash-in', label: 'Cash In', ico: 'cashIn' },
  { href: '/cash-out', label: 'Cash Out', ico: 'cashOut' },
  { href: '/approvals', label: 'Approvals', ico: 'approvals' },
  { href: '/dashboard', label: 'Dashboard', ico: 'dashboard' },
  { href: '/leads', label: 'Leads', ico: 'leads' },
  { href: '/customers', label: 'Customers', ico: 'customers' },
  { href: '/content', label: 'Content', ico: 'content' },
  { href: '/employees', label: 'AI Employees', short: 'Robots', ico: 'employees' },
  { href: '/vault', label: 'Vault', ico: 'vault' },
] as { href: string; label: string; short?: string; ico: string }[]

export const BAR_SIZE = 3
export const DEFAULT_BAR = ['/cash-in', '/cash-out', '/trainer']

// A saved or sent choice is only used if it is exactly three different, known sections.
export function readBar(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length !== BAR_SIZE || new Set(v).size !== BAR_SIZE) return null
  return v.every(h => SECTIONS.some(s => s.href === h)) ? (v as string[]) : null
}
