import W, { LANG, LOCALE } from './lang.mjs'
import * as C from './core.mjs'
import { openFile, draw, tools, asJpeg, inked, FONT } from './look.mjs'
import { makePdf, sheetFor, Locked, LINE } from './make.mjs'
import { zip } from './zip.mjs'
import { give, unsaved, forComputer, installed } from './give.mjs'

const $ = (id) => document.getElementById(id), files = new Map(), history = C.past([])
let pages = [], chosen = new Set(), anchor = null, focus = null, paper = /-(US|CA|MX|PH|419|CO|VE|CL|GT|SV|HN|NI|CR|PA|DO|PR)\b/.test(navigator.language) ? 'letter' : 'a4', small = false, numbers = '', dirty = false, fileNo = 0
function el(tag, set = {}, ...kids) {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(set)) if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k in n && k !== 'role') n[k] = v; else if (v != null) n.setAttribute(k, v)
  n.append(...kids.flat().filter((k) => k != null && k !== false)); return n
}
const button = (text, onclick, set = {}) => el('button', { type: 'button', onclick, ...set }, text)
let hush
function say(text, bad = false, stay = false) { $('said').textContent = text; $('said').className = bad ? 'bad' : ''; clearTimeout(hush); if (!stay) hush = setTimeout(() => { $('said').textContent = '' }, bad ? 12000 : 5000) }
const MB = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const size = (n) => (n > 1e6 ? MB.format(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB')

// ---- pages
function change(next, { keep = true } = {}) {
  if (next === pages) return
  history.set(next); pages = next; mark(true)
  if (!keep) chosen = new Set()
  chosen = new Set([...chosen].filter((id) => pages.some((p) => p.id === id)))
  show()
}
function mark(yes) { dirty = yes; unsaved(yes && pages.length > 0) }
function jump(list) { pages = list; chosen = new Set([...chosen].filter((id) => pages.some((p) => p.id === id))); mark(true); show() }

const numberAt = (i, all) => C.numberText(numbers, i, all, W.numberOf)
const made = new Map(), waiting = new Map(); let busy = 0
const FEW = 10, lookOf = (p) => [pages.length <= FEW, p.file, p.index, p.rot, paper, numberAt(pages.indexOf(p), pages.length), JSON.stringify(p.marks.map((m) => ({ ...m, src: m.src?.length })))].join('|')
const seen = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { waiting.set(e.target.dataset.id, e.target); feed() } else waiting.delete(e.target.dataset.id) }, { rootMargin: '500px' })
async function feed() {
  if (busy >= 2 || !waiting.size) return
  const [id, li] = waiting.entries().next().value, p = pages.find((x) => x.id === id); waiting.delete(id)
  if (!p) return feed()
  const want = lookOf(p); if (li.dataset.look === want) return feed()
  busy++
  try {
    let c = made.get(want)
    if (!c) { const s = C.shown(p), box = li.querySelector('.pic').getBoundingClientRect(), k = Math.min(box.width / s.w, box.height / s.h); c = await draw(p, files.get(p.file), Math.max(60, s.w * k * Math.min(2, devicePixelRatio || 1)), { paper, number: numberAt(pages.indexOf(p), pages.length) }); c.css = [s.w * k, s.h * k]; made.set(want, c); if (made.size > 400) made.delete(made.keys().next().value) }
    if (li.isConnected && li.dataset.want === want) {
      const v = c.parentNode ? Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }) : c
      if (v !== c) v.getContext('2d').drawImage(c, 0, 0)
      v.style.width = c.css[0] + 'px'; v.style.height = c.css[1] + 'px'; li.querySelector('.pic').replaceChildren(v); li.dataset.look = want
    }
  } catch (e) { console.error(e) } finally { busy--; feed() }
}
function show() {
  const any = pages.length > 0, ol = $('pages'), old = new Map([...ol.children].map((li) => [li.dataset.id, li]))
  ol.classList.toggle('few', pages.length <= FEW); $('start').hidden = any; ol.hidden = !any; $('tools').hidden = !any
  $('langs').hidden = files.size > 0 // another language is another page: only before files are added, so no work gets lost
  pages.forEach((p, i) => {
    let li = old.get(p.id); old.delete(p.id)
    if (!li) { li = el('li', { role: 'option', draggable: true }, el('div', { className: 'pic' }, el('i')), el('b')); li.dataset.id = p.id; const s = C.shown(p); li.querySelector('i').style.cssText = `aspect-ratio:${s.w}/${s.h};height:${Math.min(1, s.h / s.w) * 90}%`; seen.observe(li) }
    if (ol.children[i] !== li) ol.insertBefore(li, ol.children[i] ?? null)
    li.querySelector('b').textContent = i + 1
    li.setAttribute('aria-selected', chosen.has(p.id)); li.setAttribute('aria-label', W.pageOf(i + 1, pages.length, files.get(p.file).name))
    li.tabIndex = (focus && pages.some((x) => x.id === focus) ? focus === p.id : i === 0) ? 0 : -1
    const want = lookOf(p); if (li.dataset.want !== want) { li.dataset.want = want; if (li.dataset.look) { waiting.set(p.id, li); feed() } }
  })
  for (const li of old.values()) { seen.unobserve(li); li.remove() }
  $('undo').disabled = !history.canUndo; $('redo').disabled = !history.canRedo
  bar()
}
function bar() {
  const n = chosen.size, a = $('acts'); a.hidden = !pages.length
  if (a.dataset.n === String(n) + (pages.length ? 1 : 0)) return
  a.dataset.n = String(n) + (pages.length ? 1 : 0)
  const typed = document.activeElement?.id === 'range'
  if (!n) { a.replaceChildren(el('span', {}, W.all(pages.length)), button(W.every, () => { chosen = new Set(pages.map((p) => p.id)); show() }), range()); if (typed) $('range').focus(); delete a.dataset.n; return }
  a.replaceChildren(el('span', {}, W.chosen(n)), button(W.open, () => write(first())), button(W.left, () => change(C.turn(pages, chosen, -90))), button(W.right, () => change(C.turn(pages, chosen, 90))),
    button(W.earlier, () => change(C.step(pages, chosen, -1))), button(W.later, () => change(C.step(pages, chosen, 1))), button(W.copy, () => change(C.copy(pages, chosen))), button(W.remove, () => drop()), button(W.none, () => { chosen = new Set(); show() }))
}
const first = () => pages.find((p) => chosen.has(p.id))
function range() {
  return el('input', { id: 'range', placeholder: W.rangeShort, 'aria-label': W.range, inputMode: 'text', autocomplete: 'off', onkeydown: (e) => {
    if (e.key !== 'Enter') return
    const got = C.readRange(e.target.value, pages.length)
    if (!got) return say(W.badRange(pages.length), true)
    chosen = new Set(got.map((i) => pages[i].id)); show()
  } })
}
function drop() {
  const at = pages.findIndex((p) => chosen.has(p.id)), next = C.remove(pages, chosen)
  focus = next[Math.min(at, next.length - 1)]?.id ?? null
  change(next, { keep: false }); if (focus) card(focus)?.focus()
}
new ResizeObserver(() => document.body.style.setProperty('--acts', $('acts').offsetHeight + 'px')).observe($('acts'))
const card = (id) => $('pages').querySelector(`[data-id="${id}"]`)

