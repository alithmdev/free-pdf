// The pages on the table and what can be done to them. Pure functions: a list goes in, a new list comes out.
import en from './words.mjs'
let last = 0
export const newId = () => 'p' + ++last
export const page = (file, index, w, h, base = 0) => ({ id: newId(), file, index, w, h, base, rot: 0, marks: [] }) // w and h: as the page looks before the reader turns it, in points

const some = (ids) => (p) => ids.has(p.id)
export const turn = (pages, ids, by) => pages.map((p) => (ids.has(p.id) ? { ...p, rot: (p.rot + by + 360) % 360 } : p))
export const remove = (pages, ids) => pages.filter((p) => !ids.has(p.id))
export const copy = (pages, ids) => pages.flatMap((p) => (ids.has(p.id) ? [p, { ...p, id: newId() }] : [p]))
export const setMarks = (pages, id, marks) => pages.map((p) => (p.id === id ? { ...p, marks } : p))

/** Put the chosen pages, in their order, in front of the page `before` (null: at the end). */
export function moveTo(pages, ids, before) {
  const moving = pages.filter(some(ids))
  let at = before === null ? pages.length : pages.findIndex((p) => p.id === before)
  if (at < 0) return pages
  const rest = [...pages.slice(0, at).filter((p) => !ids.has(p.id)), ...moving, ...pages.slice(at).filter((p) => !ids.has(p.id))]
  return rest.every((p, i) => p === pages[i]) ? pages : rest
}
/** One step earlier (-1) or later (1), as a block. */
export function step(pages, ids, by) {
  const at = pages.map((p, i) => (ids.has(p.id) ? i : -1)).filter((i) => i >= 0)
  if (!at.length) return pages
  if (by < 0) return at[0] === 0 && at.length === at.at(-1) + 1 ? pages : moveTo(pages, ids, pages[Math.max(0, at[0] - 1)].id)
  const next = at.at(-1) + 2
  return moveTo(pages, ids, next < pages.length ? pages[next].id : null)
}

/** "1-3, 5, 8-" for a file of `count` pages. Gives the indexes, or null when it can't be read. */
export function readRange(text, count) {
  const out = []
  for (const part of String(text).replace(/\s*([-–])\s*/g, '$1').split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d*)\s*([-–])?\s*(\d*)$/.exec(part)
    if (!m || (!m[1] && !m[3])) return null
    const from = m[1] ? +m[1] : 1, to = m[2] ? (m[3] ? +m[3] : count) : from
    if (from < 1 || to > count || from > to) return null
    for (let i = from; i <= to; i++) out.push(i - 1)
  }
  return out.length ? [...new Set(out)] : null
}

/** The size of a page as it is shown after turning. */
export const shown = (p, rot = p.rot) => (rot % 180 ? { w: p.h, h: p.w } : { w: p.w, h: p.h })

/** Undo and redo over whole lists. */
export function past(first, most = 200) {
  let list = [first], at = 0
  return {
    get now() { return list[at] },
    get canUndo() { return at > 0 },
    get canRedo() { return at < list.length - 1 },
    set(next) { if (next === list[at]) return; list = [...list.slice(0, at + 1), next].slice(-most); at = list.length - 1 },
    undo() { if (at > 0) at--; return list[at] },
    redo() { if (at < list.length - 1) at++; return list[at] },
  }
}

/** The ink to write and sign with. */
export const INKS = { black: '#111111', blue: '#1746b8', red: '#c1121f' }
/** What stands at the bottom of page `i` (from 0) of `all`. style: '' none, 'one' "1", 'of' "1 of 5", with `of` giving the words. */
export const numberText = (style, i, all, of) => (style === 'of' ? of(i + 1, all) : style ? String(i + 1) : '')

/** A file name people can find again: from the first file, without its ending. */
export function saveName(names, extra = '', w = en.file) {
  const one = (names[0] || w.pages).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || w.pages
  return one + (names.length > 1 ? w.more(names.length - 1) : '') + extra
}

/** The size a picture is kept at. It counts all dots, so a long screenshot keeps its width and stays readable. */
export function keptSize(w, h, dots = 25e6, side = 16000) {
  const k = Math.min(1, Math.sqrt(dots / (w * h)), side / Math.max(w, h))
  return k === 1 ? { w, h } : { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) }
}
