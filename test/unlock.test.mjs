import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import * as c from '../web/core.mjs'
import { makePdf } from '../web/make.mjs'
import { unlock, mayChange, md5, rc4 } from '../web/unlock.mjs'
import { PDFDocument, PDFName, PDFRawStream } from '../web/vendor/pdf-lib.min.mjs'
import { lockedPdf, textOf, permissionsOf, KINDS, TITLE, NOTE, XML, OPENLY } from '../checks/encrypt.mjs'

test('MD5 and RC4 by hand', () => {
  const hex = (b) => Buffer.from(b).toString('hex')
  assert.equal(hex(md5(Buffer.from(''))), 'd41d8cd98f00b204e9800998ecf8427e')
  assert.equal(hex(md5(Buffer.from('a'.repeat(1000)))), 'cabe45dcc9ae5b66ba86600cca6b8ba8')
  assert.equal(hex(rc4(Buffer.from('Key'), Buffer.from('Plaintext'))), 'bbf316e8d940af0ad3')
})

const WORDS = ['Lease page one', 'Lease page two', 'Lease page three']
/** The pages of an unlocked file, saved the way the app saves them, and read back without a password. */
async function saved(bytes, n = WORDS.length) {
  const out = await makePdf(Array.from({ length: n }, (_, i) => c.page('a', i, 612, 792)), new Map([['a', { kind: 'pdf', bytes }]]))
  assert.ok(!Buffer.from(out).includes('/Encrypt'))
  return textOf(out)
}
/** Everything that was locked is back: strings, stream dictionaries, metadata. */
async function allThere(bytes, kind) {
  const d = await PDFDocument.load(bytes, { updateMetadata: false }), text = (v) => v.decodeText()
  assert.equal(d.getTitle(), TITLE)
  assert.equal(d.getSubject(), NOTE)
  const page = d.getPage(0).node, get = (o, k) => o.lookup(PDFName.of(k))
  assert.equal(text(get(page.Annots().lookup(0), 'Contents')), NOTE)
  assert.equal(text(get(page.Contents().dict, 'Marker')), NOTE)
  assert.match(zlib.inflateSync(page.Contents().contents).toString(), /Tj ET$/)
  assert.equal(Buffer.from(get(d.catalog, 'Metadata').contents).toString(), XML)
  if (KINDS[kind].V >= 4) { const s = get(d.catalog, 'Openly'); assert.ok(s instanceof PDFRawStream); assert.equal(Buffer.from(s.contents).toString(), OPENLY); assert.equal(String(get(s.dict, 'Filter')), '[ ]') }
}

for (const kind of Object.keys(KINDS)) for (const objectStreams of [false, true]) {
  test(`${kind}${objectStreams ? ', object streams' : ''}: the user's and the owner's password open it`, async () => {
    const file = lockedPdf({ kind, user: 'open sesame', owner: 'boss', words: WORDS, objectStreams }), before = Buffer.from(file)
    assert.deepEqual(await textOf(file, 'open sesame'), WORDS, 'pdf.js reads what the helper made')
    await assert.rejects(textOf(file), { name: 'PasswordException' })
    for (const [password, owner] of [['open sesame', false], ['boss', true]]) {
      const got = await unlock(file, password)
      assert.equal(got.owner, owner)
      assert.deepEqual(await saved(got.bytes), WORDS)
      assert.deepEqual(await textOf(file, got.open), WORDS)
      assert.ok(!Buffer.from(got.bytes).includes(password))
      await allThere(got.bytes, kind)
    }
    assert.ok(file.equals(before), 'the file itself is not changed')
    for (const wrong of ['open sesame ', 'Boss', '']) await assert.rejects(unlock(file, wrong), (e) => e.why === 'wrong' && e.message === 'unlock: wrong')
  })
  test(`${kind}${objectStreams ? ', object streams' : ''}: opens without a password, only the owner has one`, async () => {
    const file = lockedPdf({ kind, owner: 'boss', words: WORDS, objectStreams })
    assert.deepEqual(await textOf(file), WORDS)
    const got = await unlock(file)
    assert.equal(got.owner, false)
    assert.deepEqual(await saved(got.bytes), WORDS)
    assert.equal((await unlock(file, 'boss')).owner, true)
  })
}

test('passwords that are not plain English', async () => {
  for (const kind of ['rc4-40', 'rc4-128', 'aes-128', 'aes-256']) for (const password of ['Müller & Söhne 9€'.replace('€', '£'), 'пароль 秘密 🔑']) {
    const file = lockedPdf({ kind, user: password, objectStreams: true })
    const got = await unlock(file, password)
    assert.deepEqual(await saved(got.bytes, 2), ['Lease 1', 'Lease 2'], kind + ' ' + password)
    assert.deepEqual(await textOf(file, got.open), ['Lease 1', 'Lease 2'], 'pdf.js opens it with what unlock says: ' + kind + ' ' + password)
    await unlock(file, password.normalize('NFD')) // some keyboards send the dots on their own
  }
})

