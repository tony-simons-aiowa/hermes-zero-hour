/* ── Director: decides what the sky is doing ────────────────────────────────
 * Clock in, events in, formations and fireworks out. No DOM, no Hermes.
 */

import { INKS, blank, caduceus, drift, makeRandom, shell, writeText } from './formations.js'

const SEC = 1000
const HOUR = 3600 * SEC
const DAY = 24 * HOUR

export const HUES = {
  gold: [1.0, 0.62, 0.20], coral: [1.0, 0.24, 0.16], rose: [1.0, 0.20, 0.42], violet: [0.52, 0.24, 1.0],
  ice: [0.24, 0.62, 1.0], jade: [0.16, 1.0, 0.52], white: [1.0, 0.86, 0.68]
}

/* One city per midnight, west of the date line to the last one standing. Offsets in minutes, January. */
export const CITIES = [
  [840, 'KIRITIMATI'], [780, 'AUCKLAND'], [720, 'FIJI'], [660, 'SYDNEY'], [600, 'BRISBANE'], [570, 'DARWIN'], [540, 'TOKYO'],
  [480, 'SINGAPORE'], [420, 'BANGKOK'], [390, 'YANGON'], [360, 'DHAKA'], [345, 'KATHMANDU'], [330, 'MUMBAI'], [300, 'KARACHI'],
  [270, 'KABUL'], [240, 'DUBAI'], [210, 'TEHRAN'], [180, 'ISTANBUL'], [120, 'ATHENS'], [60, 'PARIS'], [0, 'LONDON'],
  [-60, 'CABO VERDE'], [-180, 'RIO'], [-210, "ST JOHN'S"], [-240, 'HALIFAX'], [-300, 'NEW YORK'], [-360, 'CHICAGO'],
  [-420, 'DENVER'], [-480, 'LOS ANGELES'], [-540, 'ANCHORAGE'], [-600, 'HONOLULU'], [-660, 'PAGO PAGO']
]

/* What the calendar says the sky should hold. Works every year, not just this one. */
export function occasion(now) {
  const d = new Date(now)
  const year = d.getFullYear()
  if (d.getMonth() === 0) return { kind: 'year', year }
  const next = new Date(year + 1, 0, 1).getTime()
  const left = next - now
  return left > 99 * HOUR ? { kind: 'days', year: year + 1, days: Math.ceil(left / DAY), next } : { kind: 'clock', year: year + 1, left, next }
}

export const clockText = left => {
  const s = Math.max(0, Math.ceil(left / SEC))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, '0')).join(':')
}

/* Cities whose midnight fell in (from, to]. */
export function midnights(from, to) {
  const years = new Set([new Date(from).getUTCFullYear(), new Date(to).getUTCFullYear(), new Date(to).getUTCFullYear() + 1])
  const out = []
  for (const y of years) for (const [off, city] of CITIES) {
    const at = Date.UTC(y, 0, 1) - off * 60 * SEC
    if (at > from && at <= to) out.push({ city, year: y, at })
  }
  return out
}

const TOOL_HUES = [
  [/terminal|exec|process|code/i, 'gold', 'glitter'], [/web|browser|search|x_/i, 'ice', 'peony'], [/write|patch|edit|file|read/i, 'jade', 'peony'],
  [/image|video|speech|vision/i, 'rose', 'chrysanthemum'], [/delegate|agent|kanban/i, 'violet', 'chrysanthemum'], [/memory|fact|skill/i, 'white', 'glitter']
]
export const toolHue = name => { const m = TOOL_HUES.find(([re]) => re.test(name || '')); return m ? [m[1], m[2]] : ['coral', 'peony'] }

// Upper-case, printable, two short lines at most: what the swarm can spell and still be read.
export function skyText(raw) {
  const words = String(raw ?? '').replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, ' ').trim().toUpperCase().split(/\s+/).filter(Boolean)
  const text = words.join(' ').slice(0, 36).trim()
  if (text.length <= 11 || !text.includes(' ')) return text
  let best = null
  for (let i = text.indexOf(' '); i > 0; i = text.indexOf(' ', i + 1)) {
    const score = Math.max(i, text.length - i - 1)
    if (!best || score < best[0]) best = [score, i]
  }
  return `${text.slice(0, best[1])}\n${text.slice(best[1] + 1)}`
}

export const SHOW_START = -10.6
export const SHOW_END = 29

