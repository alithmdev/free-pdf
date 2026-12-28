// Bookmarks and the page numbers of the original. Only what belongs to a page that stays comes along: the title of a page that was taken out is gone with it.
import { PDFName, PDFArray, PDFDict, PDFNumber, PDFString, PDFHexString, PDFRef } from './vendor/pdf-lib.min.mjs'
import { names } from './copy.mjs'

const N = (s) => PDFName.of(s), text = (v) => { try { return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '' } catch { return '' } }
const number = (v) => (v instanceof PDFNumber ? v.asNumber() : undefined)

/** The bookmarks of a PDF as a plain tree, read before its pages are copied. page is the number of the page, or -1. */
export function bookmarks(doc) {
  const c = doc.context, root = doc.catalog.lookup(N('Outlines')), seen = new Set(); if (!(root instanceof PDFDict)) return []
  const byName = names(doc), page = new Map(doc.getPages().map((p, i) => [p.ref, i]))
  const place = (raw) => {
    let to = raw instanceof PDFArray ? raw : byName.get(raw instanceof PDFName ? raw.asString().slice(1) : text(raw)); if (to instanceof PDFDict) to = to.lookup(N('D'))
    if (!(to instanceof PDFArray) || !to.size()) return { page: -1 }
    let at = to.get(0); const part = c.lookup(at); if (part instanceof PDFDict && part.has(N('Pg'))) at = part.get(N('Pg')) // a chapter instead of a page
    return { page: at instanceof PDFRef ? page.get(at) ?? -1 : number(at) ?? -1, view: to.asArray().slice(1).map((_, i) => { const v = to.lookup(i + 1); return v instanceof PDFName ? v : number(v) ?? null }) }
  }
  const level = (parent, deep) => {
    const got = []
    for (let o = parent.lookup(N('First')); o instanceof PDFDict && !seen.has(o) && deep < 60; o = o.lookup(N('Next'))) {
      seen.add(o)
      const act = o.lookup(N('A')), jump = act instanceof PDFDict && String(act.lookup(N('S'))), color = o.lookup(N('C')), rgb = color instanceof PDFArray && color.size() === 3 ? [0, 1, 2].map((i) => number(color.lookup(i))) : null
      got.push({ title: text(o.lookup(N('Title'))), ...place(o.lookup(N('Dest')) ?? (jump === '/GoTo' ? act.lookup(N('D')) : undefined)), web: jump === '/URI' ? text(act.lookup(N('URI'))) : '', folded: number(o.lookup(N('Count'))) < 0, color: rgb?.every(Number.isFinite) ? rgb : null, style: number(o.lookup(N('F'))), kids: level(o, deep + 1) })
    }
    return got
  }
  return level(root, 0)
}

/** What is left of the tree. to(page) gives the new page, or nothing. whole: no page of this file was taken out. */
export function keepMarks(tree, to, whole) {
  return tree.flatMap((m) => {
    const kids = keepMarks(m.kids, to, whole), own = to(m.page)
    if (!own && !kids.length && !(whole && (m.web || m.page < 0) && m.title)) return []
    return [{ ...m, kids, goal: own ?? kids.find((k) => k.goal)?.goal, view: own ? m.view : ['Fit'] }]
  })
}

/** Writes the bookmarks into the new PDF. */
export function writeMarks(doc, tree) {
  if (!tree.length) return
  const c = doc.context, root = c.nextRef()
  const level = (list, parent) => {
    const refs = list.map(() => c.nextRef()); let seen = 0
    list.forEach((m, i) => {
      const o = c.obj({ Title: PDFHexString.fromText(m.title), Parent: parent }), kids = m.kids.length ? level(m.kids, refs[i]) : null
      if (i) o.set(N('Prev'), refs[i - 1]); if (i < refs.length - 1) o.set(N('Next'), refs[i + 1])
      if (kids) { o.set(N('First'), kids.first); o.set(N('Last'), kids.last); o.set(N('Count'), PDFNumber.of(m.folded ? -kids.seen : kids.seen)) }
      if (m.goal) o.set(N('Dest'), c.obj([m.goal, ...m.view])); else if (m.web) o.set(N('A'), c.obj({ S: 'URI', URI: PDFString.of(m.web.replace(/[\\()]/g, '\\$&')) }))
      if (m.color) o.set(N('C'), c.obj(m.color)); if (m.style) o.set(N('F'), PDFNumber.of(m.style))
      c.assign(refs[i], o); seen += 1 + (kids && !m.folded ? kids.seen : 0)
    })
    return { first: refs[0], last: refs.at(-1), seen }
  }
  const all = level(tree, root); c.assign(root, c.obj({ Type: 'Outlines', First: all.first, Last: all.last, Count: all.seen })); doc.catalog.set(N('Outlines'), root)
}

/** How a PDF numbers its own pages, like iv or A-12: [first page, style, words before, start], or null. */
export function pageNumbers(doc) {
  const root = doc.catalog.lookup(N('PageLabels')), got = [], seen = new Set()
  const walk = (node) => {
    if (!(node instanceof PDFDict) || seen.has(node)) return
    seen.add(node); const nums = node.lookup(N('Nums')), kids = node.lookup(N('Kids'))
    if (nums instanceof PDFArray) for (let i = 0; i + 1 < nums.size(); i += 2) { const at = number(nums.lookup(i)), o = nums.lookup(i + 1); if (at >= 0 && o instanceof PDFDict) got.push([at, o.lookup(N('S')), text(o.lookup(N('P'))), number(o.lookup(N('St'))) ?? 1]) }
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i))
  }
  walk(root); return got.length ? got.sort((a, b) => a[0] - b[0]) : null
}

/** The same numbers in the new PDF, which has the same pages. */
export function writeNumbers(doc, list) {
  const nums = []
  for (const [at, style, before, start] of new Map(list.map((l) => [l[0], l])).values()) { const o = doc.context.obj({ St: start }); if (style instanceof PDFName) o.set(N('S'), style); if (before) o.set(N('P'), PDFHexString.fromText(before)); nums.push(at, o) }
  doc.catalog.set(N('PageLabels'), doc.context.obj({ Nums: nums }))
}
