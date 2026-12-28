// Writes the PDF. Pages from PDFs are copied whole, so their text stays text. Works in a browser and in Node.
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, StandardFonts, degrees, rgb, LineCapStyle } from './vendor/pdf-lib.min.mjs'
import { INKS } from './core.mjs'
import { openForCopy, copyPages, sweep } from './copy.mjs'
import { bookmarks, keepMarks, writeMarks, pageNumbers, writeNumbers } from './outline.mjs'
export { openForCopy, Locked } from './copy.mjs'

export const LINE = 1.2, BASE = 0.9465 // Arial and Helvetica: where the letters stand inside their line
export const PAPER = { letter: [612, 792], a4: [595.28, 841.89] }

/** Paper for a photo: lying or standing like the photo. 'photo' keeps the photo's own shape. */
export function sheetFor(w, h, paper) {
  const long = Math.max(w, h)
  if (!PAPER[paper]) { const k = Math.min(1, 1440 / long) * 0.75; return { w: w * k, h: h * k, x: 0, y: 0, iw: w * k, ih: h * k } }
  const [a, b] = PAPER[paper], [pw, ph] = w > h ? [b, a] : [a, b], k = Math.min(pw / w, ph / h)
  return { w: pw, h: ph, x: (pw - w * k) / 2, y: (ph - h * k) / 2, iw: w * k, ih: h * k }
}

/** The page number on a page that is w by h as people see it: its letter size and how far its line is above the bottom. */
export function numberSpot(w, h) { const side = Math.min(w, h), size = Math.max(side * 0.018, Math.min(6, side * 0.06)); return { size, up: size * 2 } }

/** The part of a page that a reader shows: the crop box inside the paper. Boxes can be written backwards, and a crop that misses the paper doesn't count. */
function visible(page) {
  const tidy = (b) => ({ x: Math.min(b.x, b.x + b.width), y: Math.min(b.y, b.y + b.height), r: Math.max(b.x, b.x + b.width), t: Math.max(b.y, b.y + b.height) }), m = tidy(page.getMediaBox()), c = tidy(page.getCropBox())
  const x = Math.max(c.x, m.x), y = Math.max(c.y, m.y), r = Math.min(c.r, m.r), t = Math.min(c.t, m.t)
  return r > x && t > y ? { x, y, width: r - x, height: t - y } : { x: m.x, y: m.y, width: m.r - m.x, height: m.t - m.y }
}

// From a point on the page as people see it (from the top left) to the page's own numbers.
function own(box, r, x, y) {
  const { x: x0, y: y0, width: w, height: h } = box
  if (r === 90) return { x: x0 + y, y: y0 + x }
  if (r === 180) return { x: x0 + w - x, y: y0 + y }
  if (r === 270) return { x: x0 + w - y, y: y0 + h - x }
  return { x: x0 + x, y: y0 + h - y }
}
const color = (hex) => rgb(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255))

/** Bookmarks are nice to have: a broken list must not cost anybody the file. */
const maybe = (f) => { try { return f() } catch { return null } }

/**
 * pages: from core.mjs. files: Map of id to { kind: 'pdf' | 'photo', bytes, type, w, h }.
 * tools.textPicture(mark) gives a PNG for letters the built-in font doesn't have.
 * tools.smaller(bytes) gives a smaller JPEG, or null when it can't.
 * number(i) is what stands at the bottom of pages[i], or '' for nothing.
 */
