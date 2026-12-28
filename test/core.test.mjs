import test from 'node:test'
import assert from 'node:assert/strict'
import * as c from '../web/core.mjs'
import { readJpeg, kindOf } from '../web/jpeg.mjs'
import { makePdf, sheetFor, openForCopy, Locked } from '../web/make.mjs'
import { PDFDocument, PDFName, StandardFonts, degrees } from '../web/vendor/pdf-lib.min.mjs'

const five = () => [0, 1, 2, 3, 4].map((i) => c.page('a', i, 612, 792))
const order = (l) => l.map((p) => p.index).join('')
test('moving pages', () => {
  const l = five(), ids = (...n) => new Set(n.map((i) => l[i].id))
  assert.equal(order(c.moveTo(l, ids(3), l[1].id)), '03124')
  assert.equal(order(c.moveTo(l, ids(0, 3), null)), '12403')
  assert.equal(order(c.moveTo(l, ids(1, 2), l[2].id)), '01234')
  assert.equal(c.moveTo(l, ids(1, 2), l[2].id), l)
  assert.equal(order(c.step(l, ids(2), -1)), '02134')
  assert.equal(order(c.step(l, ids(2), 1)), '01324')
  assert.equal(order(c.step(l, ids(0, 3), 1)), '12403')
  assert.equal(c.step(l, ids(0), -1), l)
  assert.equal(c.step(l, ids(4), 1), l)
  assert.equal(order(c.remove(l, ids(0, 4))), '123')
  const d = c.copy(l, ids(1)); assert.equal(order(d), '011234'); assert.notEqual(d[1].id, d[2].id)
  assert.equal(c.turn(l, ids(0), -90)[0].rot, 270)
})
test('page ranges', () => {
  assert.deepEqual(c.readRange('1-3, 5', 9), [0, 1, 2, 4])
  assert.deepEqual(c.readRange('8-', 9), [7, 8]); assert.deepEqual(c.readRange('-2', 9), [0, 1]); assert.deepEqual(c.readRange('2 4', 9), [1, 3])
  for (const bad of ['', '0', '10', '3-1', 'a', '1-99', '-']) assert.equal(c.readRange(bad, 9), null, bad)
})
test('undo and redo', () => { const h = c.past(1); h.set(2); h.set(3); assert.equal(h.undo(), 2); h.set(4); assert.equal(h.canRedo, false); assert.equal(h.undo(), 2); assert.equal(h.redo(), 4) })
test('names', () => { assert.equal(c.saveName(['Lease: 2026.pdf']), 'Lease 2026'); assert.equal(c.saveName(['a.pdf', 'b.jpg', 'c.jpg']), 'a and 2 more'); assert.equal(c.saveName([]), 'pages') })

