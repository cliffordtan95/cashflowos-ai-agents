'use client'
// ✏️ Add, change, swap or remove one duty: fill it in (or let a screenshot do it), check what it
// means, save. The same on both rosters.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { stationOf } from '@/lib/stations'
import { LIMIT, shrink } from './RosterUpload'

type Kind = 'turnaround' | 'layover' | 'standby' | 'off'
type Mode = 'add' | 'change' | 'called' | 'swap'
export type Edit = { id?: number; was?: string; kind: Kind; code?: string; city?: string; flightOut?: string; leave?: string; land?: string; dep?: string; flightBack?: string; ret?: string; date?: string; at?: 'home' | 'airport'; start?: string; end?: string }
type Check = { ok: boolean; message: string; text?: string[]; doubts?: string[]; standby?: { date: string; label: string; on: boolean }[] }
type Read = { ok: boolean; message: string; duties?: Edit[]; notes?: string[] }
const KINDS: [Kind, string][] = [['turnaround', 'Turnaround'], ['layover', 'Layover'], ['standby', 'Standby'], ['off', 'Day off']]
const OFFLINE = 'No connection. Please try again.', DONE = 'ginger-duty-saved'

const post = (body: object): Promise<Check> => fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ ok: false, message: OFFLINE }))

// The box at the top of Trips: add a duty that is not on the roster. It also says "saved" for every
// duty on the page, as a duty that was replaced takes its own message with it.
export default function DutyEdit({ label }: { label: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false), [done, setDone] = useState('')
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const say = (e: Event) => { setDone(String((e as CustomEvent).detail)); clearTimeout(t); t = setTimeout(() => setDone(''), 7000) }
    window.addEventListener(DONE, say)
    return () => { clearTimeout(t); window.removeEventListener(DONE, say) }
  }, [])
  return (
    <div className="de" id="duty">
      <style>{CSS}</style>
      <div className="de-top"><div><b>Roster changed?</b><span>Called out or swapped a flight? Tap it on that duty below. For a new duty, add it here.</span></div>
        {!open && <button type="button" className="btn ghost" onClick={() => setOpen(true)}>{label}</button>}</div>
      {open && <Form mode="add" close={() => setOpen(false)} saved={m => { finish(m); setOpen(false); router.refresh() }} />}
      {done && <p className="de-toast" role="status">{done}</p>}
    </div>
  )
}
const finish = (m: string) => window.dispatchEvent(new CustomEvent(DONE, { detail: m }))

// The buttons under one duty, the same on both rosters: change it, or say what replaced it.
export function DutyActions({ edit, who, name, change = 'Change' }: { edit: Edit; who: string; name: string; change?: string }) {
  const router = useRouter(), [mode, setMode] = useState<Mode | null>(null), sb = edit.kind === 'standby'
  const saved = (m: string) => { finish(m); setMode(null); router.refresh() }
  if (mode) return <div className="de-in"><Form key={mode} mode={mode} edit={edit} who={who} name={name} close={() => setMode(null)} saved={saved} /></div>
  return (
    <div className="de-links">
      <button type="button" className="de-link" aria-label={`${change}: ${name}`} onClick={() => setMode('change')}>{change}</button>
      <button type="button" className="de-link" aria-label={`${sb ? 'Called out' : 'Swapped'}: ${name}`} onClick={() => setMode(sb ? 'called' : 'swap')}>{sb ? 'Called out' : 'Swapped'}</button>
    </div>
  )
}

