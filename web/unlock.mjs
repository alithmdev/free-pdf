// Takes the password off an encrypted PDF, so pdf-lib can copy its pages (it can't decrypt). Works in a browser and in Node.
// Only the standard security handler of ISO 32000, 7.6: RC4 and AES, V 1, 2, 4 and 5, R 2 to 6.
// The file is read from front to back. Every object keeps its bytes, only its strings and its stream are decrypted.
// An object stream is encrypted as one stream and nothing inside it is encrypted again, so decrypting the stream is enough.
// The password is used here and not kept. It is never part of an error.

const fail = (why) => Object.assign(new Error('unlock: ' + why), { why })
const latin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const utf8 = (s) => new TextEncoder().encode(s)
const join = (list) => { const o = new Uint8Array(list.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of list) { o.set(a, i); i += a.length } return o }
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
const NONE = new Uint8Array(0)

// ---- MD5 and RC4, by hand: WebCrypto has neither
const TURNS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
const SINES = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32))
export function md5(data) {
  const n = data.length, all = new Uint8Array(((n + 8 >> 6) + 1) * 64), v = new DataView(all.buffer), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]
  all.set(data); all[n] = 0x80; v.setUint32(all.length - 8, (n * 8) >>> 0, true); v.setUint32(all.length - 4, Math.floor(n / 2 ** 29), true)
  for (let at = 0; at < all.length; at += 64) {
    let [a, b, c, d] = h
    for (let i = 0; i < 64; i++) {
      const [f, g] = i < 16 ? [(b & c) | (~b & d), i] : i < 32 ? [(d & b) | (~d & c), (5 * i + 1) % 16] : i < 48 ? [b ^ c ^ d, (3 * i + 5) % 16] : [c ^ (b | ~d), (7 * i) % 16]
      const s = TURNS[(i >> 4) * 4 + (i % 4)], x = (f + a + SINES[i] + v.getUint32(at + g * 4, true)) | 0
      a = d; d = c; c = b; b = (b + ((x << s) | (x >>> (32 - s)))) | 0
    }
    ;[a, b, c, d].forEach((x, i) => { h[i] = (h[i] + x) | 0 })
  }
  const out = new Uint8Array(16), o = new DataView(out.buffer)
  h.forEach((x, i) => o.setUint32(i * 4, x >>> 0, true))
  return out
}
export function rc4(key, data) {
  const s = new Uint8Array(256).map((_, i) => i), out = new Uint8Array(data.length)
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t }
  for (let n = 0, i = 0, j = 0; n < data.length; n++) { i = (i + 1) & 255; j = (j + s[i]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; out[n] = data[n] ^ s[(s[i] + s[j]) & 255] }
  return out
}

// ---- AES-CBC and SHA from WebCrypto
const aes = (key) => crypto.subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt', 'decrypt'])
const cbc = async (key, iv, data) => new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, data))
const sha = async (bits, data) => new Uint8Array(await crypto.subtle.digest('SHA-' + bits, data))
/** Whole blocks in, whole blocks out. WebCrypto insists on padding, so one more block that is pure padding is made first. */
async function decrypt(key, iv, data) {
  if (!data.length) return data
  const extra = await cbc(key, data.slice(-16), NONE)
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, join([data, extra])))
}
/** A string or stream of the file: the IV in the first 16 bytes, padding at the end. */
async function unpad(key, data) {
  const whole = data.length - 16 - (data.length % 16)
  if (whole < 16) return NONE
  const out = await decrypt(key, data.subarray(0, 16), data.subarray(16, 16 + whole)), n = out.at(-1)
  return n >= 1 && n <= 16 ? out.subarray(0, out.length - n) : out
}

