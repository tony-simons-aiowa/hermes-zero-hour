/* ── Confetti: foil that tumbles in 3D and settles on the composer ────────── */

const FOIL = ['#ffd27a', '#ffb547', '#fff1cf', '#ff6b57', '#ff4f7b', '#7cc4ff', '#9a7bff']

export function createConfetti(canvas) {
  const g = canvas.getContext('2d')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let W = 0, H = 0, ledge = null, bits = [], raf = 0, idle = 0, last = 0, seen = 0

  function step(now) {
    raf = 0
    const dt = Math.min((now - last) / 1000, 0.04)
    const aged = (now - seen) / 1000     // real time, so paper that lies still still grows old
    last = seen = now
    g.clearRect(0, 0, W, H)
    bits = bits.filter(b => b.y < H + 20 && b.age < b.life)
    let moving = false
    for (const b of bits) {
      b.age += aged
      if (!b.rest) {
        moving = true
        b.vy += (150 - b.vy) * dt * 1.6
        b.vx += (Math.sin(b.age * b.sway + b.phase) * 46 - b.vx) * dt * 1.8
        const before = b.y
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.a += b.va * dt
        b.t += b.vt * dt
        // Land on the composer's top edge, unless this one is meant to flutter past.
        if (ledge && b.catches && before <= ledge.top && b.y >= ledge.top - b.pile && b.x > ledge.left + 14 && b.x < ledge.left + ledge.width - 14) {
          b.y = ledge.top - b.pile
          b.rest = true
          b.flat = 0.22 + Math.random() * 0.3
          b.a = (Math.random() - 0.5) * 0.7
        }
      } else if (b.age > b.life - 1) moving = true
      const spin = b.rest ? b.flat : Math.cos(b.t)
      g.save()
      g.globalAlpha = Math.min(1, (b.life - b.age) * 1.2)
      g.translate(b.x, b.y)
      g.rotate(b.a)
      g.scale(1, spin)
      g.fillStyle = b.c
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h)
      // The glint as a face turns to the light.
      g.globalAlpha *= Math.max(0, spin - 0.72) * 2.4
      g.fillStyle = '#fff'
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h)
      g.restore()
    }
    if (!bits.length) return
    // Settled paper costs nothing: check back slowly until it is time to fade.
    if (moving) raf = requestAnimationFrame(step)
    else idle = setTimeout(() => { idle = 0; next() }, 250)
  }
  const next = () => { last = performance.now(); raf = requestAnimationFrame(step) }
  const wake = () => {
    if (raf || !bits.length) return
    if (idle) { clearTimeout(idle); idle = 0 } else seen = performance.now()
    next()
  }

  return {
    place(w, h, composer) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = w; H = h
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (ledge && Math.abs(ledge.top - composer.top) > 1) for (const b of bits) b.rest = false
      ledge = { ...composer }
      wake()
    },
    throw(amount) {
      if (reduced.matches || !W) return
      const n = Math.round(Math.min(260, W * 0.2) * amount)
      for (let i = 0; i < n; i++) {
        bits.push({
          x: Math.random() * W, y: -20 - Math.random() * H * 0.9, vx: 0, vy: 90 + Math.random() * 70,
          w: 5 + Math.random() * 6, h: 8 + Math.random() * 7, a: Math.random() * 6.3, va: (Math.random() - 0.5) * 5,
          t: Math.random() * 6.3, vt: 4 + Math.random() * 7, sway: 1.5 + Math.random() * 2, phase: Math.random() * 6.3,
          c: FOIL[(Math.random() * FOIL.length) | 0], catches: Math.random() < 0.75, pile: 1 + Math.random() * 5, age: 0, life: 24 + Math.random() * 10
        })
      }
      wake()
    },
    sweep() {
      for (const b of bits) if (b.rest) Object.assign(b, { rest: false, catches: false, vy: -120 - Math.random() * 120, vx: (Math.random() - 0.5) * 460 })
      wake()
    },
    clear() { bits = []; g.clearRect(0, 0, W, H) },
    destroy() { cancelAnimationFrame(raf); clearTimeout(idle); raf = idle = 0; bits = [] }
  }
}
