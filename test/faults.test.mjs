// Faults somebody found by reading the code: each one here was real, and must stay gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import * as lib from '../web/vendor/pdf-lib.min.mjs'
import { makePdf } from '../web/make.mjs'
import { readRange, page } from '../web/core.mjs'
import { readJpeg } from '../web/jpeg.mjs'
const { PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } = lib, N = (s) => PDFName.of(s)

const doc = async (n = 1) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([600, 800]); return d }
/** Puts raw drawing orders on a page. */
const draws = (d, i, text) => d.getPage(i).node.set(N('Contents'), d.context.register(d.context.stream(text)))
const pdf = async (d) => ({ kind: 'pdf', bytes: await d.save({ updateFieldAppearances: false }) })
const make = async (d, pages, more) => { const out = await PDFDocument.load(await makePdf(pages, new Map([['a', await pdf(d)]]), more), { updateMetadata: false }); assert.deepEqual(loose(out), []); return out }
/** References that lead nowhere. Some readers call such a file damaged. */
function loose(d) {
  const bad = [], walk = (o, at) => { if (o instanceof lib.PDFRef) { if (d.context.lookup(o) === undefined) bad.push(at) } else if (o instanceof lib.PDFStream) walk(o.dict, at); else if (o instanceof lib.PDFDict) o.entries().forEach(([k, v]) => walk(v, at + k)); else if (o instanceof lib.PDFArray) o.asArray().forEach((v) => walk(v, at + '[]')) }
  for (const [, o] of d.context.enumerateIndirectObjects()) walk(o, ''); return bad
}
/** Everything that is in the file, whether a page shows it or not. */
const all = (d) => d.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFRawStream ? o.dict + '\n' + (String(o.dict.get(N('Filter'))) === '/FlateDecode' ? zlib.inflateSync(o.contents) : Buffer.from(o.contents)).toString('latin1') : String(o))).join('\n')
const orders = (d, i) => { const c = d.getPage(i).node.Contents(), list = c?.asArray ? c.asArray().map((r) => d.context.lookup(r)) : [c]; return list.map((s) => (s.dict.get(N('Filter')) ? zlib.inflateSync(s.getContents()) : Buffer.from(s.getContents())).toString('latin1')).join('\n') }
const hex = (s) => Buffer.from(s, 'latin1').toString('hex').toUpperCase()
const P = (i, more = {}) => ({ ...page('a', i, 600, 800), ...more }), check = { type: 'check', x: 100, y: 100, w: 20, h: 20, rot: 0, color: '#111111' }

test('spaces around the dash of a range change nothing', () => {
  for (const t of ['2-5', '2 - 5', '2- 5', '2 -5', ' 2  –  5 ']) assert.deepEqual(readRange(t, 20), [1, 2, 3, 4], t)
  assert.deepEqual(readRange('1 - 2, 4  6 -', 7), [0, 1, 3, 5, 6]); assert.deepEqual(readRange('1 3 5', 9), [0, 2, 4]); assert.deepEqual(readRange('- 3', 9), [0, 1, 2]); assert.equal(readRange('1 - 2 - 3', 9), null)
})

test('a page that was taken out is not hidden in the file, however another page points to it', async () => {
  const d = await doc(3), c = d.context, ref = (i) => d.getPage(i).ref
  draws(d, 0, '% first'); draws(d, 1, '% SECRET'); draws(d, 2, '% third')
  const link = (more) => c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], P: ref(0), ...more }))
  d.getPage(0).node.set(N('Annots'), c.obj([link({ Dest: [ref(1), 'Fit'] }), link({ A: { S: 'GoTo', D: [ref(1), 'Fit'] } }), link({ Dest: [ref(2), 'XYZ', 0, 700, 0] }), link({ A: { S: 'GoTo', D: PDFString.of('there') } }), link({ A: { S: 'URI', URI: PDFString.of('https://example.com') } })]))
  d.getPage(0).node.set(N('B'), c.obj([c.register(c.obj({ P: ref(1) }))]))
  d.catalog.set(N('Names'), c.obj({ Dests: { Kids: [c.register(c.obj({ Names: [PDFString.of('there'), c.obj({ D: [ref(2), 'Fit'] })] }))] } }))
  const out = await make(d, [P(2), P(0)])
  assert.ok(!all(out).includes('SECRET')); assert.ok(all(out).includes('% third'))
  const links = out.getPage(1).node.Annots().asArray().map((r) => out.context.lookup(r)), to = out.getPage(0).ref
  assert.equal(links.length, 3, 'links to a page that is gone go too')
  assert.equal(links[0].lookup(N('Dest')).get(0), to); assert.equal(String(links[0].lookup(N('Dest')).get(1)), '/XYZ'); assert.equal(links[1].lookup(N('A')).lookup(N('D')).get(0), to, 'a link by name'); assert.match(String(links[2].lookup(N('A'))), /example\.com/)
  assert.equal(all(out).split('/Type /Page\n').length - 1, 2, 'no page is in the file twice')
})

