'use client'
// ✏️ Add, change or remove one duty by hand: fill in, check what it means, save.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { stationOf } from '@/lib/stations'

type Kind = 'turnaround' | 'layover' | 'standby'
export type Edit = { id?: number; was?: string; kind: Kind; code?: string; city?: string; flightOut?: string; leave?: string; land?: string; dep?: string; flightBack?: string; ret?: string; date?: string; at?: 'home' | 'airport'; start?: string; end?: string }
type Check = { ok: boolean; message: string; text?: string[]; doubts?: string[]; standby?: { date: string; label: string; on: boolean }[] }
const KINDS: [Kind, string][] = [['turnaround', 'Turnaround'], ['layover', 'Layover'], ['standby', 'Standby']]

const post = (body: object): Promise<Check> => fetch('/api/us', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ ok: false, message: 'No connection. Please try again.' }))

// A button that opens the form. Without `edit` it adds a new duty.
export default function DutyEdit({ edit, label, plain }: { edit?: Edit; label: string; plain?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false), [done, setDone] = useState('')
  return (
    <div className={plain ? 'de de-plain' : 'de'} id={edit ? undefined : 'duty'}>
      <style>{CSS}</style>
      {!plain && <div className="de-top"><div><b>✏️ Roster changed?</b><span>Called out from standby, a swap or a new time? Add the duty here. To change or remove one, tap “Change” on it in your trips below.</span></div>
        {!open && <button type="button" className="btn ghost" onClick={() => { setDone(''); setOpen(true) }}>{label}</button>}</div>}
      {plain && !open && <button type="button" className="de-link" onClick={() => { setDone(''); setOpen(true) }}>{label}</button>}
      {done && !open && <p className="de-ok" role="status">✅ {done}</p>}
      {open && <Form edit={edit} close={() => setOpen(false)} saved={m => { setDone(m); setOpen(false); router.refresh() }} />}
    </div>
  )
}

function Form({ edit, close, saved }: { edit?: Edit; close: () => void; saved: (m: string) => void }) {
  const [f, setF] = useState<Edit>(edit ?? { kind: 'turnaround', at: 'home' })
  const [check, setCheck] = useState<Check | null>(null), [drop, setDrop] = useState<string[]>([])
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sure, setSure] = useState(false)
  const set = (k: keyof Edit, v: string) => { setF(x => ({ ...x, [k]: v })); setCheck(null); setErr('') }
  const code = (f.code ?? '').toUpperCase(), known = stationOf(code), city = known?.city ?? f.city, sb = f.kind === 'standby', there = city || 'the layover'
  const run = async (op: string, body: object) => { setBusy(true); setErr(''); const r = await post({ op, ...body }); setBusy(false); if (!r.ok) setErr(r.message); return r }
  const look = async (e: React.FormEvent) => { e.preventDefault(); const r = await run('duty-check', f); if (r.ok) { setCheck(r); setDrop((r.standby ?? []).filter(s => s.on).map(s => s.date)) } }
  const save = async () => { const r = await run('duty-save', { ...f, drop }); if (r.ok) saved(r.message) }
  const remove = async () => { const r = await run('duty-remove', { id: edit?.id, was: edit?.was }); if (r.ok) saved(r.message) }
  const when = (k: 'leave' | 'land' | 'dep' | 'ret', name: string, zone: string, need = false) => <label>{name}<small>{zone} time{need ? '' : ', if you know it'}</small><input type="datetime-local" required={need} value={f[k] ?? ''} onChange={e => set(k, e.target.value)} /></label>
  return (
    <form className="de-form" onSubmit={look}>
      {!(edit && sb) && <div className="de-pick" role="group" aria-label="Kind of duty">{KINDS.filter(([k]) => !edit || k !== 'standby').map(([k, t]) => <button type="button" key={k} aria-pressed={f.kind === k} onClick={() => set('kind', k)}>{t}</button>)}</div>}
      {sb ? <>
        <div className="de-pick" role="group" aria-label="Where">{([['home', 'At home'], ['airport', 'At the airport']] as const).map(([k, t]) => <button type="button" key={k} aria-pressed={f.at === k} onClick={() => set('at', k)}>{t}</button>)}</div>
        <label>Date<input type="date" required value={f.date ?? ''} onChange={e => set('date', e.target.value)} /></label>
        <div className="de-two"><label>Starts<input type="time" required value={f.start ?? ''} onChange={e => set('start', e.target.value)} /></label><label>Ends<input type="time" required value={f.end ?? ''} onChange={e => set('end', e.target.value)} /></label></div>
      </> : <>
        <div className="de-two">
          <label>Airport code<input required maxLength={3} autoCapitalize="characters" autoComplete="off" placeholder="BLR" value={code} onChange={e => set('code', e.target.value.replace(/[^a-z]/gi, '').toUpperCase())} /></label>
          {code.length === 3 && !known ? <label>City<input required maxLength={40} value={f.city ?? ''} onChange={e => set('city', e.target.value)} /></label> : <p className="de-city">{known ? `${known.city}, ${known.country}` : 'The city shows here'}</p>}
        </div>
        <div className="de-two"><label>Flight out<input autoComplete="off" maxLength={8} placeholder="QR572" value={f.flightOut ?? ''} onChange={e => set('flightOut', e.target.value)} /></label><label>Flight home<input autoComplete="off" maxLength={8} placeholder="QR573" value={f.flightBack ?? ''} onChange={e => set('flightBack', e.target.value)} /></label></div>
        {when('leave', 'Leaves Doha', 'Doha', !edit || !!edit.leave)}
        {f.kind === 'layover' && <>{when('land', `Lands in ${there}`, there)}{when('dep', `Leaves ${there}`, there)}</>}
        {when('ret', 'Lands back in Doha', 'Doha', f.kind === 'turnaround')}
      </>}
      {err && <p className="de-bad" role="alert">{err}</p>}
      {check && <div className="de-check" role="status">
        <b>{check.message}</b>
        {check.text?.map(t => <p key={t}>{t}</p>)}
        {check.doubts?.map(d => <p key={d} className="de-bad">⚠️ {d}</p>)}
        {check.standby?.map(s => <label key={s.date} className="de-tick"><input type="checkbox" checked={drop.includes(s.date)} onChange={e => setDrop(x => (e.target.checked ? [...x, s.date] : x.filter(y => y !== s.date)))} /><span>Remove this standby: {s.label}</span></label>)}
        <p>Is this the same as your official roster?</p>
      </div>}
      <div className="de-acts">
        {check ? <button type="button" className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : check.doubts?.length ? 'Save anyway' : 'Yes, save'}</button> : <button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Check it'}</button>}
        <button type="button" className="btn ghost" disabled={busy} onClick={close}>Cancel</button>
        {edit && !sure && <button type="button" className="de-link de-rm" disabled={busy} onClick={() => setSure(true)}>Remove this duty</button>}
      </div>
      {edit && sure && <div className="de-check"><p>Remove this duty from your roster?</p><div className="de-acts"><button type="button" className="btn" disabled={busy} onClick={remove}>Yes, remove</button><button type="button" className="btn ghost" onClick={() => setSure(false)}>Keep it</button></div></div>}
    </form>
  )
}

