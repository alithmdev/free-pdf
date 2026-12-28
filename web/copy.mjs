// Takes pages out of a PDF: only what the person chose comes along. Links find their page again, and answers in a form become part of the page.
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFStream, PDFRawStream, PDFRef, PDFString, PDFHexString, PDFTextField, PDFDropdown, PDFOptionList, StandardFonts, degrees, decodePDFRawStream, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } from './vendor/pdf-lib.min.mjs'

const N = (s) => PDFName.of(s), GONE = N('FreePdfPage'), LAYERS = N('FreePdfLayers')
export class Locked extends Error {}

/** Open the PDF for copying. Filled-in form fields become part of the page, so they can't get lost. */
export async function openForCopy(bytes, tools = {}) {
  const load = () => PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false, parseSpeed: 1500 })
  let doc, later = []
  try { doc = await load() } catch (e) { if (/encrypted/i.test(e.message)) throw new Locked('locked'); throw e }
  if (doc.catalog.has(N('AcroForm'))) try { later = await settle(doc, tools) } catch {} // a form that can't be read: what its boxes look like is still on the page
  for (const p of doc.getPages()) flatten(doc.context, p)
  for (const draw of later) await draw()
  return doc
}

/** What the field answers counts for a tick box or a choice that doesn't say its state itself, or when the file asks for it. */
function state(field, widgets, redraw) {
  const v = field.acroField.getValue?.(); if (!(v instanceof PDFName)) return
  const has = (w) => { const n = w.dict.lookup(N('AP'))?.lookup?.(N('N')); return n instanceof PDFDict ? n.has(v) : widgets.length === 1 }, known = v === N('Off') || widgets.some(has)
  for (const w of widgets) if (!w.dict.has(N('AS')) || (redraw && known)) if (w.dict.has(N('AP')) || widgets.length === 1) w.dict.set(N('AS'), has(w) ? v : N('Off'))
}

/** A tick box whose look is no drawing at all, or one without a size. Readers draw such a box themselves. */
const broken = (w) => { const n = w.dict.lookup(N('AP'))?.lookup?.(N('N')); return n instanceof PDFDict && [w.dict.get(N('AS')), N('Off')].some((k) => { const v = k && n.lookup(k); return v !== undefined && !(v instanceof PDFStream && v.dict.has(N('BBox'))) }) }

/** Gives every answer a look that can be drawn. Gives back what has to be drawn once the boxes are part of the page. */
async function settle(doc, tools) {
  const form = doc.getForm(), c = doc.context, later = [], redraw = String(form.acroForm.dict.lookup(N('NeedAppearances'))) === 'true'
  let font
  for (const field of form.getFields()) try { // one bad field must not cost the others their answers
    const text = field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList, widgets = field.acroField.getWidgets()
    if (field.updateAppearances && ((redraw && text) || widgets.some((w) => !w.dict.has(N('AP')) && !w.dict.has(N('AS'))))) {
      try { font ??= await doc.embedFont(StandardFonts.Helvetica); field.updateAppearances(font) } catch {
        const pics = text ? widgets.map((w) => picture(doc, field, w, tools)).filter(Boolean) : []
        if (pics.length) { later.push(...pics); field.acroField.dict.delete(N('V')); try { field.updateAppearances(font) } catch { widgets.forEach((w) => w.dict.delete(N('AP'))) } } // the empty box, with its frame
      }
    }
    if (!text && field.acroField.getValue) state(field, widgets, redraw) // tick boxes and choices
    if (!text && field.updateAppearances && widgets.some(broken)) field.updateAppearances()
    for (const w of widgets) if (!w.dict.has(N('AP')) && String(w.dict.lookup(N('AS')) ?? '/Off') !== '/Off') w.setNormalAppearance(tick(c, w.getRectangle(), (field.acroField.getFlags?.() ?? 0) & 32768))
  } catch {}
  return later
}

