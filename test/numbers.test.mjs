// Page numbers and ink colors, read back from the saved PDF the way a reader shows it.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as c from '../web/core.mjs'
import W from '../web/words.mjs'
import { makePdf } from '../web/make.mjs'
import { PDFDocument, StandardFonts, degrees } from '../web/vendor/pdf-lib.min.mjs'
import * as pdfjs from '../web/vendor/pdfjs/pdf.min.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../web/vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href

/** Every page as seen: its size, each piece of text with the middle and the line it stands on, and the colors used. */
async function seen(bytes) {
  const task = pdfjs.getDocument({ data: Uint8Array.from(bytes), verbosity: 0, isEvalSupported: false })
  try {
    const doc = await task.promise, out = []
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i), v = p.getViewport({ scale: 1 })
      const text = (await p.getTextContent()).items.filter((t) => t.str.trim()).map((t) => {
        const [a, b, , d, x, y] = pdfjs.Util.transform(v.transform, t.transform), size = Math.hypot(a, b)
        return { str: t.str, size, upright: a > 0 && d < 0 && Math.abs(b) < 1e-6, middle: x + t.width / 2, line: y }
      })
      const ops = await p.getOperatorList(), color = (kind) => ops.fnArray.flatMap((f, j) => (f === kind ? [String(ops.argsArray[j][0]).toLowerCase()] : []))
      out.push({ w: v.width, h: v.height, text, fill: color(pdfjs.OPS.setFillRGBColor), stroke: color(pdfjs.OPS.setStrokeRGBColor) })
    }
    return out
  } finally { await task.destroy() }
}
async function source(sizes, edit) { const d = await PDFDocument.create(); for (const s of sizes) d.addPage(s); await edit?.(d); return d.save() }
const files = (bytes) => new Map([['a', { kind: 'pdf', bytes }]])
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 0.6, `${what}: ${got}, wanted ${want}`)
/** Upright, in the middle, near the bottom, and inside the page. */
function atBottom(page, str, size) {
  const t = page.text.find((x) => x.str === str)
  assert.ok(t, `no "${str}" on the page: ${page.text.map((x) => x.str)}`)
  assert.ok(t.upright, 'upright')
  near(t.size, size, 'size'); near(t.middle, page.w / 2, 'middle'); near(t.line, page.h - 2 * size, 'line')
  assert.ok(t.line < page.h && t.line - t.size > 0 && t.middle > 0 && t.middle < page.w)
}
const numbers = (style, list) => (i) => c.numberText(style, i, list.length, W.numberOf)

test('what the number says', () => {
  assert.deepEqual(['', 'one', 'of'].map((s) => c.numberText(s, 1, 5, W.numberOf)), ['', '2', '2 of 5'])
})
test('the number stands upright at the bottom middle on all four turns, also with a CropBox away from 0,0', async () => {
  const bytes = await source([[700, 900], [700, 900], [700, 900], [700, 900]], (d) => d.getPages().forEach((p, i) => { p.setCropBox(40, 70, 500, 640); p.setRotation(degrees(i * 90)) }))
  const list = [0, 1, 2, 3].map((i) => c.page('a', i, i % 2 ? 640 : 500, i % 2 ? 500 : 640, i * 90))
  const got = await seen(await makePdf(list, files(bytes), { number: numbers('of', list) }))
  assert.deepEqual(got.map((p) => [p.w, p.h]), [[500, 640], [640, 500], [500, 640], [640, 500]])
  got.forEach((p, i) => atBottom(p, `${i + 1} of 4`, 9))
})
test('a turn made in the app counts too', async () => {
  const bytes = await source([[612, 792]], (d) => d.getPage(0).setRotation(degrees(90)))
  for (const [rot, w, h] of [[0, 792, 612], [90, 612, 792], [180, 792, 612], [270, 612, 792]]) {
    const p = c.page('a', 0, 792, 612, 90); p.rot = rot
    const [got] = await seen(await makePdf([p], files(bytes), { number: () => '1' }))
    assert.deepEqual([got.w, got.h], [w, h]); atBottom(got, '1', 11.016)
  }
})
test('very small and huge pages get a size that suits them', async () => {
  const sizes = [[20, 30], [252, 144], [5000, 7000]], list = sizes.map(([w, h], i) => c.page('a', i, w, h))
  const got = await seen(await makePdf(list, files(await source(sizes)), { number: numbers('of', list) }))
  atBottom(got[0], '1 of 3', 1.2); atBottom(got[1], '2 of 3', 6); atBottom(got[2], '3 of 3', 90)
})
test('pages are counted in the saved order, and photo pages get numbers', async () => {
  const jpg = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'))
  const f = new Map([...files(await source([[612, 792], [612, 792]], async (d) => { const font = await d.embedFont(StandardFonts.Helvetica); d.getPages().forEach((p, i) => p.drawText('page ' + 'AB'[i], { x: 50, y: 700, font })) })), ['b', { kind: 'photo', type: 'jpeg', bytes: jpg, w: 300, h: 400 }]])
  const list = [c.page('a', 1, 612, 792), c.page('b', 0, 612, 792), c.page('a', 0, 612, 792)]
  const got = await seen(await makePdf(list, f, { number: numbers('one', list) }))
  assert.deepEqual(got.map((p) => p.text.map((t) => t.str).join()), ['page B,1', '2', 'page A,3'])
  atBottom(got[1], '2', 11.016)
})
test('no numbers unless chosen', async () => {
  const [got] = await seen(await makePdf([c.page('a', 0, 612, 792)], files(await source([[612, 792]]))))
  assert.deepEqual(got.text, [])
})
test('the three inks, and text and check marks saved in them', async () => {
  assert.deepEqual(c.INKS, { black: '#111111', blue: '#1746b8', red: '#c1121f' })
  const bytes = await source([[612, 792]])
  for (const color of Object.values(c.INKS)) {
    const p = c.page('a', 0, 612, 792); p.marks = [{ type: 'text', rot: 0, x: 100, y: 100, size: 14, color, text: 'Mira' }, { type: 'check', rot: 0, x: 100, y: 200, w: 16, h: 16, color }]
    const [got] = await seen(await makePdf([p], files(bytes)))
    assert.deepEqual([...new Set(got.fill)], [color]); assert.deepEqual([...new Set(got.stroke)], [color])
  }
})
