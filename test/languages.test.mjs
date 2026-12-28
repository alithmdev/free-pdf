import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import en from '../web/words.mjs'
const web = new URL('../web/', import.meta.url), read = (f) => fs.readFileSync(new URL(f, web), 'utf8')
const others = fs.readdirSync(web).map((f) => /^words\.(.+)\.mjs$/.exec(f)?.[1]).filter(Boolean)
const pages = { en: 'index.html', ...Object.fromEntries(others.map((l) => [l, l + '/index.html'])) }
const at = (l) => 'https://alithm.dev/pdf/' + (l === 'en' ? '' : l + '/')

// Every word, with its way there: menu.only and so on.
const flat = (o, way = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, way + k + '.') : [[way + k, v]]))
const kinds = (o) => flat(o).map(([k, v]) => k + ': ' + typeof v).sort()

test('every language has the words of the English one', async () => {
  assert.ok(others.includes('es'))
  for (const l of ['en', ...others]) {
    const w = l === 'en' ? en : (await import(`../web/words.${l}.mjs`)).default
    assert.deepEqual(kinds(w), kinds(en), l)
    for (const [k, f] of flat(w).filter(([, v]) => typeof v === 'function')) for (const n of [0, 1, 5]) {
      const got = f(n, k === 'extras' ? { marks: true, files: true } : n, n)
      assert.ok(typeof got === 'string' && got && !got.includes('undefined'), `${l} ${k}(${n}): ${got}`)
    }
  }
})
test('a missing file or word is said in English', async () => {
  const { filled, wordsFor } = await import('../web/lang.mjs')
  assert.equal(await wordsFor('xx'), en)
  const w = filled(en, { save: 'Guardar', menu: { title: 'Otro' } })
  assert.deepEqual([w.save, w.add, w.menu.title, w.menu.close, w.lock.open], ['Guardar', en.add, 'Otro', en.menu.close, en.lock.open])
  assert.equal((await wordsFor('es')).save, 'Guardar PDF')
})
test('names of saved files are in the language', async () => {
  const { saveName } = await import('../web/core.mjs'), es = (await import('../web/words.es.mjs')).default
  assert.equal(saveName(['Recibo.pdf', 'b.jpg'], es.file.chosen, es.file), 'Recibo y 1 más, páginas elegidas')
  assert.equal(saveName([], '', es.file), 'páginas')
})
test('every page has the same parts and the same rules', () => {
  const ids = (h) => [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]).sort(), rules = (h) => /Content-Security-Policy" content="([^"]+)"/.exec(h)[1]
  for (const [l, f] of Object.entries(pages)) {
    const h = read(f)
    assert.ok(h.includes(`<html lang="${l}">`), f)
    assert.deepEqual(ids(h), ids(read('index.html')), f)
    assert.equal(rules(h), rules(read('index.html')), f)
    assert.ok(!h.includes('<base'), f)
  }
})
test('every page says where the other languages are', () => {
  const want = [...Object.keys(pages).map((l) => [l, at(l)]), ['x-default', at('en')]].sort()
  for (const [l, f] of Object.entries(pages)) {
    const h = read(f)
    assert.deepEqual([...h.matchAll(/^<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/gm)].map((m) => [m[1], m[2]]).sort(), want, f)
    assert.ok(h.includes(`<link rel="canonical" href="${at(l)}">`) && h.includes(`<meta property="og:url" content="${at(l)}">`), f)
    const links = [...h.matchAll(/<a href="([^"]+)" hreflang="([^"]+)" lang="([^"]+)">/g)].map((m) => [m[2], m[3], new URL(m[1], at(l)).href]) // the links a person sees
    assert.deepEqual(links.sort(), Object.keys(pages).filter((o) => o !== l).map((o) => [o, o, at(o)]).sort(), f)
  }
})
test('the offline list has what every page needs', () => {
  const list = eval(/const FILES = (\[.*?\])/s.exec(read('sw.js'))[1]).map((f) => new URL(f, at('en')).href)
  for (const [l, f] of Object.entries(pages)) {
    const needs = [...read(f).matchAll(/<(?:link rel="(?:stylesheet|icon|manifest)"[^>]*? href|script type="module" src)="([^"]+)"/g)].map((m) => new URL(m[1], at(l)).href)
    assert.equal(needs.length, 4, f)
    for (const x of [at(l), ...needs, at('en') + (l === 'en' ? 'words.mjs' : `words.${l}.mjs`), at('en') + 'lang.mjs']) assert.ok(list.includes(x), x + ' is missing in the list')
    const m = JSON.parse(read(f.replace('index.html', 'app.webmanifest')))
    assert.equal(m.name, 'Free PDF')
    for (const a of [m.start_url, m.scope]) assert.equal(new URL(a, at(l) + 'app.webmanifest').href, at(l), f)
    for (const i of m.icons) assert.ok(fs.existsSync(new URL(i.src, new URL(f, web))), i.src)
  }
})