const notes = (page) => { const l = page.node.lookup(N('Annots')); return l instanceof PDFArray ? l : undefined }
const numbers = (a, n) => { const l = a instanceof PDFArray ? a.asArray().map((_, i) => a.lookup(i)?.asNumber?.()) : []; return l.length === n && l.every(Number.isFinite) ? l : null }
const upright = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]
/** The boxes of a form become part of their page, as a reader shows them. A hidden one is not drawn. */
function flatten(c, page) {
  const annots = notes(page), rest = []; if (!annots) { page.node.delete(N('Annots')); return }
  for (let k = 0; k < annots.size(); k++) {
    const a = annots.lookup(k); if (!(a instanceof PDFDict)) continue
    if (String(a.lookup(N('Subtype'))) !== '/Widget') { rest.push(annots.get(k)); continue }
    const looks = a.lookup(N('AP')), flags = a.lookup(N('F'))?.asNumber?.() ?? 0, rect = numbers(a.lookup(N('Rect')), 4)
    if (!(looks instanceof PDFDict) || flags & 34 || !rect) continue
    let ref = looks.get(N('N')); if (c.lookup(ref) instanceof PDFDict) ref = c.lookup(ref).get(a.lookup(N('AS')) ?? N('Off'))
    const look = c.lookup(ref); if (!(ref instanceof PDFRef) || !(look instanceof PDFStream)) continue
    look.dict.set(N('Subtype'), N('Form')); if (a.has(N('OC')) && !look.dict.has(N('OC'))) look.dict.set(N('OC'), a.get(N('OC')))
    const [x, y, r, t] = upright(rect), box = numbers(look.dict.lookup(N('BBox')), 4) ?? [0, 0, r - x, t - y], m = numbers(look.dict.lookup(N('Matrix')), 6) ?? [1, 0, 0, 1, 0, 0]
    const at = [[0, 1], [2, 1], [0, 3], [2, 3]].map(([i, j]) => [m[0] * box[i] + m[2] * box[j] + m[4], m[1] * box[i] + m[3] * box[j] + m[5]]), left = Math.min(...at.map((p) => p[0])), low = Math.min(...at.map((p) => p[1])), w = Math.max(...at.map((p) => p[0])) - left, h = Math.max(...at.map((p) => p[1])) - low
    if (!(w > 0 && h > 0)) continue
    const sx = (r - x) / w, sy = (t - y) / h
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, x - left * sx, y - low * sy), drawObject(page.node.newXObject('Box', ref)), popGraphicsState())
  }
  page.node.set(N('Annots'), c.obj(rest))
}

/** A ticked box that leaves the drawing to the reader: a check mark, or a dot for one choice of several. */
function tick(c, { width: w, height: h }, dot) {
  const s = Math.min(w, h), x = (w - s) / 2, y = (h - s) / 2, at = (a, b) => `${(x + a * s).toFixed(2)} ${(y + b * s).toFixed(2)}`
  return c.register(c.stream(dot ? `1 J ${(s * 0.5).toFixed(2)} w ${at(0.5, 0.5)} m ${at(0.5, 0.5)} l S` : `1 J 1 j ${(s * 0.11).toFixed(2)} w ${at(0.22, 0.48)} m ${at(0.42, 0.25)} l ${at(0.8, 0.77)} l S`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h] }))
}

/** An answer in letters the built-in font doesn't have. Gives what draws it once the boxes are part of the page. */
function picture(doc, field, w, tools) {
  const value = field.acroField.dict.lookup(N('V')), text = value instanceof PDFString || value instanceof PDFHexString ? value.decodeText().replace(/\r\n?/g, '\n') : '', page = doc.getPages().find((p) => notes(p)?.asArray().some((a) => doc.context.lookup(a) === w.dict)), flags = w.dict.lookup(N('F'))?.asNumber?.() ?? 0
  if (!text.trim() || !page || !tools.textPicture || flags & 34) return null
  const { x, y, width, height } = w.getRectangle(), r = w.getAppearanceCharacteristics()?.getRotation() ?? 0, [long, high] = r % 180 ? [height, width] : [width, height], many = field.isMultiline?.()
  let size = +/([\d.]+)\s+Tf/.exec(field.acroField.getDefaultAppearance?.() ?? '')?.[1] || Math.min(12, high * 0.7), lines = [text]
  const wrap = () => { const most = Math.max(4, Math.floor(long / (size * 0.5))); return text.split('\n').flatMap((l) => l.match(new RegExp(`.{1,${most}}(?:\\s|$)|.{1,${most}}`, 'gu')) ?? ['']) }
  if (many) for (lines = wrap(); size > 4 && lines.length * size * 1.2 > high - 4;) { size = Math.max(4, size - 0.5); lines = wrap() }
  return async () => {
    const pic = await tools.textPicture({ type: 'text', text: lines.join('\n'), size, color: '#111111' }), k = Math.min(1, (long - 4) / pic.w, high / pic.h), pw = pic.w * k, ph = pic.h * k, up = many ? high - ph - 2 : (high - ph) / 2
    const at = { 0: [x + 2, y + up], 90: [x + width - up, y + 2], 180: [x + width - 2, y + height - up], 270: [x + up, y + height - 2] }[r] ?? [x + 2, y + up]
    page.drawImage(await doc.embedPng(pic.bytes), { x: at[0], y: at[1], width: pw, height: ph, rotate: degrees(r) })
  }
}