export function createDirector(engine, { clock = () => Date.now(), calm = false, onShow = () => {}, onConfetti = () => {} } = {}) {
  const { N, view } = engine
  const random = makeRandom(99)
  const pick = list => list[(random() * list.length) | 0]
  let scene = ''          // key of the formation on display
  let working = false
  let ambient = 5
  let sky = null          // { text, until }
  let show = null         // { t }
  let lastClock = clock()
  let attempted = 0       // the midnight already shown, or waved away
  let vivid = true
  let asking = false
  let still = false       // reduced motion: formations change, nothing flies or bursts
  let cities = true
  let takeover = true
  const glyphs = new Map()

  /* Clock face: a fixed crew per character, so only the digits that change take off. */
  const LABEL = Math.round(N * 0.15)
  const cells = (() => {
    const crew = Math.floor((N - LABEL) / 6.6)
    const colon = Math.floor((N - LABEL - crew * 6) / 2)
    let at = LABEL
    return [-20.6, -13.6, -8.9, -4.2, 2.8, 7.5, 12.2, 19.2].map((x, i) => {
      const n = i === 7 ? N - at : i === 2 || i === 5 ? colon : crew
      at += n
      return { x: x + 0.7, at: at - n, n }
    })
  })()

  function glyph(ch, n) {
    const key = `${ch}/${n}`
    if (!glyphs.has(key)) {
      const f = blank(n)
      writeText(f, 0, n, ch, { maxW: 7.2, maxH: ch === ':' ? 5.6 : 9.0, depth: 2.4, ink: INKS.gold, random, layers: 3 })
      glyphs.set(key, f)
    }
    return glyphs.get(key)
  }

  function clockFace(text, year) {
    const f = blank(N)
    writeText(f, 0, LABEL, `UNTIL ${year}`, { maxW: 25, maxH: 2.1, y: -8.1, depth: 0.5, ink: INKS.ice, random: makeRandom(5), layers: 1, size: 0.62 })
    cells.forEach((c, i) => {
      const g = glyph(text[i], c.n)
      for (let k = 0; k < c.n; k++) {
        const s = k * 4, d = (c.at + k) * 4
        f.pos[d] = g.pos[s] + c.x; f.pos[d + 1] = g.pos[s + 1]; f.pos[d + 2] = g.pos[s + 2]; f.pos[d + 3] = 0
        f.col.set(g.col.subarray(s, s + 4), d)
      }
    })
    return f
  }

  function words(text, { ink = INKS.gold, maxW = 46, maxH = 15, depth = 3.2, label = '' } = {}) {
    const f = blank(N)
    const main = label ? Math.round(N * 0.86) : N
    writeText(f, 0, main, text, { maxW, maxH: text.includes('\n') ? Math.min(maxH, 14.4) : maxH, depth, ink, random, y: label ? 0.6 : show ? -0.6 : -2 })
    if (label) writeText(f, main, N - main, label, { maxW: 25, maxH: 2.1, y: -8.6, depth: 0.5, ink: INKS.ice, random, layers: 1, size: 0.62 })
    return f
  }

  const go = (key, build, how) => {
    if (scene === key) return
    scene = key
    if (still) engine.snap(build())
    else engine.fly(build(), how)
  }

  function rest() {
    const now = clock()
    const o = occasion(now)
    if (sky && engine.time < sky.until) return go(`sky:${sky.text}`, () => words(sky.text, { ink: sky.ink ?? INKS.gold }), { dur: 1.9, stag: 0.9, arc: 1 })
    sky = null
    if (asking) return go('ask', () => words('?', { maxH: 17, ink: INKS.rose, depth: 4 }), { dur: 1.2, stag: 0.5, arc: 1 })
    if (working) { view.spin = 1.5; return go('staff', () => caduceus(N, random), { dur: 1.5, stag: 0.8, arc: 1 }) }
    view.spin = 0.75
    if (o.kind === 'year') return go(`year:${o.year}`, () => words(String(o.year), { maxH: 12.4 }), { dur: 2, stag: 1, arc: 1 })
    if (o.kind === 'days') return go(`days:${o.days}`, () => words(String(o.days), { maxH: 13, label: `${o.days === 1 ? 'DAY' : 'DAYS'} UNTIL ${o.year}` }), { dur: 2, stag: 1, arc: 1 })
    const text = clockText(o.left)
    const ticking = scene.startsWith('clock:')
    view.heat = Math.max(0, 1 - o.left / HOUR)
    return go(`clock:${text}`, () => clockFace(text, o.year), ticking ? { dur: 0.55, stag: 0.22, arc: 0.55 } : { dur: 2, stag: 0.9, arc: 1 })
  }

  /* Fireworks */
  const PAIRS = [['gold', 'white'], ['rose', 'gold'], ['violet', 'ice'], ['coral', 'gold'], ['ice', 'white'], ['jade', 'gold'], ['white', 'rose']]
  function volley(count, {  spread = 46, low = 24, high = 42, every = 0.16, types, size = 1, deep = 26 } = {}) {
    if (still) return
    for (let i = 0; i < count; i++) {
      const [a, b] = pick(PAIRS)
      engine.firework({
        x: (random() * 2 - 1) * spread, y: low + random() * (high - low), z: -deep - random() * 40,
        type: pick(types ?? ['peony', 'chrysanthemum', 'glitter', 'ring', 'crackle', 'willow', 'palm']),
        color: HUES[a], color2: random() < 0.55 ? HUES[b] : null, size: size * (0.75 + random() * 0.5), fuse: 0.85 + random() * 0.4, delay: i * every
      })
    }
  }

  const point = () => {
    const f = blank(N)
    for (let i = 0; i < N; i++) {
      const a = random() * 6.283, r = Math.cbrt(random()) * 0.9, u = random() * 2 - 1, q = Math.sqrt(1 - u * u)
      f.pos.set([Math.cos(a) * q * r, u * r, Math.sin(a) * q * r, 1], i * 4)
      f.col.set([1.5, 1.2, 0.8, 0.7], i * 4)
    }
    return f
  }

  // Above and behind the numerals, so they stay readable through the barrage.
  const HIGH = { spread: 60, low: 38, high: 54, deep: 46 }

  /* Midnight, second by second. Each cue fires once as the show clock passes it. */
  const cues = []
  const at = (t, fn) => cues.push([t, fn])
  const numeral = n => go(`n:${n}`, () => words(String(n), { maxH: 20, ink: n <= 3 ? INKS.white : n <= 6 ? INKS.rose : INKS.gold, depth: 5 }), { dur: 0.30, stag: 0.12, arc: 0.4 })
  const bigYear = year => go(`big:${year}`, () => words(String(year), { maxH: 17, maxW: 50, depth: 5 }), { dur: 1.7, stag: 1.0, arc: 1 })
  // What should be up at this moment, for a show joined late or resumed after a stall.
  const catchUp = () => { if (show.t < 0) { if (show.t >= -10) numeral(Math.ceil(-show.t)) } else bigYear(show.year) }
  for (let n = 10; n >= 1; n--) {
    at(-n, () => {
      numeral(n)
      view.push = 0.26 + (10 - n) * 0.075
      if (n > 1) engine.firework({ x: (n % 2 ? 1 : -1) * (18 + (n * 7) % 17), y: 27 + (n * 5) % 9, z: -34, type: 'ring', color: n <= 3 ? HUES.white : HUES[n % 3 ? 'coral' : 'violet'], size: 0.75, fuse: 0.9, delay: 0 })
    })
  }
  at(-0.42, () => go('implode', point, { dur: 0.36, stag: 0.05, arc: 0 }))
  at(0, (year) => {
    view.flash = calm ? 0.05 : 0.5
    view.heat = 1
    view.push = 0
    scene = 'shell'
    engine.fly(shell(N, random), { dur: 2.1, stag: 0.05, arc: 0, kick: true })
    for (let i = 0; i < 7; i++) engine.firework({ x: -45 + i * 15, y: 30 + Math.abs(3 - i) * 2.2, z: -34 - (i % 2) * 12, type: i % 2 ? 'chrysanthemum' : 'glitter', color: HUES[['gold', 'rose', 'ice', 'white', 'violet', 'coral', 'gold'][i]], color2: HUES.white, size: 1.15, fuse: 0, delay: 0.02 + Math.abs(3 - i) * 0.09 })
    onConfetti(1)
  })
  at(1.15, year => { view.orbit = -0.30; bigYear(year) })
  at(1.4, () => volley(8, { every: 0.24, ...HIGH }))
  at(3.6, () => { view.orbit = 0.34; view.push = 0.18 })
  at(3.8, () => { for (let i = 0; i < 9; i++) engine.firework({ x: -52 + i * 13, y: 40 + (i % 3) * 4, z: -56, type: 'peony', color: HUES[pick(PAIRS)[0]], color2: HUES.white, size: 0.9, fuse: 0.95, delay: i * 0.12 }) })
  at(6.2, () => volley(5, { types: ['willow'], ...HIGH, every: 0.3, size: 1.3 }))
  at(8.6, () => volley(10, { every: 0.2, ...HIGH, types: ['crackle', 'ring', 'peony'] }))
  at(11.0, () => { view.orbit = -0.12; view.push = 0 })
  at(11.4, () => go('wish', () => words('HAPPY\nNEW YEAR', { maxH: 15, maxW: 44, ink: INKS.white, depth: 3.4 }), { dur: 1.7, stag: 0.9, arc: 1 }))
  at(12.4, () => { for (let i = 0; i < 7; i++) for (const s of [-1, 1]) engine.firework({ x: s * (56 - i * 6), y: 22 + i * 3.4, z: -30, from: [s * 58, 0, -26], type: 'palm', color: HUES.gold, size: 0.85, fuse: 0.9, delay: i * 0.14 }) })
  at(15.4, () => volley(9, { every: 0.2, ...HIGH, types: ['chrysanthemum', 'glitter'] }))
  at(17.6, year => { view.orbit = 0.18; go(`big2:${year}`, () => words(String(year), { maxH: 17, maxW: 50, depth: 5 }), { dur: 1.7, stag: 0.9, arc: 1 }) })
  at(18.4, () => onConfetti(0.6))
  at(19.0, () => volley(20, { every: 0.12, ...HIGH, size: 1.15 }))
  at(21.8, () => volley(9, { ...HIGH, types: ['willow'], every: 0.13, size: 1.55 }))
  at(25.5, () => { Object.assign(view, { orbit: 0, push: 0 }) })

  function startShow(year) {
    if (still || show) return false
    show = { t: SHOW_START, year: year ?? occasion(clock()).year }
    sky = null
    Object.assign(view, { push: 0.22, orbit: -0.10, heat: 0.7, gain: 1.25 })
    onShow(true)
    return true
  }
  /* `quiet` ends it without the send-off: it was interrupted or slept through, not enjoyed. */
  function stopShow(quiet = false) {
    if (!show) return
    show = null
    Object.assign(view, { orbit: 0, push: 0, gain: 1 })
    onShow(false, quiet)
  }

  function tick(dt) {
    const now = clock()
    const o = occasion(now)
    // Anywhere in the last ten seconds will do: a laptop may open at 23:59:52. Once per midnight.
    if (takeover && !still && o.kind === 'clock' && o.left <= -SHOW_START * SEC && o.left > 0 && attempted !== o.next) {
      stopShow(true)
      attempted = o.next
      startShow(o.year)
      Object.assign(show, { real: o.next, t: Math.max(SHOW_START, -o.left / SEC) })
      catchUp()
    }
    if (show) {
      const from = show.t
      // A real midnight follows the wall clock; a replay follows its own.
      show.t = show.real ? Math.max(from, (now - show.real) / SEC) : from + dt
      const skipped = show.t - from > 1.5
      if (show.t > SHOW_END) stopShow(skipped)
      // After a stall or a sleep, drop the cues that were missed and pick the show up where it is now.
      else if (skipped) catchUp()
      else for (const [t, fn] of cues) if (t > from && t <= show.t) fn(show.year)
    } else {
      const hits = cities && now - lastClock < 5 * 60 * SEC ? midnights(lastClock, now).filter(m => !takeover || still || m.at !== new Date(m.year, 0, 1).getTime()) : []   // yours gets the whole show
      if (hits.length) {
        skywrite(`${hits[0].city}\nIS IN ${hits[0].year}`, { hold: 12, raw: true, ink: INKS.ice })
        volley(calm ? 3 : 8, { every: 0.3 })
      }
      rest()
      ambient -= dt
      if (ambient < 0) {
        ambient = (vivid ? 5 : 11) + random() * 8
        if (!calm && !working) volley(1, { spread: 44, low: 24, high: 38, size: 0.8 })
      }
    }
    lastClock = now
  }

  function skywrite(text, { hold = 9, raw = false, ink } = {}) {
    const t = raw ? text : skyText(text)
    if (!t || show) return false
    sky = { text: t, until: engine.time + hold + 2.2, ink }
    return true
  }

  return {
    tick, skywrite, startShow, stopShow, volley,
    get showing() { return !!show },
    get writing() { return !!sky && !show },
    get showTime() { return show?.t ?? null },
    get scene() { return scene },
    begin() { engine.snap(drift(N, random)); rest() },
    set(options) { ({ calm = calm, vivid = vivid, working = working, asking = asking, still = still, cities = cities, takeover = takeover } = options) },
    /* Motion was just turned off: end the show, clear the air, settle on a formation. */
    halt() { still = true; stopShow(true); engine.clear(); sky = null; scene = ''; rest() },
    tool(name, near = true) {
      if (still) return
      const [hue, type] = toolHue(name)
      engine.firework({ x: (random() * 2 - 1) * 44, y: 27 + random() * 13, z: (near ? -20 : -80) - random() * 26, type, color: HUES[hue], color2: HUES.white, size: (calm ? 0.7 : 1) * (near ? 1 : 0.7), fuse: 1.0 })
    },
    send() { if (!still) engine.firework({ x: (random() - 0.5) * 16, y: 33 + random() * 5, z: -10, from: [0, 0, 6], type: 'chrysanthemum', color: HUES.gold, color2: HUES.rose, size: calm ? 0.7 : 1, fuse: 0.95 }) },
    done() { for (let i = 0; i < (still ? 0 : calm ? 1 : 3); i++) engine.firework({ x: (i - 1) * 30, y: 36 - Math.abs(i - 1) * 4, z: -34, type: 'willow', color: HUES.gold, size: 1.1, fuse: 1.0, delay: i * 0.2 }) }
  }
}
