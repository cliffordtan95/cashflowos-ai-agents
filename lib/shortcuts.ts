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
  { href: '/rest', label: 'Crew rest', ico: 'rest' },
  { href: '/trainer', label: 'Trainer', ico: 'trainer' },
  { href: '/cash-in', label: 'Cash In', ico: 'cashIn' },
  { href: '/cash-out', label: 'Cash Out', ico: 'cashOut' },
  { href: '/dashboard', label: 'Money overview', short: 'Money', ico: 'dashboard' },
  { href: '/vault', label: 'Vault', ico: 'vault' },
] as { href: string; label: string; short?: string; ico: string }[]

// The crew login's sections: no money pages. She keeps four on the bar, as before.
export const CREW_SECTIONS = [
  ...SECTIONS.filter(s => ['/brief', '/us', '/calendar', '/tasks', '/trips', '/rest', '/trainer'].includes(s.href)),
  { href: '/farm', label: 'Farm', ico: 'farm' },
  { href: '/notifications', label: 'Settings', ico: 'settings' },
] as typeof SECTIONS

export const BAR_SIZE = 3
export const CREW_BAR_SIZE = 4
export const CREW_BAR = ['/us', '/trips', '/tasks', '/trainer']
export const DEFAULT_BAR = ['/cash-in', '/cash-out', '/trainer']

// A saved or sent choice is only used if it is exactly the right number of different, known sections.
export function readBar(v: unknown, crew = false): string[] | null {
  const size = crew ? CREW_BAR_SIZE : BAR_SIZE
  if (!Array.isArray(v) || v.length !== size || new Set(v).size !== size) return null
  return v.every(h => (crew ? CREW_SECTIONS : SECTIONS).some(s => s.href === h)) ? (v as string[]) : null
}
