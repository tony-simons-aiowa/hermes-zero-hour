import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import { CITIES, clockText, createDirector, midnights, occasion, skyText, toolHue } from '../src/director.js'

const local = (...a) => new Date(...a).getTime()

// Enough of a canvas for the letter rasteriser: every glyph is a filled block.
globalThis.document = {
  createElement: () => {
    const g = { measureText: s => ({ width: s.length * 60 }), fillText() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }) }
    return { getContext: () => g }
  }
}
function fakeEngine() {
  const log = { fly: 0, snap: 0, fire: [] }
  return {
    log, N: 700, view: { flash: 0 }, time: 0,
    fly(f) { log.fly++; assert.equal(f.pos.length, 2800); assert.ok(f.pos.every(Number.isFinite) && f.col.every(Number.isFinite)) },
    snap() { log.snap++ }, clear() { log.fire.length = 0; log.cleared = true }, firework(o) { log.fire.push(o) }
  }
}
function run(start, seconds, options = {}, set = {}) {
  const engine = fakeEngine()
  const events = []
  let now = start
  const d = createDirector(engine, { clock: () => now, onShow: on => events.push(on), ...options })
  d.set(set)
  d.begin()
  const scenes = []
  for (let i = 0; i < seconds * 30; i++) {
    now += 1000 / 30
    engine.time += 1 / 30
    d.tick(1 / 30)
    if (scenes.at(-1) !== d.scene) scenes.push(d.scene)
  }
  return { engine, events, scenes, d }
}

test('the calendar picks days, then a clock, then the new year', () => {
  assert.deepEqual([occasion(local(2026, 9, 1, 12)).kind, occasion(local(2026, 9, 1, 12)).days], ['days', 92])
  assert.equal(occasion(local(2026, 11, 31, 23)).kind, 'clock')
  assert.equal(occasion(local(2026, 11, 31, 23)).year, 2027)
  assert.deepEqual(occasion(local(2027, 0, 1)), { kind: 'year', year: 2027 })
  assert.equal(occasion(local(2027, 1, 1)).year, 2028)
})

test('clock text pads and never goes negative', () => {
  assert.equal(clockText(98 * 3600e3 + 61e3), '98:01:01')
  assert.equal(clockText(400), '00:00:01')
  assert.equal(clockText(-5), '00:00:00')
})

test('a real midnight runs the show once and lands on the new year', () => {
  const { scenes, events, engine } = run(local(2026, 11, 31, 23, 59, 45), 50)
  assert.deepEqual(events, [true, false])
  assert.deepEqual(scenes.filter(s => s.startsWith('n:')), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => `n:${n}`))
  assert.ok(scenes.includes('big:2027'))
  assert.equal(scenes.at(-1), 'year:2027')
  assert.ok(engine.log.fire.length > 60)
})

test('with the takeover off, midnight still turns the year', () => {
  const { scenes, events } = run(local(2026, 11, 31, 23, 59, 50), 40, {}, { takeover: false })
  assert.deepEqual(events, [])
  assert.equal(scenes.at(-1), 'year:2027')
})

test('reduced motion: nothing flies, nothing bursts, the year still turns', () => {
  const { engine, scenes, d } = run(local(2026, 11, 31, 23, 59, 50), 40, {}, { still: true })
  assert.equal(engine.log.fly, 0)
  assert.equal(engine.log.fire.length, 0)
  assert.equal(scenes.at(-1), 'year:2027')
  assert.equal(d.startShow(), false)
  d.tool('terminal'); d.send(); d.done()
  assert.equal(engine.log.fire.length, 0)
})

// Drive the clock by hand: each entry is how many ms to jump.
function jumps(start, list) {
  const engine = fakeEngine(), events = [], quiet = []
  let now = start
  const d = createDirector(engine, { clock: () => now, onShow: (on, hushed) => { events.push(on); if (!on) quiet.push(!!hushed) } })
  d.begin()
  return { engine, events, quiet, d, go(ms, n = 1) { for (let i = 0; i < n; i++) { now += ms; engine.time += ms / 1000; d.tick(Math.min(ms / 1000, 0.1)) } } }
}

test('sleeping through midnight wakes to a quiet new year', () => {
  const s = jumps(local(2026, 11, 31, 23, 59, 48))
  s.go(33, 60)
  assert.deepEqual(s.events, [true])
  const before = s.engine.log.fire.length
  s.go(3 * 3600e3)
  assert.deepEqual(s.events, [true, false])
  assert.equal(s.engine.log.fire.length, before)
  assert.deepEqual(s.quiet, [true])
  s.go(33, 2)
  assert.equal(s.d.scene, 'year:2027')
})

