// Makes made-up PDFs with a lock, for the tests and the browser check. Written from ISO 32000, 7.6, with Node's own MD5, AES
// and SHA, so it shares no code with web/unlock.mjs. pdf.js reads every kind it makes, so a mistake here can't cancel one there.
import crypto from 'node:crypto'; import zlib from 'node:zlib'
import * as pdfjs from '../web/vendor/pdfjs/pdf.min.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../web/vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href

/** The text of every page, as pdf.js reads it. */
export async function textOf(bytes, password) {
  const task = pdfjs.getDocument({ data: Uint8Array.from(bytes), password, verbosity: 0, isEvalSupported: false })
  try {
    const doc = await task.promise, out = []
    for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str).join(''))
    return out
  } finally { await task.destroy() }
}
export async function permissionsOf(bytes, password) {
  const task = pdfjs.getDocument({ data: Uint8Array.from(bytes), password, verbosity: 0 })
  try { return await (await task.promise).getPermissions() } finally { await task.destroy() }
}

export const KINDS = {
  'rc4-40': { V: 1, R: 2, n: 5 }, 'rc4-128': { V: 2, R: 3, n: 16 }, 'rc4-128-filter': { V: 4, R: 4, n: 16, cfm: 'V2' },
  'aes-128': { V: 4, R: 4, n: 16, cfm: 'AESV2' }, 'aes-256-r5': { V: 5, R: 5, n: 32, cfm: 'AESV3' }, 'aes-256': { V: 5, R: 6, n: 32, cfm: 'AESV3' },
}
const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex')
const md5 = (...l) => crypto.createHash('md5').update(Buffer.concat(l)).digest()
const sha = (bits, b) => crypto.createHash('sha' + bits).update(b).digest()
const pad = (b) => Buffer.concat([b, PAD]).subarray(0, 32)
const flip = (k, i) => Buffer.from(k.map((b) => b ^ i))
function rc4(key, data) {
  const s = [...Array(256).keys()], out = Buffer.alloc(data.length)
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) % 256; [s[i], s[j]] = [s[j], s[i]] }
  for (let n = 0, i = 0, j = 0; n < data.length; n++) { i = (i + 1) % 256; j = (j + s[i]) % 256; [s[i], s[j]] = [s[j], s[i]]; out[n] = data[n] ^ s[(s[i] + s[j]) % 256] }
  return out
}
const cbc = (key, iv, data, padded = false) => { const c = crypto.createCipheriv(`aes-${key.length * 8}-cbc`, key, iv); c.setAutoPadding(padded); return Buffer.concat([c.update(data), c.final()]) }
function hard(pw, salt, extra, R) {
  let k = sha(256, Buffer.concat([pw, salt, extra]))
  if (R === 5) return k
  for (let round = 0, e; ;) {
    e = cbc(k.subarray(0, 16), k.subarray(16, 32), Buffer.concat(Array(64).fill(Buffer.concat([pw, k, extra]))))
    k = sha([256, 384, 512][Number(BigInt('0x' + e.subarray(0, 16).toString('hex')) % 3n)], e)
    if (++round >= 64 && e[e.length - 1] <= round - 32) return k.subarray(0, 32)
  }
}
/** Before V 5 most programs store one byte for each letter. */
const oldBytes = (s) => Buffer.from(s, /^[\0-\xff]*$/.test(s) ? 'latin1' : 'utf8')