test('writing on a copy of a page leaves the first one alone', async () => {
  for (const direct of [true, false]) {
    const d = await doc(), list = d.context.obj(['% one', '% two'].map((t) => d.context.register(d.context.stream(t)))); d.getPage(0).node.set(N('Contents'), direct ? list : d.context.register(list))
    const out = await make(d, [P(0), P(0, { marks: [check] })])
    assert.ok(!/ l\n/.test(orders(out, 0)), 'the first page is clean'); assert.match(orders(out, 1), / l\n/)
  }
})

const form = async (set) => { const d = await doc(), f = d.getForm(), t = f.createTextField('name'); t.setText('Alice'); t.addToPage(d.getPage(0), { x: 50, y: 700, width: 200, height: 20 }); await set(d, f, t); return d }
const blank = (d, field) => field.acroField.getWidgets()[0].setNormalAppearance(d.context.register(d.context.stream('', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 20] })))
test('answers in a form are kept when the file leaves drawing them to the reader', async () => {
  const d = await form(async (d, f, t) => { await d.flush(); f.updateFieldAppearances(await d.embedFont(StandardFonts.Helvetica)); blank(d, t); f.acroForm.dict.set(N('NeedAppearances'), d.context.obj(true)) })
  const out = await make(d, [P(0)]); assert.ok(all(out).includes(hex('Alice'))); assert.match(orders(out, 0), / Do/); assert.ok(!all(out).includes('/Widget'))
})
test('one field without a look does not cost the other answers', async () => {
  const d = await form(async (d, f, t) => {
    f.updateFieldAppearances(await d.embedFont(StandardFonts.Helvetica)); const c = d.context, w = c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('sign'), Rect: [50, 100, 200, 130], P: d.getPage(0).ref }))
    f.acroForm.addField(w); d.getPage(0).node.Annots().push(w)
    const box = f.createCheckBox('box'); box.addToPage(d.getPage(0), { x: 50, y: 600 }); box.updateAppearances(); box.acroField.getWidgets()[0].getAppearances().normal.delete(N('Off'))
  })
  const out = await make(d, [P(0)]); assert.ok(all(out).includes(hex('Alice'))); assert.ok(!all(out).includes('/Widget'), 'all of the form became part of the page')
})
test('a hidden field stays hidden', async () => {
  const d = await form(async (d, f, t) => { const h = f.createTextField('hidden'); h.setText('Internal'); h.addToPage(d.getPage(0), { x: 50, y: 500, width: 200, height: 20 }); f.updateFieldAppearances(await d.embedFont(StandardFonts.Helvetica)); h.acroField.getWidgets()[0].dict.set(N('F'), d.context.obj(2)) })
  const out = await make(d, [P(0)]); assert.ok(all(out).includes(hex('Alice'))); assert.ok(!all(out).includes(hex('Internal')))
})
test('an answer in letters the built-in font lacks is drawn as a picture', async () => {
  const d = await form(async (d, f, t) => { f.updateFieldAppearances(await d.embedFont(StandardFonts.Helvetica)); t.acroField.setValue(lib.PDFHexString.fromText('Żółć')); blank(d, t); f.acroForm.dict.set(N('NeedAppearances'), d.context.obj(true)) }), asked = []
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const out = await make(d, [P(0)], { tools: { textPicture: async (m) => { asked.push(m.text); return { bytes: png, w: 40, h: 14 } } } }); assert.deepEqual(asked, ['Żółć']); assert.match(all(out), /\/Subtype \/Image/)
})