$('pages').setAttribute('role', 'listbox'); $('pages').setAttribute('aria-multiselectable', 'true')
$('pages').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) { chosen = new Set(); return show() }
  const id = li.dataset.id
  if (e.shiftKey && anchor) { const [a, b] = [anchor, id].map((x) => pages.findIndex((p) => p.id === x)).sort((x, y) => x - y); chosen = new Set([...chosen, ...pages.slice(a, b + 1).map((p) => p.id)]) }
  else { chosen.has(id) ? chosen.delete(id) : chosen.add(id); anchor = id }
  focus = id; show(); li.focus()
})
$('pages').addEventListener('dblclick', (e) => { const li = e.target.closest('li'); if (li) { chosen = new Set([li.dataset.id]); show(); write(first()) } })
$('pages').addEventListener('keydown', (e) => {
  const li = e.target.closest('li'); if (!li) return
  const i = pages.findIndex((p) => p.id === li.dataset.id), row = Math.max(1, getComputedStyle($('pages')).gridTemplateColumns.split(' ').length)
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row, Home: -i, End: pages.length - 1 - i }[e.key]
  if (by !== undefined) {
    e.preventDefault()
    if (e.altKey) { const ids = chosen.has(li.dataset.id) ? chosen : new Set([li.dataset.id]); change(C.step(pages, ids, by < 0 ? -1 : 1)); return card(li.dataset.id)?.focus() }
    const to = pages[Math.max(0, Math.min(pages.length - 1, i + by))]; focus = to.id; show(); return card(to.id).focus()
  }
  if (e.key === ' ') { e.preventDefault(); chosen.has(li.dataset.id) ? chosen.delete(li.dataset.id) : chosen.add(li.dataset.id); focus = li.dataset.id; show() }
  if (e.key === 'Enter') { e.preventDefault(); write(pages[i]) }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (!chosen.has(li.dataset.id)) chosen = new Set([li.dataset.id]); drop() }
})
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || !(e.ctrlKey || e.metaKey)) return
  const k = e.key.toLowerCase()
  if (k === 'z' || k === 'y') { e.preventDefault(); jump(k === 'y' || e.shiftKey ? history.redo() : history.undo()) }
  if (k === 'a' && pages.length) { e.preventDefault(); chosen = new Set(pages.map((p) => p.id)); show() }
  if (k === 's' && pages.length) { e.preventDefault(); save('one') }
})