const CSS = `
.de{background:var(--card);border:1px solid var(--line);border-radius:var(--r-20);padding:14px 16px;margin:18px 0;color:var(--ink)}
.de-plain{background:none;border:0;padding:0;margin:8px 0 0}
.de-top{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.de-top>div{flex:1 1 200px;display:flex;flex-direction:column;gap:2px}
.de-top span{font-size:13px;color:var(--ink-soft)}
.de-link{background:none!important;border:0;padding:0;min-height:44px;font:inherit;font-size:14px;font-weight:600;color:var(--clay-deep);cursor:pointer}
.de-rm{color:var(--rust);margin-left:auto}
.de-form{display:grid;gap:12px;margin-top:12px}
.de-form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;min-width:0}
.de-form label small{font-weight:400;color:var(--ink-soft)}
.de-form input:not([type=checkbox]){font:inherit;font-size:16px;font-weight:400;width:100%;min-width:0;min-height:44px;box-sizing:border-box;padding:8px 10px;border:1px solid var(--line-2);border-radius:12px;background:var(--paper);color:var(--ink);-webkit-appearance:none;appearance:none}
.de-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:end}
.de-city{margin:0;min-height:44px;display:flex;align-items:center;font-size:14px;color:var(--ink-soft)}
.de-pick{display:flex;gap:8px}
.de-pick button{flex:1;min-height:44px;padding:8px;font:inherit;font-size:14px;color:var(--ink);background:var(--paper);border:1px solid var(--line-2);border-radius:12px;cursor:pointer}
.de-pick button[aria-pressed=true]{background:var(--btn);border-color:var(--btn);color:var(--btn-ink);font-weight:600}
.de-check{background:var(--paper);border:1px solid var(--line-2);border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.5}
.de-check p{margin:6px 0 0}
.de-form .de-tick{flex-direction:row;align-items:center;gap:10px;font-weight:400;font-size:14px;min-height:44px}
.de-tick input{width:22px;height:22px;flex:none}
.de-acts{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:4px}
.de-acts .btn{min-height:44px}
.de .de-bad{color:var(--rust);font-size:14px;margin:6px 0 0}
.de-ok{color:var(--sage);font-size:14px;margin:8px 0 0}
`
