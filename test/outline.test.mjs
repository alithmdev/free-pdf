// Bookmarks and the page numbers of the original come along, but never those of a page that was taken out.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as lib from '../web/vendor/pdf-lib.min.mjs'
import { makePdf } from '../web/make.mjs'
import { page } from '../web/core.mjs'
const { PDFDocument, PDFName, PDFString, PDFHexString, PDFArray } = lib, N = (s) => PDFName.of(s)

/** A PDF with bookmarks: [title, page or null, kids, more]. */
async function book(pages, tree, set = () => {}) {
  const d = await PDFDocument.create(), c = d.context; for (let i = 0; i < pages; i++) d.addPage([600, 800])
  const level = (list, parent) => { const refs = list.map(() => c.nextRef()); list.forEach(([title, to, kids = [], more = {}], i) => { const o = c.obj({ Title: PDFHexString.fromText(title), Parent: parent, ...(to === null ? {} : { Dest: [d.getPage(to).ref, 'XYZ', 0, 700, 0] }), ...more }); if (i) o.set(N('Prev'), refs[i - 1]); if (refs[i + 1]) o.set(N('Next'), refs[i + 1]); if (kids.length) { const k = level(kids, refs[i]); o.set(N('First'), k[0]); o.set(N('Last'), k.at(-1)); if (!more.Count) o.set(N('Count'), c.obj(kids.length)) } c.assign(refs[i], o) }); return refs }
  if (tree) { const root = c.nextRef(), refs = level(tree, root); c.assign(root, c.obj({ Type: 'Outlines', First: refs[0], Last: refs.at(-1), Count: refs.length })); d.catalog.set(N('Outlines'), root) }
  await set(d, c); return { kind: 'pdf', bytes: await d.save() }
}
const P = (f, i, more = {}) => ({ ...page(f, i, 600, 800), ...more })
const make = async (pages, files, more) => PDFDocument.load(await makePdf(pages, new Map(Object.entries(files)), more), { updateMetadata: false })
/** The bookmarks as a reader sees them: [title, number of the page, kids]. Checks the chain on the way. */
function read(d) {
  const root = d.catalog.lookup(N('Outlines')); if (!root) return null
  const pages = d.getPages().map((p) => p.ref), level = (o, ref) => {
    const got = []; let at = o.get(N('First')), before
    while (at) { const x = d.context.lookup(at), to = x.lookup(N('Dest')); assert.equal(x.get(N('Parent')), ref); assert.equal(x.get(N('Prev')), before); const kids = level(x, at); got.push([x.lookup(N('Title')).decodeText(), to ? pages.indexOf(to.get(0)) : null, ...(kids.length ? [kids] : [])]); before = at; at = x.get(N('Next')) }
    assert.equal(o.get(N('Last')), before); return got
  }
  return level(root, d.catalog.get(N('Outlines')))
}
const tree = [['Cover', 0], ['Part one, Łódź 山', 1, [['First', 1], ['Second', 2, [['Deep', 3]]]]], ['End', 4]]

test('bookmarks come along and find their pages after sorting', async () => {
  const a = await book(5, tree), out = await make([4, 3, 2, 1, 0].map((i) => P('a', i)), { a })
  assert.deepEqual(read(out), [['Cover', 4], ['Part one, Łódź 山', 3, [['First', 3], ['Second', 2, [['Deep', 1]]]]], ['End', 0]])
  const first = out.context.lookup(out.catalog.lookup(N('Outlines')).get(N('First'))).lookup(N('Dest')); assert.equal(String(first.get(1)), '/XYZ'); assert.equal(first.get(3).asNumber(), 700)
})

test('the name of a page that was taken out goes with it, a heading over pages that stay is kept', async () => {
  const a = await book(5, tree)
  assert.deepEqual(read(await make([P('a', 0), P('a', 3)], { a })), [['Cover', 0], ['Part one, Łódź 山', 1, [['Second', 1, [['Deep', 1]]]]]])
  assert.deepEqual(read(await make([P('a', 4)], { a })), [['End', 0]]); assert.equal(read(await make([P('a', 0)], { a: await book(2, [['Only the other', 1]]) })), null); assert.equal(read(await make([P('a', 0)], { a: await book(1) })), null)
})

test('files put together keep their bookmarks one after the other, a page used twice counts once', async () => {
  const a = await book(2, [['A1', 0], ['A2', 1]]), b = await book(1, [['B1', 0]]), out = await make([P('b', 0), P('a', 1), P('a', 0), P('a', 1)], { a, b }); assert.deepEqual(read(out), [['B1', 0], ['A1', 2], ['A2', 1]])
})

