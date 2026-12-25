import 'server-only'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import type { Rec } from '@/lib/records'
import { geocode } from '@/lib/weather'
import { lookupName, stationOf } from '@/lib/stations'
import { dohaMs, isAirportStandby, isDohaDateTime, standbyList, standbyTimes, type StandbyDay } from '@/lib/duty'
import { addDays, atLocal, flightMs, localDate } from '@/lib/trainer-plan'
import { rosterChecks } from '@/lib/roster-check'
import { chats } from '@/lib/pickup'
import { deliver } from '@/lib/notify'

// ✏️ Add, change or remove ONE duty by hand: a call-out from standby, a swap, a new time. No roster photo,
// no AI, no cost. Either of the two may change either roster; the other one is always told. Nothing is guessed: a time that is not typed in stays
// empty and is asked for. Every change is first shown back in words ("check"), then saved.
export type DutyReply = { ok: boolean; message: string; text?: string[]; doubts?: string[]; standby?: { date: string; label: string; on: boolean }[] }
const HOUR = 3_600_000, DOHA = 'Asia/Qatar'
const no = (message: string): DutyReply => ({ ok: false, message })
const isDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d))
const isHm = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const zone = (tz: unknown) => { try { new Intl.DateTimeFormat('en', { timeZone: String(tz) }); return tz ? String(tz) : null } catch { return null } }
const toDoha = (ms: number) => new Date(ms + 3 * HOUR).toISOString().slice(0, 16)
const dayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const flightNo = (v: unknown) => { const s = String(v ?? '').toUpperCase().replace(/\s|^QR/g, '').replace(/^QR/, ''); return !s ? '' : /^\d{1,4}[A-Z]?$/.test(s) ? `QR${s}` : null }
const bare = (f: unknown) => String(f ?? '').toUpperCase().replace(/\s/g, '').replace(/^QR/, '')
const kindOf = (code: unknown) => (isAirportStandby(code) ? 'Airport standby' : 'Home standby')
const FAIL = 'Could not save. Please try again.'

// me: whose roster it is. by: who is changing it.
export async function editDuty(rows: Rec[], me: string | null | undefined, b: any, save: boolean, by = me): Promise<DutyReply> {
  return says(await edit(rows, me, b, save, by ?? null), me, by)
}
// The words are written for the person's own roster. For the other one, "your" becomes the name.
const says = (r: DutyReply, me: string | null | undefined, by: string | null | undefined): DutyReply => {
  if (!me || me === by) return r
  const t = (s: string) => s.replace(/\byour\b/g, `${me}’s`).replace(/\bYour\b/g, `${me}’s`)
  return { ...r, message: t(r.message), ...(r.text ? { text: r.text.map(t) } : {}), ...(r.doubts ? { doubts: r.doubts.map(t) } : {}) }
}
async function edit(rows: Rec[], me: string | null | undefined, b: any, save: boolean, by: string | null): Promise<DutyReply> {
  if (!supabaseConfigured) return no('Database not connected.')
  const rosters = rows.filter(r => r.category === 'roster' && r.meta?.person === me)
  if (!me || !rosters.length) return no('Upload your roster first, then you can change single duties here.')
  return b?.kind === 'standby' ? editStandby(rows, rosters, me, b, save, by) : editFlight(rows, rosters, me, b, save, by)
}
const covers = (r: Rec, d: string) => r.meta.start <= d && r.meta.end >= d
const outside = (rosters: Rec[], d: string) => no(`${dayOf(d)} is not in your saved roster (${rosters.map(r => `${dayOf(r.meta.start)} to ${dayOf(r.meta.end)}`).join(', ')}). Upload that month’s roster first.`)
// When a saved trip keeps them busy, in Doha time.
const spanOf = (t: Rec): [number, number] => {
  const m = t.meta, a = isDohaDateTime(m.leave_doh) ? dohaMs(m.leave_doh) : null, z = isDohaDateTime(m.return_doh) ? dohaMs(m.return_doh) : null, est = flightMs(m.lat, m.lon)
  return [a ?? z! - est, z ?? a! + est]
}
const tripsOf = (rows: Rec[], me: string) => rows.filter(r => r.category === 'trip' && r.meta?.person === me && (isDohaDateTime(r.meta.leave_doh) || isDohaDateTime(r.meta.return_doh)))