// ---- the key of the file, from a password
const PAD = latin('\x28\xbf\x4e\x5e\x4e\x75\x8a\x41\x64\x00\x4e\x56\xff\xfa\x01\x08\x2e\x2e\x00\xb6\xd0\x68\x3e\x80\x2f\x0c\xa9\xfe\x64\x53\x69\x7a')
const pad32 = (pw) => join([pw.subarray(0, 32), PAD]).subarray(0, 32)
const flip = (key, i) => key.map((b) => b ^ i)
function userKey(e, pw) { // algorithms 2 and 4 to 6: the key, when pw is the user password
  const p = new Uint8Array(4); new DataView(p.buffer).setInt32(0, e.P | 0, true)
  let key = md5(join([pad32(pw), e.O.subarray(0, 32), p, e.id, e.R >= 4 && !e.meta ? latin('\xff\xff\xff\xff') : NONE]))
  if (e.R >= 3) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, e.n))
  key = key.subarray(0, e.n)
  if (e.R === 2) return same(rc4(key, PAD), e.U.subarray(0, 32)) ? key : null
  let h = md5(join([PAD, e.id]))
  for (let i = 0; i < 20; i++) h = rc4(flip(key, i), h)
  return same(h, e.U.subarray(0, 16)) ? key : null
}
function fromOwner(e, pw) { // algorithm 7: /O holds the user password, locked with the owner password
  let h = md5(pad32(pw))
  if (e.R >= 3) for (let i = 0; i < 50; i++) h = md5(h)
  const key = h.subarray(0, e.n)
  let out = e.O.subarray(0, 32)
  for (let i = e.R === 2 ? 0 : 19; i >= 0; i--) out = rc4(flip(key, i), out)
  return out
}
async function hardened(pw, salt, extra, R) { // algorithm 2.B
  let k = await sha(256, join([pw, salt, extra]))
  if (R === 5) return k
  for (let i = 0, out; i < 64 || out.at(-1) > i - 32; i++) {
    const one = join([pw, k, extra]), many = join(Array(64).fill(one))
    out = (await cbc(await aes(k.subarray(0, 16)), k.subarray(16, 32), many)).subarray(0, many.length)
    k = await sha([256, 384, 512][out.subarray(0, 16).reduce((a, b) => a + b, 0) % 3], out)
  }
  return k.subarray(0, 32)
}
// RFC 4013: signs nobody sees are left out, every kind of space is a space.
const prepared = (s) => s.replace(/[\u00ad\u034f\u1806\u180b-\u180d\u200b-\u200d\u2060\ufe00-\ufe0f\ufeff]/g, '').replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ').normalize('NFKC')
/** Gives { key, owner, open } or null. `open` is what pdf.js needs to hear to open the same file. */
async function findKey(e, typed) {
  if (e.V === 5) {
    for (const form of new Set([prepared(typed), typed])) {
      const pw = utf8(form).subarray(0, 127), U = e.U.subarray(0, 48)
      const fits = async (entry, extra) => same(await hardened(pw, entry.subarray(32, 40), extra, e.R), entry.subarray(0, 32))
      const unwrap = async (entry, extra, box) => decrypt(await aes(await hardened(pw, entry.subarray(40, 48), extra, e.R)), new Uint8Array(16), box)
      if (typed && await fits(e.O, U)) return { key: await unwrap(e.O, U, e.OE), owner: true, open: form }
      if (await fits(e.U, NONE)) return { key: await unwrap(e.U, NONE, e.UE), owner: false, open: form }
    }
    return null
  }
  // Older files don't say how letters outside plain English become bytes. Most programs use one byte, some use UTF-8.
  for (const s of new Set([typed, typed.normalize('NFC'), typed.normalize('NFD')]))
    for (const pw of [...(/^[\0-\xff]*$/.test(s) ? [latin(s)] : []), utf8(s)]) {
      const asOwner = typed ? userKey(e, fromOwner(e, pw)) : null, key = asOwner ?? userKey(e, pw)
      if (key) return { key, owner: !!asOwner, open: String.fromCharCode(...pw) }
    }
  return null
}