test('the length of a stream may stand elsewhere, or be wrong', async () => {
  for (const kind of ['rc4-128', 'aes-128', 'aes-256']) for (let round = 0; round < 6; round++) { // the locked bytes are new every time and may end in a line break
    const file = lockedPdf({ kind, user: 'x', words: WORDS, indirectLength: true, objectStreams: round % 2 === 1 })
    assert.deepEqual(await saved((await unlock(file, 'x')).bytes), WORDS, kind)
    const wrong = Buffer.from(file.toString('latin1').replace(/\/Length (\d+) 0 R/g, '/Length 7'), 'latin1')
    assert.deepEqual(await saved((await unlock(wrong, 'x')).bytes), WORDS, kind + ', wrong length')
  }
})

test('a "%" in locked bytes is not the start of a comment', async () => {
  const unlucky = />>\nstream\n[\s\S]{7}%[^\r\n]*\nendstream/ // about one file in a hundred, so make files until one is like that
  let file
  do file = lockedPdf({ user: 'x', words: WORDS }).toString('latin1')
  while (!unlucky.test(file))
  const wrong = Buffer.from(file.replace(/\/Length \d+ >>\nstream/g, '/Length 7 >>\nstream'), 'latin1')
  assert.deepEqual(await saved((await unlock(wrong, 'x')).bytes), WORDS)
})

test('metadata that was left readable stays readable', async () => {
  for (const kind of ['rc4-128-filter', 'aes-128', 'aes-256']) for (const objectStreams of [false, true]) {
    const file = lockedPdf({ kind, user: 'x', words: WORDS, meta: false, objectStreams })
    assert.ok(file.includes(XML))
    assert.deepEqual(await textOf(file, 'x'), WORDS)
    const got = await unlock(file, 'x')
    assert.deepEqual(await saved(got.bytes), WORDS)
    await allThere(got.bytes, kind)
  }
})

test('a damaged lock gives a reason, not a crash', async () => {
  const change = (file, from, to) => { const s = file.toString('latin1'); assert.match(s, from); return Buffer.from(s.replace(from, to), 'latin1') }
  const aes = lockedPdf({ user: 'x' }), v5 = lockedPdf({ kind: 'aes-256', user: 'x' })
  for (const [file, from, to] of [
    [aes, /\/O </, '/Q <'], [aes, /\/U <[0-9a-f]+>/, '/U <0011>'], [aes, /\/P -?\d+/, '/P (no)'], [aes, /\/V 4/, '/V 9'], [aes, /\/Standard/, '/Other'],
    [aes, /\/CFM \/AESV2/, '/CFM /Magic'], [aes, /\/Encrypt \d+ 0 R/, '/Encrypt 99 0 R'], [aes, /\/Root 1 0 R/g, ''], [v5, /\/UE </, '/XE <'], [v5, /\/R 6/, '/R 4'],
  ]) await assert.rejects(unlock(change(file, from, to), 'x'), (e) => ['broken', 'unsupported'].includes(e.why), String(from))
  for (const file of [aes.subarray(0, aes.length >> 1), Buffer.from('%PDF-1.7\n1 0 obj\n<< /A (((('), Buffer.from('%PDF-1.7\ntrailer\n<< /Encrypt << >> >>'), Buffer.from('%PDF-1.7\n1 0 obj\n' + '['.repeat(100000))])
    await assert.rejects(unlock(file, 'x'), (e) => ['broken', 'unsupported'].includes(e.why))
})

test('what the owner forbids', async () => {
  const no = -4 & ~8 & ~1024
  for (const [kind, P, may] of [['aes-128', -4, true], ['aes-128', no, false], ['aes-128', -4 & ~8, true], ['aes-128', -4 & ~1024, true], ['aes-256', no, false], ['aes-128', -4 & ~4, false], ['aes-128', -4 & ~16, true], ['rc4-40', -4 & ~8, false], ['rc4-40', -4, true]]) {
    const file = lockedPdf({ kind, owner: 'boss', P }), flags = await permissionsOf(file), anyone = await unlock(file)
    assert.equal(mayChange(flags, anyone), may, `${kind} ${P}`)
    assert.equal(mayChange(await permissionsOf(file, 'boss'), await unlock(file, 'boss')), true, 'the owner may')
  }
})

test('signs nobody sees in a password are left out, like the standard says', async () => {
  const file = lockedPdf({ kind: 'aes-256', user: 'open sesame' })
  assert.ok((await unlock(file, 'open\u00a0ses\u00adame')).bytes.length)
  await assert.rejects(unlock(file, 'opensesame'), { why: 'wrong' })
})