/** Where the check mark starts, in the page's own numbers. */
const start = (out) => { const nums = []; let m = [1, 0, 0, 1, 0, 0]; for (const l of orders(out, 0).split('\n')) { const a = / m$/.test(l) && l.split(' ').map(Number); if (a) nums.push(a.slice(0, 2)) } return nums[0] }
test('marks stand right on pages with their own unit, a box written backwards, or a crop that misses the page', async () => {
  const put = async (set, w = 600, h = 800) => { const d = await doc(); set(d.getPage(0).node, d.context); return start(await make(d, [{ ...page('a', 0, w, h), marks: [check] }])) }
  assert.deepEqual(await put(() => {}), [102, 689])
  assert.deepEqual(await put((n, c) => { n.set(N('MediaBox'), c.obj([0, 0, 300, 400])); n.set(N('UserUnit'), c.obj(2)) }), [51, 344.5])
  assert.deepEqual(await put((n, c) => n.set(N('MediaBox'), c.obj([600, 800, 0, 0]))), [102, 689])
  assert.deepEqual(await put((n, c) => n.set(N('CropBox'), c.obj([700, 900, 800, 1000]))), [102, 689])
})

test('photos that lean on their own mask are not made smaller', async () => {
  const jpeg = Buffer.alloc(50000, 1), asked = []
  for (const [more, want] of [[() => ({}), 1], [(c) => ({ Mask: [255, 255, 255, 255, 255, 255] }), 0], [(c) => ({ SMask: c.register(c.stream('x', { Type: 'XObject', Subtype: 'Image', Matte: [1, 1, 1] })) }), 0]]) {
    const d = await doc(), c = d.context; asked.length = 0
    d.getPage(0).node.set(N('Resources'), c.obj({ XObject: { I: c.register(PDFRawStream.of(c.obj({ Type: 'XObject', Subtype: 'Image', Width: 10, Height: 10, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode', Length: jpeg.length, ...more(c) }), jpeg)) } }))
    await make(d, [P(0)], { small: true, tools: { smaller: async (b) => { asked.push(b); return null } } }); assert.equal(asked.length, want)
  }
})

const seg = (type, ...body) => { const b = Buffer.concat(body.map((x) => Buffer.from(x, 'latin1'))); return Buffer.concat([Buffer.from([0xff, type, (b.length + 2) >> 8, (b.length + 2) & 255]), b]) }
const SOI = Buffer.from([0xff, 0xd8]), EOI = Buffer.from([0xff, 0xd9]), JFIF = Buffer.from('JFIF\0\x01\x01\x01\x00\x48\x00\x48', 'latin1'), SOF = seg(0xc2, Buffer.from([8, 0, 20, 0, 30, 3, 1, 17, 0, 2, 17, 1, 3, 17, 1])), SOS = seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), data = Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4])
test('small pictures and notes hidden in a photo go, wherever they stand', () => {
  const clean = Buffer.concat([SOI, seg(0xe0, JFIF, Buffer.from([0, 0])), SOF, SOS, data, SOS, data, EOI])
  const dirty = Buffer.concat([SOI, seg(0xe0, JFIF, Buffer.from([1, 1]), 'THUMB'.slice(0, 3)), seg(0xe0, 'JFXX\0\x10', 'THUMB'), SOF, SOS, data, seg(0xe1, 'Exif\0\0', 'PLACE\xff\xd9PLACE'), seg(0xfe, 'NOTE'), SOS, data, EOI, 'AFTER'].map((x) => Buffer.from(x, 'latin1')))
  const r = readJpeg(dirty); assert.equal(r.hidden, true); assert.deepEqual(Buffer.from(r.bytes), clean); assert.deepEqual([r.w, r.h, r.parts], [30, 20, 3])
  const same = readJpeg(clean); assert.equal(same.hidden, false); assert.deepEqual(Buffer.from(same.bytes), clean)
  const cut = readJpeg(clean.subarray(0, -5)); assert.deepEqual([...cut.bytes.slice(-2)], [0xff, 0xd9], 'a photo that breaks off gets an end')
})
test('a ticked box without a look keeps its tick, an empty one stays empty', async () => {
  const d = await doc(), c = d.context, box = (name, on, x, more = {}) => c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Btn', T: PDFString.of(name), Rect: [x, 140, x + 40, 180], V: on ? 'Yes' : 'Off', AS: on ? 'Yes' : 'Off', ...more })), list = [box('on', true, 30), box('off', false, 90), box('dot', true, 150, { Ff: 32768 })]
  d.getPage(0).node.set(N('Annots'), c.obj(list)); d.catalog.set(N('AcroForm'), c.obj({ Fields: list, NeedAppearances: true }))
  const out = await make(d, [P(0)]); assert.equal(all(out).match(/ l S/g)?.length, 2); assert.ok(!all(out).includes('/Widget'))
})

const layered = async (name, off, more = {}) => {
  const d = await doc(2), c = d.context, ocg = (n) => c.register(c.obj({ Type: 'OCG', Name: PDFString.of(n) })), a = ocg(name + ' seen'), b = ocg(name + ' hidden'), other = ocg(name + ' of the other page')
  for (const [i, o] of [[0, { a, b }], [1, { a: other }]]) { draws(d, i, '/OC /a BDC 0 0 9 9 re f EMC' + (o.b ? ' /OC /b BDC 9 9 9 9 re f EMC' : '')); d.getPage(i).node.set(N('Resources'), c.obj({ Properties: o })) }
  d.catalog.set(N('OCProperties'), c.obj({ OCGs: [a, b, other], D: { OFF: off ? [b, other] : [], Order: [a, [b, other]], ...more } })); return d
}
const layers = (out) => { const o = out.catalog.lookup(N('OCProperties')), name = (r) => out.context.lookup(r).lookup(N('Name')).decodeText(), list = (x) => x?.asArray().map(name); return o && { all: list(o.lookup(N('OCGs'))), off: list(o.lookup(N('D')).lookup(N('OFF'))) } }
test('a layer that is switched off stays off, also when files are put together', async () => {
  const one = { kind: 'pdf', bytes: await (await layered('one', true)).save() }, two = { kind: 'pdf', bytes: await (await layered('two', false, { BaseState: 'OFF', ON: [] })).save() }
  const out = await PDFDocument.load(await makePdf([page('1', 0, 600, 800), page('2', 0, 600, 800), page('1', 0, 600, 800)], new Map([['1', one], ['2', two]])), { updateMetadata: false })
  assert.deepEqual(layers(out), { all: ['one seen', 'one hidden', 'two seen', 'two hidden'], off: ['one hidden', 'two seen', 'two hidden'] }); assert.ok(!all(out).includes('of the other page'))
  const used = out.getPage(0).node.lookup(N('Resources')).lookup(N('Properties')).get(N('b')); assert.equal(used, out.catalog.lookup(N('OCProperties')).lookup(N('OCGs')).get(1), 'the page and the list mean the same layer')
  assert.equal(layers(await make(await doc(), [P(0)])), undefined)
})

// A second reading found these: a page that is taken out can leave its contents behind in lists that several pages share.
const sheet = (c, text, more = {}) => c.register(c.stream(text, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9], ...more }))
test('pictures of a page that was taken out go, also when all pages share one list of them', async () => {
  for (const how of ['same', 'inherited', 'in a form', 'on a note', 'in a pattern']) {
    const d = await doc(2), c = d.context, inner = sheet(c, '/Deep Do % INNER'), names = { A: sheet(c, '/B2 Do % KEPT'), B: sheet(c, '% SECRET'), B2: inner, Deep: sheet(c, '% DEEP'), 'X Y': sheet(c, '% SPACED') }
    const res = c.register(c.obj({ XObject: names })); draws(d, 0, 'q /A Do /X#20Y\nDo Q (/B) Tj'); draws(d, 1, '/B Do')
    for (const p of d.getPages()) if (how === 'inherited') p.node.delete(N('Resources')); else p.node.set(N('Resources'), res)
    if (how === 'inherited') d.catalog.Pages().set(N('Resources'), res)
    if (how === 'in a form') { c.lookup(names.A).dict.set(N('Resources'), res) }
    if (how === 'on a note') d.getPage(0).node.set(N('Annots'), c.obj([c.register(c.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [0, 0, 9, 9], AP: { N: sheet(c, '/A Do', { Resources: res }) } }))]))
    if (how === 'in a pattern') { draws(d, 0, '/A Do /X#20Y Do /Pattern cs /P scn 0 0 9 9 re f'); c.lookup(res).set(N('Pattern'), c.obj({ P: c.register(c.stream('/A Do', { PatternType: 1, Resources: res })) })) }
    const text = all(await make(d, [P(0)])); for (const word of ['KEPT', 'INNER', 'DEEP', 'SPACED']) assert.ok(text.includes(word), how + ': ' + word); assert.ok(!text.includes('SECRET'), how)
    assert.ok(all(await make(d, [P(1)])).includes('SECRET'), how); assert.ok(!all(await make(d, [P(1)])).includes('KEPT'), how)
  }
})

test('orders nobody can read leave the list as it is', async () => {
  const d = await doc(2), c = d.context; d.getPage(0).node.set(N('Resources'), c.obj({ XObject: { A: sheet(c, '% KEPT') } })); d.getPage(0).node.set(N('Contents'), c.register(c.stream('/A Do', { Filter: 'SomethingNew' })))
  assert.ok(all(await make(d, [P(0)])).includes('KEPT'))
})

const person = async ({ acro = true, orphan = false, shared = false } = {}) => {
  const d = await doc(2), c = d.context, root = c.register(c.obj({ FT: 'Tx', T: PDFString.of('person') }))
  const kids = [['name', 'PublicName'], ['ssn', 'SECRET']].map(([t, v], i) => { const w = c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', Parent: root, T: PDFString.of(t), V: PDFString.of(v), Rect: [50, 700, 250, 720], P: d.getPage(i).ref, AP: { N: sheet(c, '% look of ' + v, { BBox: [0, 0, 200, 20] }) } })); d.getPage(i).node.set(N('Annots'), c.obj([w])); return w })
  c.lookup(root).set(N('Kids'), c.obj(kids)); const fields = [root]; if (orphan) fields.push(c.register(c.obj({ FT: 'Tx', T: PDFString.of('lost'), Subtype: 'Widget', Rect: [0, 0, 1, 1] })))
  if (acro) d.catalog.set(N('AcroForm'), c.obj({ Fields: fields })); if (shared) { d.catalog.Pages().set(N('Resources'), c.register(c.obj({}))); d.getPages().forEach((p) => p.node.delete(N('Resources'))) }
  return { d, kids }
}
test('answers on a page that was taken out go, whatever shape the form is in', async () => {
  for (const how of [{}, { shared: true }, { orphan: true }, { acro: false }]) {
    const { d } = await person(how), out = await make(d, [P(0)]), text = all(out)
    assert.ok(text.includes('look of PublicName'), JSON.stringify(how)); assert.match(orders(out, 0), / Do/); assert.ok(!text.includes('SECRET'), JSON.stringify(how)); assert.ok(!text.includes('/Widget'))
  }
})

test('a button that names fields or notes of a page that was taken out does not bring them', async () => {
  const { d, kids } = await person(), c = d.context, note = c.register(c.obj({ Type: 'Annot', Subtype: 'Text', Rect: [0, 0, 9, 9], Contents: PDFString.of('SECRET note') })); d.getPage(1).node.Annots().push(note)
  const part = c.register(c.obj({ S: 'P', Pg: d.getPage(1).ref, ActualText: PDFString.of('SECRET text') })), link = (more) => c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], ...more }))
  d.getPage(0).node.set(N('Annots'), c.obj([kids[0], link({ A: { S: 'ResetForm', Fields: [kids[0], kids[1]] } }), link({ A: { S: 'Hide', T: note } }), link({ Dest: [part, 'Fit'] }), link({ A: { S: 'GoTo', D: [d.getPage(1).ref, 'Fit'], SD: [part, 'Fit'] } })]))
  const text = all(await make(d, [P(0)])); assert.ok(!text.includes('SECRET')); assert.ok(text.includes('look of PublicName'))
})

