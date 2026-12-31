// Renders bench frames headlessly: node tests/shots.mjs <outdir> <query> <spec...>   spec = name:seconds[:js]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.PW || path.resolve('work/x.js'))('playwright')
const root = path.resolve(import.meta.dirname, '..')
const server = http.createServer((q, s) => { const f = path.join(root, q.url.split('?')[0]); if (!f.startsWith(root) || !fs.existsSync(f)) { s.statusCode = 404; return s.end() } s.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); s.end(fs.readFileSync(f)) }).listen(0)
const [out, query, ...specs] = process.argv.slice(2)
const [w, h] = (process.env.SIZE || '1460x1000').split('x').map(Number)
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage({ viewport: { width: w, height: h } })
p.on('console', m => console.log('[page]', m.text())); p.on('pageerror', e => console.log('[error]', e.message))
await p.goto(`http://127.0.0.1:${server.address().port}/tests/bench.html?hold&${query}`)
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 15000 })
fs.mkdirSync(out, { recursive: true })
for (const spec of specs) {
  const [name, sec, js] = spec.split('|')
  const ms = await p.evaluate(([s, js]) => { if (js) (0, eval)(js); const t = performance.now(); Z.run(+s); return performance.now() - t }, [sec, js])
  await p.screenshot({ path: `${out}/${name}.png` })
  console.log(name, `${(ms / Math.max(1, sec * 60)).toFixed(2)} ms/frame`)
}
await b.close(); server.close()
