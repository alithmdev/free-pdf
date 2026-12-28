// Drives the real app in a hidden browser. Needs the driver, the made-up files and a place for pictures:
// EDGE=<edge.mjs> FIXTURES=<folder> SHOTS=<folder> node checks/app.mjs
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'
import { serve } from '../serve.mjs'
import { PDFDocument, StandardFonts, degrees } from '../web/vendor/pdf-lib.min.mjs'
import { lockedPdf, textOf } from './encrypt.mjs'
const { edge, sleep, catchFiles, given } = await import(pathToFileURL(process.env.EDGE)), F = process.env.FIXTURES, S = process.env.SHOTS
const ok = (name, yes, more = '') => { console.log((yes ? 'ok   ' : 'FAIL ') + name + (yes ? '' : ' ' + more)); if (!yes) process.exitCode = 1 }
const doc = async (n, word, turn = 0) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < n; i++) { const p = d.addPage([612, 792]); p.drawText(`${word} ${i + 1}`, { x: 60, y: 700, size: 40, font: f }); for (let l = 0; l < 14; l++) p.drawText('A made-up line of text so the page looks like a page, number ' + l, { x: 60, y: 640 - l * 30, size: 13, font: f }); p.setRotation(degrees(turn)) } const o = path.join(F, word + '.pdf'); fs.writeFileSync(o, await d.save()); return o }
const exif = Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0', 'latin1'), Buffer.from('GPS 32.7555 -97.3308')]), up = fs.readFileSync(path.join(F, 'held.jpg'))
const held = path.join(F, 'phone photo.jpg'); fs.writeFileSync(held, Buffer.concat([up.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, up.subarray(2)]))
const lease = await doc(3, 'Lease'), side = await doc(1, 'Sideways', 90)
fs.writeFileSync(path.join(F, 'broken.pdf'), '%PDF-1.7 nothing else'); fs.writeFileSync(path.join(F, 'notes.pdf'), 'just text')
const kept = await PDFDocument.create(); kept.addPage([612, 792]); await kept.attach(new Uint8Array([1, 2, 3]), 'a.bin'); const holds = path.join(F, 'holds a file.pdf'); fs.writeFileSync(holds, await kept.save())
const server = await serve(0), at = 'http://localhost:' + server.address().port + '/', b = await edge([])
const put = async (p, ...f) => { const { root } = await p.send('DOM.getDocument'), { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#files' }); await p.send('DOM.setFileInputFiles', { nodeId, files: f.map((x) => path.resolve(x)) }) }
const press = (p, text) => p.js(`(()=>{const b=[...document.querySelectorAll('dialog[open] button, #tools button, #acts button')].filter(b=>b.textContent===${JSON.stringify(text)}&&b.offsetParent).at(-1); if(!b)throw Error('no button '+${JSON.stringify(text)}); b.click()})()`)
const mouse = async (p, x, y, x2 = x, y2 = y) => { await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); for (let i = 1; i <= 6 && (x2 !== x || y2 !== y); i++) await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + ((x2 - x) * i) / 6, y: y + ((y2 - y) * i) / 6, button: 'left', buttons: 1 }); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 }) }
const drawn = (n) => `document.querySelectorAll('#pages li canvas').length===${n}`
try {
  const p = await b.page(1360, 850, { awake: true }); await catchFiles(p); await p.open(at); await p.until(`document.getElementById('tools').children.length`); await p.shot(S + '/start.jpg')
  await put(p, lease, side, held, path.join(F, 'clear.png'), path.join(F, 'example.heic')); await p.until(drawn(7), 20000); await sleep(200)
  ok('seven pages from five files', true); ok('says the hidden place is gone', /of 2 photos/.test(await p.js(`document.getElementById('said').textContent`))); await p.shot(S + '/pages.jpg')
  // the photo stands up: its sun is top right, on the page after the camera's turn
  const dot = await p.js(`(()=>{const c=document.querySelectorAll('#pages li canvas')[4],x=c.getContext('2d'),d=x.getImageData(Math.round(c.width*950/1200),Math.round(c.height*200/900*0.97+c.height*0.015),1,1).data;return [...d]})()`); ok('phone photo stands up', dot[0] > 200 && dot[2] < 140, dot)
  await put(p, path.join(F, 'broken.pdf'), path.join(F, 'notes.pdf')); await p.until(`document.getElementById('said').className==='bad'`); const why = await p.js(`document.getElementById('said').textContent`); ok('broken files get a plain reason', /broken.pdf can't be opened/.test(why) && /notes.pdf isn't a PDF/.test(why), why)
  // choose page 2, turn it, move it first, undo and redo
  await p.js(`document.querySelectorAll('#pages li')[1].click()`); await press(p, 'Turn right'); await press(p, 'Move earlier'); await p.js(`document.getElementById('undo').click();document.getElementById('undo').click();document.getElementById('redo').click();document.getElementById('redo').click()`); await sleep(300); await p.shot(S + '/chosen.jpg')
  const at4 = await p.js(`(()=>{const L=()=>[...document.querySelectorAll('#pages li')],was=L().map(l=>l.dataset.id),t=new DataTransfer(),go=(n,k,x=0)=>n.dispatchEvent(new DragEvent(k,{bubbles:true,cancelable:true,dataTransfer:t,clientX:x})),a=L()[6],b=L()[3];const r=b.getBoundingClientRect();go(a,'dragstart');go(b,'dragover',r.left+5);go(b,'drop');go(a,'dragend');const now=L().map(l=>l.dataset.id);document.getElementById('undo').click();return now[3]===was[6]&&now[4]===was[3]&&L().every((l,i)=>l.dataset.id===was[i])})()`); ok('dragging a page moves it', at4)
  // write on the page that is first now: text, a check, a drawn signature
  await press(p, 'Write or sign'); await p.until(`document.querySelector('.big')?.dataset.ready`); const box = await p.js(`(()=>{const r=document.querySelector('.big').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`)
  await press(p, 'Text'); await mouse(p, box[0] + box[2] * 0.55, box[1] + box[3] * 0.2); await p.until(`document.activeElement.tagName==='TEXTAREA'`); await p.send('Input.insertText', { text: 'Mira Cloudfern' }); await mouse(p, box[0] + 4, box[1] + 4)
  await press(p, 'Text'); await mouse(p, box[0] + box[2] * 0.55, box[1] + box[3] * 0.3); await p.until(`document.activeElement.tagName==='TEXTAREA'`); await p.send('Input.insertText', { text: '你好 Ω' }); await mouse(p, box[0] + 4, box[1] + 4)
  await press(p, 'Check mark'); await mouse(p, box[0] + box[2] * 0.5, box[1] + box[3] * 0.2)
  await press(p, 'Signature'); await p.until(`document.querySelector('#pen[open] canvas')`); const pad = await p.js(`(()=>{const r=document.querySelector('#pen canvas').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`)
  for (const [a, c, d, e] of [[0.2, 0.7, 0.35, 0.2], [0.35, 0.2, 0.42, 0.75], [0.42, 0.75, 0.6, 0.35], [0.6, 0.35, 0.8, 0.6]]) await mouse(p, pad[0] + pad[2] * a, pad[1] + pad[3] * c, pad[0] + pad[2] * d, pad[1] + pad[3] * e)
  await p.shot(S + '/sign.jpg'); await press(p, 'Use it'); await mouse(p, box[0] + box[2] * 0.65, box[1] + box[3] * 0.75); await p.until(`document.querySelectorAll('.mark').length===4`); await sleep(100); await p.shot(S + '/write.jpg')
  await press(p, 'Bigger'); await press(p, 'Done'); await sleep(500); await p.shot(S + '/after.jpg')
  const see = await p.js(`(()=>{const c=document.querySelector('#pages li canvas'),x=c.getContext('2d');return c.width+'x'+c.height})()`); ok('page is lying now', +see.split('x')[0] > +see.split('x')[1], see)
  await press(p, 'Save PDF'); const f = await given(p, '.pdf'); fs.writeFileSync(path.join(S, 'out.pdf'), f.bytes); const d = await PDFDocument.load(f.bytes)
  ok('seven pages, turned as shown', d.getPageCount() === 7 && d.getPage(0).getRotation().angle === 90 && d.getPage(3).getRotation().angle === 90, d.getPages().map((x) => x.getRotation().angle)); ok('no place in the file', !Buffer.from(f.bytes).includes('GPS 32')); console.log('     ' + f.name + ', ' + f.bytes.length + ' bytes')
  await p.js(`window.given=[];document.getElementById('more').click()`); await sleep(100); await p.shot(S + '/menu.jpg'); await p.js(`document.getElementById('small').click()`); await press(p, 'One PDF with all pages'); const g = await given(p, '.pdf'); ok('smaller is smaller', g.bytes.length < f.bytes.length, g.bytes.length + ' ' + f.bytes.length); fs.writeFileSync(path.join(S, 'small.pdf'), g.bytes)
  await p.js(`document.getElementById('more').click()`); await press(p, 'Each page as its own PDF'); const z = await given(p, '.zip'); fs.writeFileSync(path.join(S, 'split.zip'), z.bytes)
  await p.js(`window.given=[];document.getElementById('more').click()`); await press(p, 'Pages as pictures (JPG)'); const j = await given(p, '.zip'); fs.writeFileSync(path.join(S, 'pictures.zip'), j.bytes)
  // keyboard only: go to the end, remove, bring back
  await p.js(`document.querySelector('#pages li').focus()`); const key = (key, m = 0) => p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, modifiers: m, windowsVirtualKeyCode: { Delete: 46, End: 35, z: 90 }[key] }).then(() => p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, modifiers: m }))
  await p.js(`document.querySelector('#acts button:last-child').click();document.querySelector('#pages li').focus()`); await key('End'); await key('Delete'); ok('removed by keyboard', (await p.js(`document.querySelectorAll('#pages li').length`)) === 6); await key('z', 2); ok('and back', (await p.js(`document.querySelectorAll('#pages li').length`)) === 7)
  const m = await b.page(375, 740, { touch: true, scale: 2, awake: true }); await m.open(at); await m.shot(S + '/phone-start.jpg'); await put(m, lease, held); await m.until(drawn(4), 15000); await m.js(`document.querySelectorAll('#pages li')[0].click()`); await sleep(250); await m.shot(S + '/phone.jpg')
  ok('phone: nothing sticks out', (await m.js(`document.documentElement.scrollWidth-innerWidth`)) <= 0); await press(m, 'Write or sign'); await m.until(`document.querySelector('.big')?.dataset.ready`); await m.shot(S + '/phone-write.jpg')
  { const q = await b.page(375, 740, { awake: true }); await q.open(at); await put(q, holds); await q.until(drawn(1)); await sleep(100); const t = await q.js(`document.getElementById('said').textContent`); ok('says that attached files stay behind', /attached files of holds a file.pdf won't/.test(t), t) }
  // files with a password. Made-up passwords, only for these files.
  const PASS = 'Lemon tree 42 ü', words = ['Secret page one', 'Secret page two', 'Secret page three']
  const make = (name, set) => { const o = path.join(F, name); fs.writeFileSync(o, lockedPdf(set)); return o }
  const closed = make('lease with password.pdf', { kind: 'aes-256', user: PASS, words, objectStreams: true })
  const limited = make('limits only.pdf', { kind: 'aes-128', owner: 'the boss', objectStreams: true, P: -4 & ~16 })
  const forbidden = make('no changes.pdf', { kind: 'aes-128', owner: 'the boss', P: -4 & ~8 & ~1024 })
  const both = make('two passwords.pdf', { kind: 'rc4-128', user: 'reader', owner: 'the boss', P: -4 & ~8 & ~1024 })
  const tap = async (p, key, windowsVirtualKeyCode, text) => { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode, text }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode }) }
  const enter = (p) => tap(p, 'Enter', 13, '\r'), asked = `!!document.querySelector('#lock[open] #pass')`, gone = `!document.querySelector('#lock[open]')`
  const typeIn = async (p, text) => { await p.send('Input.insertText', { text }); await enter(p) }
  const said = (p) => p.js(`document.getElementById('said').textContent`), count = (p) => p.js(`document.querySelectorAll('#pages li').length`)
  const has = (p) => p.js(`document.activeElement.id||document.activeElement.textContent`)
  const r = await b.page(1360, 850, { awake: true }); await catchFiles(r); await r.open(at); await r.until(`document.getElementById('tools').children.length`)
  await put(r, closed); await r.until(asked, 15000)
  ok('asks for the password, names the file', (await r.js(`document.querySelector('#lock label').textContent`)) === 'Password for lease with password.pdf' && (await has(r)) === 'pass')
  await r.shot(S + '/password-laptop.jpg')
  await typeIn(r, 'not it'); await r.until(`document.getElementById('wrong').textContent`)
  ok('a wrong password keeps the dialog, with a sentence and the field focused', (await r.js(asked)) && /doesn't open this file/.test(await r.js(`document.getElementById('wrong').textContent`)) && (await has(r)) === 'pass')
  await r.shot(S + '/password-wrong-laptop.jpg')
  const order = []; for (let i = 0; i < 3; i++) { await tap(r, 'Tab', 9); order.push(await has(r)); if (!i) { await enter(r); order.push(await r.js(`document.getElementById('pass').type`)); await enter(r) } }
  ok('keyboard reaches Show, Skip and Open, and Show shows', order.join() === 'Show,text,Skip this file,Open' || order.join() === 'Hide,text,Skip this file,Open', order.join())
  await r.js(`document.getElementById('pass').select();document.getElementById('pass').focus()`); await typeIn(r, PASS); await r.until(drawn(3), 20000)
  ok('the right password opens it', (await r.js(gone)) && (await count(r)) === 3)
  ok('says the saved file will have no password', (await said(r)) === "lease with password.pdf had a password. The PDF you save won't have one.", await said(r))
  ok('the password is not kept', await r.js(`localStorage.length===0&&sessionStorage.length===0&&!document.getElementById('lock').children.length&&!document.documentElement.outerHTML.includes(${JSON.stringify(PASS)})`))
  await press(r, 'Save PDF'); const open = await given(r, '.pdf'); fs.writeFileSync(path.join(S, 'unlocked.pdf'), open.bytes)
  ok('saved without a password, same text', (await textOf(open.bytes)).join() === words.join() && !Buffer.from(open.bytes).includes('/Encrypt') && !Buffer.from(open.bytes).includes(PASS))
  await put(r, closed); await r.until(asked, 15000); await tap(r, 'Escape', 27); await r.until(gone); await sleep(150)
  ok('Escape skips the file', (await count(r)) === 3 && (await said(r)) === 'lease with password.pdf was not added.', await said(r))
  await put(r, forbidden); await r.until(`/allow changes/.test(document.getElementById('said').textContent)`, 15000)
  ok('the owner allows no changes: not added, not asked', (await r.js(gone)) && (await count(r)) === 3, await said(r))
  await put(r, limited); await r.until(drawn(5), 20000); await sleep(100)
  ok('limits only: opens without a question', (await r.js(gone)) && /set some limits. The PDF you save won't have them/.test(await said(r)), await said(r))
  await put(r, both); await r.until(asked, 15000); await typeIn(r, 'reader'); await r.until(gone); await r.until(`/allow changes/.test(document.getElementById('said').textContent)`)
  ok('the reading password is not enough when changes are forbidden', (await count(r)) === 5, await said(r))
  await put(r, both); await r.until(asked, 15000); await typeIn(r, 'the boss'); await r.until(drawn(7), 20000)
  ok("the owner's password is enough", (await count(r)) === 7)
  const s = await b.page(375, 740, { touch: true, scale: 2, awake: true }); await s.open(at); await s.until(`document.getElementById('tools').children.length`)
  await put(s, make('a very long name of a rental agreement signed by both sides 2026.pdf', { user: PASS })); await s.until(asked, 15000)
  const fits = `(()=>{const d=document.getElementById('lock'),r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth&&[...d.querySelectorAll('button,input')].every(x=>{const b=x.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right&&b.height>=44})})()`
  ok('phone: the dialog fits and its buttons are big enough', await s.js(fits)); await s.shot(S + '/password-phone.jpg')
  await typeIn(s, 'not it'); await s.until(`document.getElementById('wrong').textContent`); ok('phone: still fits after a wrong password', await s.js(fits)); await s.shot(S + '/password-wrong-phone.jpg')
  await press(s, 'Skip this file'); await s.until(gone); ok('phone: Skip this file', (await count(s)) === 0)
  // page numbers and ink, on a computer. Every saved PDF is read back and drawn again by the app's own reader.
  const ready = (p) => p.until(`[...document.querySelectorAll('#pages li')].every(l=>l.dataset.look===l.dataset.want&&l.querySelector('canvas'))`, 20000)
  const numbers = async (p, value) => { await p.js(`document.getElementById('more').click()`); await p.js(`(()=>{const s=document.getElementById('numbers');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change'))})()`) }
  const rect = (p, sel) => p.js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`)
  const ink = (p, name) => p.js(`document.querySelector('#desk .ink[aria-label="${name} ink"]').click()`)
  const sign = async (p) => { await p.until(`document.querySelector('#pen[open] canvas')`); const r = await rect(p, '#pen canvas'); for (const [a, c, d, e] of [[0.1, 0.7, 0.3, 0.2], [0.3, 0.2, 0.45, 0.8], [0.45, 0.8, 0.65, 0.3], [0.65, 0.3, 0.9, 0.6]]) await mouse(p, r[0] + r[2] * a, r[1] + r[3] * c, r[0] + r[2] * d, r[1] + r[3] * e) }
  const redrawn = (p, bytes) => p.js(`(async()=>{const L=await import('./look.mjs'),f=await L.openFile(new File([Uint8Array.from(atob('${Buffer.from(bytes).toString('base64')}'),c=>c.charCodeAt(0))],'o.pdf'));const out=[];for(const pg of f.pages){const c=await L.draw({...pg,rot:0,marks:[]},f,1800),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=[[17,17,17],[23,70,184],[193,18,31]].map(([r,g,b])=>{let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-r)+Math.abs(d[i+1]-g)+Math.abs(d[i+2]-b)<30)n++;return n});out.push({n,jpg:c.toDataURL('image/jpeg',0.9).split(',')[1]})}return out})()`)
  const swatches = `[...document.querySelectorAll('#desk .ink')].map(b=>{const r=b.getBoundingClientRect();return [b.getAttribute('aria-label'),b.getAttribute('aria-pressed'),Math.round(Math.min(r.width,r.height)),r.right<=innerWidth&&r.left>=0,getComputedStyle(b,'::after').content]})`
  const t = await b.page(1360, 850, { awake: true }); await catchFiles(t); await t.open(at); await t.until(`document.getElementById('tools').children.length`)
  await put(t, lease, side, held); await t.until(drawn(5), 20000)
  const bare = await t.js(`document.querySelector('#pages li canvas').toDataURL()`)
  await numbers(t, 'of'); await t.shot(S + '/numbers-menu.jpg'); await press(t, 'Close'); await ready(t)
  ok('numbers: the pages on the table show them', bare !== await t.js(`document.querySelector('#pages li canvas').toDataURL()`))
  await t.js(`document.querySelectorAll('#pages li')[0].click()`); await press(t, 'Write or sign'); await t.until(`document.querySelector('.big')?.dataset.ready`)
  const big = await rect(t, '.big'), three = await t.js(swatches)
  ok('ink: three swatches of 44 px with names, black chosen, more than color', three.map((x) => x[0]).join() === 'Black ink,Blue ink,Red ink' && three.map((x) => x[1]).join() === 'true,false,false' && three.every((x) => x[2] >= 44 && x[3]) && /✓/.test(three[0][4]) && !/✓/.test(three[1][4]), JSON.stringify(three))
  await press(t, 'Signature'); await sign(t); await press(t, 'Use it'); await mouse(t, big[0] + big[2] * 0.62, big[1] + big[3] * 0.5); await t.until(`document.querySelector('.mark.on img')?.naturalWidth`)
  const inkOf = () => t.js(`(()=>{const i=document.querySelector('.mark img'),c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);const d=x.getImageData(0,0,c.width,c.height).data;for(let k=0;k<d.length;k+=4)if(d[k+3]===255)return [d[k],d[k+1],d[k+2]].join()})()`)
  ok('ink: a signature drawn in black is black', (await inkOf()) === '17,17,17', await inkOf())
  await ink(t, 'Red'); await t.until(`document.querySelector('.mark.on img')?.naturalWidth`); ok('ink: the signature on the page turns red afterwards', (await inkOf()) === '193,18,31', await inkOf())
  await mouse(t, big[0] + 4, big[1] + 4); await ink(t, 'Black'); await press(t, 'Text'); await mouse(t, big[0] + big[2] * 0.2, big[1] + big[3] * 0.5); await t.until(`document.activeElement.tagName==='TEXTAREA'`); await t.send('Input.insertText', { text: 'Mira Cloudfern' })
  await ink(t, 'Blue'); ok('ink: text turns blue afterwards', (await t.js(`document.querySelector('.mark textarea').style.color`)) === 'rgb(23, 70, 184)')
  await mouse(t, big[0] + 4, big[1] + 4); await ink(t, 'Black'); await press(t, 'Check mark'); await mouse(t, big[0] + big[2] * 0.2, big[1] + big[3] * 0.38); await press(t, 'Check mark'); await mouse(t, big[0] + 4, big[1] + 4); await ink(t, 'Red'); await sleep(150); await t.shot(S + '/ink-computer.jpg')
  await press(t, 'Done'); await ready(t); await t.shot(S + '/numbers-computer.jpg')
  await press(t, 'Save PDF'); const signed = await given(t, '.pdf'); fs.writeFileSync(path.join(S, 'numbered.pdf'), signed.bytes)
  ok('numbers: in the saved order', (await textOf(signed.bytes)).every((x, i) => x.includes(`${i + 1} of 5`)), await textOf(signed.bytes))
  const [first] = await redrawn(t, signed.bytes); fs.writeFileSync(path.join(S, 'saved-signed.jpg'), Buffer.from(first.jpg, 'base64'))
  ok('ink: the saved PDF has the red signature and the blue text', first.n[1] > 40 && first.n[2] > 200, first.n)
  // one saved page of each turn
  const turned = await PDFDocument.create(), tf = await turned.embedFont(StandardFonts.Helvetica)
  for (const a of [0, 90, 180, 270]) { const pg = turned.addPage([612, 792]); pg.setRotation(degrees(a)); pg.drawText('Turned ' + a, { x: 200, y: 400, size: 40, font: tf, rotate: degrees(a) }); if (a === 270) pg.setCropBox(40, 60, 500, 650) }
  fs.writeFileSync(path.join(F, 'turns.pdf'), await turned.save())
  const u = await b.page(1360, 850, { awake: true }); await catchFiles(u); await u.open(at); await u.until(`document.getElementById('tools').children.length`); await put(u, path.join(F, 'turns.pdf')); await u.until(drawn(4), 20000)
  await numbers(u, 'of'); await press(u, 'One PDF with all pages'); const four = await given(u, '.pdf')
  for (const [i, x] of (await redrawn(u, four.bytes)).entries()) fs.writeFileSync(path.join(S, `saved-turned-${i * 90}.jpg`), Buffer.from(x.jpg, 'base64'))
  await u.js(`window.given=[];document.getElementById('more').click()`); await press(u, 'Each page as its own PDF'); const alone = await given(u, '.zip')
  ok('numbers: single PDFs keep their place in the count', [1, 2, 3, 4].every((i) => Buffer.from(alone.bytes).includes(`turns ${i}.pdf`)))
  // the same on a phone, with a typed signature
  const v = await b.page(375, 740, { touch: true, scale: 2, awake: true }); await v.open(at); await put(v, lease, held); await v.until(drawn(4), 20000)
  await v.js(`document.getElementById('more').click()`); ok('phone: the save menu fits', await v.js(`(()=>{const d=document.getElementById('menu');return d.scrollWidth<=d.clientWidth})()`)); await v.js(`document.getElementById('menu').close()`)
  await numbers(v, 'one'); await press(v, 'Close'); await ready(v); await v.js(`document.querySelectorAll('#pages li')[0].click()`); await press(v, 'Write or sign'); await v.until(`document.querySelector('.big')?.dataset.ready`)
  await ink(v, 'Red'); await press(v, 'Signature'); await v.until(`document.querySelector('#pen[open] input')`); await v.js(`document.querySelector('#pen input').focus()`); await v.send('Input.insertText', { text: 'Mira Cloudfern' }); await press(v, 'Use it')
  const small = await rect(v, '.big'); await mouse(v, small[0] + small[2] * 0.6, small[1] + small[3] * 0.75); await v.until(`document.querySelector('.mark.on img')?.naturalWidth`); await sleep(150); await v.shot(S + '/ink-phone.jpg')
  const inside = `[...document.querySelectorAll('#desk .strip button')].every(x=>{const r=x.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})&&document.documentElement.scrollWidth<=innerWidth`
  ok('phone: the inks and buttons fit at 375 px', await v.js(inside)); await press(v, 'Done'); await v.size(320, 640); await press(v, 'Write or sign'); await v.until(`document.querySelector('.big')?.dataset.ready`); await sleep(150); ok('and at 320 px', await v.js(inside)); await v.shot(S + '/ink-320.jpg')
  await press(v, 'Done'); await v.size(375, 740); await press(v, 'Choose none'); await ready(v); await v.shot(S + '/numbers-phone.jpg')
  // The other languages, at /es/, /pt/ and /de/, at the end.
  const es = at + 'es/', started = `!!document.getElementById('tools')?.children.length`
  const EN = (await import('../web/words.mjs')).default
  const texts = (o) => Object.values(o).flatMap((v) => (typeof v === 'object' ? texts(v) : [typeof v === 'function' ? v(0, { marks: 1, files: 1 }, 0) : v]))
  const html = (file) => { const h = fs.readFileSync(new URL('../web/' + file, import.meta.url), 'utf8'); return [h.replace(/<[^>]+>/g, ' '), ...[...h.matchAll(/(?:content|aria-label)="([^"]+)"/g)].map((m) => m[1])] }
  const tokens = (t) => t.toLowerCase().match(/\p{L}{2,}/gu) ?? []
  // what a person can see or hear, without the link to the other language
  const visible = `(()=>{const out=[document.title];for(const e of document.querySelectorAll('body *')){if(e.closest('#langs,noscript,script')||!e.checkVisibility())continue;for(const n of e.childNodes)if(n.nodeType===3)out.push(n.textContent);for(const a of ['aria-label','title','placeholder','alt'])out.push(e.getAttribute(a));if(e.tagName==='SELECT')out.push(...[...e.options].map(o=>o.text))}return out.filter(Boolean).join(' | ')})()`
  const cutOff = `(()=>{const bad=[],seen=e=>!!e&&e.checkVisibility()&&e.getBoundingClientRect().width>0
    if(document.documentElement.scrollWidth>innerWidth)bad.push('the page is wider than the screen')
    for(const e of document.querySelectorAll('#bar,#acts,.strip,dialog[open],#said'))if(seen(e)&&e.scrollWidth>e.clientWidth+1)bad.push((e.id||e.className)+' scrolls sideways')
    for(const e of document.querySelectorAll('button,a,select,input:not([type=file]),h1,h2,p,label,small,span')){if(!seen(e))continue;const r=e.getBoundingClientRect();if(r.left<-1||r.right>innerWidth+1||(e.clientWidth&&e.scrollWidth>e.clientWidth+1))bad.push(e.textContent.slice(0,30)||e.id||e.tagName);if(e.placeholder){const x=document.createElement('canvas').getContext('2d');x.font=getComputedStyle(e).font;if(x.measureText(e.placeholder).width>e.clientWidth-20)bad.push('the hint in '+e.id)}}
    for(const e of document.querySelectorAll('dialog[open] .strip button'))if(seen(e)&&e.getBoundingClientRect().bottom>innerHeight+1)bad.push('below the screen: '+(e.textContent||e.title))
    const a=document.getElementById('acts'),m=document.getElementById('said')
    if(seen(a)&&!document.querySelector('dialog[open]')){const top=a.getBoundingClientRect().top;if(seen(m)&&m.textContent&&m.getBoundingClientRect().bottom>top)bad.push('the message covers the buttons');if(innerHeight-top>parseFloat(getComputedStyle(document.getElementById('pages')).paddingBottom))bad.push('the buttons cover the last pages')}
    return bad.join(', ')})()`
  const whole = async (l, locale, p, wide) => {
    const W = (await import(`../web/words.${l}.mjs`)).default, own = new Set(tokens([...texts(W), ...html(l + '/index.html')].join(' ')))
    const onlyEnglish = new Set(tokens([...texts(EN), ...html('index.html')].join(' ')).filter((x) => !own.has(x)))
    const phone = wide < 700, shot = (name, width) => p.shot(`${S}/${l}-${name}-${width}.jpg`)
    const fine = async (where, width) => {
      await sleep(200)
      let t = await p.js(visible); for (const name of ['lease with password.pdf', 'phone photo.jpg']) t = t.split(name).join(' ')
      const left = [...new Set(tokens(t).filter((x) => onlyEnglish.has(x)))], cut = await p.js(cutOff)
      ok(`${l} ${width}: ${where}: all in the language, nothing cut off`, !left.length && !cut, left.join() + ' / ' + cut)
    }
    // every state on the phone is looked at at 320 px too
    const look = async (where, name, narrowShot) => { await fine(where, wide); if (name) await shot(name, wide); if (phone) { await p.size(320, 640); await fine(where, 320); if (narrowShot) await shot(name, 320); await p.size(375, 740); await sleep(100) } }
    await catchFiles(p); await p.open(at + l + '/'); await p.until(started)
    await look('start', 'start', true)
    await p.js(`document.querySelector('#langs summary').click()`); await look('the list of languages', 'langs', true)
    ok(`${l} ${wide}: the list has the other three, each 44 px high`, (await p.js(`[...document.querySelectorAll('#langs a')].filter(a=>a.checkVisibility()&&a.getBoundingClientRect().height>=44).length`)) === 3)
    await mouse(p, 20, 300); ok(`${l} ${wide}: a click beside it closes the list`, await p.js(`!document.querySelector('#langs details').open`))
    await put(p, lease, side, held); await p.until(drawn(5), 20000)
    ok(`${l} ${wide}: the list is gone once files are added`, await p.js(`!document.querySelector('#langs summary').checkVisibility()`))
    await look('the table with its message')
    await p.js(`document.querySelectorAll('#pages li')[0].click();document.querySelectorAll('#pages li')[1].click()`); await ready(p); await look('pages chosen', 'table', true)
    if (!phone) { await p.size(900, 700); await fine('pages chosen, in a narrower window', 900); await p.size(wide, 850); await sleep(100) }
    await p.js(`document.getElementById('more').click()`); await look('the save menu', 'menu'); await press(p, W.menu.close)
    await press(p, W.open); await p.until(`document.querySelector('.big')?.dataset.ready`); await look('writing')
    const big = await rect(p, '.big'), tapAt = (x, y) => mouse(p, big[0] + big[2] * x, big[1] + big[3] * y), away = () => mouse(p, big[0] + 4, big[1] + 4)
    const typing = () => p.until(`document.activeElement.tagName==='TEXTAREA'`)
    await press(p, W.write.sign); await p.until(`document.querySelector('#pen[open] canvas')`); await sign(p); await look('the signature', 'signature'); await press(p, W.sign.use)
    await tapAt(0.6, 0.7); await p.until(`document.querySelector('.mark.on img')?.naturalWidth`); await away()
    await press(p, W.write.text); await tapAt(0.2, 0.55); await typing(); await p.send('Input.insertText', { text: 'Mira Cloudfern' }); await away()
    await press(p, W.write.date); await tapAt(0.2, 0.7); await typing()
    const date = await p.js(`document.activeElement.value`); ok(`${l} ${wide}: the date is written the way of the language`, date === (await p.js(`new Date().toLocaleDateString('${locale}',{dateStyle:'medium'})`)), date)
    await away(); await press(p, W.write.check); await tapAt(0.15, 0.4); await press(p, W.write.check); await look('writing, things on the page', 'writing'); await press(p, W.write.done)
    await ready(p); await put(p, closed); await p.until(asked, 15000); await look('the password', 'password')
    await typeIn(p, 'not it'); await p.until(`document.getElementById('wrong').textContent`); await look('a wrong password'); await press(p, W.lock.skip); await p.until(gone); await look('a file skipped')
    await p.js(`document.getElementById('save').click()`); const one = await given(p, '.pdf'); await p.until(`document.getElementById('said').textContent.includes(${JSON.stringify(W.saved('', '').trim().replace(/,$/, ''))})`); await look('saved')
    await p.js(`window.given=[];document.getElementById('more').click()`); await press(p, W.menu.only(2)); const some = await given(p, '.pdf')
    ok(`${l} ${wide}: saved files have names in the language`, one.name === 'Lease' + W.file.more(2) + '.pdf' && some.name === 'Lease' + W.file.more(2) + W.file.chosen + '.pdf', one.name + ' | ' + some.name)
  }
  for (const [l, locale] of [['es', 'es-US'], ['pt', 'pt-BR'], ['de', 'de']]) {
    await whole(l, locale, await b.page(1280, 850, { awake: true }), 1280)
    await whole(l, locale, await b.page(375, 740, { touch: true, scale: 2, awake: true }), 375)
  }
  // by link to the other language and back. The website never goes there by itself.
  const on = (p, where, lang) => p.until(`location.pathname===${JSON.stringify(where)}&&document.documentElement.lang===${JSON.stringify(lang)}&&` + started)
  const follow = (p, to) => p.js(`document.querySelector('#langs a[lang=${to}]').click()`), heading = (p) => p.js(`document.querySelector('h1').textContent`), address = (p) => p.js('location.pathname')
  const computer = async (p, acceptLanguage) => p.send('Emulation.setUserAgentOverride', { userAgent: await p.js('navigator.userAgent'), acceptLanguage })
  const w = await b.page(1280, 850, { awake: true }); await w.open(es); await on(w, '/es/', 'es')
  await follow(w, 'en'); await on(w, '/', 'en'); ok('link: Spanish to English', (await heading(w)) === 'Put your papers on the table')
  await follow(w, 'es'); await on(w, '/es/', 'es'); ok('link: English to Spanish', (await heading(w)) === 'Pon tus papeles sobre la mesa')
  for (const [l, title] of [['pt', 'Ponha seus papéis na mesa'], ['de', 'Leg deine Papiere auf den Tisch']]) { await follow(w, l); await on(w, `/${l}/`, l); ok('link: on to ' + l, (await heading(w)) === title) }
  await computer(w, 'es-MX'); await w.open(at); await on(w, '/', 'en'); await sleep(500)
  const stayed = await w.js(`navigator.language+' '+location.pathname+' '+localStorage.length`); ok('website: a Spanish computer stays on the address it asked for', stayed === 'es-MX / 0', stayed)
  // the installed app, played by a stand-in for what Tauri gives the page
  const app = await b.page(1280, 850, { awake: true }); await app.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__TAURI_INTERNALS__={invoke:async()=>null}' }); await computer(app, 'es-MX')
  await app.open(at); await on(app, '/es/', 'es'); ok('app: the first time in the language of the computer', true)
  await follow(app, 'en'); await on(app, '/', 'en'); await app.open(at); await sleep(500); ok('app: English was chosen last, so English', (await address(app)) === '/')
  await computer(app, 'en-US'); await follow(app, 'es'); await on(app, '/es/', 'es'); await app.open(at); await on(app, '/es/', 'es'); ok('app: Spanish was chosen last, so Spanish', true)
  for (const [l, computers] of [['pt', 'pt-BR'], ['de', 'de-AT']]) { await app.js('localStorage.clear()'); await computer(app, computers); await app.open(at); await on(app, `/${l}/`, l); ok(`app: a computer in ${computers} starts in ${l}`, true) }
  await computer(app, 'en-US'); await app.js('localStorage.clear()'); await app.open(at); await sleep(500); ok('app: an English computer starts in English', (await address(app)) === '/')
  // without internet: the server is stopped. The app keeps the files by itself only over https, so the check asks for it here.
  const o = await b.page(1280, 850, { awake: true }); await catchFiles(o); await o.open(es); await on(o, '/es/', 'es')
  await o.js(`navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(()=>1)`); await o.until(`!!navigator.serviceWorker.controller`, 20000)
  server.close(); server.closeAllConnections()
  ok('offline: the server is gone', await fetch(at).then(() => false, () => true))
  await o.open(at); await on(o, '/', 'en'); ok('offline: the English page opens', (await heading(o)) === 'Put your papers on the table')
  await o.open(es); await on(o, '/es/', 'es'); ok('offline: the Spanish page opens, in Spanish', (await o.js(`document.getElementById('save').textContent`)) === 'Guardar PDF')
  await put(o, lease, path.join(F, 'example.heic')); await o.until(drawn(4), 25000); await o.js(`document.getElementById('save').click()`); const saved = (await given(o, '.pdf')).name; ok('offline: opens and saves at /es/', saved === 'Lease y 1 más.pdf', saved)
  ok('no errors in the browser', !b.errors.length, b.errors.join(' | '))
} catch (e) { ok('ran to the end', false, e.message + ' ' + b.errors.join(' | ')) } finally { b.close(); server.close(); server.closeAllConnections() }