function Form({ mode, edit, who, name, close, saved }: { mode: Mode; edit?: Edit; who?: string; name?: string; close: () => void; saved: (m: string) => void }) {
  // What replaces a duty starts empty. Only the day of the standby is filled in, never a time.
  const blank: Edit = { kind: 'turnaround', at: 'home', ...(mode === 'called' && edit?.date ? { leave: `${edit.date}T` } : {}) }
  const fresh = mode !== 'change', called = mode === 'called' ? edit?.date : undefined
  const [f, setF] = useState<Edit>(fresh ? blank : edit!)
  const [check, setCheck] = useState<Check | null>(null), [drop, setDrop] = useState<string[]>([])
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sure, setSure] = useState(false)
  const set = (k: keyof Edit, v: string) => { setF(x => ({ ...x, [k]: v })); setCheck(null); setErr('') }
  const code = (f.code ?? '').toUpperCase(), known = stationOf(code), city = known?.city ?? f.city, sb = f.kind === 'standby', off = f.kind === 'off', there = city || 'the layover'
  const body = { ...f, id: mode === 'called' ? undefined : edit?.id, was: mode === 'change' ? edit?.was : undefined, called, who }
  const run = async (op: string, b: object) => { setBusy(true); setErr(''); const r = await post({ op, ...b }); setBusy(false); if (!r.ok) setErr(r.message); return r }
  const remove = async () => { const r = await run('duty-remove', { id: edit?.id, was: edit?.was, who }); if (r.ok) saved(r.message) }
  const look = async (e: React.FormEvent) => { e.preventDefault(); if (off) return void remove(); const r = await run('duty-check', body); if (r.ok) { setCheck(r); setDrop((r.standby ?? []).filter(s => s.on).map(s => s.date)) } }
  const save = async () => { const r = await run('duty-save', { ...body, drop }); if (r.ok) saved(r.message) }
  const when = (k: 'leave' | 'land' | 'dep' | 'ret', name: string, zone: string, need = false) => <label>{name}<small>{zone} time{need ? '' : ', if you know it'}</small><input type="datetime-local" required={need} value={f[k] ?? ''} onChange={e => set(k, e.target.value)} /></label>
  const [ld, lt] = (f.leave ?? '').split('T')
  const kinds = KINDS.filter(([k]) => mode === 'swap' || (k !== 'off' && (mode === 'add' || k !== 'standby')))
  return (
    <form className="de-form" onSubmit={look}>
      {fresh && name && <div className="de-head"><b>{mode === 'called' ? 'Called out from standby' : 'Swapped'}</b><span>{name}{mode === 'called' ? '. Which flight replaces it?' : '. What did you get instead?'}</span></div>}
      {fresh && <Picture mode={mode} fill={d => { setF(x => ({ ...blank, ...d, leave: d.leave ?? (d.kind === 'standby' ? undefined : blank.leave), at: d.at ?? x.at })); setCheck(null); setErr('') }} />}
      {(mode !== 'change' || !sb) && <div className="de-pick" role="group" aria-label="Kind of duty">{kinds.map(([k, t]) => <button type="button" key={k} aria-pressed={f.kind === k} onClick={() => set('kind', k)}>{t}</button>)}</div>}
      {off ? <p className="de-note">This removes the flight from the roster.</p> : sb ? <>
        <div className="de-pick" role="group" aria-label="Where">{([['home', 'At home'], ['airport', 'At the airport']] as const).map(([k, t]) => <button type="button" key={k} aria-pressed={f.at === k} onClick={() => set('at', k)}>{t}</button>)}</div>
        <label>Date<input type="date" required value={f.date ?? ''} onChange={e => set('date', e.target.value)} /></label>
        <div className="de-two"><label>Starts<input type="time" required value={f.start ?? ''} onChange={e => set('start', e.target.value)} /></label><label>Ends<input type="time" required value={f.end ?? ''} onChange={e => set('end', e.target.value)} /></label></div>
      </> : <>
        <div className="de-two">
          <label>Airport code<input required maxLength={3} autoCapitalize="characters" autoComplete="off" placeholder="BLR" value={code} onChange={e => set('code', e.target.value.replace(/[^a-z]/gi, '').toUpperCase())} /></label>
          {code.length === 3 && !known ? <label>City<input required maxLength={40} value={f.city ?? ''} onChange={e => set('city', e.target.value)} /></label> : <p className="de-city">{known ? `${known.city}, ${known.country}` : 'The city shows here'}</p>}
        </div>
        <div className="de-two"><label>Flight out<input autoComplete="off" maxLength={8} placeholder="QR572" value={f.flightOut ?? ''} onChange={e => set('flightOut', e.target.value)} /></label><label>Flight home<input autoComplete="off" maxLength={8} placeholder="QR573" value={f.flightBack ?? ''} onChange={e => set('flightBack', e.target.value)} /></label></div>
        {mode === 'called'
          ? <div className="de-two"><label>Leaves Doha<small>Date</small><input type="date" required value={ld ?? ''} onChange={e => set('leave', `${e.target.value}T${lt ?? ''}`)} /></label><label>Take-off<small>Doha time</small><input type="time" required value={lt ?? ''} onChange={e => set('leave', `${ld ?? ''}T${e.target.value}`)} /></label></div>
          : when('leave', 'Leaves Doha', 'Doha', fresh || !!edit?.leave)}
        {f.kind === 'layover' && <>{when('land', `Lands in ${there}`, there)}{when('dep', `Leaves ${there}`, there)}</>}
        {when('ret', 'Lands back in Doha', 'Doha', f.kind === 'turnaround')}
      </>}
      {err && <p className="de-bad" role="alert">{err}</p>}
      {check && <div className="de-check" role="status">
        <b>{check.message}</b>
        {check.text?.map(t => <p key={t}>{t}</p>)}
        {check.doubts?.map(d => <p key={d} className="de-bad">⚠️ {d}</p>)}
        {check.standby?.map(s => <label key={s.date} className="de-tick"><input type="checkbox" checked={drop.includes(s.date)} onChange={e => setDrop(x => (e.target.checked ? [...x, s.date] : x.filter(y => y !== s.date)))} /><span>Remove this standby: {s.label}</span></label>)}
        <p>Is this the same as the official roster?</p>
      </div>}
      <div className="de-acts">
        {check ? <button type="button" className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : check.doubts?.length ? 'Save anyway' : 'Yes, save'}</button> : <button className="btn" disabled={busy}>{off ? (busy ? 'Removing…' : 'Yes, day off') : busy ? 'Checking…' : 'Check it'}</button>}
        <button type="button" className="btn ghost" disabled={busy} onClick={close}>Cancel</button>
        {mode === 'change' && !sure && <button type="button" className="de-link de-rm" disabled={busy} onClick={() => setSure(true)}>Remove this duty</button>}
      </div>
      {mode === 'change' && sure && <div className="de-check"><p>Remove this duty from the roster?</p><div className="de-acts"><button type="button" className="btn" disabled={busy} onClick={remove}>Yes, remove</button><button type="button" className="btn ghost" onClick={() => setSure(false)}>Keep it</button></div></div>}
    </form>
  )
}

