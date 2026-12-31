/* ── Sound: synthesised, off until asked for ──────────────────────────────── */

export function createAudio() {
  let ac = null, out = null, hiss = null

  function wake() {
    if (ac) return ac.state === 'suspended' ? ac.resume() : undefined
    ac = new AudioContext()
    const press = ac.createDynamicsCompressor()
    press.threshold.value = -16
    press.ratio.value = 5
    out = ac.createGain()
    out.gain.value = 0.5
    out.connect(press).connect(ac.destination)
    hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate)
    const d = hiss.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }

  function noise(t, dur, type, f0, f1, peak, pan) {
    const src = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain(), side = ac.createStereoPanner()
    src.buffer = hiss
    filter.type = type
    filter.frequency.setValueAtTime(f0, t)
    filter.frequency.exponentialRampToValueAtTime(f1, t + dur)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    side.pan.value = pan
    src.connect(filter).connect(gain).connect(side).connect(out)
    src.start(t, Math.random(), dur + 0.05)
  }

  return {
    wake,
    /* A burst, heard a moment after it is seen. */
    burst({ boom, size = 1, x = 0, z = -30, type }) {
      if (!ac || ac.state !== 'running') return
      const pan = Math.max(-0.8, Math.min(0.8, x / 60))
      const far = Math.min(1, 40 / (40 - z))
      const t = ac.currentTime + Math.max(0, boom) + 0.05 - z * 0.0022
      const thump = ac.createOscillator(), g = ac.createGain()
      thump.frequency.setValueAtTime(92, t)
      thump.frequency.exponentialRampToValueAtTime(30, t + 0.42)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.75 * size * far, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      thump.connect(g).connect(out)
      thump.start(t)
      thump.stop(t + 0.65)
      noise(t, 1.1, 'lowpass', 1500, 90, 0.42 * size * far, pan)
      if (type === 'crackle' || type === 'glitter' || type === 'willow') {
        for (let i = 0; i < 22; i++) noise(t + 0.5 + Math.random() * 1.6, 0.03, 'highpass', 3200, 5200, 0.05 * far * Math.random(), pan + (Math.random() - 0.5) * 0.4)
      }
    },
    stop() { ac?.close(); ac = null }
  }
}
