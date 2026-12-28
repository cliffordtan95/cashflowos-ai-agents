'use client'
import { useEffect, useRef } from 'react'

// ❄️ The cosy cabin and its Christmas tree, and heavy snow behind the words on her Christmas home page: small slow flakes far away, big soft
// ones close by, and a wind that comes and goes. It rests when the page is not on screen.
// Where the picture has its warm windows and its fairy lights, in % of the picture.
const GLOW = [[56, 58], [91.5, 58.5], [55.5, 42.5]]
const LIGHTS = [[8, 19], [13, 26], [4, 31.5], [11, 37], [18, 39], [4, 45.5], [12, 47], [22, 44.5], [7, 55], [17, 55.5], [25, 53.5], [38, 46], [43.5, 39.5], [58, 38.5], [65, 47], [78, 53], [88, 53]]

type Flake = { x: number; y: number; z: number; p: number }
export default function Snow() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current, c = cv?.getContext('2d')
    if (!cv || !c) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, scale = Math.min(2, devicePixelRatio || 1)
    // One soft flake, drawn once and stamped many times.
    const dot = document.createElement('canvas'); dot.width = dot.height = 32
    const d = dot.getContext('2d')!, g = d.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); d.fillStyle = g; d.fillRect(0, 0, 32, 32)
    let w = 0, h = 0, id = 0, last = 0, flakes: Flake[] = []
    const fit = () => {
      w = cv.clientWidth; h = cv.clientHeight; cv.width = w * scale; cv.height = h * scale; c.setTransform(scale, 0, 0, scale, 0, 0)
      const n = Math.min(750, Math.round((w * h) / 620))
      flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.random() ** 2.4, p: Math.random() * 6.3 }))
    }
    const draw = (now: number) => {
      if (!still) id = requestAnimationFrame(draw)
      if (now - last < 30) return
      const dt = Math.min(60, now - last) / 1000; last = now
      const t = now / 1000, wind = 16 + 14 * Math.sin(t * 0.23) + 9 * Math.sin(t * 0.71)
      c.clearRect(0, 0, w, h)
      for (const f of flakes) {
        f.y += (34 + f.z * 125) * dt; f.x += (wind * (0.35 + f.z) + Math.sin(t * 1.3 + f.p) * 11) * dt
        if (f.y > h + 12) { f.y = -12; f.x = Math.random() * w } if (f.x > w + 12) f.x = -12; else if (f.x < -12) f.x = w + 12
        const r = 1.5 + f.z * 7
        c.globalAlpha = f.z > 0.6 ? 0.5 : 0.55 + f.z * 0.5
        c.drawImage(dot, f.x - r, f.y - r, r * 2, r * 2)
      }
    }
    fit(); const ro = new ResizeObserver(fit); ro.observe(cv)
    const wake = () => { cancelAnimationFrame(id); if (document.visibilityState !== 'hidden') id = requestAnimationFrame(draw) }
    wake(); document.addEventListener('visibilitychange', wake)
    return () => { cancelAnimationFrame(id); ro.disconnect(); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return <>
    <div className="hz-cosy" aria-hidden="true">
      {GLOW.map(([x, y]) => <i key={x} className="win" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-x / 9}s` }} />)}
      {LIGHTS.map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-(i * 0.73) % 2.6}s` }} />)}
    </div>
    <canvas ref={ref} className="hz-snow" aria-hidden="true" />
  </>
}