test('one field that stands on no page, or with a broken look, does not cost the other answers', async () => {
  for (const broken of [false, true]) {
    const d = await form(async (d, f, t) => { t.acroField.getWidgets()[0].dict.delete(N('AP')); f.acroForm.dict.set(N('NeedAppearances'), d.context.obj(true)) }), c = d.context, f = d.getForm()
    if (broken) { const w = c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Btn', T: PDFString.of('box'), Rect: [9, 9, 20, 20], AS: 'Off', AP: { N: { Yes: sheet(c, '% yes'), Off: 'Off' } } })); d.getPage(0).node.Annots().push(w); f.acroForm.addField(w) } else f.acroForm.addField(c.register(c.obj({ FT: 'Tx', T: PDFString.of('lost'), Subtype: 'Widget', Rect: [0, 0, 1, 1] })))
    const text = all(await make(d, [P(0)])); assert.ok(text.includes(hex('Alice')), 'broken: ' + broken); assert.ok(!text.includes('/Widget')); assert.ok(!text.includes('% yes'))
  }
})

test('an answer keeps its size and place when its look is drawn in other numbers', async () => {
  const d = await doc(), c = d.context, w = (Rect, more) => c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', Rect, AP: { N: sheet(c, '0 0 100 20 re f', { BBox: [0, 0, 100, 20], ...more }) } }))
  d.getPage(0).node.set(N('Annots'), c.obj([w([100, 700, 300, 740]), w([300, 540, 100, 500], { BBox: [10, 10, 110, 30] }), w([50, 100, 70, 200], { Matrix: [0, 1, -1, 0, 0, 0] })])); d.catalog.set(N('AcroForm'), c.obj({ Fields: [] }))
  const cm = [...orders(await make(d, [P(0)]), 0).matchAll(/^([-\d. ]+) cm/gm)].map((m) => m[1].split(' ').map(Number)); assert.deepEqual(cm, [[2, 0, 0, 2, 100, 700], [2, 0, 0, 2, 80, 480], [1, 0, 0, 1, 70, 100]])
})

test('a link with a second step still finds its page', async () => {
  const d = await doc(3), c = d.context, step = (i) => ({ S: 'GoTo', D: [d.getPage(i).ref, 'Fit'] }), web = { S: 'URI', URI: PDFString.of('https://example.com') }, link = (A) => c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], A }))
  d.getPage(0).node.set(N('Annots'), c.obj([link({ ...web, Next: step(1) }), link({ ...web, Next: [step(2), step(1)] }), link({ ...step(2), Next: web }), link({ ...step(2), Next: step(2) })]))
  const out = await make(d, [P(1), P(0)]), acts = out.getPage(1).node.Annots().asArray().map((r) => out.context.lookup(r).lookup(N('A'))), to = out.getPage(0).ref; assert.equal(acts.length, 3)
  assert.equal(acts[0].lookup(N('Next')).lookup(N('D')).get(0), to); const next = acts[1].lookup(N('Next')); assert.equal((next.size ? next.lookup(0) : next).lookup(N('D')).get(0), to); assert.match(String(acts[2]), /example\.com/); assert.ok(!all(out).includes('null'))
})