/** Where a link by name leads: the names of the file, as a Map. */
export function names(doc) {
  const found = new Map(), seen = new Set(), text = (k) => (k instanceof PDFName ? k.asString().slice(1) : k?.decodeText?.()), old = doc.catalog.lookup(N('Dests'))
  if (old instanceof PDFDict) for (const [k, v] of old.entries()) found.set(text(k), doc.context.lookup(v))
  const walk = (node) => {
    if (!(node instanceof PDFDict) || seen.has(node)) return
    seen.add(node); const list = node.lookup(N('Names')), kids = node.lookup(N('Kids'))
    if (list instanceof PDFArray) for (let i = 0; i + 1 < list.size(); i += 2) found.set(text(list.lookup(i)), list.lookup(i + 1))
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i))
  }
  const all = doc.catalog.lookup(N('Names')); if (all instanceof PDFDict) walk(all.lookup(N('Dests')))
  return found
}

const SHORT = { Fl: 'FlateDecode', LZW: 'LZWDecode', A85: 'ASCII85Decode', AHx: 'ASCIIHexDecode', RL: 'RunLengthDecode' }
/** Some files write the names of the packing short. */
function long(s) {
  const f = s.dict.lookup(N('Filter')), full = (v) => N(SHORT[v.asString().slice(1)] ?? v.asString().slice(1)), dict = s.dict.clone()
  if (f instanceof PDFName) dict.set(N('Filter'), full(f)); else if (f instanceof PDFArray) dict.set(N('Filter'), s.dict.context.obj(f.asArray().map((_, i) => full(f.lookup(i)))))
  return PDFRawStream.of(dict, s.contents)
}
const WORD = /\/([^\0\t\n\f\r ()<>[\]{}/%]+)((?:[\0\t\n\f\r ]|%[^\r\n]*[\r\n])+Do(?![^\0\t\n\f\r ()<>[\]{}/%]))?/g
/** Drawing orders as text, or null when nobody can read them. */
function read(streams) {
  try {
    return streams.map((s) => {
      const b = s.getUnencodedContents?.() ?? decodePDFRawStream(long(s)).decode(); let t = ''
      for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode.apply(null, b.subarray(i, i + 8192))
      return t
    }).join('\n')
  } catch { return null }
}

/**
 * Pages often share one list of pictures, letters and so on, and it would bring the pictures of a page that stays behind.
 * So the owner gets a list of its own with only what its drawing orders name. Gives the forms that use the list of whoever draws them.
 */
function trim(owner, res, start, done) {
  const drawn = new Set(), said = new Set(), borrowed = new Set(), todo = [...start], mine = res.clone(), c = owner.context, lists = ['XObject', 'Font', 'Pattern', 'Shading', 'ExtGState', 'Properties'].map((k) => [k, res.lookup(N(k))]).filter(([, l]) => l instanceof PDFDict)
  let every = false
  const has = (kind, k) => every || (kind === 'XObject' ? drawn : said).has(k)
  while (todo.length) {
    for (const t of todo.splice(0).map(read)) if (t === null) every = true; else for (const m of t.matchAll(WORD)) { said.add(N(m[1])); if (m[2]) drawn.add(N(m[1])) }
    for (const [kind, list] of lists) for (const [k, v] of list.entries()) if (has(kind, k)) for (const s of inside(c.lookup(v), done)) if (!borrowed.has(s)) { borrowed.add(s); todo.push([s]) }
  }
  for (const [kind, list] of lists) { const own = c.obj({}); for (const [k, v] of list.entries()) if (has(kind, k)) own.set(k, v); mine.set(N(kind), own) }
  owner.set(N('Resources'), mine)
  return borrowed
}

/** The same for what is drawn: a form, a pattern, letters that are drawings, or a mask. */
function inside(o, done) {
  if (done.has(o)) return done.get(o)
  const d = o instanceof PDFStream ? o.dict : o; if (!(d instanceof PDFDict)) return []
  done.set(o, [])
  const mask = d.lookup(N('SMask')), chars = d.lookup(N('CharProcs')), res = d.lookup(N('Resources'))
  const own = chars instanceof PDFDict ? chars.values().map((v) => d.context.lookup(v)).filter((v) => v instanceof PDFStream) : o instanceof PDFStream && (res || String(d.lookup(N('Subtype'))) === '/Form') ? [o] : []
  const got = mask instanceof PDFDict ? inside(mask.lookup(N('G')), done) : own.length && res instanceof PDFDict ? [...trim(d, res, own.map((s) => [s]), done)] : own
  done.set(o, got); return got
}