// ---- reading the file
const SPACE = new Set([0, 9, 10, 12, 13, 32]), ENDS = new Set([...SPACE, ...latin('()<>[]{}/%')])
function reader(b) {
  const r = { i: 0 }
  r.skip = () => {
    for (;;) {
      if (SPACE.has(b[r.i])) r.i++
      else if (b[r.i] === 37) while (r.i < b.length && b[r.i] !== 10 && b[r.i] !== 13) r.i++
      else return
    }
  }
  r.word = () => { const s = r.i; while (r.i < b.length && !ENDS.has(b[r.i]) && r.i - s < 4000) r.i++; return String.fromCharCode(...b.subarray(s, r.i)) }
  r.is = (word, at = r.i) => [...word].every((c, k) => b[at + k] === c.charCodeAt(0))
  function literal() {
    const out = []
    for (let open = 1; r.i < b.length;) {
      let x = b[r.i++]
      if (x === 92) { // backslash
        x = b[r.i++]
        const known = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[x]
        if (known !== undefined) out.push(known)
        else if (x >= 48 && x <= 55) { let n = x - 48; for (let k = 0; k < 2 && b[r.i] >= 48 && b[r.i] <= 55; k++) n = n * 8 + b[r.i++] - 48; out.push(n & 255) }
        else if (x === 13) { if (b[r.i] === 10) r.i++ } else if (x !== 10) out.push(x)
        continue
      }
      if (x === 40) open++
      if (x === 41 && !--open) break
      if (x === 13) { if (b[r.i] === 10) r.i++; x = 10 }
      out.push(x)
    }
    return Uint8Array.from(out)
  }
  /** One value, with the place it stands at: s to e. */
  r.value = (deep = 0) => {
    r.skip()
    const s = r.i, c = b[s], done = (t, more) => ({ t, s, e: r.i, ...more })
    if (s >= b.length || deep > 100) throw fail('broken')
    if (c === 60 && b[s + 1] === 60) {
      const map = new Map()
      for (r.i += 2; ;) {
        r.skip()
        if (b[r.i] === 62 && b[r.i + 1] === 62) { r.i += 2; return done('dict', { map }) }
        const k = r.value(deep + 1)
        if (k.t === 'name') map.set(k.v, r.value(deep + 1))
      }
    }
    if (c === 91) {
      const items = []
      for (r.i++; ;) { r.skip(); if (b[r.i] === 93) { r.i++; return done('array', { items }) } items.push(r.value(deep + 1)) }
    }
    if (c === 40) { r.i++; const v = literal(); return done('str', { v }) }
    if (c === 60) {
      let hex = ''
      for (r.i++; r.i < b.length && b[r.i] !== 62; r.i++) if (!SPACE.has(b[r.i])) hex += String.fromCharCode(b[r.i])
      r.i++
      return done('str', { v: Uint8Array.from((hex.length % 2 ? hex + '0' : hex).match(/../g) ?? [], (h) => parseInt(h, 16)) })
    }
    if (c === 47) { r.i++; const v = r.word().replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); return done('name', { v }) }
    const w = r.word()
    if (!w) throw fail('broken')
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) return done('word', { v: w })
    const num = done('num', { v: +w })
    if (/^\d+$/.test(w)) { // "12 0 R"
      r.skip(); const gen = r.word(); r.skip()
      if (/^\d+$/.test(gen) && r.word() === 'R') return done('ref', { num: +w, gen: +gen })
      r.i = num.e
    }
    return num
  }
  return r
}

/** Every object in file order, and what the trailers and cross-reference streams say. */
function scan(b) {
  const r = reader(b), objects = [], trailer = {}
  const note = (d) => { for (const k of ['Root', 'Info', 'ID', 'Encrypt']) if (d.map?.has(k)) trailer[k] = d.map.get(k) }
  // Only white space may stand before "endstream". A "%" in locked bytes must not count as the start of a comment.
  const endsAt = (at) => { while (SPACE.has(b[at])) at++; return r.is('endstream', at) }
  while (r.skip(), r.i < b.length) {
    const s = r.i, w = r.word()
    if (w === 'trailer') { try { note(r.value()) } catch { /* damaged */ } continue }
    if (!/^\d+$/.test(w)) { if (r.i === s) r.i++; continue }
    r.skip(); const gen = r.word(); r.skip()
    if (!/^\d+$/.test(gen) || r.word() !== 'obj') { r.i = s + w.length; continue }
    try {
      const o = { num: +w, gen: +gen, v: r.value() }
      r.skip()
      if (o.v.t === 'dict' && r.is('stream')) {
        r.i += 6
        while (b[r.i] === 32) r.i++
        if (b[r.i] === 13) r.i++
        if (b[r.i] === 10) r.i++
        o.start = r.i
        const L = o.v.map.get('Length')
        if (L?.t === 'num' && o.start + L.v <= b.length && endsAt(o.start + L.v)) o.end = o.start + L.v
        let at = o.end ?? o.start
        while (at = b.indexOf(101, at), at >= 0 && !r.is('endstream', at)) at++
        o.found = at < 0 ? b.length : at
        r.i = o.found + 9
        if (o.v.map.get('Type')?.v === 'XRef') note(o.v)
      }
      objects.push(o)
    } catch { r.i = s + w.length }
  }
  return { objects, trailer, endsAt }
}