async function editFlight(rows: Rec[], rosters: Rec[], me: string, b: any, save: boolean, by: string | null): Promise<DutyReply> {
  const old = b.id ? tripsOf(rows, me).find(r => r.id === Number(b.id)) : undefined, was = old?.meta ?? {}
  if (b.id && !old) return no('That flight was not found. Please reload the page.')
  const turn = b.kind === 'turnaround'
  if (!turn && b.kind !== 'layover') return no('Choose turnaround, layover or standby.')
  const code = String(b.code ?? '').trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(code)) return no('Enter the 3-letter airport code, like BLR.')
  if (code === 'DOH') return no('Enter the airport you fly to, not Doha.')
  const out = flightNo(b.flightOut), back = flightNo(b.flightBack)
  if (out === null || back === null) return no('Enter the flight number like QR572.')

  // The place: what is saved for this airport, else looked up by city and country.
  const saved = [old, ...rows].find(r => r?.category === 'trip' && r.meta?.iata === code && zone(r.meta.tz) && Number.isFinite(Number(r.meta.lat)))?.meta
  const known = stationOf(code), typed = String(b.city ?? '').replace(/[<>]/g, '').trim().slice(0, 40)
  if (!saved && !known && !typed) return no(`I don’t know ${code}. Type the city too.`)
  const found = saved ? null : await geocode(known ? lookupName(known) : typed, known?.country)
  if (!saved && (!found || !zone(found.tz) || !Number.isFinite(found.lat) || (known && found.country !== known.country))) return no(`I could not find ${known?.city ?? typed}. Check the spelling, or try again in a minute.`)
  const city: string = saved?.city ?? known?.city ?? typed, country: string = saved?.country ?? known?.country ?? found!.country
  const tz: string = saved?.tz ?? found!.tz, lat = Number(saved?.lat ?? found!.lat), lon = Number(saved?.lon ?? found!.lon)

  // The times, each on the clock it was asked in. An empty one stays empty.
  const read = (v: unknown, z: string, name: string): number | null | string => {
    if (!v) return null
    if (!isDohaDateTime(v) || isNaN(Date.parse(v))) return `Enter the date and time for “${name}”.`
    return z === DOHA ? dohaMs(v) : atLocal(v.slice(0, 10), Number(v.slice(11, 13)) + Number(v.slice(14, 16)) / 60, z)
  }
  const times = [read(b.leave, DOHA, 'Leaves Doha'), turn ? null : read(b.land, tz, `Lands in ${city}`), turn ? null : read(b.dep, tz, `Leaves ${city}`), read(b.ret, DOHA, 'Lands in Doha')]
  const wrong = times.find(x => typeof x === 'string')
  if (wrong) return no(wrong as string)
  const [leave, land, dep, ret] = times as (number | null)[]
  if (leave === null && !(old && !was.leave_doh && ret !== null)) return no('Enter when it leaves Doha.')
  if (turn && ret === null) return no('Enter when it lands back in Doha.')
  const known4 = [leave, land, dep, ret].filter((x): x is number => x !== null)
  if (known4.some((x, i) => i > 0 && x <= known4[i - 1])) return no('The times are not in order. Check the dates too.')
  const now = Date.now(), first = known4[0], est = flightMs(lat, lon), last = ret ?? Math.max(known4[known4.length - 1], (leave ?? 0) + est)
  if (last < now - 48 * HOUR) return no('That duty is already over.')
  if (last - first > 12 * 24 * HOUR || first > now + 100 * 24 * HOUR) return no('Check the dates. That does not look like one duty.')
  const start = leave ?? first, startDay = localDate(start, DOHA)
  if (leave !== null && !rosters.some(r => covers(r, startDay))) return outside(rosters, startDay)
  const hit = tripsOf(rows, me).find(t => t !== old && (([a, z]) => a < last && z > start)(spanOf(t)))
  if (hit) return no(`This overlaps your flight to ${hit.meta.city ?? hit.meta.iata}, which leaves ${hit.meta.leave_doh ? dayOf(hit.meta.leave_doh.slice(0, 10)) : 'before your roster starts'}. Change or remove that one first.`)

  // Built on the old one, but whatever belonged to a flight that changed goes with it.
  const leaveS = leave === null ? null : toDoha(leave), retS = ret === null ? null : toDoha(ret), landS = land === null ? undefined : toDoha(land), depS = dep === null ? undefined : toDoha(dep)
  const sameOut = !!old && was.iata === code && bare(was.flight_out) === bare(out) && (was.leave_doh ?? null) === leaveS, sameBack = !!old && was.iata === code && bare(was.flight_back) === bare(back) && (was.return_doh ?? null) === retS
  const arrive = localDate(land ?? (leave === null ? first : leave + est), tz), depart = localDate(dep ?? (ret === null ? land ?? leave! + est : ret - est), tz)
  const meta: Record<string, unknown> = {
    ...(sameOut ? { pickup: was.pickup, body: was.body, aircraft: was.aircraft, report_doh: was.report_doh } : {}), ...(sameBack ? { wake_back: turn || was.depart_back === depS ? was.wake_back : undefined } : {}),
    ...(turn && sameOut && sameBack && old?.status === 'turnaround' ? { depart_back: was.depart_back, land_out: was.land_out } : {}),
    key: `${me}-${arrive}-${code}`, person: me, role: rosters[0].meta.role ?? null, iata: code, city, country, lat, lon, tz,
    arrive_date: arrive, depart_date: depart < arrive ? arrive : depart, leave_doh: leaveS, return_doh: retS, flight_out: out, flight_back: back,
    ...(landS ? { land_out: landS } : {}), ...(depS ? { depart_back: depS } : {}), by_hand: true,
  }
  const live = { ...(sameOut && was.live?.out ? { out: was.live.out } : {}), ...(sameBack && was.live?.back ? { back: was.live.back } : {}) }
  if (Object.keys(live).length) meta.live = live
  for (const k of Object.keys(meta)) if (meta[k] === undefined) delete meta[k]

  // Standby on the same days: called out from it, so it can go. They choose; one that overlaps is ticked.
  const near = [...new Map(rosters.flatMap(r => standbyList(r.meta).map(s => [s.date, { s, r }] as const))).values()].filter(({ s }) => s.date === b.called || (s.date >= addDays(startDay, -1) && s.date <= localDate(last, DOHA))).map(({ s, r }) => {
    const t = standbyTimes(s, r.meta), a = t.start ?? dohaMs(`${s.date}T00:00`), z = t.start === null ? a + 24 * HOUR : t.end ?? a + 12 * HOUR
    return { date: s.date, label: `${kindOf(s.code)}, ${dayOf(s.date)}${s.start ? ` ${s.start}${s.end ? `–${s.end}` : ''}` : ''}`, on: s.date === b.called || (a < last && z > start - 3 * HOUR) }
  })
  const row = { title: `${city} (${code})`, category: 'trip', status: turn ? 'turnaround' : 'layover', amount: 0, due_date: arrive, meta }
  const drop = Array.isArray(b.drop) ? near.filter(s => b.drop.includes(s.date)).map(s => s.date) : near.filter(s => s.on).map(s => s.date)

  if (!save) {
    // The same safety check as for a whole roster, on this one duty.
    const wide = { id: -2, category: 'roster', status: 'active', meta: { person: me, start: '2000-01-01', end: '2999-01-01', standby: rosters.flatMap(r => standbyList(r.meta)).filter(s => !drop.includes(s.date)) } }
    const line = rosterChecks([...tripsOf(rows, me).filter(t => t !== old), { ...row, id: -1 }, wide] as unknown as Rec[], me, now).flatMap(c => c.lines).find(l => l.key === 't-1')
    return { ok: true, message: `${dayOf(startDay)}: ${turn ? 'Turnaround' : 'Layover'}, ${city}, ${country}`, text: line?.text ?? [], doubts: (line?.doubts ?? []).map(d => (d === 'The flight back is not on this roster yet.' ? 'No flight home yet. Add it when you know it.' : d)), standby: near }
  }
  const { error } = old ? await supabase.from('records').update({ title: row.title, status: row.status, due_date: row.due_date, meta }).eq('id', old.id) : await supabase.from('records').insert([row])
  if (error) return no(FAIL)
  if (drop.length && !(await saveStandby(rosters, r => standbyList(r.meta).filter(s => !drop.includes(s.date))))) return no('The flight is saved, but the standby could not be removed. Remove it below.')
  const at = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: DOHA })
  await tell(rows, me, by, `<b>${b.called ? 'Called out from standby' : old ? (was.iata === code && bare(was.flight_out) === bare(out) ? 'Changed' : `Swapped ${was.flight_out || 'flight'} ${was.city ?? was.iata} for`) : 'Added'}: ${out || 'flight'} ${city}</b>${leave === null ? '' : `\n✈️ leaves Doha ${at(leave)}`}${ret === null ? '' : `\n🛬 lands Doha ${at(ret)}`}`)
  return { ok: true, message: `Saved. ${leave !== null && leave > now && !meta.pickup ? 'Now add your pick-up time.' : 'Sleep, gym and calendar follow by themselves.'}` }
}

