'use client'
import { useEffect, useRef } from 'react'
import street from './home-taipei.webp'
import meadow from '../farm/meadow.webp'

// 🏮 The moving pictures of the Chinese New Year look: the lantern lane in Taipei (home) and Ginger with the fire goats in
// the countryside (farm). One still picture each, brought to life on a canvas above it: the flames really flicker (the
// picture's own flames, bent row by row), the lanterns breathe, light runs up the tower and sparks rise. It rests when
// it is not on screen. Every place is in % of the picture.
type Scene = { pic: typeof street; label: string; flames: number[][]; lamps: number[][]; tower?: number[]; wet?: number; sparks: number } // flames: middle x, y, width, height. lamps: x, y, size. tower: left, tip, right, bottom, where its floors start
const SCENES: Record<'street' | 'meadow', Scene> = {
  street: { pic: street, label: 'A couple in baby blue, their husky and a border collie in a lantern lane in Taipei, with Taipei 101 shining and fire goats running straight to them', sparks: 40, wet: 12, tower: [52.1, 6, 59.5, 28.8, 17.2],
    flames: [[45.2, 59.5, 4.6, 5.2], [52.9, 59.6, 3.9, 7], [56.6, 57, 4.1, 4.8], [64.4, 60.2, 3.7, 5.6]],
    lamps: [[16.7, 24.7, 5.9], [27.3, 27.5, 5.5], [36.9, 29.2, 5.3], [45.8, 30, 5], [54, 31.1, 4.8], [61.8, 31.3, 4.8], [68.6, 31.6, 4.6], [72.5, 32.9, 3.7], [75.1, 31.1, 4.3], [8.1, 39.4, 4.6], [12.2, 40.9, 4.6], [16.1, 41.9, 4.1], [33.6, 38, 3], [38, 38.1, 3.1], [42.9, 38.2, 3.2], [48.1, 37.9, 3.4], [53.7, 37.2, 3.4], [59.7, 36.1, 3.7], [65.9, 34.7, 3.9], [86.4, 41.7, 4.3], [90.3, 40.7, 4.8], [94.3, 39, 4.6], [44.1, 40.7, 2.5], [48.7, 41.3, 2.5], [53.1, 41.5, 2.5], [57.3, 41.6, 2.5], [61.4, 41.6, 2.5], [65.4, 41.3, 2.5]] },
  meadow: { pic: meadow, label: 'Ginger the husky and three fire goats on a green hillside at dusk', sparks: 26,
    flames: [[44.8, 59.1, 6.4, 9.3], [66.8, 51.9, 4.2, 8.1], [79, 55.3, 8.6, 11.6]],
    lamps: [[61, 21.2, 6.4], [77.3, 26.3, 5.2], [89.3, 28.5, 4]] },
}

