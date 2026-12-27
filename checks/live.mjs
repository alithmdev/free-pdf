// Opens the published app, cuts the internet, and uses it: EDGE=<edge.mjs> FIXTURES=<folder> node checks/live.mjs [address]
import path from 'node:path'; import { pathToFileURL } from 'node:url'
const { edge, given, catchFiles } = await import(pathToFileURL(process.env.EDGE)), at = process.argv[2] ?? 'https://alithmdev.github.io/free-pdf/', b = await edge([])
const ok = (n, y, more = '') => { console.log((y ? 'ok   ' : 'FAIL ') + n + (y ? '' : ' ' + more)); if (!y) process.exitCode = 1 }
try {
  const p = await b.page(1200, 800, { awake: true }); await catchFiles(p); await p.open(at); await p.until(`navigator.serviceWorker.controller`, 40000); ok('kept on the device', true)
  await p.send('Network.enable'); const cut = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }; await p.send('Network.emulateNetworkConditions', cut)
  await p.open(at); await p.until(`document.getElementById('tools')?.children.length`); ok('opens without internet', (await p.js(`navigator.onLine`)) === false)
  const { root } = await p.send('DOM.getDocument'), { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#files' }); await p.send('DOM.setFileInputFiles', { nodeId, files: ['Lease.pdf', 'example.heic', 'phone photo.jpg'].map((f) => path.resolve(process.env.FIXTURES, f)) })
  await p.until(`document.querySelectorAll('#pages li canvas').length===5`, 25000); ok('PDF, HEIC and JPG open without internet', true)
  await p.js(`document.getElementById('save').click()`); const f = await given(p, '.pdf'); ok('saves without internet', f.bytes.length > 100000, f.bytes.length)
} catch (e) { ok('ran to the end', false, e.message + ' ' + b.errors.join(' | ')) } finally { b.close() }