// 📷 Fill the boxes in from a screenshot. Nothing is saved by this; each picture uses a little API credit.
function Picture({ mode, fill }: { mode: Mode; fill: (d: Edit) => void }) {
  const pick = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [got, setGot] = useState<Read | null>(null), [on, setOn] = useState(0)
  const fits = (l: Edit[]) => l.filter(d => mode !== 'called' || d.kind !== 'standby')
  const use = (l: Edit[], i: number) => { setOn(i); fill(l[i]) }
  async function send(file: File) {
    setBusy(true); setGot(null)
    try {
      const blob = await shrink(file)
      if (blob.size > LIMIT) return setGot({ ok: false, message: 'That file is too big. Use a screenshot.' })
      const fd = new FormData()
      fd.append('duty', '1'); fd.append('file', new File([blob], 'duty', { type: blob.type || file.type }))
      const r: Read = await fetch('/api/roster', { method: 'POST', body: fd }).then(x => x.json()).catch(() => ({ ok: false, message: OFFLINE })), l = fits(r.duties ?? [])
      if (r.ok && !l.length) return setGot({ ok: false, message: 'I found only a standby in that picture, no flight. Please fill it in yourself.' })
      setGot({ ...r, duties: l })
      if (r.ok) use(l, 0)
    } catch { setGot({ ok: false, message: 'That picture could not be opened. Try a screenshot.' }) } finally { setBusy(false); if (pick.current) pick.current.value = '' }
  }
  const nameOf = (d: Edit) => [d.kind === 'standby' ? 'Standby' : d.flightOut, d.city ?? d.code, (d.leave ?? d.date ?? '').slice(5, 10).split('-').reverse().join('/')].filter(Boolean).join(' ')
  return (
    <div className="de-pic">
      <button type="button" className="btn ghost" disabled={busy} onClick={() => pick.current?.click()}>{busy ? 'Reading…' : 'Use a screenshot'}</button>
      <span>{busy ? 'This can take up to half a minute.' : 'Fills in the boxes for you, about 3 US cents of credit. Or type it in below.'}</span>
      <input ref={pick} type="file" accept="image/jpeg,image/png,image/heic,image/heif,application/pdf" hidden aria-label="Screenshot of the duty" onChange={e => { const x = e.target.files?.[0]; if (x) send(x) }} />
      {got && <div className="de-got" role="status">
        <p className={got.ok ? undefined : 'de-bad'}>{got.message}</p>
        {got.notes?.map(n => <p key={n}>{n}</p>)}
        {(got.duties?.length ?? 0) > 1 && <><p>I found {got.duties!.length} duties. Which one is it?</p><div className="de-which">{got.duties!.map((d, i) => <button type="button" key={i} aria-pressed={on === i} onClick={() => use(got.duties!, i)}>{nameOf(d)}</button>)}</div></>}
      </div>}
    </div>
  )
}

