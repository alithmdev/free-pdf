// Shows pages. PDFs are drawn by pdf.js, photos by the browser itself. Every picture is made only when it is needed.
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs'
import { LINE, BASE, sheetFor, numberSpot } from './make.mjs'
import { shown, keptSize, INKS } from './core.mjs'
import { readJpeg, kindOf } from './jpeg.mjs'
import { unlock, mayChange } from './unlock.mjs'

const at = (p) => new URL('./vendor/pdfjs/' + p, import.meta.url).href
pdfjs.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.mjs')
export const FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif'
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
const toBytes = async (c, type, q) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, type, q))).arrayBuffer())

const any = (x) => !!x && (x.size ?? Object.keys(x).length) > 0 // a Map or a plain object, depending on the version of pdf.js
/**
 * Opens one file. Gives { kind, bytes, name, pages: [{ index, w, h, base }] } or throws { why }.
 * ask(name, check) asks the person for a password. check(password) gives the unlocked file, or null when it is wrong.
 * It gives what check gave, or null when the person skips the file.
 */
export async function openFile(file, ask) {
  let bytes = new Uint8Array(await file.arrayBuffer())
  const fail = (why) => Object.assign(new Error(why), { why })
  if (!bytes.length) throw fail('empty')
  const kind = kindOf(bytes)
  if (kind === 'pdf') {
    const load = (password) => pdfjs.getDocument({ data: bytes.slice(), password, cMapUrl: at('cmaps/'), standardFontDataUrl: at('standard_fonts/'), wasmUrl: at('wasm/'), iccUrl: at('iccs/'), isEvalSupported: false, enableXfa: false }).promise
    // a kind of lock unlock.mjs doesn't know is said as 'locked', with what to do instead
    const open = (password) => unlock(bytes, password).catch((e) => { if (e.why === 'wrong') throw e; throw fail(e.why === 'broken' ? 'broken' : 'locked') })
    let doc, key, asked = false, limits = false
    try { doc = await load() } catch (e) { if (e.name !== 'PasswordException') throw fail('broken'); asked = true }
    if (asked) {
      key = await ask(file.name, (typed) => open(typed).catch((e) => { if (e.why === 'wrong') return null; throw e }))
      if (!key) throw fail('skipped')
      doc = await load(key.open).catch(() => { throw fail('locked') })
    } else if ((await doc.getMetadata().catch(() => null))?.info?.EncryptFilterName) key = await open('').catch((e) => { throw e.why === 'wrong' ? fail('locked') : e }) // opens without a password, but is locked all the same
    if (key) {
      const flags = await doc.getPermissions()
      if (!mayChange(flags, key)) throw fail('owner')
      limits = !asked && !key.owner && !!flags
      bytes = key.bytes // from here on the file without its lock, so it can be saved like any other
    }
    const pages = []
    for (let i = 0; i < doc.numPages; i++) { const p = await doc.getPage(i + 1), v = p.getViewport({ scale: 1 }); pages.push({ index: i, w: v.width, h: v.height, base: p.rotate }) }
    const extras = { marks: !!(await doc.getOutline().catch(() => null))?.length, files: any(await doc.getAttachments().catch(() => null)) }
    return { kind: 'pdf', name: file.name, bytes, doc, pages, extras, hadPassword: asked, limits }
  }
  if (!kind) throw fail('unknown')
  try { return await openPhoto(kind, bytes, file) } catch { throw fail('broken') }
}

async function openPhoto(kind, bytes, file) {
  const done = (type, b, w, h, base, hidden) => ({ kind: 'photo', type, name: file.name, bytes: b, w, h, hidden, pages: [{ index: 0, base }], url: URL.createObjectURL(new Blob([b], { type: 'image/' + type })) })
  if (kind === 'jpeg') {
    const j = readJpeg(bytes), base = { 1: 0, 3: 180, 6: 90, 8: 270 }[j?.turned]
    if (j && base !== undefined && (j.parts === 3 || j.parts === 1)) { const f = done('jpeg', j.bytes, j.w, j.h, base, j.hidden); await (await bitmap(f)).close(); return f }
  }
  let c
  if (kind === 'heic') c = await heic(file, bytes)
  else { const b = await createImageBitmap(new Blob([bytes])); c = canvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close() }
  const z = keptSize(c.width, c.height)
  if (z.w < c.width) { const d = canvas(z.w, z.h); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d }
  const type = kind === 'jpeg' || kind === 'heic' || (bytes.length > 3e6 && !seeThrough(c)) ? 'jpeg' : 'png' // screenshots stay sharp
  return done(type, await toBytes(c, 'image/' + type, 0.92), c.width, c.height, 0, kind === 'heic' || kind === 'jpeg')
}
/** Every dot counts: a see-through spot would turn black in a JPEG. In strips, so a large picture doesn't fill the memory. */
function seeThrough(c) {
  const x = c.getContext('2d')
  for (let y = 0; y < c.height; y += 64) { const d = x.getImageData(0, y, c.width, Math.min(64, c.height - y)).data; for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return true }
  return false
}