/** The looks of a note or a link. */
function looks(a) {
  const list = [], add = (v) => { if (v instanceof PDFStream) list.push(v); else if (v instanceof PDFDict) for (const x of v.values()) if (a.context.lookup(x) instanceof PDFStream) list.push(a.context.lookup(x)) }
  const ap = a.lookup(N('AP')); if (ap instanceof PDFDict) for (const v of ap.values()) add(a.context.lookup(v)); add(a.lookup(N('MK'))); return list
}

/** Goes through what a link or a page does, step by step. fix(array) says whether the page it leads to is there. */
function steps(act, fix, seen = new Set()) {
  if (!(act instanceof PDFDict) || seen.has(act)) return null
  seen.add(act)
  const next = act.lookup(N('Next')), list = (next instanceof PDFArray ? next.asArray().map((_, i) => next.lookup(i)) : [next]).map((n) => steps(n, fix, seen)).filter(Boolean)
  if (list.length) act.set(N('Next'), list.length > 1 ? act.context.obj(list) : list[0]); else act.delete(N('Next'))
  if (String(act.lookup(N('S'))) !== '/GoTo') return act
  const to = fix(act.lookup(N('D'))); act.delete(N('SD')); if (to) act.set(N('D'), to)
  return to ? act : list[0] ?? null
}
/** Every place on a page or a note that can lead to a page. Gives false for a link that leads nowhere any more. */
function lead(o, fix) {
  const act = o.lookup(N('A')), more = o.lookup(N('AA')); let ok = true
  if (act instanceof PDFDict) { const a = steps(act, fix); if (a) o.set(N('A'), a); else { o.delete(N('A')); ok = false } }
  if (more instanceof PDFDict) for (const k of more.keys()) { const a = steps(more.lookup(k), fix); if (a) more.set(k, a); else more.delete(k) }
  if (o.has(N('Dest'))) { const to = fix(o.lookup(N('Dest'))); if (to) o.set(N('Dest'), to); else { o.delete(N('Dest')); ok = false } }
  return ok
}
const link = (a) => String(a.lookup(N('Subtype'))) === '/Link'
const each = (page, f) => { const l = notes(page); for (let k = (l?.size() ?? 0) - 1; k >= 0; k--) f(l.lookup(k), l, k) }

/**
 * Copies pages from one PDF into another. A link or a note can point at a page that stays behind, and copying would take that page along, unseen.
 * So every page, every note on a page that stays, and every field of a form is a mere sign while the copying runs. Afterwards the signs become the new pages or nothing.
 */
export async function copyPages(out, from, indexes) {
  const pages = from.getPages(), byName = names(from), c = from.context, keep = new Set(indexes), done = new Map(), stay = new Set()
  const goal = (raw) => {
    let to = raw instanceof PDFArray ? raw : byName.get(raw instanceof PDFName ? raw.asString().slice(1) : raw?.decodeText?.()); if (to instanceof PDFDict) to = to.lookup(N('D'))
    if (!(to instanceof PDFArray) || !to.size()) return null
    to = to.clone(); const part = to.lookup(0); if (part instanceof PDFDict && part.has(N('Pg'))) to.set(0, part.get(N('Pg'))) // a chapter instead of a page
    return to
  }
  for (const i of keep) {
    const node = pages[i].node, res = node.Resources(), drawn = node.Contents(), views = [], less = keep.size < pages.length
    node.delete(N('B')); lead(node, goal)
    if (less) { node.delete(N('PieceInfo')); node.delete(N('DPart')) } // what a drawing program or a printer noted can hold the whole file
    each(pages[i], (a, l, k) => { stay.add(l.get(k)); if (!(a instanceof PDFDict)) return; if (!lead(a, goal) && link(a)) { l.remove(k); return } views.push(...looks(a)) })
    const lent = less ? views.flatMap((s) => inside(s, done)) : []
    if (less && res instanceof PDFDict) trim(node, res, [drawn instanceof PDFArray ? drawn.asArray().map((_, k) => drawn.lookup(k)).filter((s) => s instanceof PDFStream) : drawn ? [drawn] : [], ...lent.map((s) => [s])], done)
  }
  const shown = from.catalog.lookup(N('OCProperties'))
  if (shown instanceof PDFDict) pages[indexes[0]].node.set(LAYERS, shown) // it travels with the first page, so that both keep meaning the same layers
  const gone = () => c.obj({ FreePdfPage: -1 })
  pages.forEach((p, i) => { if (!keep.has(i)) for (const ref of notes(p)?.asArray() ?? []) if (ref instanceof PDFRef && !stay.has(ref)) c.assign(ref, gone()) })
  for (const [ref, o] of c.enumerateIndirectObjects()) if (o instanceof PDFDict && (o.has(N('FT')) || String(o.get(N('Subtype'))) === '/Widget' || (o.has(N('Kids')) && o.has(N('T'))))) c.assign(ref, gone())
  pages.forEach((p, i) => c.assign(p.ref, c.obj({ FreePdfPage: i })))
  const got = await out.copyPages(from, indexes), first = new Map(), signs = new Map()
  indexes.forEach((n, i) => { if (!first.has(n)) first.set(n, got[i].ref) })
  for (const [ref, o] of out.context.enumerateIndirectObjects()) if (o instanceof PDFDict && o.has(GONE)) signs.set(ref, first.get(o.get(GONE).asNumber()))
  const there = (to) => { const p = to?.get?.(0); if (signs.get(p)) to.set(0, signs.get(p)); else if (signs.has(p)) return null; return to }
  for (const page of got) {
    lead(page.node, there)
    each(page, (a, l, k) => { if (!(a instanceof PDFDict) || (!lead(a, there) && link(a))) l.remove(k); else if (signs.has(a.get(N('P')))) a.delete(N('P')) })
    // Copies of one page share the list of what is drawn on it. Each gets its own, so writing on one leaves the others alone.
    const drawn = page.node.Contents(); if (drawn instanceof PDFArray) page.node.set(N('Contents'), drawn.clone(out.context))
  }
  const list = got[0].node.lookup(LAYERS); for (const p of got) p.node.delete(LAYERS)
  if (list instanceof PDFDict) keepLayers(out, got, list)
  if (signs.size) for (const [, o] of out.context.enumerateIndirectObjects()) forget(o instanceof PDFStream ? o.dict : o, signs)
  for (const ref of signs.keys()) out.context.delete(ref)
  return got
}

