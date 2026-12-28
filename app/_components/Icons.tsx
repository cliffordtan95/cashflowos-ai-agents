// Thin line icons for the phone bar and the More sheet (one consistent style,
// colour follows the text colour). Add a new one by adding a key to PATHS.
const PATHS: Record<string, React.ReactNode> = {
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>,
  farm: <><path d="M12 21v-9" /><path d="M12 12c0-4 3-6.5 8-6.5 0 4.5-3 6.5-8 6.5zM12 15c0-3-2.5-5-7-5 0 3.5 2.5 5 7 5z" /><path d="M5 21h14" /></>,
  bell: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2zM10 21h4" />,
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" /></>,
  cashIn: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v9M8 12.5l4 4 4-4" /></>,
  cashOut: <><circle cx="12" cy="12" r="9" /><path d="M12 16.5v-9M8 11.5l4-4 4 4" /></>,
  approvals: <><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" /><path d="m9 12 2 2 4-4" /></>,
  more: <><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></>,
  us: <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />,
  dashboard: <path d="M3 20h18M6 16v-5M11 16V6M16 16v-8M20.5 16v-3" />,
  leads: <><circle cx="9" cy="8" r="4" /><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M19 8v6M16 11h6" /></>,
  customers: <><circle cx="9" cy="8" r="4" /><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M16 4.5a4 4 0 0 1 0 7M18.5 14.3c2 .8 3.5 2.9 3.5 5.7" /></>,
  content: <><path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z" /><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a7.5 7.5 0 0 1 0 11" /></>,
  tasks: <><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="m8 12 3 3 5-6" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="3.5" /><path d="M3.5 10h17M8 2.8V7M16 2.8V7" /></>,
  trips: <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />,
  rest: <path d="M3 6v13M3 16h18v3M21 16v-3a4 4 0 0 0-4-4h-6v7M7 12.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z" />,
  trainer: <path d="M7 7v10M4 9.5v5M17 7v10M20 9.5v5M7 12h10M2 12h2M20 12h2" />,
  employees: <><rect x="4" y="8" width="16" height="12" rx="3.5" /><path d="M12 4v4M9.5 13v1.5M14.5 13v1.5M2 13.5v2M22 13.5v2" /><circle cx="12" cy="3.5" r=".9" fill="currentColor" /></>,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /></>,
  vault: <><rect x="3" y="4" width="18" height="4.5" rx="1.2" /><path d="M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12.5h4" /></>,
}

export type IconName = keyof typeof PATHS

export default function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="i">
      {PATHS[name]}
    </svg>
  )
}