test('a layered file with a very long list saves', async () => {
  const d = await layered('one', true); d.getPage(0).node.set(N('Long'), d.context.obj(Array(200000).fill(1))); assert.equal((await make(d, [P(0)])).getPageCount(), 1)
})

test('a tick box whose look is built wrongly is drawn from what the form says', async () => {
  for (const on of [true, false]) {
    const d = await doc(), c = d.context, broken = c.register(c.stream('% broken')), w = c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Btn', T: PDFString.of('box'), Rect: [9, 9, 29, 29], V: on ? 'Agb' : 'Off', AS: on ? 'Agb' : 'Off', BS: { W: 1, S: 'S' }, MK: { BC: [0, 0, 0.4], BG: [0.9, 0.9, 0.9] }, AP: { N: { Agb: broken, Off: 'Off' } } }))
    d.getPage(0).node.set(N('Annots'), c.obj([w])); d.catalog.set(N('AcroForm'), c.obj({ Fields: [w], NeedAppearances: true }))
    const text = all(await make(d, [P(0)])); assert.match(text, /0 0 0\.4 RG/); assert.match(text, /0\.9 0\.9 0\.9 rg/); assert.ok(!text.includes('% broken')); assert.equal(/ l\n/.test(text.split('0.9 0.9 0.9 rg')[1].split('/Type')[0].replace(/^[^]*?\nQ/, '')), on, 'tick: ' + on)
  }
})

