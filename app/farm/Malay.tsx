'use client'
import { useEffect, useRef, useState } from 'react'
import { QUIZ_COINS, WORDS } from '@/lib/malay'

// 🇲🇾 Today's words, then a quiz: tap the right meaning. A wrong tap only means trying again.
const mix = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

export default function Malay({ words, again, done, gift, onDone, onGift, onClose }: { words: number[]; again: number[]; done: boolean; gift: boolean; onDone: (miss: number[]) => boolean; onGift: () => void; onClose: () => void }) {
  const [quiz, setQuiz] = useState<{ i: number; pick: number[] }[] | null>(null), [at, setAt] = useState(0), [no, setNo] = useState<number[]>([]), [yes, setYes] = useState(false)
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const miss = useRef(new Set<number>()), box = useRef<HTMLDivElement>(null), paid = useRef(!done)
  // The phone's own Malay voice, when it has one (free). Without it there is simply no speaker button.
  useEffect(() => {
    const s = window.speechSynthesis; if (!s) return
    const look = () => setVoice(s.getVoices().find(v => /^ms\b/i.test(v.lang)) ?? null)
    look(); s.addEventListener?.('voiceschanged', look)
    return () => { s.removeEventListener?.('voiceschanged', look); s.cancel() }
  }, [])
  useEffect(() => { box.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; addEventListener('keydown', k); const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { removeEventListener('keydown', k); document.body.style.overflow = o } }, [onClose])
  const say = (t: string) => { const u = new SpeechSynthesisUtterance(t); u.voice = voice; u.lang = voice?.lang ?? 'ms-MY'; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u) }
  const start = () => { miss.current.clear(); setAt(0); setNo([]); setYes(false); setQuiz(mix([...words, ...again]).map(i => ({ i, pick: mix([i, ...mix(words.filter(x => x !== i)).slice(0, 3)]) }))) }
  const tap = (x: number) => {
    if (!quiz || yes) return
    if (x !== quiz[at].i) { miss.current.add(quiz[at].i); setNo([...no, x]); return }
    setYes(true)
    setTimeout(() => { if (at + 1 === quiz.length && !done) onDone([...miss.current]); setAt(at + 1); setNo([]); setYes(false); box.current?.scrollTo(0, 0) }, 750)
  }
  const q = quiz?.[at], over = quiz && at >= quiz.length

  return (
    <div className="fm-up fm-ms" onClick={e => { if (e.target === e.currentTarget) onClose() }}><div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Malay words">
      <button type="button" className="fm-x" onClick={onClose} aria-label="Close">×</button>
      {!quiz && <>
        <h2>Malay words today</h2>
        <ul>{words.map(i => { const x = WORDS[i]; return (
          <li key={i}><div><b lang="ms">{x.w}</b><span>{x.m}</span><p><i lang="ms">{x.ex}</i> {x.en}</p></div>
            {voice && <button type="button" onClick={() => say(`${x.w}. ${x.ex}`)} aria-label={`Hear ${x.w}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" stroke="none" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></svg></button>}</li>) })}</ul>
        <button type="button" className="fm-go" onClick={start}>{done ? 'Practise again' : 'Quiz me'}</button>
      </>}
      {q && <>
        <small>{at + 1} of {quiz.length}{again.includes(q.i) ? ' · from a few days ago' : ''}</small>
        <h2 lang="ms" className="big">{WORDS[q.i].w}</h2>
        <div className="fm-pick">{q.pick.map(x => <button key={`${at}-${x}`} type="button" disabled={no.includes(x)} className={yes && x === q.i ? 'yes' : no.includes(x) ? 'no' : ''} onClick={() => tap(x)}>{WORDS[x].m}{yes && x === q.i ? ' ✓' : ''}</button>)}</div>
        <p role="status">{yes ? 'Betul! Correct.' : no.length ? 'Not that one. Try again.' : 'What does it mean?'}</p>
      </>}
      {over && <>
        <h2>Hebat! Awesome!</h2>
        <p>{paid.current ? `You know all of today’s words. ${QUIZ_COINS} coins for you${gift ? ', and your present is ready.' : '.'}` : 'You still know them all.'}{miss.current.size > 0 && paid.current ? ` ${[...miss.current].map(i => WORDS[i].w).join(', ')} will come back in a few days.` : ''}</p>
        <button type="button" className="fm-go" onClick={gift ? onGift : onClose}>{gift ? 'Open today’s present' : 'Back to the farm'}</button>
      </>}
    </div></div>
  )
}