// ---- dragging pages with the mouse
let held = null, aim
$('pages').addEventListener('dragstart', (e) => {
  const li = e.target.closest('li'); if (!li) return
  held = chosen.has(li.dataset.id) ? new Set(chosen) : new Set([li.dataset.id])
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); requestAnimationFrame(() => held?.forEach((id) => card(id)?.classList.add('away')))
})
const clear = () => { for (const li of $('pages').children) li.classList.remove('here', 'end') }
addEventListener('dragover', (e) => {
  e.preventDefault()
  if (!held) { document.body.classList.toggle('over', [...e.dataTransfer.types].includes('Files')); return }
  clear(); aim = undefined
  const li = e.target.closest?.('#pages li') ?? [...$('pages').children].at(-1), r = li.getBoundingClientRect(), i = pages.findIndex((p) => p.id === li.dataset.id), after = e.clientX > r.left + r.width / 2
  aim = after ? pages[i + 1]?.id ?? null : pages[i].id
  if (aim === null) $('pages').lastElementChild.classList.add('end'); else card(aim).classList.add('here')
})
addEventListener('dragend', () => { held?.forEach((id) => card(id)?.classList.remove('away')); held = null; clear() })
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over') })
addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('over')
  if (held) { if (aim !== undefined) change(C.moveTo(pages, held, aim)); return }
  add([...e.dataTransfer.files])
})
addEventListener('paste', (e) => { if (e.clipboardData?.files.length && !document.querySelector('dialog[open]')) add([...e.clipboardData.files]) })

