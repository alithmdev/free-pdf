// Keeps the app on the device, so it opens without internet. VERSION is raised with every release.
const VERSION = 'free-pdf 0.5.3'
const FILES = ['./', 'style.css', 'app.mjs', 'give.mjs', 'core.mjs', 'look.mjs', 'make.mjs', 'copy.mjs', 'outline.mjs', 'unlock.mjs', 'jpeg.mjs', 'heic.mjs', 'color.mjs', 'zip.mjs', 'words.mjs', 'lang.mjs', 'es/', 'words.es.mjs', 'es/app.webmanifest', 'pt/', 'words.pt.mjs', 'pt/app.webmanifest', 'de/', 'words.de.mjs', 'de/app.webmanifest', 'icon.svg', 'icon-192.png', 'app.webmanifest', 'vendor/pdf-lib.min.mjs', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/heif/libheif-bundle.mjs']
addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())))
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('free-pdf ') && k !== VERSION).map((k) => caches.delete(k)))).then(() => clients.claim())))
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(registration.scope)) return
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const kept = await c.match(e.request, { ignoreSearch: true })
    if (kept) return kept
    const got = await fetch(e.request)
    if (got.ok && url.pathname.includes('/vendor/')) c.put(e.request, got.clone()) // letters and color tables for some PDFs
    return got
  }))
})