test('bookmarks by name, by a jump, to the web, folded, colored', async () => {
  const a = await book(3, [['Named', null, [], { Dest: PDFString.of('there') }], ['Jump', null, [], { A: 0 }], ['Web', null, [], { A: 1 }], ['Folded', 0, [['In it', 1], ['Too', 2]], { Count: -2, C: [1, 0, 0], F: 2 }]], (d, c) => {
    d.catalog.set(N('Names'), c.obj({ Dests: { Names: [PDFString.of('there'), c.obj({ D: [d.getPage(2).ref, 'Fit'] })] } }))
    for (const [, o] of c.enumerateIndirectObjects()) { const n = o.get?.(N('A')); if (n) o.set(N('A'), c.obj(n.asNumber() ? { S: 'URI', URI: PDFString.of('https://example.com') } : { S: 'GoTo', D: [d.getPage(1).ref, 'Fit'] })) }
  })
  const out = await make([P('a', 0), P('a', 1), P('a', 2)], { a }), items = out.context.enumerateIndirectObjects().map(([, o]) => o).filter((o) => o.has?.(N('Title')) && o.has(N('Parent'))), by = (t) => items.find((o) => o.lookup(N('Title')).decodeText() === t)
  assert.deepEqual(read(out), [['Named', 2], ['Jump', 1], ['Web', null], ['Folded', 0, [['In it', 1], ['Too', 2]]]]); assert.match(String(by('Web').lookup(N('A'))), /example\.com/)
  assert.equal(by('Folded').get(N('Count')).asNumber(), -2); assert.equal(String(by('Folded').lookup(N('C'))), '[ 1 0 0 ]'); assert.equal(by('Folded').get(N('F')).asNumber(), 2); assert.equal(out.catalog.lookup(N('Outlines')).get(N('Count')).asNumber(), 4)
  assert.deepEqual(read(await make([P('a', 1)], { a })), [['Jump', 0], ['Folded', 0, [['In it', 0]]]], 'a web address stays only with the whole file')
})

test('broken bookmarks cost nobody the file', async () => {
  const loop = await book(2, [['One', 0], ['Two', 1]], (d, c) => { const root = d.catalog.lookup(N('Outlines')); c.lookup(root.get(N('Last'))).set(N('Next'), root.get(N('First'))); c.lookup(root.get(N('First'))).set(N('First'), d.catalog.get(N('Outlines'))) })
  assert.equal((await make([P('a', 0), P('a', 1)], { a: loop })).getPageCount(), 2)
  for (const bad of [(d, c) => c.obj({ First: 7 }), (d, c) => c.obj([1]), (d, c) => c.obj({ First: { Title: 3, Dest: ['x'] } })]) assert.equal((await make([P('a', 0)], { a: await book(1, null, (d, c) => d.catalog.set(N('Outlines'), bad(d, c))) })).getPageCount(), 1)
  const long = await book(1, Array.from({ length: 5000 }, (_, i) => ['Line ' + i, 0])); assert.equal(read(await make([P('a', 0)], { a: long })).length, 5000)
})

const labels = (d) => { const l = d.catalog.lookup(N('PageLabels'))?.lookup(N('Nums')); return l && l.asArray().map((v, i) => { const x = l.lookup(i); return x.asNumber ? x.asNumber() : ['S', 'P', 'St'].map((k) => x.lookup(N(k))).map((v) => (v instanceof PDFName ? String(v) : v?.decodeText?.() ?? v?.asNumber?.() ?? '')).join('|') }) }
test('page numbers of the original stay with the whole document, and tell nobody that a page was taken out', async () => {
  const a = await book(6, null, (d, c) => d.catalog.set(N('PageLabels'), c.obj({ Nums: [0, { S: 'r' }, 3, { S: 'D', P: PDFString.of('A-'), St: 10 }] })))
  const all = (list) => list.map((i) => P('a', i)); assert.deepEqual(labels(await make(all([0, 1, 2, 3, 4, 5]), { a })), [0, '/r||1', 3, '/D|A-|10'])
  for (const list of [[1, 2, 5], [0, 1, 2, 3, 4], [1, 0, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 5]]) assert.equal(labels(await make(all(list), { a })), undefined, String(list))
  assert.equal(labels(await make([...all([0]), P('b', 0)], { a, b: await book(1) })), undefined); assert.equal(labels(await make(all([0, 1]), { a }, { number: (i) => String(i + 1) })), undefined)
})