type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number }
export default function Taipei({ at = 'street' }: { at?: keyof typeof SCENES }) {
  const { pic, label } = SCENES[at]
  const ref = useRef<HTMLCanvasElement>(null), img = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const cv = ref.current, c = cv?.getContext('2d'), im = img.current
    if (!cv || !c || !im) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) return
    const { flames: FLAMES, lamps: LAMPS, tower, wet, sparks: most } = SCENES[at]
    let id = 0, last = 0, w = 0, h = 0, off = false
    const scale = Math.min(2, devicePixelRatio || 1), sparks: Spark[] = []
    // One soft glow, drawn once and stamped many times.
    const glow = document.createElement('canvas'); glow.width = glow.height = 64
    const q = glow.getContext('2d')!, g = q.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,196,110,1)'); g.addColorStop(0.35, 'rgba(255,120,50,.45)'); g.addColorStop(1, 'rgba(255,70,20,0)'); q.fillStyle = g; q.fillRect(0, 0, 64, 64)
    const stamp = (x: number, y: number, rx: number, ry: number, a: number) => { c.globalAlpha = a; c.drawImage(glow, x - rx, y - ry, rx * 2, ry * 2) }
    const shade = document.createElement('canvas'); shade.width = shade.height = 64
    const sq = shade.getContext('2d')!, sg = sq.createRadialGradient(32, 32, 0, 32, 32, 32)
    sg.addColorStop(0, 'rgba(40,6,10,1)'); sg.addColorStop(0.6, 'rgba(40,6,10,.85)'); sg.addColorStop(1, 'rgba(40,6,10,0)'); sq.fillStyle = sg; sq.fillRect(0, 0, 64, 64)
    const patch = document.createElement('canvas'), pc = patch.getContext('2d')!
    const fit = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * scale; cv.height = h * scale }
    const flame = (i: number, t: number) => {
      const [fx, fy, fw, fh] = FLAMES[i], W = Math.round((fw / 100) * w * scale), H = Math.round((fh / 100) * h * scale), kx = im.naturalWidth / (w * scale), ky = im.naturalHeight / (h * scale)
      const left = (fx / 100) * w * scale - W / 2, top = (fy / 100) * h * scale - H / 2
      if (patch.width !== W || patch.height !== H) { patch.width = W; patch.height = H } else pc.clearRect(0, 0, W, H)
      pc.globalCompositeOperation = 'source-over'
      for (let y = 0; y < H; y++) {
        const up = 1 - y / H, sway = up ** 1.3 * W * 0.085 * (Math.sin(t * 7.1 + i * 2 - up * 5) + 0.6 * Math.sin(t * 12.7 + i - up * 9)), lick = up * H * 0.13 * (Math.sin(t * 5.3 + i * 1.7 - up * 3) + 0.5 * Math.sin(t * 9.1 + i * 3))
        pc.drawImage(im, (left - sway) * kx, (top + Math.max(0, Math.min(H - 1, y + lick))) * ky, W * kx, ky, 0, y, W, 1)
      }
      pc.globalCompositeOperation = 'destination-in' // soft edges, so the patch melts into the picture
      pc.save(); pc.translate(W / 2, H / 2); pc.scale(W / 2, H / 2)
      const m = pc.createRadialGradient(0, 0, 0.55, 0, 0, 1); m.addColorStop(0, '#000'); m.addColorStop(1, 'transparent'); pc.fillStyle = m; pc.fillRect(-1, -1, 2, 2); pc.restore()
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.drawImage(patch, left, top)
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.14 + 0.13 * Math.sin(t * 8.3 + i * 2.1) * Math.sin(t * 3.1 + i); c.drawImage(patch, left, top)
      c.setTransform(scale, 0, 0, scale, 0, 0)
    }
    const draw = (now: number) => {
      id = requestAnimationFrame(draw)
      if (now - last < 32 || !im.complete || !im.naturalWidth || !w) return
      const dt = Math.min(60, now - last) / 1000, t = now / 1000, X = w / 100, Y = h / 100; last = now
      c.setTransform(scale, 0, 0, scale, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h)
      FLAMES.forEach((_, i) => flame(i, t))
      c.globalCompositeOperation = 'lighter'
      FLAMES.forEach(([x, y, fw], i) => { // firelight in the air and on the wet stones
        const a = 0.5 + 0.5 * Math.sin(t * 6.7 + i * 2.3) * Math.sin(t * 2.9 + i)
        stamp(x * X, y * Y, fw * X * 1.3, fw * X * 1.3, 0.1 + 0.1 * a); if (wet) stamp(x * X, (y + wet) * Y, fw * X * 1.5, 4 * Y, 0.1 + 0.12 * a)
      })
      // Each lantern in its own time: it dims, then glows up again.
      LAMPS.forEach(([x, y, r], i) => {
        const v = Math.sin(t * (1.5 + (i % 5) * 0.23) + i * 2.4)
        if (v < 0) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = -v * 0.62; c.drawImage(shade, (x - r * 0.75) * X, y * Y - r * 0.8 * X, r * 1.5 * X, r * 1.6 * X); c.globalCompositeOperation = 'lighter' }
        else { stamp(x * X, y * Y, r * X * 1.9, r * X * 1.9, v * 0.5); stamp(x * X, y * Y, r * X * 0.7, r * X * 0.7, v * 0.4) }
      })
      // A band of light that climbs the tower, and single windows that twinkle.
      if (tower) {
      const [l, tp, r, b, body] = tower, run = (t * 0.16) % 1.5, at = b - (b - tp) * run
      for (let k = 0; k < 7; k++) { // its floors dim and light up in turn (not the thin tip, where the sky would show a box)
        const fl = (b - body) / 7, y = body + k * fl, v = Math.sin(t * 1.7 - k * 0.75)
        if (v < 0) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = -v * 0.5; c.fillStyle = '#10162C'; c.fillRect((l + 0.6) * X, y * Y, (r - l - 1.2) * X, fl * Y); c.globalCompositeOperation = 'lighter' }
        else { c.globalAlpha = v * 0.6; c.drawImage(im, (l / 100) * im.naturalWidth, (y / 100) * im.naturalHeight, ((r - l) / 100) * im.naturalWidth, (fl / 100) * im.naturalHeight, l * X, y * Y, (r - l) * X, fl * Y) }
      }
      for (let k = -3; k <= 3; k++) {
        const y = at + k * 1.5
        if (y < tp || y > b) continue
        c.globalAlpha = 0.5 * (1 - Math.abs(k) / 4); c.drawImage(im, (l / 100) * im.naturalWidth, (y / 100) * im.naturalHeight, ((r - l) / 100) * im.naturalWidth, im.naturalHeight * 0.015, l * X, y * Y, (r - l) * X, 1.5 * Y)
      }
      for (let k = 0; k < 14; k++) { const s = Math.floor(t * 0.7 + k * 0.37), n = (Math.sin(s * 91.7 + k * 47.3) * 43758.5) % 1, e = (Math.sin(s * 27.1 + k * 13.9) * 9631.3) % 1; stamp((l + 1 + Math.abs(n) * (r - l - 2)) * X, (body + 1 + Math.abs(e) * (b - body - 2)) * Y, 3.4, 3.4, 1 * Math.sin(((t * 0.7 + k * 0.37) % 1) * Math.PI)) }
      stamp(((l + r) / 2) * X, (tp + 1) * Y, 4 * X, 4 * X, 0.28 + 0.28 * Math.sin(t * 2.2))
      }
      if (sparks.length < most && Math.random() < 0.55) { const f = FLAMES[Math.floor(Math.random() * FLAMES.length)]; sparks.push({ x: (f[0] + (Math.random() - 0.5) * f[2] * 0.7) * X, y: (f[1] - 1) * Y, vx: 4 + Math.random() * 12, vy: -(20 + Math.random() * 34), age: 0, life: 1.4 + Math.random() * 2.4, r: 0.6 + Math.random() * 1.1 }) }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; s.age += dt
        if (s.age > s.life) { sparks.splice(i, 1); continue }
        s.x += (s.vx + Math.sin(t * 3 + s.life * 9) * 14) * dt; s.y += s.vy * dt; s.vy *= 1 - 0.25 * dt
        stamp(s.x, s.y, s.r * 2.4, s.r * 2.4, (1 - s.age / s.life) * (0.75 + 0.25 * Math.sin(t * 20 + s.life * 40)))
      }
      c.globalAlpha = 1
    }
    fit(); const ro = new ResizeObserver(fit); ro.observe(cv)
    const wake = () => { cancelAnimationFrame(id); if (document.visibilityState !== 'hidden' && !off) id = requestAnimationFrame(draw) }
    const io = new IntersectionObserver(e => { off = !e[e.length - 1].isIntersecting; wake() }); io.observe(cv)
    wake(); document.addEventListener('visibilitychange', wake)
    return () => { cancelAnimationFrame(id); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', wake) }
  }, [at])
  return (
    <div className="hz-taipei" role="img" aria-label={label}>
      <img ref={img} src={pic.src} alt="" width={pic.width} height={pic.height} fetchPriority="high" />
      <canvas ref={ref} aria-hidden="true" />
    </div>
  )
}