const saveStandby = async (rosters: Rec[], next: (r: Rec) => StandbyDay[]): Promise<boolean> => {
  for (const r of rosters) {
    const list = next(r).sort((a, b) => a.date.localeCompare(b.date))
    if (JSON.stringify(list) === JSON.stringify(standbyList(r.meta))) continue
    const { error } = await supabase.from('records').update({ meta: { ...r.meta, standby: list } }).eq('id', r.id)
    if (error) return false
  }
  return true
}

async function editStandby(rows: Rec[], rosters: Rec[], me: string, b: any, save: boolean, by: string | null): Promise<DutyReply> {
  // A flight swapped for a standby: that flight goes when the standby is saved.
  const swap = b.id ? tripsOf(rows, me).find(r => r.id === Number(b.id)) : undefined
  if (b.id && !swap) return no('That flight was not found. Please reload the page.')
  const all = rosters.flatMap(r => standbyList(r.meta)), old = b.was ? all.find(s => s.date === b.was) : undefined
  if (b.was && !old) return no('That standby was not found. Please reload the page.')
  if (!isDate(b.date)) return no('Enter the date of the standby.')
  if (!isHm(b.start) || !isHm(b.end) || b.start === b.end) return no('Enter when the standby starts and ends.')
  if (b.date < addDays(localDate(Date.now(), DOHA), -1)) return no('That duty is already over.')
  if (!rosters.some(r => covers(r, b.date))) return outside(rosters, b.date)
  if (b.date !== b.was && all.some(s => s.date === b.date)) return no(`You already have a standby on ${dayOf(b.date)}. Change that one.`)
  const air = b.at === 'airport', code = old && isAirportStandby(old.code) === air ? old.code : air ? 'PASB' : 'PSBY'
  const day: StandbyDay = { date: b.date, code, start: b.start, end: b.end, ...(air && old?.pickup && old.date === b.date && old.start === b.start ? { pickup: old.pickup } : {}) }
  const t = standbyTimes(day, rosters[0].meta), hit = tripsOf(rows, me).find(x => x !== swap && (([a, z]) => a < t.end! && z > t.start!)(spanOf(x)))
  if (hit) return no(`This overlaps your flight to ${hit.meta.city ?? hit.meta.iata}. Change or remove that one first.`)
  const said = `${kindOf(code)}: ${dayOf(b.date)}, ${b.start} to ${b.end}${b.end < b.start ? ' the next day' : ''}, Doha time`
  if (!save) return { ok: true, message: kindOf(code), text: [said, ...(swap ? [`This replaces the flight to ${swap.meta.city ?? swap.meta.iata}.`] : [])], doubts: [], standby: [] }
  if (!(await saveStandby(rosters, r => [...standbyList(r.meta).filter(s => s.date !== b.was && s.date !== b.date), ...(covers(r, b.date) ? [day] : [])]))) return no(FAIL)
  if (swap) {
    const { error } = await supabase.from('records').delete().in('id', [swap.id])
    if (error) return no('The standby is saved, but the old flight could not be removed. Remove it below.')
  }
  await tell(rows, me, by, `<b>${swap ? `Swapped ${swap.meta.flight_out || 'flight'} ${swap.meta.city ?? swap.meta.iata} for` : old ? 'Changed' : 'Added'}: ${said}</b>`)
  return { ok: true, message: air && !day.pickup ? 'Saved. Now add your pick-up time.' : 'Saved. Sleep, gym and calendar follow by themselves.' }
}