/** Everything that can be reached from here. */
function reach(c, start) {
  const used = new Set(), walk = [...start], add = (list) => { for (const v of list) if (v instanceof PDFRef || v instanceof PDFDict || v instanceof PDFArray || v instanceof PDFStream) walk.push(v) }
  while (walk.length) {
    const o = walk.pop()
    if (o instanceof PDFRef) { if (!used.has(o)) { used.add(o); add([c.lookup(o)]) } }
    else if (o instanceof PDFDict) add(o.values()); else if (o instanceof PDFStream) add(o.dict.values()); else if (o instanceof PDFArray) add(o.asArray())
  }
  return used
}
/** Before saving: what no page uses is not written. */
export async function sweep(doc) {
  await doc.flush(); const c = doc.context, used = reach(c, Object.values(c.trailerInfo).filter(Boolean))
  for (const [ref] of c.enumerateIndirectObjects()) if (!used.has(ref)) c.delete(ref)
}

/** Whatever else still points at a page that stayed behind lets go of it. */
function forget(o, signs) {
  if (o instanceof PDFDict) for (const [k, v] of o.entries()) { if (signs.has(v)) o.delete(k); else if (v instanceof PDFDict || v instanceof PDFArray) forget(v, signs) }
  else if (o instanceof PDFArray) for (let i = o.size() - 1; i >= 0; i--) { const v = o.get(i); if (signs.has(v)) o.remove(i); else if (v instanceof PDFDict || v instanceof PDFArray) forget(v, signs) }
}

/** A layer the author switched off must stay off. Without this list every reader would show it. */
function keepLayers(out, pages, list) {
  const c = out.context, used = reach(c, pages.map((p) => p.node))
  const refs = (d, k) => { const a = d?.lookup?.(N(k)); return a instanceof PDFArray ? a.asArray() : [] }, every = refs(list, 'OCGs'), ours = every.filter((r) => used.has(r)), how = list.lookup(N('D'))
  if (!ours.length) return
  const on = new Set(refs(how, 'ON')), off = new Set(refs(how, 'OFF')), none = String(how?.lookup?.(N('BaseState'))) === '/OFF', hidden = ours.filter((r) => off.has(r) || (none && !on.has(r)))
  let all = out.catalog.lookup(N('OCProperties')); if (!all) { all = c.obj({ OCGs: [], D: { OFF: [], Order: [] } }); out.catalog.set(N('OCProperties'), all) }
  const d = all.lookup(N('D')); for (const [a, more] of [[all.lookup(N('OCGs')), ours], [d.lookup(N('OFF')), hidden], [d.lookup(N('Order')), ours]]) more.forEach((r) => a.push(r))
}