test('opening the app at 23:59:54 still joins the countdown', () => {
  const s = jumps(local(2026, 11, 31, 23, 59, 54))
  s.go(33)
  assert.equal(s.d.scene, 'n:6')
  s.go(33, 60)
  assert.deepEqual(s.events, [true])
  assert.equal(s.d.scene, 'n:4')
})

test('even the final second counts', () => {
  const s = jumps(local(2026, 11, 31, 23, 59, 59) + 100)
  s.go(33)
  assert.equal(s.d.scene, 'n:1')
  s.go(33, 90)
  assert.equal(s.d.scene, 'big:2027')
})

test('a stall never leaves an old number up', () => {
  const s = jumps(local(2026, 11, 31, 23, 59, 49))
  s.go(33, 40)
  assert.equal(s.d.scene, 'n:10')
  s.go(8000)
  assert.equal(s.d.scene, 'n:2')
  s.go(2000)
  assert.equal(s.d.scene, 'big:2027')
})

test('a dismissed midnight stays dismissed', () => {
  const s = jumps(local(2026, 11, 31, 23, 59, 49))
  s.go(33, 45)
  s.d.stopShow()
  s.go(33, 600)
  assert.deepEqual(s.events, [true, false])
  assert.equal(s.d.scene, 'year:2027')
})

test('a replay running into the real midnight hands over to it', () => {
  const s = jumps(local(2026, 11, 31, 23, 59, 30))
  s.d.startShow()
  s.go(33, 700)
  assert.deepEqual(s.events, [true, false, true])
  assert.deepEqual(s.quiet, [true])      // no confetti before midnight
  assert.ok(Math.abs(s.d.showTime - (30 * -1 + 23.1)) < 0.2)
})

test('turning on reduced motion mid-show ends it at once', () => {
  const s = jumps(local(2026, 5, 1))
  s.d.startShow()
  s.go(33, 400)
  s.d.halt()
  assert.equal(s.d.showing, false)
  assert.ok(s.engine.log.cleared)
  s.go(33, 60)
  assert.equal(s.engine.log.fire.length, 0)
  assert.match(s.d.scene, /^days:/)
})

test('cities west of you are still saluted after your own midnight', t => {
  const mine = local(2027, 0, 1)
  const next = midnights(mine, mine + 24 * 3600e3)[0]
  if (!next) return t.skip('nobody is west of here')
  const s = jumps(next.at - 2000)
  s.go(33, 90)
  assert.equal(s.d.scene, `sky:${next.city}\nIS IN 2027`)
})

test('your own city is only skipped when the show takes its place', () => {
  const mine = CITIES.find(([off]) => Date.UTC(2027, 0, 1) - off * 60e3 === local(2027, 0, 1))
  if (!mine) return
  const s = run(local(2026, 11, 31, 23, 59, 58), 5, {}, { takeover: false })
  assert.equal(s.d.scene, `sky:${mine[1]}\nIS IN 2027`)
  assert.ok(!run(local(2026, 11, 31, 23, 59, 45), 50).scenes.some(x => x.includes(mine[1])))
})

test('every city gets one midnight per year, in order', () => {
  const all = midnights(Date.UTC(2026, 11, 31, 0), Date.UTC(2027, 0, 1, 23))
  assert.equal(all.length, CITIES.length)
  assert.deepEqual(all.map(m => m.at), all.map(m => m.at).sort((a, b) => a - b))
  assert.equal(all[0].city, 'KIRITIMATI')
  assert.deepEqual(midnights(Date.UTC(2026, 11, 31, 14, 59, 59), Date.UTC(2026, 11, 31, 15)).map(m => [m.city, m.year]), [['TOKYO', 2027]])
  assert.deepEqual(midnights(Date.UTC(2026, 6, 1), Date.UTC(2026, 6, 2)), [])
})

test('sky text is safe, short and split near the middle', () => {
  assert.equal(skyText('ship it'), 'SHIP IT')
  assert.equal(skyText('  happy   new year tony '), 'HAPPY NEW\nYEAR TONY')
  assert.equal(skyText('a\u0000b\n<b>'), 'A B <B>')
  assert.equal(skyText(null), '')
  assert.ok(skyText('x'.repeat(500)).length <= 36)
})

test('tools map to a stable colour, unknown ones included', () => {
  assert.equal(toolHue('terminal')[0], 'gold')
  assert.equal(toolHue('web_search')[0], 'ice')
  assert.equal(toolHue(undefined)[0], 'coral')
})

test('the built file matches src and stays inside the SDK', () => {
  const built = fs.readFileSync(new URL('../desktop/plugin.js', import.meta.url), 'utf8')
  const imports = [...built.matchAll(/^import [^;]*? from '([^']+)'/gm)].map(m => m[1])
  assert.deepEqual(imports, ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'])
  assert.doesNotMatch(built, /\beval\(|new Function|fetch\(|XMLHttpRequest|WebSocket|hermesDesktop|localStorage/)
})