/** The bytes of one stream. The length may stand in another object, or be wrong. */
function contents(b, o, byNum, endsAt, blocks) {
  if (o.end !== undefined) return b.subarray(o.start, o.end)
  const L = o.v.map.get('Length'), n = L?.t === 'ref' ? byNum.get(L.num)?.v.v : undefined
  if (n >= 0 && o.start + n <= b.length && endsAt(o.start + n)) return b.subarray(o.start, o.start + n)
  let e = o.found // then: up to "endstream", without the end of line in front of it
  if (b[e - 1] === 10) e--
  if (b[e - 1] === 13) e--
  const whole = o.start + Math.ceil((e - o.start) / 16) * 16
  return b.subarray(o.start, blocks && whole <= o.found ? whole : e)
}

// ---- the lock itself
function lockOf(dict, byNum, trailer) {
  const get = (k, d = dict) => { const v = d?.map?.get(k); return v?.t === 'ref' ? byNum.get(v.num)?.v : v }
  if (dict?.t !== 'dict') throw fail('broken')
  const V = get('V')?.v ?? 0, R = get('R')?.v
  if (get('Filter')?.v !== 'Standard' || ![1, 2, 4, 5].includes(V) || ![2, 3, 4, 5, 6].includes(R)) throw fail('unsupported')
  const text = (k, least) => { const v = get(k); if (v?.t !== 'str' || v.v.length < least) throw fail('broken'); return v.v }
  if (get('P')?.t !== 'num' || (V === 5) !== (R >= 5)) throw fail('broken')
  const e = { V, R, P: get('P').v, O: text('O', V === 5 ? 48 : 32), U: text('U', V === 5 ? 48 : 32), id: trailer.ID?.items?.[0]?.v ?? NONE, meta: get('EncryptMetadata')?.v !== 'false' }
  if (V === 5) { e.OE = text('OE', 32).subarray(0, 32); e.UE = text('UE', 32).subarray(0, 32) }
  e.n = R === 2 || V === 1 ? 5 : V === 4 ? 16 : Math.min(16, Math.max(5, (get('Length')?.v ?? 40) >> 3))
  // Which cipher for what. Before V 4 everything is RC4. Later the file names a "crypt filter".
  e.method = (name) => {
    if (name === 'Identity') return 'none'
    const how = get('CFM', get(name, get('CF')))?.v
    if (how === 'V2') return 'rc4'
    if (how === 'AESV2' || how === 'AESV3') return 'aes'
    if (how === 'None') return 'none'
    throw fail('unsupported')
  }
  const named = (k, or) => (V < 4 ? 'rc4' : e.method(get(k)?.v ?? or))
  e.streams = named('StmF', 'Identity'); e.strings = named('StrF', 'Identity'); e.attached = named('EFF', get('StmF')?.v ?? 'Identity')
  return e
}

/**
 * bytes: a PDF with a lock. password: what the person typed, or '' for a file that opens without one.
 * Gives { bytes, owner, R, open }: the same file without the lock, and whether the owner's password was given.
 * Throws { why: 'wrong' | 'unsupported' | 'broken' }.
 */