// ---- a file with a password. The password stays in the field and is gone with the dialog.
let asking = Promise.resolve()
const ask = (name, check) => (asking = asking.catch(() => {}).then(() => question(name, check))) // one file at a time
function question(name, check) {
  return new Promise((yes, no) => {
    const w = W.lock, d = $('lock'); let got = null, broke, busy = false, gone = false
    const field = el('input', { type: 'password', id: 'pass', autocomplete: 'off', spellcheck: false, autocapitalize: 'off' }), wrong = el('p', { id: 'wrong', role: 'alert' })
    const show = button(w.show, () => { const hidden = field.type === 'password'; field.type = hidden ? 'text' : 'password'; show.textContent = hidden ? w.hide : w.show })
    const submit = async (e) => {
      e.preventDefault()
      if (busy) return
      busy = true; wrong.textContent = ''; field.removeAttribute('aria-invalid')
      try { got = await check(field.value) } catch (e) { broke = e }
      busy = false
      if (gone) return
      if (got || broke) return d.close()
      wrong.textContent = w.wrong; field.setAttribute('aria-invalid', 'true'); field.focus(); field.select()
    }
    d.onclose = () => { gone = true; field.value = ''; d.replaceChildren(); broke ? no(broke) : yes(got) } // Escape ends here too, and skips the file
    field.setAttribute('aria-describedby', 'wrong'); d.setAttribute('aria-label', w.title)
    d.replaceChildren(el('h2', {}, w.title), el('form', { onsubmit: submit }, el('label', { htmlFor: 'pass' }, w.label(name)), el('div', { className: 'field' }, field, show), wrong,
      el('div', { className: 'end' }, button(w.skip, () => d.close()), el('button', { type: 'submit', className: 'main' }, w.open))))
    d.showModal(); field.focus()
  })
}

// ---- files in
async function add(list) {
  const fresh = [], wrong = [], notes = []; let hidden = 0
  for (const f of list) {
    say(W.reading(f.name), false, true)
    try {
      const got = await openFile(f, ask), id = 'f' + ++fileNo
      files.set(id, got); if (got.hadPassword) notes.push(W.hadPassword(f.name)); if (got.limits) notes.push(W.limits(f.name)); if (got.kind === 'photo' && got.hidden) hidden++; if (got.extras?.files) notes.push(W.extras(f.name))
      for (const p of got.pages) { const s = got.kind === 'pdf' ? p : sheetFor(...(p.base % 180 ? [got.h, got.w] : [got.w, got.h]), paper); fresh.push(C.page(id, p.index, s.w, s.h, p.base)) }
    } catch (e) { if (e.why === 'skipped') notes.push(W.skipped(f.name)); else { console.warn(f.name, e); wrong.push(W[e.why ?? 'broken'](f.name)) } }
  }
  if (fresh.length) change([...pages, ...fresh])
  if (hidden) notes.push(W.hidden(hidden))
  say([...wrong, ...notes].join(' '), wrong.length > 0)
}
const pick = () => $('files').click()
$('choose').onclick = pick
$('files').onchange = (e) => { add([...e.target.files]); e.target.value = '' }

// ---- saving
$('tools').append(button(W.add, pick), button(W.undo, () => jump(history.undo()), { id: 'undo', className: 'wide' }), button(W.redo, () => jump(history.redo()), { id: 'redo', className: 'wide' }), el('span', { className: 'gap' }),
  el('div', { className: 'save' }, button(W.save, () => save('one'), { className: 'main', id: 'save' }), button('▾', menu, { className: 'main', 'aria-label': W.other, id: 'more' })))