const CSS = `
.de{background:var(--card);border:1px solid var(--line);border-radius:var(--r-20);padding:14px 16px;margin:18px 0;color:var(--ink)}
.de-in{border-top:1px solid var(--line);margin-top:10px}
.de-links{display:flex;gap:24px;margin-top:4px}
.de-head{display:flex;flex-direction:column;gap:2px}
.de-head b{font-size:16px}
.de-head span,.de-note{margin:0;font-size:15px;line-height:1.45;color:var(--ink-soft)}
.de-pic{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
.de-pic>.btn{min-height:44px;flex:none}
.de-pic>span{flex:1 1 150px;font-size:13px;line-height:1.4;color:var(--ink-soft)}
.de-got{flex-basis:100%;font-size:15px;line-height:1.45}
.de-got p{margin:0 0 6px}
.de-pick,.de-which{flex-wrap:wrap}
.de-which{display:flex;gap:8px}
.de-which button{min-height:44px;padding:8px 12px;font:inherit;font-size:15px;color:var(--ink);background:var(--paper);border:1px solid var(--line-2);border-radius:12px}
.de-which button[aria-pressed=true]{background:var(--btn);border-color:var(--btn);color:var(--btn-ink)}
.de .de-toast{position:fixed;z-index:60;left:16px;right:16px;bottom:calc(96px + env(safe-area-inset-bottom));max-width:420px;margin:0 auto;padding:14px 16px;border-radius:14px;background:var(--ink);color:var(--card);font-size:15px;line-height:1.4;text-align:center}
.de-top{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.de-top>div{flex:1 1 200px;display:flex;flex-direction:column;gap:2px}
.de-top span{font-size:13px;color:var(--ink-soft)}
.de-link{background:none!important;border:0;padding:0;min-height:44px;font:inherit;font-size:15px;font-weight:600;color:var(--clay-deep);cursor:pointer}
.de-rm{color:var(--rust);margin-left:auto}
.de-form{display:grid;gap:12px;margin-top:12px}
.de-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;min-width:0}
.de-form label small{font-weight:400;color:var(--ink-soft)}
.de-form input:not([type=checkbox]){font:inherit;font-size:16px;font-weight:400;width:100%;min-width:0;min-height:44px;box-sizing:border-box;padding:8px 10px;border:1px solid var(--line-2);border-radius:12px;background:var(--paper);color:var(--ink);-webkit-appearance:none;appearance:none}
.de-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:end}
.de-city{margin:0;min-height:44px;display:flex;align-items:center;font-size:15px;color:var(--ink-soft)}
.de-pick{display:flex;gap:8px}
.de-pick button{flex:1 1 40%;min-height:44px;padding:8px;font:inherit;font-size:15px;color:var(--ink);background:var(--paper);border:1px solid var(--line-2);border-radius:12px;cursor:pointer}
.de-pick button[aria-pressed=true]{background:var(--btn);border-color:var(--btn);color:var(--btn-ink);font-weight:600}
.de-check{background:var(--paper);border:1px solid var(--line-2);border-radius:12px;padding:12px 14px;font-size:15px;line-height:1.5}
.de-check p{margin:6px 0 0}
.de-form .de-tick{flex-direction:row;align-items:center;gap:10px;font-weight:400;font-size:15px;min-height:44px}
.de-tick input{width:22px;height:22px;flex:none}
.de-acts{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:4px}
.de-acts .btn{min-height:44px}
.de-form .de-bad{color:var(--rust);font-size:15px;margin:6px 0 0}
`
