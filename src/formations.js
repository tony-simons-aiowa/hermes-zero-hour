/* ── Formations: point clouds the swarm can fly ─────────────────────────────
 * A formation is { pos: Float32Array(n * 4), col: Float32Array(n * 4) }.
 * pos.w says how a light moves in place: > 0 orbits the vertical axis, < 0 flaps.
 * col.w is the light's size.
 */

export function makeRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const INKS = {
  gold: { front: [2.7, 1.30, 0.30], edge: [3.9, 2.0, 0.55], back: [2.2, 0.26, 0.20] },
  ice: { front: [0.65, 1.35, 2.5], edge: [1.05, 2.0, 3.3], back: [0.62, 0.22, 1.9] },
  rose: { front: [2.6, 0.62, 0.72], edge: [3.4, 1.15, 1.0], back: [1.2, 0.18, 1.5] },
  white: { front: [1.9, 1.75, 1.55], edge: [3.0, 2.7, 2.3], back: [1.8, 0.75, 0.30] }
}

const FACE = '"Arial Rounded MT Bold", ui-rounded, "SF Pro Rounded", "Segoe UI Black", "Nunito", system-ui, sans-serif'
const PX = 150

// Every pixel inside the glyphs, split into outline and face, in glyph pixels.
function rasterize(text) {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { willReadFrequently: true })
  const lines = text.split('\n')
  const font = `900 ${PX}px ${FACE}`
  g.font = font
  const w = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width))) + 24
  const h = Math.ceil(lines.length * PX * 1.06) + 24
  canvas.width = w
  canvas.height = h
  g.font = font
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#fff'
  lines.forEach((l, i) => g.fillText(l, w / 2, 12 + PX * 1.06 * (i + 0.5)))
  const data = g.getImageData(0, 0, w, h).data
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 127
  const outline = []
  const face = []
  let x0 = w, x1 = 0, y0 = h, y1 = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      ;(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1) ? face : outline).push(x, y)
    }
  }
  return { outline, face, box: [x0, y0, x1, y1] }
}

// Keep up to `target` pixels, evenly spaced, by dropping any that crowd one already kept.
function thin(pixels, target, random) {
  const n = pixels.length / 2
  if (!n || target <= 0) return []
  const order = new Uint32Array(n).map((_, i) => i)
  let mx = 0, my = 0
  for (let i = n - 1; i > 0; i--) {
    const j = (random() * (i + 1)) | 0
    const t = order[i]
    order[i] = order[j]
    order[j] = t
  }
  for (let i = 0; i < n; i++) { mx = Math.max(mx, pixels[i * 2]); my = Math.max(my, pixels[i * 2 + 1]) }
  let best = []
  let lo = 0
  let hi = 40
  for (let pass = 0; pass < 9; pass++) {
    const r = (lo + hi) / 2
    const cell = Math.max(r / Math.SQRT2, 0.5)
    // One point at most per cell, so a flat grid of indices is enough. The border saves bounds checks.
    const cols = Math.floor(mx / cell) + 6
    const grid = new Int32Array(cols * (Math.floor(my / cell) + 6)).fill(-1)
    const kept = []
    for (let o = 0; o < n && kept.length <= target; o++) {
      const x = pixels[order[o] * 2], y = pixels[order[o] * 2 + 1]
      const at = (Math.floor(y / cell) + 2) * cols + Math.floor(x / cell) + 2
      let ok = true
      for (let a = -2; ok && a <= 2; a++) {
        for (let b = -2; b <= 2; b++) {
          const k = grid[at + a * cols + b]
          if (k >= 0 && (kept[k][0] - x) ** 2 + (kept[k][1] - y) ** 2 < r * r) { ok = false; break }
        }
      }
      if (ok) { grid[at] = kept.length; kept.push([x, y]) }
    }
    if (kept.length > target) lo = r
    else { hi = r; best = kept }
  }
  return best
}

/* Solid neon lettering: a bright front outline, a dimmer face, and outline
 * layers behind it for real depth when the camera moves. Fills pos/col from
 * `at` for `count` lights. */