async function hand(blob, name) { const got = await give(blob, name); say(got ? W.saved(got, size(blob.size)) : ''); return got }
let working = false
async function save(how) {
  if (working) return
  working = true; $('menu').close()
  const names = [...new Set(pages.map((p) => p.file))].map((id) => files.get(id).name), base = C.saveName(names, '', W.file), num = (i, all) => String(i + 1).padStart(String(all).length, '0')
  const opts = { paper, small, tools, onStep: (n, all) => say(W.making(n, all), false, true) }, numbered = (list) => ({ ...opts, number: (i) => numberAt(i, list.length) })
  say(W.preparing, false, true); await new Promise((r) => setTimeout(r, 30))
  try {
    const list = how === 'only' ? pages.filter((p) => chosen.has(p.id)) : pages
    let got
    if (how === 'one' || how === 'only') got = await hand(new Blob([await makePdf(list, files, { ...numbered(list), title: base })], { type: 'application/pdf' }), C.saveName(names, how === 'only' ? W.file.chosen : names.length === 1 ? W.file.fresh : '', W.file) + '.pdf')
    else {
      const out = []
      for (const [i, p] of list.entries()) { say(W.making(i + 1, list.length), false, true); out.push(how === 'split' ? { name: `${base} ${num(i, list.length)}.pdf`, bytes: await makePdf([p], files, { ...opts, onStep: undefined, number: () => numberAt(i, list.length) }) } : { name: `${base} ${num(i, list.length)}.jpg`, bytes: await asJpeg(p, files.get(p.file), paper, numberAt(i, list.length)) }) }
      got = out.length === 1 ? await hand(new Blob([out[0].bytes]), out[0].name) : await hand(zip(out), base + '.zip')
    }
    if (got) mark(false)
  } catch (e) { console.error(e); say(e instanceof Locked ? W.locked(names[0]) : W.failed, true) } finally { working = false }
}
function menu() {
  const m = W.menu, d = $('menu'); d.setAttribute('aria-label', m.title)
  d.replaceChildren(el('h2', {}, m.title),
    pages.some((p) => files.get(p.file).kind === 'photo') && el('label', {}, m.paper, el('select', { id: 'paper', onchange: (e) => { paper = e.target.value; resize() } }, ['letter', 'a4', 'photo'].map((k) => el('option', { value: k, selected: k === paper }, m[k])))) || '',
    el('label', {}, m.numbers, el('select', { id: 'numbers', onchange: (e) => { numbers = e.target.value; mark(true); show() } }, [['', m.noNumbers], ['one', '1'], ['of', W.numberOf(1, 5)]].map(([value, text]) => el('option', { value, selected: value === numbers }, text)))),
    el('label', {}, el('span', {}, m.small, el('small', {}, m.smallHint)), el('input', { type: 'checkbox', id: 'small', checked: small, onchange: (e) => { small = e.target.checked } })),
    el('div', { className: 'ways' }, button(m.one, () => save('one'), { className: 'main' }), chosen.size > 0 && chosen.size < pages.length && button(m.only(chosen.size), () => save('only')), pages.length > 1 && button(m.split, () => save('split')), button(m.pictures, () => save('pictures'))),
    el('div', { className: 'end' }, button(m.close, () => d.close())))
  d.showModal()
}
function resize() { change(pages.map((p) => { const f = files.get(p.file); if (f.kind !== 'photo') return p; const s = sheetFor(...(p.base % 180 ? [f.h, f.w] : [f.w, f.h]), paper); return { ...p, w: s.w, h: s.h } })) }

