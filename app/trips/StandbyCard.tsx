'use client'
// 📟 One standby day in a person's roster: the same card and the same buttons for both people.
import { isAirportStandby } from '@/lib/duty'
import { DutyActions } from './DutyEdit'

export type Standby = { date: string; code: string; start?: string; end?: string }

export default function StandbyCard({ s, person }: { s: Standby; person: string }) {
  const day = new Date(`${s.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  const air = isAirportStandby(s.code), name = air ? 'Airport standby' : 'Home standby'
  return (
    <article className="tc-sb">
      <div className="tc-sbrow">
        <span><b>{name}</b><small>{day} · {s.code}</small></span>
        <span className="tc-sbt">{s.start ? <>{s.start}{s.end ? `–${s.end}` : ''}{s.end && s.end <= s.start && <small>next day</small>}</> : <small>No times yet</small>}</span>
      </div>
      <DutyActions who={person} name={`${name}, ${day}${s.start ? ` ${s.start}${s.end ? `–${s.end}` : ''}` : ''}`} change={s.start ? 'Change' : 'Add times'}
        edit={{ was: s.date, kind: 'standby', date: s.date, at: air ? 'airport' : 'home', start: s.start, end: s.end }} />
    </article>
  )
}