test('ticks and choices are kept when only the answer of the field says so', async () => {
  const yes = (c, name) => ({ N: { [name]: sheet(c, '% look ' + name), Off: sheet(c, '% empty') } })
  for (const [more, need] of [[{}, false], [{ AS: 'Off' }, true]]) {
    const d = await doc(), c = d.context, one = (name, extra) => c.register(c.obj({ Type: 'Annot', Subtype: 'Widget', Rect: [9, 9, 29, 29], AP: yes(c, name), ...more, ...extra })), group = c.register(c.obj({ FT: 'Btn', Ff: 32768, T: PDFString.of('choice'), V: 'B' }))
    const list = [one('Yes', { FT: 'Btn', T: PDFString.of('tick'), V: 'Yes' }), one('No', { FT: 'Btn', T: PDFString.of('empty'), V: 'Off' }), one('A', { Parent: group }), one('B', { Parent: group })]
    c.lookup(group).set(N('Kids'), c.obj(list.slice(2))); d.getPage(0).node.set(N('Annots'), c.obj(list)); d.catalog.set(N('AcroForm'), c.obj({ Fields: [list[0], list[1], group], NeedAppearances: need }))
    const text = all(await make(d, [P(0)])); assert.deepEqual([...text.matchAll(/% look (\w+)/g)].map((m) => m[1]).sort(), ['B', 'Yes'], JSON.stringify(more)); assert.equal(text.split('% empty').length, 3)
  }
})