// A made-up JPEG: header, a note with a place in it, size, picture, and a hidden second picture behind it.
const seg = (t, ...b) => [0xff, t, (b.length + 2) >> 8, (b.length + 2) & 255, ...b], txt = (s) => [...Buffer.from(s, 'latin1')]
const exif = [...txt('Exif\0\0'), ...txt('MM\0*'), 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, ...txt('GPS 32.75 -97.33')]
const jpg = Uint8Array.from([0xff, 0xd8, ...seg(0xe1, ...exif), ...seg(0xe2, ...txt('ICC_PROFILE\0abc')), ...seg(0xfe, ...txt('by a phone')), ...seg(0xc0, 8, 0, 30, 0, 40, 3, 1, 17, 0), ...seg(0xda, 0), 1, 2, 0xff, 0, 3, 0xff, 0xd9, ...txt('MotionPhoto_Data')])
test('a photo loses its hidden notes and nothing else', () => {
  const r = readJpeg(jpg), s = Buffer.from(r.bytes).toString('latin1')
  assert.deepEqual([r.w, r.h, r.turned, r.parts, r.hidden], [40, 30, 6, 3, true])
  assert.ok(!/GPS|phone|Motion/.test(s)); assert.ok(s.includes('ICC_PROFILE')); assert.ok(s.endsWith('\x01\x02\xff\0\x03\xff\xd9'))
  assert.equal(readJpeg(jpg.subarray(0, 30)), null); assert.equal(readJpeg(new Uint8Array(9)), null)
})
test('files are known by their content', () => {
  assert.equal(kindOf(jpg), 'jpeg'); assert.equal(kindOf(Buffer.from('\n%PDF-1.7')), 'pdf'); assert.equal(kindOf(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic')), 'heic')
  assert.equal(kindOf(Buffer.from('\0\0\0\x18ftypavif\0\0\0\0mif1avif')), 'picture'); assert.equal(kindOf(Buffer.from('\0\0\0\x18ftypisom')), ''); assert.equal(kindOf(Buffer.from('MZ')), '')
})
test('photo paper follows the photo', () => {
  const s = sheetFor(4000, 3000, 'letter'); assert.deepEqual([s.w, s.h], [792, 612]); assert.ok(Math.abs(s.iw / s.ih - 4 / 3) < 1e-9 && s.iw <= s.w + 1e-9 && s.ih <= s.h + 1e-9)
  assert.equal(sheetFor(100, 200, 'photo').w, 75)
})

async function source(n = 3, edit) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < n; i++) d.addPage([612, 792]).drawText('Page ' + (i + 1), { x: 50, y: 700, font: f }); await edit?.(d, f); return d.save() }
const files = async (...l) => new Map(await Promise.all(l.map(async (b, i) => ['abc'[i], { kind: 'pdf', bytes: await b }])))
test('order, copies and turning end up in the file', async () => {
  const f = await files(source(3), source(1, (d) => d.getPage(0).setRotation(degrees(90))))
  const list = [c.page('b', 0, 792, 612, 90), c.page('a', 2, 612, 792), c.page('a', 0, 612, 792), c.page('a', 2, 612, 792)]
  list[0].rot = 270; list[1].rot = 90
  const d = await PDFDocument.load(await makePdf(list, f, { title: 'T' }))
  assert.deepEqual(d.getPages().map((p) => p.getRotation().angle), [0, 90, 0, 0]); assert.equal(d.getTitle(), 'T')
})
test('filled forms stay visible, broken ones do not stop the save', async () => {
  const f = await files(source(1, (d) => { const t = d.getForm().createTextField('name'); t.setText('Mira'); t.addToPage(d.getPage(0), { x: 50, y: 500, width: 200, height: 20 }) }))
  const d = await PDFDocument.load(await makePdf([c.page('a', 0, 612, 792)], f))
  assert.equal(d.getForm().getFields().length, 0); assert.ok(d.getPage(0).node.Resources().lookup(PDFName.of('XObject')).keys().length > 0)
})
test('a locked file says so', async () => {
  const b = Buffer.from(await PDFDocument.create().then((d) => { d.addPage(); return d.save({ useObjectStreams: false }) })).toString('latin1').replace('/Root', '/Encrypt << /Filter /Standard /V 1 /R 2 /O (a) /U (b) /P -4 >> /Root')
  await assert.rejects(openForCopy(Buffer.from(b, 'latin1')), Locked)
})
test('letters the font does not have go in as a picture', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), asked = []
  const p = c.page('a', 0, 612, 792); p.marks = [{ type: 'text', rot: 0, x: 10, y: 10, size: 12, color: '#102030', text: 'Olé\nok' }, { type: 'text', rot: 0, x: 10, y: 10, size: 12, color: '#102030', text: '你好' }, { type: 'check', rot: 90, x: 5, y: 5, w: 14, h: 14, color: '#102030' }]
  const out = await makePdf([p], await files(source(1)), { tools: { textPicture: async (m) => { asked.push(m.text); return { bytes: png, w: 20, h: 10 } } } })
  assert.deepEqual(asked, ['你好']); assert.ok(out.length > 500)
})
test('a long screenshot stays readable, a huge picture gets smaller', () => {
  assert.deepEqual(c.keptSize(1080, 15000), { w: 1080, h: 15000 })
  const g = c.keptSize(16320, 12240); assert.ok(g.w * g.h <= 25e6 && g.w > 4000 && Math.abs(g.w / g.h - 4 / 3) < 0.01)
  assert.equal(c.keptSize(900, 30000).h, 16000); assert.deepEqual(c.keptSize(200000, 1), { w: 16000, h: 1 })
})