let helper, asked = 0
/** iPhone photos. Safari can read them itself, other browsers get help from libheif, in the background. */
async function heic(file, bytes) {
  try { const b = await createImageBitmap(file), c = canvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close(); return c } catch { /* not this browser */ }
  helper ??= new Worker(new URL('./heic.mjs', import.meta.url), { type: 'module' })
  const id = ++asked
  const got = await new Promise((yes, no) => {
    const hear = (e) => { if (e.data?.id !== id && e.type !== 'error') return; helper.removeEventListener('message', hear); helper.removeEventListener('error', hear); e.data?.pixels ? yes(e.data) : no(new Error('heic')) }
    helper.addEventListener('message', hear); helper.addEventListener('error', hear)
    helper.postMessage({ id, bytes: bytes.slice() })
  })
  const c = canvas(got.w, got.h)
  c.getContext('2d').putImageData(new ImageData(got.pixels, got.w, got.h), 0, 0)
  return c
}
const bitmap = (f) => createImageBitmap(new Blob([f.bytes], { type: 'image/' + f.type }), { imageOrientation: 'none' })

/** The page as it will be printed, `width` dots wide, with everything written on it. */
export async function draw(p, f, width, { paper = 'letter', marks = p.marks, number = '' } = {}) {
  const size = shown(p), k = width / size.w, c = canvas(width, size.h * k), x = c.getContext('2d')
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height)
  if (f.kind === 'pdf') {
    const pg = await f.doc.getPage(p.index + 1)
    await pg.render({ canvas: c, viewport: pg.getViewport({ scale: k, rotation: (p.base + p.rot) % 360 }) }).promise
  } else {
    const b = await bitmap(f), r = (p.base + p.rot) % 360, s = sheetFor(...(p.base % 180 ? [f.h, f.w] : [f.w, f.h]), paper)
    const flat = p.base % 180 ? { iw: s.ih, ih: s.iw } : s
    x.save(); x.translate(c.width / 2, c.height / 2); x.rotate((r * Math.PI) / 180); x.imageSmoothingQuality = 'high'
    x.drawImage(b, (-flat.iw * k) / 2, (-flat.ih * k) / 2, flat.iw * k, flat.ih * k); x.restore(); b.close()
  }
  if (number) paintNumber(x, number, size, k)
  for (const m of marks) await paint(x, m, p, k)
  return c
}
/** The page number, where make.mjs puts it in the PDF. */
function paintNumber(x, text, page, k) {
  const spot = numberSpot(page.w, page.h), size = spot.size * k
  x.save(); x.font = size + 'px ' + FONT
  const wide = x.measureText(text).width, left = (page.w * k - wide) / 2, line = (page.h - spot.up) * k
  x.fillStyle = '#fff'; x.fillRect(left - size * 0.3, line - size, wide + size * 0.6, size * 1.3)
  x.fillStyle = INKS.black; x.fillText(text, left, line); x.restore()
}
/** A drawn or typed signature is ink on nothing, so it can be given another color. */
export function inked(from, color) {
  const c = canvas(from.naturalWidth || from.width, from.naturalHeight || from.height), x = c.getContext('2d')
  x.drawImage(from, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
const loaded = new Map()
const picture = (src) => { if (!loaded.has(src)) { const i = new Image(); i.src = src; loaded.set(src, i.decode().then(() => i)) } return loaded.get(src) }

/** Marks remember how the page lay when they were written, and turn with it. */
export async function paint(x, m, p, k) {
  const pic = m.type === 'picture' ? await picture(m.src) : null, was = shown(p, m.rot), by = (p.rot - m.rot + 360) % 360
  x.save(); x.translate(x.canvas.width / 2, x.canvas.height / 2); x.rotate((by * Math.PI) / 180); x.scale(k, k); x.translate(-was.w / 2, -was.h / 2)
  if (m.type === 'text') { x.font = m.size + 'px ' + FONT; x.fontKerning = 'none'; x.fillStyle = m.color; m.text.split('\n').forEach((l, i) => x.fillText(l, m.x, m.y + m.size * (BASE + i * LINE))) }
  if (pic) x.drawImage(pic, m.x, m.y, m.w, m.h)
  if (m.type === 'check') { x.strokeStyle = m.color; x.lineWidth = m.w * 0.13; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(m.x + 0.1 * m.w, m.y + 0.55 * m.h); x.lineTo(m.x + 0.38 * m.w, m.y + 0.85 * m.h); x.lineTo(m.x + 0.9 * m.w, m.y + 0.15 * m.h); x.stroke() }
  x.restore()
}

/** What make.mjs needs from a browser. */
export const tools = {
  async textPicture(m) {
    const k = 4, x0 = canvas(1, 1).getContext('2d'); x0.font = m.size + 'px ' + FONT
    const lines = m.text.split('\n'), w = Math.max(...lines.map((l) => x0.measureText(l).width)) + 2, h = m.size * LINE * lines.length + m.size * 0.2, c = canvas(w * k, h * k), x = c.getContext('2d')
    x.scale(k, k); x.font = x0.font; x.fillStyle = m.color; lines.forEach((l, i) => x.fillText(l, 0, m.size * (BASE + i * LINE)))
    return { bytes: await toBytes(c, 'image/png'), w, h }
  },
  async smaller(bytes) {
    let b
    try { b = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'none' }) } catch { return null }
    const k = Math.min(1, 1650 / Math.max(b.width, b.height)), c = canvas(b.width * k, b.height * k), x = c.getContext('2d')
    x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close()
    return { bytes: await toBytes(c, 'image/jpeg', 0.72), w: c.width, h: c.height }
  },
}
export const asJpeg = async (p, f, paper, number) => toBytes(await draw(p, f, Math.min(4000, shown(p).w * (200 / 72)), { paper, number }), 'image/jpeg', 0.9)
