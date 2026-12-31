/* ── Engine: draws the world, knows nothing about Hermes ──────────────────── */

import * as S from './shaders.js'
import { makeRandom } from './formations.js'

const CENTER = [0, 17.5, -4]
const FOV = 50
const MAX_STARS = 9000
const STAR_FLOATS = 16
const VERTS = (S.SEGMENTS + 1) * 2

const lerp = (a, b, t) => a + (b - a) * t
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export const QUALITY = {
  high: { drones: 12000, scale: 1, reflect: 0.5, mips: 6 },
  medium: { drones: 8500, scale: 0.8, reflect: 0.4, mips: 5 },
  low: { drones: 5200, scale: 0.6, reflect: 0.33, mips: 5 }
}

export function createEngine(canvas, { quality = 'high', seed = 2027, capture = false } = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: capture
  })
  if (!gl) return null
  const hdr = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
  gl.getExtension('OES_texture_float_linear')

  const q = QUALITY[quality] ?? QUALITY.high
  const N = q.drones
  const random = makeRandom(seed)

  const program = (vs, fs) => {
    const p = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Zero Hour shader: ${gl.getShaderInfoLog(s)}`)
      gl.attachShader(p, s)
      gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Zero Hour program: ${gl.getProgramInfoLog(p)}`)
    const u = {}
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '')
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }
  const world = program(S.VS_FULL, S.FS_WORLD)
  const city = program(S.VS_CITY, S.FS_CITY)
  const drone = program(S.VS_DRONE, S.FS_DRONE)
  const fire = program(S.VS_FIRE, S.FS_FIRE)
  const down = program(S.VS_FULL, S.FS_DOWN)
  const up = program(S.VS_FULL, S.FS_UP)
  const grade = program(S.VS_FULL, S.FS_GRADE)

  const buffer = (data, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, data, usage)
    return b
  }
  const attrib = (loc, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset)
    gl.vertexAttribDivisor(loc, divisor)
  }

  /* City */
  const boxes = []
  for (let i = 0; i < 300; i++) {
    const x = (random() - 0.5) * 620
    const row = random()
    const z = -118 - row * 175
    const hump = Math.exp(-(((x + 62) / 62) ** 2)) * 1.0 + Math.exp(-(((x - 92) / 74) ** 2)) * 0.85
    const h = 3.5 + random() * 8 + hump * (8 + random() ** 1.8 * 40)
    boxes.push(x, z, 4 + random() * 8.5, 4 + random() * 8, h, random())
    if (h > 34) boxes.push(x, z, 1.5, 1.5, h * 1.13, 0.001)
  }
  const cube = []
  for (const [nx, ny, nz] of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0]]) {
    const u = ny ? [1, 0, 0] : [-nz || 0, 0, nx], n = [nx, ny, nz], v = ny ? [0, 0, 1] : [0, 1, 0]
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      cube.push(...[0, 1, 2].map(k => (k === 1 ? 0.5 : 0) + 0.5 * (n[k] + a * u[k] + b * v[k])), ...n)
    }
  }
  const cityVao = gl.createVertexArray()
  gl.bindVertexArray(cityVao)
  buffer(new Float32Array(cube))
  attrib(0, 3, 24, 0)
  attrib(1, 3, 24, 12)
  buffer(new Float32Array(boxes))
  attrib(2, 4, 24, 0, 1)
  attrib(3, 2, 24, 16, 1)

  /* Swarm */
  const swarm = {
    A: new Float32Array(N * 4), B: new Float32Array(N * 4),
    cA: new Float32Array(N * 4), cB: new Float32Array(N * 4),
    R: new Float32Array(N * 4).map(() => random()),
    t: 0, dur: 1, stag: 0, arc: 0, kick: false
  }
  const droneVao = gl.createVertexArray()
  gl.bindVertexArray(droneVao)
  const dyn = gl.DYNAMIC_DRAW
  const bufs = [swarm.A, swarm.B, swarm.cA, swarm.cB, swarm.R].map((d, i) => {
    const b = buffer(d, dyn)
    attrib(i, 4, 0, 0)
    return b
  })
  const upload = (i, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, bufs[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data) }

  /* Fireworks: a ring buffer of stars; each burst owns a contiguous run. */
  const stars = new Float32Array(MAX_STARS * STAR_FLOATS)
  const fireVao = gl.createVertexArray()
  gl.bindVertexArray(fireVao)
  const starBuf = buffer(stars, dyn)
  let head = 0
  let runs = []
  let lights = []
  const listeners = new Set()
  gl.bindVertexArray(null)
  const empty = gl.createVertexArray()

  /* Render targets */
  let W = 0, H = 0, cssW = 1, cssH = 1, scale = q.scale
  let main = null, mirror = null, mips = []
  const target = (w, h, depth) => {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h))
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    let rb = null
    if (depth) {
      rb = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb)
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb)
    }
    return { tex, fb, rb, w, h }
  }
  const drop = t => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.rb) gl.deleteRenderbuffer(t.rb) } }

  function resize(w, h, dpr = 1) {
    cssW = w; cssH = h
    const px = Math.min(dpr * scale, 2)
    const nw = Math.max(2, Math.round(w * px)), nh = Math.max(2, Math.round(h * px))
    if (nw === W && nh === H) return
    W = nw; H = nh
    canvas.width = W; canvas.height = H
    drop(main); drop(mirror); mips.forEach(drop)
    main = target(W, H, true)
    mirror = target(W * q.reflect, H * q.reflect, true)
    mips = Array.from({ length: q.mips }, (_, i) => target(W / 2 ** (i + 1), H / 2 ** (i + 1), false))
  }

  /* View: what the outside world steers. Eased, so callers can just set targets. */
  const view = { x: 0, y: 0, dim: [0, 1, 1, 1], pointer: [0, 0], zoom: 1, push: 0, orbit: 0, gain: 1, heat: 0, spin: 0.75, flash: 0 }
  const eased = { x: 0, y: 0, dim: [0, 1, 1, 1], px: 0, py: 0, zoom: 1, push: 0, orbit: 0, gain: 1, heat: 0 }
  let time = 0, spin = 0

  /* Same path as VS_DRONE, so a formation can be interrupted mid-flight without a jump. */
  function place(src, k) {
    let x = src[k], y = src[k + 1], z = src[k + 2]
    const w = src[k + 3]
    if (w > 0) { const a = spin * w, c = Math.cos(a), s = Math.sin(a); [x, z] = [c * x + s * z, c * z - s * x] }
    else if (w < 0) { const f = Math.sin(time * 2.4) * 0.5 + 0.2, ax = Math.abs(x); y += ax * f * 0.22; z -= ax * f * 0.2 }
    return [x, y, z]
  }
  function freeze() {
    const { A, B, cA, cB, R } = swarm
    for (let i = 0; i < N; i++) {
      const k = i * 4
      const u = clamp((swarm.t - R[k] * swarm.stag) / swarm.dur, 0, 1)
      const e = swarm.kick ? 1 - (1 - u) ** 4 : u * u * u * (u * (u * 6 - 15) + 10)
      const a = place(A, k), b = place(B, k)
      const arc = Math.sin(Math.PI * e) * swarm.arc * Math.min(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 0.3, 9)
      A[k] = lerp(a[0], b[0], e) + arc * Math.sin(R[k + 1] * 6.283 + e * 5)
      A[k + 1] = lerp(a[1], b[1], e) + arc * Math.cos(R[k + 2] * 6.283 + e * 4)
      A[k + 2] = lerp(a[2], b[2], e) + arc * Math.sin(R[k + 3] * 6.283 + e * 6)
      A[k + 3] = 0
      for (let n = 0; n < 4; n++) cA[k + n] = lerp(cA[k + n], cB[k + n], e)
    }
  }
  function fly(f, { dur = 1.8, stag = 0.9, arc = 1, kick = false } = {}) {
    freeze()
    swarm.B.set(f.pos); swarm.cB.set(f.col)
    Object.assign(swarm, { t: 0, dur, stag, arc, kick })
    upload(0, swarm.A); upload(1, swarm.B); upload(2, swarm.cA); upload(3, swarm.cB)
  }
  function snap(f) {
    fly(f, { dur: 0.001, stag: 0, arc: 0 })
    swarm.A.set(f.pos); swarm.cA.set(f.col)
    upload(0, swarm.A); upload(2, swarm.cA)
  }

  /* One shell. `fuse` seconds of rocket, then a burst of `count` stars. */
  function firework({ x = 0, y = 30, z = -30, from = null, type = 'peony', color = [1, 0.7, 0.3], color2 = null, size = 1, fuse = 1.1, delay = 0 } = {}) {
    const t0 = time + delay
    const boom = t0 + fuse
    const kinds = {
      peony: { n: 170, v: 21, drag: 1.15, g: 2.3, life: 2.3, trail: 0.34, kind: 0, w: 0.17 },
      chrysanthemum: { n: 220, v: 25, drag: 1.05, g: 2.0, life: 2.9, trail: 0.75, kind: 0, w: 0.14 },
      glitter: { n: 190, v: 22, drag: 1.0, g: 2.2, life: 3.1, trail: 0.85, kind: 1, w: 0.15 },
      willow: { n: 190, v: 19, drag: 0.72, g: 3.1, life: 4.9, trail: 1.7, kind: 2, w: 0.13 },
      ring: { n: 90, v: 20, drag: 1.0, g: 1.9, life: 2.4, trail: 0.36, kind: 0, w: 0.19 },
      palm: { n: 38, v: 23, drag: 0.85, g: 3.8, life: 3.3, trail: 1.2, kind: 2, w: 0.36 },
      crackle: { n: 180, v: 19, drag: 1.2, g: 1.8, life: 2.8, trail: 0.20, kind: 4, w: 0.17 }
    }
    const k = kinds[type] ?? kinds.peony
    const n = Math.round(k.n * (N > 10000 ? 1 : N > 7000 ? 0.8 : 0.6)) + (fuse > 0 ? 1 : 0)
    if (head + n > MAX_STARS) head = 0
    const start = head
    head += n
    runs = runs.filter(r => r.end > time && (r.start >= start + n || r.start + r.n <= start))
    let i = start
    const star = (ox, oy, oz, t, v, life, c, kind, drag, g, trail, w) => {
      stars.set([ox, oy, oz, t, v[0], v[1], v[2], life, c[0], c[1], c[2], kind, drag, g, trail, w], i++ * STAR_FLOATS)
    }
    if (fuse > 0) {
      const o = from ?? [x * 0.86, 0, z + 4]
      const d = 0.9, g = 5, e = 1 - Math.exp(-d * fuse)
      const v = [x - o[0], y - o[1] + (g / d) * (fuse - e / d), z - o[2]].map(c => (c * d) / e)
      star(...o, t0, v, fuse, color, 3, d, g, 0.42, 0.13)
    }
    const tilt = (random() - 0.5) * 1.5, yaw = (random() - 0.5) * 1.3
    while (i < start + n) {
      const u = random() * 2 - 1, a = random() * Math.PI * 2, r = Math.sqrt(1 - u * u)
      let d = [Math.cos(a) * r, u, Math.sin(a) * r]
      let speed = k.v * size * (0.86 + random() * 0.22)
      if (type === 'ring') {
        const p = [Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt)]
        d = [p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw), p[1], p[2] * Math.cos(yaw) - p[0] * Math.sin(yaw)]
        speed = k.v * size
      } else if (type === 'palm') d[1] = Math.abs(d[1]) * 0.9 + 0.15
      else if (type === 'willow') speed *= 0.55 + random() * 0.5
      const c = color2 && random() < 0.4 ? color2 : color
      star(x, y, z, boom, d.map(q => q * speed), k.life * (0.78 + random() * 0.3), c, k.kind, k.drag, k.g, k.trail, k.w * (0.8 + size * 0.2))
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, start * STAR_FLOATS * 4, stars, start * STAR_FLOATS, n * STAR_FLOATS)
    runs.push({ start, n, end: boom + k.life * 1.1 })
    lights.push({ t: boom, p: [x, y, z], c: color, power: 9 * size * (type === 'palm' ? 0.7 : 1), fall: type === 'willow' ? 0.8 : 1.9 })
    if (lights.length > 40) lights = lights.filter(l => time - l.t < 4)
    for (const fn of listeners) fn({ boom: boom - time, fuse, delay, size, type, x, z })
  }

  const lp = new Float32Array(S.MAX_LIGHTS * 3), lc = new Float32Array(S.MAX_LIGHTS * 3)
  function gatherLights() {
    const live = []
    for (const l of lights) {
      const a = time - l.t
      if (a < 0 || a > 4) continue
      live.push([l, l.power * Math.exp(-a * l.fall) * Math.min(1, a * 24 + 0.1)])
    }
    live.sort((a, b) => b[1] - a[1])
    lc.fill(0)
    for (let i = 0; i < Math.min(live.length, S.MAX_LIGHTS); i++) {
      const [l, e] = live[i]
      lp.set([l.p[0], l.p[1] - (time - l.t) * 1.2, l.p[2]], i * 3)
      lc.set(l.c.map(c => (c * 0.8 + 0.2) * e), i * 3)
    }
  }

  let cam = null
  function camera() {
    const a = 0.075 * Math.sin(time * 0.11) + eased.px * 0.10 + eased.orbit
    const dist = 56 - eased.push * 14
    const eye = [Math.sin(a) * dist, 5.4 + Math.sin(time * 0.17) * 0.5 - eased.py * 2.2, CENTER[2] + Math.cos(a) * dist]
    const look = [0, 14.2, CENTER[2]]
    const f = norm(look.map((c, i) => c - eye[i]))
    const r = norm(cross(f, [0, 1, 0])), u = cross(r, f)
    const aspect = W / H
    // Narrow windows widen the lens, so the formation always fits across.
    const py = Math.min(1 / Math.tan((FOV * Math.PI) / 360), 1.32 * aspect) * eased.zoom
    const px = py / aspect
    const n = 0.5, far = 900
    const P = [px, 0, 0, 0, 0, py, 0, 0, -eased.x, -eased.y, -(far + n) / (far - n), -1, 0, 0, (-2 * far * n) / (far - n), 0]
    const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]
    const M = new Float32Array(16)
    for (let c = 0; c < 4; c++) for (let w = 0; w < 4; w++) M[c * 4 + w] = P[w] * V[c * 4] + P[4 + w] * V[c * 4 + 1] + P[8 + w] * V[c * 4 + 2] + P[12 + w] * V[c * 4 + 3]
    cam = { eye, r, u, f, P: [px, py], M, aspect }
  }

  const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit) }
  const into = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : W, t ? t.h : H) }
  const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3) }

  function things(t, mir) {
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.useProgram(city.p)
    gl.uniformMatrix4fv(city.u.uVP, false, cam.M)
    gl.uniform1f(city.u.uMirror, mir)
    gl.uniform1f(city.u.uTime, time)
    gl.uniform1f(city.u.uHeat, eased.heat)
    gl.uniform3fv(city.u.uLp, lp)
    gl.uniform3fv(city.u.uLc, lc)
    gl.bindVertexArray(cityVao)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, boxes.length / 6)

    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    const pxScale = t.h * cam.P[1]
    if (runs.length) {
      gl.useProgram(fire.p)
      gl.uniformMatrix4fv(fire.u.uVP, false, cam.M)
      gl.uniform1f(fire.u.uTime, time)
      gl.uniform1f(fire.u.uMirror, mir)
      gl.uniform1f(fire.u.uAspect, cam.aspect)
      gl.uniform1f(fire.u.uPx, t.h)
      gl.bindVertexArray(fireVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, starBuf)
      for (const r of runs) {
        const o = r.start * STAR_FLOATS * 4
        for (let a = 0; a < 4; a++) attrib(a, 4, STAR_FLOATS * 4, o + a * 16, 1)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, VERTS, r.n)
      }
    }
    if (eased.gain > 0.01) {
      gl.useProgram(drone.p)
      const u = drone.u
      gl.uniformMatrix4fv(u.uVP, false, cam.M)
      gl.uniform3fv(u.uCenter, CENTER)
      gl.uniform1f(u.uTime, time)
      gl.uniform1f(u.uSpin, spin)
      gl.uniform1f(u.uT, swarm.t)
      gl.uniform1f(u.uDur, swarm.dur)
      gl.uniform1f(u.uStag, swarm.stag)
      gl.uniform1f(u.uArc, swarm.arc)
      gl.uniform1f(u.uKick, swarm.kick ? 1 : 0)
      gl.uniform1f(u.uMirror, mir)
      gl.uniform1f(u.uPx, pxScale)
      gl.uniform1f(u.uGain, eased.gain)
      gl.bindVertexArray(droneVao)
      gl.drawArrays(gl.POINTS, 0, N)
    }
  }

  function draw() {
    camera()
    gatherLights()
    into(mirror)
    gl.depthMask(true)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    things(mirror, -1)

    into(main)
    gl.depthMask(true)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.useProgram(world.p)
    const u = world.u
    tex(0, mirror.tex, u.uReflect)
    gl.uniform3fv(u.uEye, cam.eye)
    gl.uniform3fv(u.uR, cam.r)
    gl.uniform3fv(u.uU, cam.u)
    gl.uniform3fv(u.uF, cam.f)
    gl.uniform2fv(u.uP, cam.P)
    gl.uniform2f(u.uShift, eased.x, eased.y)
    gl.uniform1f(u.uTime, time)
    gl.uniform1f(u.uHeat, eased.heat)
    gl.uniform3fv(u.uLp, lp)
    gl.uniform3fv(u.uLc, lc)
    full()
    things(main, 1)

    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.useProgram(down.p)
    let src = main
    for (const [i, m] of mips.entries()) {
      into(m)
      tex(0, src.tex, down.u.uTex)
      gl.uniform2f(down.u.uTexel, 1 / src.w, 1 / src.h)
      gl.uniform1f(down.u.uFirst, i ? 0 : 1)
      full()
      src = m
    }
    gl.useProgram(up.p)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = mips.length - 1; i > 0; i--) {
      into(mips[i - 1])
      tex(0, mips[i].tex, up.u.uTex)
      gl.uniform2f(up.u.uTexel, 1 / mips[i].w, 1 / mips[i].h)
      gl.uniform1f(up.u.uGain, 0.78)
      full()
    }
    gl.disable(gl.BLEND)
    into(null)
    gl.useProgram(grade.p)
    tex(0, main.tex, grade.u.uTex)
    tex(1, mips[0].tex, grade.u.uBloom)
    gl.uniform4fv(grade.u.uDim, eased.dim)
    gl.uniform1f(grade.u.uTime, time)
    gl.uniform1f(grade.u.uAspect, cam.aspect)
    gl.uniform1f(grade.u.uFlash, view.flash)
    full()
  }

  function step(dt) {
    time += dt
    spin += dt * view.spin
    swarm.t += dt
    const k = r => 1 - Math.exp(-dt * r)
    for (const [key, r] of [['x', 5], ['y', 5], ['zoom', 5], ['push', 0.9], ['orbit', 0.8], ['gain', 3], ['heat', 0.5]]) eased[key] = lerp(eased[key], view[key], k(r))
    eased.px = lerp(eased.px, view.pointer[0], k(2.2))
    eased.py = lerp(eased.py, view.pointer[1], k(2.2))
    for (let i = 0; i < 4; i++) eased.dim[i] = lerp(eased.dim[i], view.dim[i], k(3.2))
    view.flash *= Math.exp(-dt * 6.5)
    runs = runs.filter(r => r.end > time)
    if (W && !gl.isContextLost()) draw()
  }

  return {
    gl, N, random, view, step, resize, fly, snap, firework,
    /* Everything in the air, gone. */
    clear() { runs = []; lights = []; view.flash = 0 },
    settle() { Object.assign(eased, { x: view.x, y: view.y, zoom: view.zoom, dim: [...view.dim], push: view.push, orbit: view.orbit, gain: view.gain, heat: view.heat }) },
    onBurst(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    get time() { return time },
    get busy() { return runs.length > 0 || swarm.t < swarm.dur + swarm.stag },
    get sparks() { return runs.length > 0 },
    get scale() { return scale },
    setScale(s, dpr) { scale = clamp(s, 0.4, 1.5); resize(cssW, cssH, dpr) },
    destroy() { listeners.clear(); gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }
}