// ---- writing on a page
let ink = C.INKS.black, letters = 14, mine = null
async function write(p) {
  const d = $('desk'), w = W.write; let marks = p.marks, on = null, tool = null, k = 1
  const head = el('div', { className: 'strip' }), place = el('div', { className: 'place' }), foot = el('div', { className: 'strip' }), big = el('div', { className: 'big' })
  place.append(big); d.replaceChildren(head, place, foot); d.setAttribute('aria-label', w.title(pages.indexOf(p) + 1))
  const keep = () => { marks = marks.filter((m) => m.type !== 'text' || m.text.trim()); if (marks !== p.marks && JSON.stringify(marks) !== JSON.stringify(p.marks)) change(C.setMarks(pages, p.id, marks)) }
  const go = (by) => { keep(); const to = pages[pages.findIndex((x) => x.id === p.id) + by]; if (to) { chosen = new Set([to.id]); show(); write(to) } }
  d.onclose = () => { keep(); card(p.id)?.focus() }
  const set = (m, next) => { const n = { ...m, ...next }; marks = marks.map((x) => (x === m ? n : x)); return n }
  function tops() {
    const i = pages.findIndex((x) => x.id === p.id), t = (id, text) => button(text, () => { if (id === 'sign' && !mine) return pen((s) => { mine = s; tool = 'sign'; tops() }); tool = tool === id ? null : id; tops() }, { 'aria-pressed': tool === id, id: 'tool-' + id })
    head.replaceChildren(el('h2', {}, w.title(i + 1)), t('text', w.text), t('sign', w.sign), t('date', w.date), t('check', w.check), el('span', { className: 'gap' }), button(w.before, () => go(-1), { disabled: i === 0 }), button(w.after, () => go(1), { disabled: i === pages.length - 1 }), button(w.done, () => d.close(), { className: 'main', id: 'done' }))
    const m = marks.find((x) => x === on)
    foot.replaceChildren(...(m ? [button(w.smaller, () => scale(1 / 1.12)), button(w.bigger, () => scale(1.12)), button(w.remove, () => { marks = marks.filter((x) => x !== on); on = null; layer(); tops() })] : [el('span', {}, tool ? w.place : w.hint)]), swatches(m?.color ?? ink))
    big.classList.toggle('aim', !!tool)
  }
  const scale = (by) => { on = on.type === 'text' ? set(on, { size: Math.max(5, Math.min(120, on.size * by)) }) : set(on, { w: on.w * by, h: on.h * by }); if (on.type === 'text') letters = on.size; layer(); tops() }
  const swatches = (now) => el('span', { className: 'inks', role: 'group', 'aria-label': w.color }, Object.entries(C.INKS).map(([name, hex]) => {
    const b = button('', () => dye(hex), { className: 'ink', title: w[name], 'aria-label': w[name], 'aria-pressed': now === hex }); b.style.setProperty('--ink', hex); return b
  }))
  const dye = (color) => { // for what comes next, and for the chosen item
    ink = color; const m = marks.find((x) => x === on)
    if (m && m.color !== color) { on = set(m, m.type === 'picture' ? { color, src: inked(big.querySelector('.mark.on img'), color) } : { color }); layer() }
    tops(); foot.querySelector('.ink[aria-pressed=true]').focus()
  }
  const layers = new Map()
  function layer() {
    for (const l of layers.values()) l.replaceChildren()
    for (const m of marks) {
      if (!layers.has(m.rot)) { const s = C.shown(p, m.rot), l = el('div', { className: 'layer' }); l.style.cssText = `width:${s.w * k}px;height:${s.h * k}px;transform:translate(-50%,-50%) rotate(${(p.rot - m.rot + 360) % 360}deg)`; layers.set(m.rot, l); big.append(l) }
      layers.get(m.rot).append(thing(m))
    }
  }
  function thing(m) {
    const n = el('div', { className: 'mark' + (m === on ? ' on' : ''), tabIndex: m.type === 'text' ? -1 : 0, 'aria-label': w[m.type === 'picture' ? 'sign' : m.type] + '. ' + w.move }), put = () => { n.style.left = m.x * k + 'px'; n.style.top = m.y * k + 'px'; if (m.type !== 'text') { n.style.width = m.w * k + 'px'; n.style.height = m.h * k + 'px' } }
    put()
    const choose = () => { if (on === m) return; on = m; for (const x of big.querySelectorAll('.mark')) x.classList.toggle('on', x === n); tops() }
    const drag = (handle, act) => handle.addEventListener('pointerdown', (e) => {
      if (e.target.tagName === 'TEXTAREA' && handle === n) return choose()
      e.stopPropagation(); if (e.target.tagName !== 'TEXTAREA') e.preventDefault(); choose(); handle.setPointerCapture(e.pointerId)
      const a = (-(p.rot - m.rot) * Math.PI) / 180, from = [e.clientX, e.clientY], was = m
      const move = (v) => { const dx = v.clientX - from[0], dy = v.clientY - from[1]; m = on = set(m, act(was, (dx * Math.cos(a) - dy * Math.sin(a)) / k, (dx * Math.sin(a) + dy * Math.cos(a)) / k)); put() }
      handle.addEventListener('pointermove', move); for (const x of ['pointerup', 'pointercancel']) handle.addEventListener(x, () => handle.removeEventListener('pointermove', move), { once: true })
    })
    drag(n, (s, dx, dy) => ({ x: s.x + dx, y: s.y + dy }))
    n.addEventListener('focusin', choose)
    n.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'TEXTAREA') { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); $('done').focus() } return }
      const by = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key]
      if (by) { e.preventDefault(); m = on = set(m, { x: m.x + by[0], y: m.y + by[1] }); put() }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); marks = marks.filter((x) => x !== m); on = null; layer(); tops() }
    })
    if (m.type === 'text') {
      const t = el('textarea', { value: m.text, 'aria-label': w.textLabel, spellcheck: false, wrap: 'off' }), fit = () => { const x = (fit.x ??= document.createElement('canvas').getContext('2d')); x.font = m.size * k + 'px ' + FONT; const l = t.value.split('\n'); t.style.width = Math.max(12, ...l.map((s) => x.measureText(s).width)) + m.size * k * 0.7 + 'px'; t.style.height = l.length * m.size * k * LINE + 'px' }
      t.style.fontSize = m.size * k + 'px'; t.style.color = m.color; fit()
      t.oninput = () => { m = on = set(m, { text: t.value }); fit() }
      const hold = el('span', { className: 'hold' }); drag(hold, (s, dx, dy) => ({ x: s.x + dx, y: s.y + dy })); n.append(t, hold)
    } else {
      if (m.type === 'picture') n.append(el('img', { src: m.src, alt: '' }))
      else { const c = el('canvas', { width: 96, height: 96 }), x = c.getContext('2d'); x.strokeStyle = m.color; x.lineWidth = 12.5; x.lineCap = 'round'; x.beginPath(); x.moveTo(9.6, 53); x.lineTo(36.5, 81.6); x.lineTo(86.4, 14.4); x.stroke(); n.append(c) }
      const g = el('span', { className: 'grip' }); drag(g, (s, dx) => { const nw = Math.max(8, s.w + dx); return { w: nw, h: (s.h * nw) / s.w } }); n.append(g)
    }
    return n
  }
  big.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mark')) return
    if (!tool) { on = null; for (const x of big.querySelectorAll('.mark')) x.classList.remove('on'); return tops() }
    e.preventDefault()
    const r = big.getBoundingClientRect(), x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k, base = { rot: p.rot, color: ink }
    if (tool === 'text' || tool === 'date') on = { ...base, type: 'text', x, y: y - letters * 0.6, size: letters, text: tool === 'date' ? (LANG === 'en' ? new Date().toLocaleDateString() : new Date().toLocaleDateString(LOCALE, { dateStyle: 'medium' })) : '' }
    if (tool === 'check') on = { ...base, type: 'check', x: x - 8, y: y - 8, w: 16, h: 16 }
    if (tool === 'sign') { const nw = Math.min(150, C.shown(p).w * 0.4), h = (nw * mine.h) / mine.w; on = { ...base, type: 'picture', src: inked(mine.art, ink), x: x - nw / 2, y: y - h / 2, w: nw, h } }
    marks = [...marks, on]; if (tool !== 'check') tool = null
    layer(); tops(); (big.querySelector('.mark.on textarea') ?? big.querySelector('.mark.on')).focus()
  })
  tops(); if (!d.open) d.showModal()
  const s = C.shown(p), room = place.getBoundingClientRect()
  k = Math.max(0.35, Math.min((room.width - 32) / s.w, Math.max((room.height - 52) / s.h, Math.min(1.25, (room.width - 32) / s.w))))
  big.style.width = s.w * k + 'px'; big.style.height = s.h * k + 'px'
  const c = await draw(p, files.get(p.file), Math.min(4096, s.w * k * (devicePixelRatio || 1)), { paper, marks: [], number: numberAt(pages.indexOf(p), pages.length) })
  c.style.width = '100%'; c.style.height = '100%'; big.prepend(c); layer(); big.dataset.ready = '1'
}

