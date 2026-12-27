// Opens real PDFs, saves them, and compares the pages before and after as pictures:
// EDGE=<edge.mjs> node checks/real.mjs <pdf or folder>...
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'
import { serve } from '../serve.mjs'
const { edge } = await import(pathToFileURL(process.env.EDGE)), list = process.argv.slice(2).flatMap((f) => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).map((x) => path.join(f, x)) : [f])).filter((f) => f.endsWith('.pdf'))
const server = await serve(0), b = await edge([]), p = await b.page(900, 700, { awake: true })
await p.open('http://localhost:' + server.address().port + '/')
await p.js(`(async()=>{const L=await import('./look.mjs'),M=await import('./make.mjs'),C=await import('./core.mjs');window.tryOne=async(b64,name,small)=>{const file=new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],name);let f;try{f=await L.openFile(file)}catch(e){return {why:e.why??String(e)}}
const pages=f.pages.map(q=>C.page('a',q.index,q.w,q.h,q.base)),out=await M.makePdf(pages,new Map([['a',f]]),{tools:L.tools,small}),g=await L.openFile(new File([out],'x.pdf'));let worst=0;
for(const q of pages.slice(0,6)){const [x,y]=await Promise.all([L.draw(q,f,420),L.draw({...q,base:g.pages[q.index].base},g,420)]);if(x.width!==y.width||x.height!==y.height)return {size:[x.width,x.height,y.width,y.height]};const A=x.getContext('2d').getImageData(0,0,x.width,x.height).data,B=y.getContext('2d').getImageData(0,0,x.width,x.height).data;let n=0;for(let i=0;i<A.length;i+=4)if(Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])+Math.abs(A[i+2]-B[i+2])>90)n++;worst=Math.max(worst,n/(A.length/4))}
return {pages:pages.length,worst:+(worst*100).toFixed(3),was:file.size,now:out.length}};return 1})()`)
for (const f of list) { const b64 = fs.readFileSync(f).toString('base64'); let r; try { r = await p.js(`tryOne(${JSON.stringify(b64)},${JSON.stringify(path.basename(f))},${process.env.SMALL === '1'})`) } catch (e) { r = { failed: e.message.slice(0, 160) } } const good = r.worst < 0.05 || r.why; if (!good) process.exitCode = 1; console.log((good ? 'ok   ' : 'LOOK ') + path.basename(f) + ' ' + JSON.stringify(r)) }
b.close(); server.close(); server.closeAllConnections()