export async function removeDuty(rows: Rec[], me: string | null | undefined, b: any, by = me): Promise<DutyReply> {
  if (!supabaseConfigured || !me) return no(FAIL)
  if (b?.was) {
    const rosters = rows.filter(r => r.category === 'roster' && r.meta?.person === me), s = rosters.flatMap(r => standbyList(r.meta)).find(x => x.date === b.was)
    if (!s) return no('That standby was already removed.')
    if (!(await saveStandby(rosters, r => standbyList(r.meta).filter(x => x.date !== b.was)))) return no(FAIL)
    await tell(rows, me, by, `<b>Removed: ${kindOf(s.code)}, ${dayOf(s.date)}</b>`)
    return { ok: true, message: 'Removed.' }
  }
  const t = tripsOf(rows, me).find(r => r.id === Number(b?.id))
  if (!t) return no('That flight was already removed.')
  const { error } = await supabase.from('records').delete().in('id', [t.id])
  if (error) return no(FAIL)
  await tell(rows, me, by, `<b>Removed: ${t.meta.flight_out ?? 'flight'} ${t.meta.city ?? t.meta.iata}${t.meta.leave_doh ? `, ${dayOf(t.meta.leave_doh.slice(0, 10))}` : ''}</b>`)
  return { ok: true, message: 'Removed.' }
}

// The other person hears about it, the same way as for a pick-up.
async function tell(rows: Rec[], me: string, by: string | null | undefined, what: string) {
  const { chatOf } = chats(rows)
  for (const p of new Set(rows.filter(r => r.category === 'roster' && r.meta?.person).map(r => String(r.meta.person)))) {
    const chat = p === by ? 0 : chatOf(p)
    if (chat) try { await deliver(chat, p === me ? `🐺 ${by} updated your roster\n${what}` : `🐺 ${me}'s roster\n${what}`, { url: '/trips' }) } catch {}
  }
}