function lock({ V, R, n, cfm }, user, owner, P, meta, id) {
  const hex = (b) => `<${b.toString('hex')}>`, p4 = Buffer.alloc(4); p4.writeInt32LE(P)
  let key, O, U, more = ''
  if (V === 5) {
    const pw = (s) => Buffer.from(s.normalize('NFKC'), 'utf8').subarray(0, 127), [uv, uk, ov, ok] = [1, 2, 3, 4].map(() => crypto.randomBytes(8)), none = Buffer.alloc(0), zero = Buffer.alloc(16)
    key = crypto.randomBytes(32)
    U = Buffer.concat([hard(pw(user), uv, none, R), uv, uk])
    O = Buffer.concat([hard(pw(owner), ov, U, R), ov, ok])
    const ecb = crypto.createCipheriv('aes-256-ecb', key, null); ecb.setAutoPadding(false)
    const perms = ecb.update(Buffer.concat([p4, Buffer.from([255, 255, 255, 255]), Buffer.from((meta ? 'T' : 'F') + 'adb'), crypto.randomBytes(4)]))
    more = ` /UE ${hex(cbc(hard(pw(user), uk, none, R), zero, key))} /OE ${hex(cbc(hard(pw(owner), ok, U, R), zero, key))} /Perms ${hex(perms)}`
  } else {
    const u = oldBytes(user), o = oldBytes(owner || user)
    let h = md5(pad(o))
    if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h)
    O = pad(u)
    for (let i = 0; i < (R >= 3 ? 20 : 1); i++) O = rc4(flip(h.subarray(0, n), i), O)
    key = md5(pad(u), O, p4, id, meta || R < 4 ? Buffer.alloc(0) : Buffer.from('ffffffff', 'hex'))
    if (R >= 3) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, n))
    key = key.subarray(0, n)
    if (R === 2) U = rc4(key, PAD)
    else { let x = md5(PAD, id); for (let i = 0; i < 20; i++) x = rc4(flip(key, i), x); U = Buffer.concat([x, crypto.randomBytes(16)]) }
  }
  const filters = V >= 4 ? ` /CF << /StdCF << /CFM /${cfm} /AuthEvent /DocOpen /Length ${n} >> >> /StmF /StdCF /StrF /StdCF` : ''
  const dict = `<< /Filter /Standard /V ${V} /R ${R} /Length ${n * 8} /P ${P} /O ${hex(O)} /U ${hex(U)}${more}${filters}${meta ? '' : ' /EncryptMetadata false'} >>`
  const seal = (data, num) => {
    const aes = cfm?.startsWith('AES')
    const own = V === 5 ? key : md5(key, Buffer.from([num, num >> 8, num >> 16, 0, 0]), aes ? Buffer.from('sAlT') : Buffer.alloc(0)).subarray(0, Math.min(n + 5, 16))
    if (!aes) return rc4(own, data)
    const iv = crypto.randomBytes(16)
    return Buffer.concat([iv, cbc(own, iv, data, true)])
  }
  return { dict, seal }
}

export const TITLE = 'Made-up title (with) a \\ slash', NOTE = 'A note é', XML = '<x:xmpmeta>made-up metadata</x:xmpmeta>', OPENLY = 'this stream is never locked'
/**
 * A PDF whose pages say `words`. user: the password to open it ('' opens without one). owner: the password that allows all.
 * objectStreams: like most modern files. indirectLength: the length of a stream stands in another object, after it.
 */