function pen(done) {
  const w = W.sign, d = $('pen'), c = el('canvas', { width: 1200, height: 560 }), x = c.getContext('2d'), name = el('input', { autocomplete: 'name', maxLength: 60 }); let any = false, was = null
  d.setAttribute('aria-label', w.title); x.strokeStyle = x.fillStyle = ink; x.lineCap = x.lineJoin = 'round'
  const wipe = () => { x.clearRect(0, 0, c.width, c.height); any = false }
  const at = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height, e.timeStamp] }
  c.onpointerdown = (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); if (name.value) { name.value = ''; wipe() } was = at(e); x.beginPath(); x.arc(was[0], was[1], 4, 0, 7); x.fill(); any = true }
  c.onpointermove = (e) => { if (!was) return; for (const v of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(v), fast = Math.hypot(p[0] - was[0], p[1] - was[1]) / Math.max(1, p[2] - was[2]); x.lineWidth = Math.max(5, 11 - fast * 1.3); x.beginPath(); x.moveTo(was[0], was[1]); x.lineTo(p[0], p[1]); x.stroke(); was = p } }
  c.onpointerup = c.onpointercancel = () => { was = null }
  name.oninput = () => { wipe(); if (!name.value.trim()) return; let s = 210; do { s -= 8; x.font = `italic ${s}px "Segoe Script","Snell Roundhand","Brush Script MT",cursive` } while (x.measureText(name.value).width > 1080 && s > 40); x.textBaseline = 'middle'; x.fillText(name.value, 50, 290); any = true }
  const use = () => {
    if (!any) return c.focus()
    const { data } = x.getImageData(0, 0, c.width, c.height); let l = c.width, r = 0, t = c.height, b = 0
    for (let i = 3; i < data.length; i += 4) if (data[i]) { const px = ((i - 3) / 4) % c.width, py = Math.floor((i - 3) / 4 / c.width); if (px < l) l = px; if (px > r) r = px; if (py < t) t = py; if (py > b) b = py }
    const o = el('canvas', { width: r - l + 13, height: b - t + 13 }); o.getContext('2d').drawImage(c, 6 - l, 6 - t); d.close(); done({ art: o, w: o.width, h: o.height })
  }
  d.replaceChildren(el('h2', {}, w.title), el('p', {}, w.hint), c, el('label', {}, w.type, name), el('div', { className: 'end' }, button(w.cancel, () => d.close()), button(w.clear, () => { name.value = ''; wipe() }), button(w.use, use, { className: 'main', id: 'use' })))
  d.showModal()
}

addEventListener('beforeunload', (e) => { if (dirty && pages.length) e.preventDefault() })
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(new URL('./sw.js', import.meta.url)).catch(() => {})
if ('launchQueue' in window) launchQueue.setConsumer(async (l) => { if (l.files?.length) add(await Promise.all(l.files.map((f) => f.getFile()))) })
// The list of languages closes with a click beside it or with Escape
const list = $('langs').querySelector('details')
addEventListener('click', (e) => { if (!list.contains(e.target)) list.open = false })
list.addEventListener('keydown', (e) => { if (e.key === 'Escape' && list.open) { list.open = false; list.querySelector('summary').focus() } })
// The installed app has no address bar: it opens in the language chosen last, the first time in the computer's, if we have it.
if (installed) {
  const others = [...$('langs').querySelectorAll('a')]
  for (const a of others) a.addEventListener('click', () => localStorage.setItem('lang', a.lang))
  const want = localStorage.getItem('lang') ?? navigator.language.split('-')[0], to = others.find((a) => a.lang === want)
  if (to) location.replace(to.href)
}
show()
if (document.getElementById('get')) document.getElementById('get').hidden = !forComputer // the installed app has no such link