export async function unlock(bytes, password = '') {
  const { objects, trailer, endsAt } = scan(bytes), byNum = new Map(objects.map((o) => [o.num, o])), ref = trailer.Encrypt
  if (!ref) throw fail('unsupported')
  const e = lockOf(ref.t === 'ref' ? byNum.get(ref.num)?.v : ref, byNum, trailer), found = await findKey(e, password)
  if (!found) throw fail('wrong')

  // Before V 5 every object has its own key (algorithm 1).
  async function open(data, how, o) {
    if (how === 'none') return data
    const key = e.V === 5 ? found.key : md5(join([found.key, Uint8Array.of(o.num, o.num >> 8, o.num >> 16, o.gen, o.gen >> 8), how === 'aes' ? latin('sAlT') : NONE])).subarray(0, Math.min(e.n + 5, 16))
    if (how === 'rc4') return rc4(key, data)
    return unpad(await (e.V === 5 ? (e.imported ??= aes(key)) : aes(key)), data)
  }
  const strings = (v, into = []) => {
    if (v.t === 'str') into.push(v)
    if (v.t === 'array') for (const x of v.items) strings(x, into)
    if (v.t === 'dict') for (const [k, x] of v.map) if (!(k === 'Contents' && v.map.has('ByteRange'))) strings(x, into) // a signature's own value is never encrypted
    return into
  }
  const hex = (d) => latin('<' + Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('') + '>')
  const raw = (v) => bytes.subarray(v.s, v.e)

  const out = [latin('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')]
  let most = 0
  for (const o of objects) {
    const map = o.v.t === 'dict' ? o.v.map : null, type = map?.get('Type')?.v, stream = o.start !== undefined
    if ((ref.t === 'ref' && o.num === ref.num) || (stream && type === 'XRef')) continue // the old lock and the old tables stay behind
    most = Math.max(most, o.num)
    const swaps = [] // what changes inside the object: [from, to, new bytes]
    for (const s of strings(o.v)) swaps.push([s.s, s.e, hex(await open(s.v, e.strings, o))])
    let data
    if (stream) {
      let how = type === 'EmbeddedFile' ? e.attached : type === 'Metadata' && !e.meta ? 'none' : e.streams
      const filter = map.get('Filter'), first = filter?.t === 'array' ? filter.items[0] : filter
      if (first?.v === 'Crypt') { // this stream names its own filter. It is taken out, the others stay.
        const parms = map.get('DecodeParms'), own = parms?.t === 'array' ? parms.items[0] : parms
        how = e.method(own?.map?.get('Name')?.v ?? 'Identity')
        const rest = (v) => join([latin('['), ...(v.t === 'array' ? v.items.slice(1).flatMap((x) => [raw(x), latin(' ')]) : []), latin(']')])
        swaps.push([filter.s, filter.e, rest(filter)])
        if (parms) swaps.push([parms.s, parms.e, rest(parms)])
      }
      data = await open(contents(bytes, o, byNum, endsAt, how === 'aes'), how, o)
      const L = map.get('Length')
      swaps.push(L ? [L.s, L.e, latin(String(data.length))] : [o.v.e - 2, o.v.e - 2, latin(' /Length ' + data.length)])
    }
    out.push(latin(`${o.num} ${o.gen} obj\n`))
    let at = o.v.s
    for (const [from, to, put] of swaps.sort((a, b) => a[0] - b[0])) { if (from < at) continue; out.push(bytes.subarray(at, from), put); at = to }
    out.push(bytes.subarray(at, o.v.e))
    if (stream) out.push(latin('\nstream\n'), data, latin('\nendstream'))
    out.push(latin('\nendobj\n'))
  }
  if (!trailer.Root) throw fail('broken')
  out.push(latin(`trailer\n<< /Size ${most + 1}`))
  for (const k of ['Root', 'Info', 'ID']) if (trailer[k]) out.push(latin(` /${k} `), raw(trailer[k]))
  out.push(latin(' >>\nstartxref\n0\n%%EOF\n'))
  return { bytes: join(out), owner: found.owner, R: e.R, open: found.open }
}

/** May the pages be put in a new order? flags: the Set that pdf.js getPermissions() gives. Before R 3 putting pages together was part of changing them.
 * Printing has to be allowed too: the saved file can be printed by anybody. */
export const mayChange = (flags, { owner, R }) => owner || !flags || (flags.has(4) && (flags.has(8) || (R >= 3 && flags.has(1024))))