export function writeText(out, at, count, text, opt) {
  const { maxW, maxH, x = 0, y = 0, z = 0, depth = 2.6, ink = INKS.gold, size = 1, layers = 4, random } = opt
  const raster = rasterize(text)
  const [x0, y0, x1, y1] = raster.box
  const scale = Math.min(maxW / Math.max(x1 - x0, 1), maxH / Math.max(opt.capH ?? y1 - y0, 1))
  const cx = opt.cx ?? (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const perLayer = Math.floor((count * 0.60) / layers)
  const edges = thin(raster.outline, perLayer, random)
  const face = thin(raster.face, count - edges.length * layers, random)
  let i = 0
  const put = (p, dz, c, gain, s) => {
    const k = (at + i) * 4
    out.pos[k] = x + (p[0] - cx) * scale
    out.pos[k + 1] = y - (p[1] - cy) * scale
    out.pos[k + 2] = z - dz
    out.pos[k + 3] = 0
    out.col[k] = c[0] * gain
    out.col[k + 1] = c[1] * gain
    out.col[k + 2] = c[2] * gain
    out.col[k + 3] = s
    i++
  }
  for (const p of face) if (i < count) put(p, 0.05, ink.front, 0.34, 0.82 * size)
  for (let l = 0; l < layers; l++) {
    const f = layers > 1 ? l / (layers - 1) : 0
    const c = ink.edge.map((v, n) => v + (ink.back[n] - v) * Math.min(1, f * 1.5))
    for (const p of edges) if (i < count) put(p, f * depth, c, l === 0 ? 1 : 0.62 - f * 0.18, (l === 0 ? 1.12 : 0.85) * size)
  }
  // Spare lights double up on the front outline instead of loitering.
  const spare = edges.length ? edges : face
  while (i < count) {
    if (!spare.length) { put([cx, cy], 0, ink.front, 0, 0); continue }
    const p = spare[(random() * spare.length) | 0]
    put([p[0] + random() - 0.5, p[1] + random() - 0.5], random() * depth, ink.edge, 0.4, 0.7 * size)
  }
}

export const blank = n => ({ pos: new Float32Array(n * 4), col: new Float32Array(n * 4) })

/* The caduceus: Hermes' staff, two serpents climbing it, wings that beat. */
export function caduceus(n, random) {
  const f = blank(n)
  const put = (i, x, y, z, w, c, g, s) => {
    f.pos.set([x, y, z, w], i * 4)
    f.col.set([c[0] * g, c[1] * g, c[2] * g, s], i * 4)
  }
  const gold = INKS.gold.edge, rose = INKS.rose.edge, ice = INKS.ice.edge
  for (let i = 0; i < n; i++) {
    const r = i / n
    const a = random() * Math.PI * 2
    if (r < 0.13) {
      const y = -10 + random() * 18.6
      put(i, Math.cos(a) * 0.20, y, Math.sin(a) * 0.20, 0.5, gold, 0.62, 0.9)
    } else if (r < 0.18) {
      const u = random() * 2 - 1, q = Math.sqrt(1 - u * u)
      put(i, Math.cos(a) * q * 1.05, 9.5 + u * 1.05, Math.sin(a) * q * 1.05, 1, gold, 0.9, 1)
    } else if (r < 0.66) {
      const second = r > 0.42
      const t = random()
      const turn = t * Math.PI * 5 + (second ? Math.PI : 0)
      const rad = 0.75 + 2.5 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05)) ** 0.8
      const tube = 0.36 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t + 0.12)))
      put(i, Math.cos(turn) * rad + Math.cos(a) * tube, -8.6 + t * 14.2 + Math.sin(a) * tube, Math.sin(turn) * rad + (random() - 0.5) * tube, 1, second ? rose : ice, 0.62, 0.95)
    } else {
      const sideways = random() < 0.5 ? -1 : 1
      const feather = (random() * 7) | 0
      const t = Math.sqrt(random())
      const len = 11.5 - feather * 1.15
      const rise = 5.6 - feather * 1.35
      const x = 0.5 + t * len
      const y = 6.6 + Math.sin(t * 1.75) * rise * 0.95 - feather * 0.30 + (random() - 0.5) * 0.28 * (1.2 - t)
      put(i, sideways * x, y, -t * 1.6 + (random() - 0.5) * 0.2, -1, INKS.white.edge, 0.34 + 0.40 * (1 - feather / 7), 0.85)
    }
  }
  return f
}

/* A shell of sparks: where the swarm goes when midnight blows it apart. */
export function shell(n, random, radius = 46) {
  const f = blank(n)
  for (let i = 0; i < n; i++) {
    const u = random() * 2 - 1, a = random() * Math.PI * 2, q = Math.sqrt(1 - u * u)
    const r = radius * (0.35 + 0.65 * Math.cbrt(random()))
    f.pos.set([Math.cos(a) * q * r, u * r * 0.72 + 3, Math.sin(a) * q * r * 0.8, 0.15], i * 4)
    const c = random() < 0.7 ? INKS.gold.edge : random() < 0.5 ? INKS.rose.edge : INKS.white.edge
    f.col.set([c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 0.95], i * 4)
  }
  return f
}

/* Loose, slow orbit high over the water. The resting state behind a conversation. */
export function drift(n, random) {
  const f = blank(n)
  for (let i = 0; i < n; i++) {
    const a = random() * Math.PI * 2
    const r = 14 + Math.pow(random(), 0.6) * 46
    const c = random() < 0.62 ? INKS.gold.front : random() < 0.6 ? INKS.ice.front : INKS.rose.front
    f.pos.set([Math.cos(a) * r, Math.sin(a * 3 + r * 0.16) * 3.2 + (random() - 0.5) * 5 + 3, Math.sin(a) * r * 0.8 - 14, 0.10 + random() * 0.05], i * 4)
    f.col.set([c[0] * 0.55, c[1] * 0.55, c[2] * 0.55, 0.7 + random() * 0.5], i * 4)
  }
  return f
}