export async function makePdf(pages, files, { paper = 'letter', small = false, title = '', tools = {}, number = () => '', onStep = () => {} } = {}) {
  const out = await PDFDocument.create({ updateMetadata: false })
  const now = new Date()
  out.setCreationDate(now); out.setModificationDate(now); out.setProducer('Free PDF, alithm.dev'); if (title) out.setTitle(title)
  const wanted = new Map(), copies = new Map(), photos = new Map(), pictures = new Map(), marks = []
  let font
  for (const p of pages) if (files.get(p.file).kind === 'pdf') wanted.set(p.file, [...(wanted.get(p.file) || []), p])
  for (const [id, list] of wanted) {
    const from = await openForCopy(files.get(id).bytes, tools)
    const indexes = list.map((p) => p.index), tree = maybe(() => bookmarks(from)) ?? [], numbers = maybe(() => pageNumbers(from)), whole = new Set(indexes).size === from.getPageCount()
    const got = await copyPages(out, from, indexes)
    list.forEach((p, i) => copies.set(p, got[i]))
    for (const m of keepMarks(tree, (n) => got[indexes.indexOf(n)]?.ref, whole)) marks.push(m)
    // Only when it is still the same document: a gap in the numbers would tell that a page was taken out.
    if (numbers && whole && list.length === pages.length && !pages.some((p, i) => number(i)) && indexes.every((n, i) => n === i)) writeNumbers(out, numbers)
  }
  let n = 0
  for (const p of pages) {
    onStep(++n, pages.length)
    const f = files.get(p.file)
    let to
    if (f.kind === 'pdf') { to = out.addPage(copies.get(p)); to.setRotation(degrees((p.base + p.rot) % 360)) }
    else {
      if (!photos.has(p.file)) photos.set(p.file, await (f.type === 'png' ? out.embedPng(f.bytes) : out.embedJpg(f.bytes)))
      const turned = p.base % 180 ? [f.h, f.w] : [f.w, f.h], s = sheetFor(...turned, paper) // base: how the camera was held
      const flat = p.base % 180 ? { w: s.h, h: s.w, iw: s.ih, ih: s.iw } : s
      to = out.addPage([flat.w, flat.h])
      to.drawImage(photos.get(p.file), { x: (flat.w - flat.iw) / 2, y: (flat.h - flat.ih) / 2, width: flat.iw, height: flat.ih })
      to.setRotation(degrees((p.base + p.rot) % 360))
    }
    const label = number(n - 1)
    if (!p.marks.length && !label) continue
    const box = visible(to), u = to.node.lookup(PDFName.of('UserUnit'))?.asNumber?.() || 1 // a very large page can count in bigger steps than points
    if (label) { // before the marks, so what the person wrote stays on top
      font ??= await out.embedFont(StandardFonts.Helvetica)
      const r = (p.base + p.rot) % 360, w = (r % 180 ? box.height : box.width) * u, h = (r % 180 ? box.width : box.height) * u
      const { size, up } = numberSpot(w, h), wide = font.widthOfTextAtSize(label, size), x = (w - wide) / 2, y = h - up, rotate = degrees(r)
      // a little white behind it, so it can be read on a dark scan or photo
      to.drawRectangle({ ...own(box, r, (x - size * 0.3) / u, (y + size * 0.3) / u), width: (wide + size * 0.6) / u, height: (size * 1.3) / u, rotate, color: rgb(1, 1, 1) })
      to.drawText(label, { ...own(box, r, x / u, y / u), size: size / u, font, rotate, color: color(INKS.black) })
    }
    for (const m of p.marks) {
      const r = (p.base + m.rot) % 360, rotate = degrees(r), at = (mx, my) => own(box, r, mx / u, my / u)
      if (m.type === 'text' && m.text.trim()) {
        font ??= await out.embedFont(StandardFonts.Helvetica)
        const lines = m.text.split('\n')
        let fits = true
        try { for (const l of lines) font.encodeText(l) } catch { fits = false }
        if (fits) lines.forEach((l, i) => { if (l) to.drawText(l, { ...at(m.x, m.y + m.size * (BASE + i * LINE)), size: m.size / u, font, rotate, color: color(m.color) }) })
        else {
          const pic = await tools.textPicture(m), img = await out.embedPng(pic.bytes)
          to.drawImage(img, { ...at(m.x, m.y + pic.h), width: pic.w / u, height: pic.h / u, rotate })
        }
      }
      if (m.type === 'picture') {
        if (!pictures.has(m.src)) pictures.set(m.src, await out.embedPng(m.src))
        to.drawImage(pictures.get(m.src), { ...at(m.x, m.y + m.h), width: m.w / u, height: m.h / u, rotate })
      }
      if (m.type === 'check') {
        const l = (a, b, c, d) => to.drawLine({ start: at(m.x + a * m.w, m.y + b * m.h), end: at(m.x + c * m.w, m.y + d * m.h), thickness: (m.w * 0.13) / u, color: color(m.color), lineCap: LineCapStyle.Round })
        l(0.1, 0.55, 0.38, 0.85); l(0.38, 0.85, 0.9, 0.15)
      }
    }
  }
  writeMarks(out, marks)
  if (small && tools.smaller) await shrink(out, tools.smaller)
  await sweep(out)
  return out.save({ useObjectStreams: true, objectsPerTick: 1500 })
}

/** Big photos inside the PDF are made smaller. Text and drawings are left alone. */
async function shrink(doc, smaller) {
  await doc.flush()
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream)) continue
    const get = (k) => o.dict.lookup(PDFName.of(k)), name = (v) => v?.asString?.() ?? v?.toString?.()
    if (name(get('Subtype')) !== '/Image' || name(get('Filter')) !== '/DCTDecode' || get('Decode') || o.dict.has(PDFName.of('ImageMask'))) continue
    if (o.dict.has(PDFName.of('Mask')) || (get('SMask')?.dict ?? get('SMask'))?.has?.(PDFName.of('Matte'))) continue // its colors and its mask belong together
    const cs = get('ColorSpace'), rgbLike = name(cs) === '/DeviceRGB' || (cs?.size?.() === 2 && name(cs.lookup(0)) === '/ICCBased' && String(cs.lookup(1)?.dict?.get(PDFName.of('N'))) === '3')
    if (!rgbLike || o.contents.length < 40000) continue
    const got = await smaller(o.contents)
    if (!got || got.bytes.length > o.contents.length * 0.9) continue
    const dict = o.dict.clone(doc.context)
    dict.set(PDFName.of('Width'), PDFNumber.of(got.w)); dict.set(PDFName.of('Height'), PDFNumber.of(got.h)); dict.set(PDFName.of('Length'), PDFNumber.of(got.bytes.length))
    doc.context.assign(ref, PDFRawStream.of(dict, got.bytes))
  }
}
