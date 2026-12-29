'use client'
// ☑️ Ticks on the task list work with no internet: each one is kept on this phone (per login) and sent
// as soon as Ginger is open with internet again. A tap always lands here first, online or not.
import { useSyncExternalStore } from 'react'

type Tick = { done: boolean; at: number }
type Ticks = Record<string, Tick>
// wait = not sent yet · sent = saved, but the page may still show the old state · stuck = the last try failed
type State = { wait: Ticks; sent: Ticks; stuck: boolean }
const NONE: State = { wait: {}, sent: {}, stuck: false }
let state = NONE, login = '', busy = false, again: ReturnType<typeof setTimeout> | undefined
const ears = new Set<() => void>()
const key = () => `ginger-ticks-${login}`

function set(next: Partial<State>) {
  state = { ...state, ...next }
  if (next.wait) try { localStorage.setItem(key(), JSON.stringify(next.wait)) } catch { /* private mode: kept while the app is open */ }
  ears.forEach(f => f())
}
export function startTicks(crew: boolean) {
  const who = crew ? 'crew' : 'owner'
  if (login === who) return
  login = who; state = NONE
  try {
    const kept = JSON.parse(localStorage.getItem(key()) || '{}') as Ticks
    set({ wait: Object.fromEntries(Object.entries(kept).filter(([id, t]) => Number(id) > 0 && typeof t?.done === 'boolean')) })
  } catch { /* nothing kept */ }
}
const without = (t: Ticks, id: string) => { const { [id]: _, ...rest } = t; return rest }

export function tick(id: number, done: boolean) {
  set({ wait: { ...state.wait, [id]: { done, at: Date.now() } }, sent: without(state.sent, String(id)) })
  void sendTicks()
}

// Sends what is waiting, one by one. Anything that did not clearly arrive stays for the next try.
export async function sendTicks() {
  if (busy || !login) return
  busy = true
  let saved = 0, late = false, stuck = false
  try {
    for (let id = Object.keys(state.wait)[0]; id; id = Object.keys(state.wait)[0]) {
      const t = state.wait[id]
      const r = await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'done', id: Number(id), done: t.done }), signal: AbortSignal.timeout(12_000) })
        .then(x => x.json() as Promise<{ ok: boolean; message?: string }>).catch(() => null)
      if (!r?.ok && r?.message !== 'Task not found.') { stuck = true; break } // deleted meanwhile: nothing left to tick
      saved++; late ||= Date.now() - t.at > 15_000
      if (state.wait[id]?.at !== t.at) continue // tapped again while sending: that one goes next
      set({ wait: without(state.wait, id), sent: { ...state.sent, [id]: t } })
      setTimeout(() => { if (state.sent[id] === t) set({ sent: without(state.sent, id) }) }, 15_000)
    }
  } finally { busy = false }
  if (stuck !== state.stuck) set({ stuck })
  // The phone often says "online" a moment before the internet really works.
  if (stuck && navigator.onLine) { clearTimeout(again); again = setTimeout(() => { if (document.visibilityState === 'visible') void sendTicks() }, 4000) }
  if (saved) dispatchEvent(new CustomEvent('ginger-ticks', { detail: late }))
}
const listen = (f: () => void) => { ears.add(f); return () => { ears.delete(f) } }
export const useTicks = () => useSyncExternalStore(listen, () => state, () => NONE)