export function lockedPdf({ kind = 'aes-128', user = '', owner = 'the owner', words = ['Lease 1', 'Lease 2'], objectStreams = false, P = -4, meta = true, indirectLength = false } = {}) {
  const spec = KINDS[kind], id = crypto.randomBytes(16), { dict, seal } = lock(spec, user, owner, P, meta, id)
  const n = words.length, pageNum = (i) => 10 + i * 3, bin = (s) => Buffer.from(s, 'latin1')
  // Each string is written both ways a PDF knows. Inside an object stream they are written openly.
  const literal = (b) => '(' + [...b].map((c) => (c < 32 || c > 126 || c === 40 || c === 41 || c === 92 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c))).join('') + ')'
  const writer = (num) => (num === null ? { a: (s) => literal(bin(s)), b: (s) => `<${bin(s).toString('hex')}>` } : { a: (s) => literal(seal(bin(s), num)), b: (s) => `<${seal(bin(s), num).toString('hex')}>` })
  const plain = [
    [1, () => `<< /Type /Catalog /Pages 2 0 R /Metadata 4 0 R${spec.V >= 4 ? ' /Openly 6 0 R' : ''} >>`],
    [2, () => `<< /Type /Pages /Kids [${words.map((_, i) => pageNum(i) + ' 0 R').join(' ')}] /Count ${n} >>`],
    [3, () => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'],
    [5, (s) => `<< /Title ${s.a(TITLE)} /Subject ${s.b(NOTE)} >>`],
    ...words.map((_, i) => [pageNum(i), (s) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageNum(i) + 1} 0 R /Annots [<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents ${s.a(NOTE)} >>] >>`]),
  ]
  const streams = [
    { num: 4, head: () => '/Type /Metadata /Subtype /XML', data: bin(XML), open: !meta },
    ...(spec.V >= 4 ? [{ num: 6, head: () => '/Filter [/Crypt] /DecodeParms [<< /Type /CryptFilterDecodeParms /Name /Identity >>]', data: bin(OPENLY), open: true }] : []),
    ...words.map((w, i) => ({ num: pageNum(i) + 1, head: (s) => `/Filter /FlateDecode /Marker ${s.b(NOTE)}`, data: zlib.deflateSync(bin(`BT /F1 40 Tf 60 700 Td ${literal(bin(w))} Tj ET`)), later: indirectLength ? pageNum(i) + 2 : 0 })),
  ]
  const parts = [bin('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')], at = new Map(), inside = new Map()
  let size = parts[0].length
  const put = (...l) => { for (const x of l) { const b = typeof x === 'string' ? bin(x) : x; parts.push(b); size += b.length } }
  const stream = (num, head, data, later = 0) => { at.set(num, size); put(`${num} 0 obj\n<< ${head} /Length ${later ? later + ' 0 R' : data.length} >>\nstream\n`, data, '\nendstream\nendobj\n') }
  const object = (num, body) => { at.set(num, size); put(`${num} 0 obj\n${body}\nendobj\n`) }
  const encNum = pageNum(n) + 1, packNum = encNum + 1, xrefNum = encNum + 2
  if (!objectStreams) for (const [num, body] of plain) object(num, body(writer(num)))
  for (const s of streams) {
    const data = s.open ? s.data : seal(s.data, s.num)
    stream(s.num, s.head(writer(s.num)), data, s.later)
    if (s.later) object(s.later, String(data.length))
  }
  object(encNum, dict)
  const trailer = `/Root 1 0 R /Info 5 0 R /Encrypt ${encNum} 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]`
  if (objectStreams) {
    let body = '', index = ''
    plain.forEach(([num, make], k) => { inside.set(num, k); index += `${num} ${body.length} `; body += make(writer(null)) + '\n' })
    stream(packNum, `/Type /ObjStm /N ${plain.length} /First ${index.length} /Filter /FlateDecode`, seal(zlib.deflateSync(bin(index + body)), packNum))
    const rows = Buffer.alloc((xrefNum + 1) * 7)
    at.set(xrefNum, size)
    for (let i = 0; i <= xrefNum; i++) {
      const [type, second, third] = inside.has(i) ? [2, packNum, inside.get(i)] : at.has(i) ? [1, at.get(i), 0] : [0, 0, i ? 0 : 65535]
      rows.writeUInt8(type, i * 7); rows.writeUInt32BE(second, i * 7 + 1); rows.writeUInt16BE(third, i * 7 + 5)
    }
    const start = size
    stream(xrefNum, `/Type /XRef /Size ${xrefNum + 1} /W [1 4 2] ${trailer}`, rows)
    put(`startxref\n${start}\n%%EOF\n`)
  } else {
    const start = size, last = encNum
    put(`xref\n0 ${last + 1}\n`)
    for (let i = 0; i <= last; i++) put(at.has(i) ? `${String(at.get(i)).padStart(10, '0')} 00000 n \n` : `0000000000 ${i ? '00000' : '65535'} f \n`)
    put(`trailer\n<< /Size ${last + 1} ${trailer} >>\nstartxref\n${start}\n%%EOF\n`)
  }
  return Buffer.concat(parts)
}