test('what a drawing program or a printer noted about the whole file stays behind with the page', async () => {
  const d = await doc(2), c = d.context, whole = c.register(c.stream('% SECRET')); d.getPage(0).node.set(N('PieceInfo'), c.obj({ Illustrator: { Private: whole } })); d.getPage(0).node.set(N('DPart'), c.register(c.obj({ Parent: { Kids: [whole] } })))
  assert.ok(!all(await make(d, [P(0)])).includes('SECRET')); assert.ok(all(await make(d, [P(0), P(1)])).includes('SECRET'), 'nothing was taken out, so nothing is lost')
})

test('a page whose list of notes is not a list saves', async () => {
  for (const pages of [[P(0)], [P(1)], [P(0), P(1)]]) { const d = await doc(2); d.getPage(0).node.set(N('Annots'), d.context.obj({})); draws(d, 0, '% here'); const out = await make(d, pages); assert.equal(out.getPageCount(), pages.length) }
})

test('a note that jumps to a page that was taken out keeps its words', async () => {
  const d = await doc(2), c = d.context; d.getPage(0).node.set(N('Annots'), c.obj([c.register(c.obj({ Type: 'Annot', Subtype: 'Square', Rect: [0, 0, 9, 9], Contents: PDFString.of('my comment'), AP: { N: sheet(c, '% square') }, A: { S: 'GoTo', D: [d.getPage(1).ref, 'Fit'] } }))]))
  const text = all(await make(d, [P(0)])); assert.ok(text.includes('my comment')); assert.ok(text.includes('% square')); assert.ok(!text.includes('/GoTo'))
})

test('short names for packing, and a stamp on a page without a list, bring nothing either', async () => {
  const d = await doc(2), c = d.context, res = c.register(c.obj({ XObject: { A: sheet(c, '% KEPT'), B: sheet(c, '% SECRET') } })), raw = zlib.deflateSync(Buffer.from('/A Do')); for (const p of d.getPages()) p.node.set(N('Resources'), res)
  for (const Filter of ['Fl', ['Fl']]) { d.getPage(0).node.set(N('Contents'), c.register(PDFRawStream.of(c.obj({ Filter, Length: raw.length }), raw))); const text = all(await make(d, [P(0)])); assert.ok(text.includes('KEPT')); assert.ok(!text.includes('SECRET')) }
  d.getPage(0).node.delete(N('Resources')); d.getPage(0).node.delete(N('Contents')); d.getPage(0).node.set(N('Annots'), c.obj([c.register(c.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [0, 0, 9, 9], AP: { N: sheet(c, '/A Do', { Resources: res }) } }))]))
  const text = all(await make(d, [P(0)])); assert.ok(text.includes('KEPT')); assert.ok(!text.includes('SECRET'))
})
