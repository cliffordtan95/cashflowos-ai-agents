'use client'
import { usePathname } from 'next/navigation'

// 🎄🏮 The festive touches on her pages: a string of lights or lanterns along the top, and
// a little snow or a few blossoms on Home and the Farm. Only to look at: it never takes a tap.
export default function SeasonDeco({ season }: { season: 'xmas' | 'cny' }) {
  const path = usePathname(), falls = path === '/' || path === '/farm'
  const xs = [14, 52, 90, 128, 166, 204, 242, 280, 318, 356], drop = (x: number) => 5 + Math.sin(((x % 76) / 76) * Math.PI) * 7
  return (
    <div className={`season ${season}`} aria-hidden="true">
      <svg className="season-top" viewBox="0 0 370 34" preserveAspectRatio="xMidYMin slice">
        <path d="M-5 4Q33 20 71 5T147 5T223 5T299 5T375 5" fill="none" stroke={season === 'xmas' ? '#2F6B4A' : '#B98A3A'} strokeWidth="1.6" transform="translate(0 1)" />
        {xs.map((x, i) => season === 'xmas'
          ? <g key={x} transform={`translate(${x} ${drop(x)})`} className="blink" style={{ animationDelay: `${(i % 4) * 0.6}s` }}><rect x="-1.8" y="-1" width="3.6" height="4" rx="1" fill="#2F6B4A" /><ellipse cy="7" rx="3.6" ry="5" fill={['#D8343A', '#F2B632', '#2E9E63', '#4C9BE0'][i % 4]} /></g>
          : i % 2 ? null : <g key={x} transform={`translate(${x} ${drop(x)})`} className="sway"><path d="M0-2v4M0 15v6" stroke="#B98A3A" strokeWidth="1.4" /><ellipse cy="9" rx="8" ry="6.5" fill="#D2282A" /><path d="M-3 3.2q-3 6 0 11.6M3 3.2q3 6 0 11.6M0 2.5v13" stroke="#F0B44A" strokeWidth=".9" fill="none" /><rect x="-4" y="1.5" width="8" height="2" rx="1" fill="#F0B44A" /><rect x="-4" y="14.5" width="8" height="2" rx="1" fill="#F0B44A" /></g>)}
      </svg>
      {falls && Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${(i * 37 + 5) % 100}%`, animationDelay: `${-((i * 1.7) % 11)}s`, animationDuration: `${9 + (i % 5) * 1.6}s`, ['--z' as never]: 0.6 + (i % 4) * 0.25 }} />)}
    </div>
  )
}
