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
  ok('no errors in the browser', !b.errors.length, b.errors.join(' | '))
} catch (e) { ok('ran to the end', false, e.message + ' ' + b.errors.join(' | ')) } finally { b.close(); server.close(); server.closeAllConnections() }
