// 🐺 Ginger's service worker.
// 1) Notifications: shows what Ginger sends, and opens the right page on a tap.
// 2) Offline: keeps the last copy of each page you opened (and Home, Trips,
//    Trainer, Crew rest, Calendar, Brief, Tasks, Us, saved in the background), so with no
//    internet — on board, in the bunk — the app still shows your last times.
//    Changes still need internet. Nothing from /api is ever kept.
// 3) Quick start: those same pages open from the saved copy at once when it is from
//    today, and the page then updates itself (app/_components/Offline.tsx).
const PAGES = 'ginger-pages-v1', FILES = 'ginger-files-v1'
const WARM = ['/', '/trips', '/trainer', '/calendar', '/brief', '/tasks', '/us', '/rest']

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== PAGES && k !== FILES) await caches.delete(k)
  await self.clients.claim()
  await warm() // a new version: save fresh offline copies straight away
})()))

const okPage = r => r && r.ok && r.status === 200 && !r.redirected && (r.headers.get('content-type') || '').includes('text/html')

async function keepFiles(html) {
  const c = await caches.open(FILES)
  const urls = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])]
  await Promise.all(urls.map(async u => { if (!(await c.match(u))) { try { const r = await fetch(u); if (r.ok) await c.put(u, r) } catch {} } }))
  const keys = await c.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) await c.delete(k) // keep it small
}

// A saved copy may be shown straight away if it is from today (Doha), under 12 hours old, and
// all its files are saved too (after an update of the app, old files may be gone).
// It is marked, so the page knows it must update itself.
const dohaDay = ms => new Date(ms + 3 * 3600000).toISOString().slice(0, 10)
async function ready(hit) {
  const at = Date.parse(hit.headers.get('date') || ''), now = Date.now()
  if (!at || now - at > 12 * 3600000 || dohaDay(at) !== dohaDay(now)) return null
  const c = await caches.open(FILES), html = await hit.clone().text()
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])]
  if (!html.includes('<html ') || !(await Promise.all(files.map(f => c.match(f)))).every(Boolean)) return null
  return new Response(html.replace('<html ', '<html data-saved="1" '), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
const shown = {} // when each page was last shown from its copy: asked again right after = wants the real one

async function warm() {
  const c = await caches.open(PAGES)
  for (const p of WARM) {
    try {
      const r = await fetch(p, { credentials: 'same-origin', cache: 'no-store' })
      if (okPage(r)) { const html = await r.clone().text(); await c.put(p, r); await keepFiles(html) }
    } catch {}
  }
}

self.addEventListener('message', e => {
  if (e.data === 'warm') e.waitUntil(warm())
  if (e.data === 'forget') e.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(FILES)]))
})

const OFFLINE = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ginger</title>
<body style="font-family:-apple-system,system-ui,sans-serif;background:#FBEFE3;color:#2B2A33;display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px">
<div><div style="font-size:48px">🐺</div><h1 style="font-size:20px">No internet</h1><p>This page wasn't saved yet. Open Home, Trips or Trainer, which are kept for offline.</p><p><a href="/" style="color:#C9603F">Go to Home</a></p></div>`

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    e.respondWith((async () => {
      const c = await caches.open(FILES), hit = await c.match(req)
      if (hit) return hit
      const r = await fetch(req)
      if (r.ok) c.put(req, r.clone())
      return r
    })())
    return
  }
  if (req.mode !== 'navigate') return // page data requests: network only; if offline the app reloads the page, which comes from here
  e.respondWith((async () => {
    const c = await caches.open(PAGES), key = url.pathname
    const load = async () => {
      const r = await fetch(req)
      if (okPage(r) && !url.search) { const copy = r.clone(); e.waitUntil(c.put(key, copy).catch(() => {})) }
      // One of the saved pages now sends you elsewhere: this login has ended.
      if ((r.type === 'opaqueredirect' && WARM.includes(key)) || url.pathname === '/login' || new URL(r.url).pathname === '/login') { await Promise.all([caches.delete(PAGES), caches.delete(FILES)]) } // logged out: forget saved pages
      return r
    }
    if (WARM.includes(key) && !url.search && !['reload', 'no-cache', 'no-store'].includes(req.cache) && Date.now() - (shown[key] || 0) > 20000) {
      const hit = await c.match(key), copy = hit && await ready(hit)
      if (copy) {
        shown[key] = Date.now()
        e.waitUntil(load().catch(() => {}))
        return copy
      }
    }
    try {
      return await load()
    } catch {
      return (await c.match(key)) || new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    }
  })())
})

self.addEventListener('push', e => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'Ginger', body: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.title || 'Ginger', {
    body: d.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    ...(d.image ? { image: d.image } : {}),
    data: { url: d.url || '/' },
  }))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) if ('focus' in c) { await c.focus(); if ('navigate' in c) return c.navigate(url); return }
    return self.clients.openWindow(url)
  })())
})
