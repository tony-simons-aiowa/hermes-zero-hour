/**
 * Zero Hour: a New Year's Eve sky for Hermes Desktop.
 * https://github.com/tony-simons-aiowa/hermes-zero-hour
 *
 * Thousands of lights fly over black water behind the app. They count down to
 * your midnight, become the staff of Hermes while your agent works, and every
 * tool call it makes goes up as a firework. At zero, the year changes.
 *
 * Built from src/ by build.mjs. Edit there. One theme, one canvas behind the
 * window, no network, no agent tools, no reading of your messages.
 */

import {
  Button, CHAT_OVERLAY_AREA, Codicon, host, Input, KEYBINDS_AREA, ListRow, PALETTE_AREA, Popover, PopoverContent, PopoverTrigger,
  requestTheme, SegmentedControl, THEMES_AREA, ToggleRow, TRANSCRIPT_DIRECTIVE_AREA, atom, useChatOverlay, useValue
} from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'
import { createEngine } from './engine.js'
import { createDirector, occasion, skyText } from './director.js'
import { createAudio } from './audio.js'
import { createConfetti } from './confetti.js'
import { THEME, THEME_NAME, isZeroHour } from './theme.js'

const DEFAULTS = { quality: 'high', sound: false, calm: false, takeover: true, cities: true }

const $settings = atom(DEFAULTS)
const $stage = atom(null)       // the running sky, while the theme is on

/* ── The stage: one canvas behind the window ─────────────────────────────── */

function createSky(audio) {
  const root = document.documentElement
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.zeroHour = ''
  layer.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;background:#030409;'
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%;'
  layer.append(canvas)

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const chats = new Map()       // overlay layer element -> { composer, landing, focused }
  const confetti = new Set()
  let engine = null, director = null, raf = 0, last = 0, slow = 0, fast = 0, nap = 0, dead = false, raise = 0
  let offsets = [], busy = false, writing = false, settle = 0

  const dpr = () => Math.min(window.devicePixelRatio || 1, 2)

  function boot() {
    engine = createEngine(canvas, { quality: $settings.get().quality })
    if (!engine) return false
    director = createDirector(engine, { clock: () => Date.now(), onShow: show, onConfetti: () => {} })
    engine.resize(window.innerWidth, window.innerHeight, dpr())
    engine.onBurst(b => { if ($settings.get().sound) audio.burst(b) })
    configure()
    frameView()
    director.set({ working: host.state.busy.get() })
    director.begin()
    engine.settle()
    return true
  }

  function configure() {
    const s = $settings.get()
    director?.set({ calm: s.calm || reduced.matches, still: reduced.matches, cities: s.cities, takeover: s.takeover })
  }

  /* Aim the camera at the open part of the chat, and dim the sky behind whatever has to be read. */
  function frameView() {
    if (!engine) return
    const W = window.innerWidth, H = window.innerHeight
    const v = engine.view
    if (director.showing) { Object.assign(v, { x: 0, y: -0.02, zoom: 1, dim: [0, 1, 1, 1] }); return }
    const open = [...chats.entries()].filter(([el]) => el.isConnected && el.offsetWidth)
    const main = open.find(([, c]) => c.focused) ?? open[0]
    if (!main) { Object.assign(v, { x: 0, y: 0, zoom: 1, dim: [0, 1, 0.16, 0.16] }); director.set({ vivid: false }); return }
    const box = main[0].getBoundingClientRect()
    const c = main[1]
    const landing = open.length === 1 && c.landing
    // The formation is about 46 by 15 units, seen from 56 away. Fit it to the room above the
    // composer (less the greeting on a new chat), then aim so its middle lands in that room.
    const lens = Math.min(2.1445, 1.32 * (W / H))
    const unit = (lens / 56) * H * 0.5
    const top = box.top + 52
    // The greeting and composer are one block centred in the pane, so the block's top mirrors its bottom.
    // Classic centres its own emblem on a new chat, so there the sky keeps to the upper part.
    const floor = landing && !c.greeting ? c.composer.top * 0.36 : landing ? Math.min(c.composer.top - 112, box.height - c.composer.top - 76) : c.composer.top - 40
    const bottom = Math.max(top + 120, box.top + floor)
    // In a conversation it stays inside the reading column, where it is dimmed as one piece.
    const room = landing ? box.width * 0.84 : Math.min(box.width, c.composer.width) * 0.86
    v.zoom = Math.max(0.4, Math.min(1.15, room / (46 * unit), (bottom - top) / (15 * unit)))
    v.x = ((box.left + box.width / 2) / W) * 2 - 1
    v.y = 1 - (top + bottom) / H - (0.9 / 56) * lens * v.zoom
    if (landing) v.dim = [0, 1, 1, 1]
    else if (open.length > 1) v.dim = [0, 1, 0.24, 0.24]
    else {
      const x0 = (box.left + c.composer.left) / W, x1 = x0 + c.composer.width / W
      // While the agent works there is little to read and plenty to watch, and words you asked for should be seen.
      v.dim = [x0, x1, busy || writing ? 0.60 : 0.24, 0.85]
    }
    director.set({ vivid: landing })
  }

  function show(on, quiet) {
    clearTimeout(raise)
    frameView()
    if (on) {
      root.dataset.zeroHourShow = 'in'
      raise = setTimeout(() => { layer.style.zIndex = '2147483000'; layer.style.pointerEvents = 'auto'; layer.style.cursor = 'none' }, 950)
    } else {
      layer.style.zIndex = '-1'
      layer.style.pointerEvents = 'none'
      layer.style.cursor = ''
      root.dataset.zeroHourShow = 'out'
      raise = setTimeout(() => delete root.dataset.zeroHourShow, 1500)
      if (!quiet) for (const c of confetti) c.throw(1)
    }
  }

  // The app must always come back, whatever happened to the sky.
  function standDown() {
    clearTimeout(raise)
    layer.style.zIndex = '-1'
    layer.style.pointerEvents = 'none'
    layer.style.cursor = ''
    delete root.dataset.zeroHourShow
  }

  const tick = now => {
    raf = requestAnimationFrame(tick)
    if (!engine) return
    const running = director.showing || engine.sparks
    // Full rate while something is in the air, half when the sky is only hovering, a quarter in the background.
    const fps = director.showing ? 120 : !document.hasFocus() ? 24 : running ? 60 : 30
    const gap = now - last
    if (gap < 1000 / fps - 2) return
    last = now
    const dt = Math.min(gap / 1000, 0.1)
    if (reduced.matches) { nap += dt; if (nap < 1) return; nap = 0; engine.settle() }
    director.tick(dt)
    if (director.writing !== writing) { writing = director.writing; frameView() }
    engine.step(dt)
    // Too slow for this machine: draw fewer pixels rather than fewer frames.
    if (running && document.hasFocus()) {
      if (gap > 27) slow++
      else fast++
      if (slow + fast > 90) {
        if (slow > 60 && engine.scale > 0.5) engine.setScale(engine.scale * 0.82, dpr())
        slow = fast = 0
      }
    }
  }
  const play = () => {
    cancelAnimationFrame(raf)
    raf = 0
    last = performance.now()
    if (!document.hidden && !dead) raf = requestAnimationFrame(tick)
  }

  const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); offsets.push(() => target.removeEventListener(type, fn, options)) }
  const quit = () => { if (director?.showing && director.showTime > -9.2) director.stopShow() }

  if (!boot()) { layer.remove(); return null }
  document.body.prepend(layer)
  on(window, 'resize', () => { engine?.resize(window.innerWidth, window.innerHeight, dpr()); frameView() })
  on(window, 'pointermove', e => { if (engine && !reduced.matches) engine.view.pointer = [(e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1] }, { passive: true })
  on(window, 'keydown', quit, true)
  on(layer, 'pointerdown', quit)
  on(document, 'visibilitychange', play)
  on(reduced, 'change', () => { if (reduced.matches) { director?.halt(); standDown(); for (const c of confetti) c.clear() } configure() })
  on(canvas, 'webglcontextlost', e => { e.preventDefault(); standDown(); engine = null; director = null })
  on(canvas, 'webglcontextrestored', () => { boot(); play() })
  offsets.push($settings.listen((next, prev) => {
    if (next.quality !== prev?.quality) { api.restart?.(); return }
    configure()
  }))
  play()

  const api = {
    get director() { return director },
    chat(el, info) { if (info) chats.set(el, info); else chats.delete(el); frameView() },
    confetti(c) { confetti.add(c); return () => confetti.delete(c) },
    /* Work starts: the sky comes up. Work ends: it holds for the finale, then makes room for the answer. */
    working(on) {
      director?.set({ working: on })
      clearTimeout(settle)
      if (on) { busy = true; frameView() } else settle = setTimeout(() => { busy = false; frameView() }, 2600)
    },
    restart: null,   // a new detail level needs new buffers, so the plugin starts the canvas over
    destroy() {
      dead = true
      cancelAnimationFrame(raf)
      clearTimeout(settle)
      standDown()
      offsets.forEach(fn => fn())
      offsets = []
      engine?.destroy()
      layer.remove()
    }
  }
  return api
}

/* ── Pieces of UI ────────────────────────────────────────────────────────── */

/* Lives in each chat's overlay layer: tells the sky where that chat is, and catches confetti on its composer. */
function ChatLayer({ act }) {
  const chat = useChatOverlay()
  const ref = useRef(null)
  const paper = useRef(null)
  const stage = useValue($stage)
  const { composer, focused, sessionId, width, height } = chat
  // Classic never reports a landing page; a chat that stays without a session is a new one there.
  const [fresh, setFresh] = useState(false)
  useEffect(() => {
    if (sessionId !== null) { setFresh(false); return undefined }
    const wait = setTimeout(() => setFresh(true), 500)
    return () => clearTimeout(wait)
  }, [sessionId])
  const landing = chat.landing || fresh

  useEffect(() => {
    const el = ref.current
    if (!stage || !el) return undefined
    paper.current = createConfetti(el)
    const off = stage.confetti(paper.current)
    return () => { off(); paper.current?.destroy(); paper.current = null }
  }, [stage])

  useEffect(() => {
    if (!stage || !ref.current) return
    stage.chat(ref.current.parentElement ?? ref.current, { composer, focused, landing, greeting: chat.landing })
    paper.current?.place(width, height, composer)
  }, [stage, composer.left, composer.top, composer.width, focused, landing, chat.landing, width, height])

  useEffect(() => {
    const el = ref.current?.parentElement ?? ref.current
    return () => stage?.chat(el, null)
  }, [stage])

  // Typing sweeps the composer clean.
  useEffect(() => chat.onActivity(a => { if (a.type === 'input') paper.current?.sweep() }), [chat.onActivity])

  return jsxs(Fragment, {
    children: [
      jsx('canvas', { ref, 'aria-hidden': true, style: { position: 'absolute', inset: 0, width: '100%', height: '100%' } }),
      focused && width > 420 ? jsx('div', { style: { position: 'absolute', top: 8, right: 8, pointerEvents: 'auto' }, children: jsx(Remote, { act }) }) : null
    ]
  })
}

function Remote({ act }) {
  const stage = useValue($stage)
  const settings = useValue($settings)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  if (!stage) return null
  const write = () => { if (stage.director?.skywrite(text)) { setText(''); setOpen(false) } }
  return jsxs(Popover, {
    open, onOpenChange: setOpen,
    children: [
      jsx(PopoverTrigger, { asChild: true, children: jsx(Button, { variant: 'ghost', size: 'icon-sm', 'aria-label': 'Zero Hour', title: 'Zero Hour', children: jsx(Codicon, { name: 'sparkle' }) }) }),
      jsxs(PopoverContent, {
        align: 'end', style: { width: 280, padding: 12, display: 'grid', gap: 10 },
        children: [
          jsxs('form', {
            onSubmit: e => { e.preventDefault(); write() }, style: { display: 'flex', gap: 6 },
            children: [
              jsx(Input, { value: text, maxLength: 36, placeholder: 'Write in the sky', 'aria-label': 'Write in the sky', onChange: e => setText(e.target.value) }),
              jsx(Button, { type: 'submit', size: 'sm', disabled: !skyText(text), children: 'Write' })
            ]
          }),
          jsxs('div', {
            style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 },
            children: [
              jsx(Button, { variant: 'secondary', size: 'sm', onClick: () => { setOpen(false); act.midnight() }, children: 'Play midnight' }),
              jsx(Button, { variant: 'secondary', size: 'sm', onClick: act.fireworks, children: 'Fireworks' })
            ]
          }),
          jsx(ToggleRow, { label: 'Sound', checked: settings.sound, onChange: act.sound })
        ]
      })
    ]
  })
}

function Settings({ act }) {
  const s = useValue($settings)
  const live = !!useValue($stage)
  return jsxs('div', {
    children: [
      live ? null : jsx(ListRow, { title: 'The sky is off', description: 'Zero Hour runs while its theme is selected.', action: jsx(Button, { size: 'sm', onClick: act.wear, children: 'Turn it on' }) }),
      jsx(ListRow, {
        title: 'Detail', description: 'Lower this if fans spin up. The sky also lowers its own resolution when frames run late.',
        action: jsx(SegmentedControl, { value: s.quality, onChange: quality => act.save({ quality }), options: [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }] })
      }),
      jsx(ToggleRow, { label: 'Take over at midnight', description: 'For the last ten seconds of the year the app steps aside for the countdown. Any key or click brings it back.', checked: s.takeover, onChange: takeover => act.save({ takeover }) }),
      jsx(ToggleRow, { label: 'Celebrate every time zone', description: 'On New Year’s Eve, salute each city as its midnight arrives.', checked: s.cities, onChange: cities => act.save({ cities }) }),
      jsx(ToggleRow, { label: 'Fewer flashes', description: 'Smaller, softer bursts and almost no flash at midnight.', checked: s.calm, onChange: calm => act.save({ calm }) }),
      jsx(ToggleRow, { label: 'Sound', description: 'Distant booms and crackle, made on the spot.', checked: s.sound, onChange: act.sound })
    ]
  })
}

/* ::sky{text="SHIP IT"} in a reply. Flies once, as it arrives; a click flies it again. */
function SkyLine({ attrs, streaming }) {
  const text = skyText(attrs?.text)
  const stage = useValue($stage)
  const live = !!stage
  const flown = useRef(false)
  const fly = () => stage?.director?.skywrite(text)
  useEffect(() => { if (streaming && text && live && !flown.current) flown.current = !!fly() }, [streaming, text, live])
  if (!text) return null
  return jsxs(Button, { variant: 'outline', size: 'sm', disabled: !live, onClick: fly, title: live ? 'Write it again' : 'Select the Zero Hour theme to see this', children: [jsx(Codicon, { name: 'sparkle' }), text.replace('\n', ' ')] })
}

/* ── Plugin ──────────────────────────────────────────────────────────────── */

export default {
  id: 'zero-hour',
  name: 'Zero Hour',
  register(ctx) {
    const audio = createAudio()
    let stage = null
    const root = document.documentElement

    $settings.set({ ...DEFAULTS, ...ctx.storage.get('settings', {}) })
    const save = patch => {
      $settings.set({ ...$settings.get(), ...patch })
      ctx.storage.set('settings', $settings.get())
    }
    const wear = () => { if (!requestTheme(THEME_NAME)) host.notifyError(new Error('theme unavailable'), 'The Zero Hour theme isn’t available yet. Reload desktop plugins and try again.') }
    const needSky = fn => () => {
      if (stage?.director) return fn(stage.director)
      wear()
      ctx.setTimeout(() => { if (stage?.director) fn(stage.director) }, 900)
    }
    const act = {
      save, wear,
      midnight: needSky(d => { if (!d.startShow()) host.notify({ kind: 'info', message: 'Midnight needs motion. Your system is set to reduce it.' }) }),
      fireworks: needSky(d => d.volley(9, { every: 0.22 })),
      sound: on => { if (on) audio.wake(); else audio.stop(); save({ sound: on }) }
    }

    /* The sky exists only while the theme is on. The theme's name lands on <html>. */
    const mount = () => {
      stage = createSky(audio)
      if (stage) stage.restart = () => { unmount(); mount() }
      $stage.set(stage)
      if (!stage) host.notify({ kind: 'warning', message: 'Zero Hour needs WebGL 2 to draw its sky. The colours still work.' })
    }
    const unmount = () => { $stage.set(null); stage?.destroy(); stage = null }
    const sync = () => {
      const wanted = isZeroHour(root.dataset.hermesTheme ?? '')
      if (wanted && !stage) mount()
      else if (!wanted && stage) { unmount(); audio.stop() }
    }
    const watch = new MutationObserver(sync)
    watch.observe(root, { attributes: true, attributeFilter: ['data-hermes-theme'] })
    ctx.onDispose(() => { watch.disconnect(); unmount(); audio.stop() })
    // Audio needs a gesture first, so a saved "on" comes back with the first click or key.
    for (const type of ['pointerdown', 'keydown']) ctx.addEventListener(window, type, () => { if (stage && $settings.get().sound) audio.wake() })

    /* The agent drives the show. Event names and timing only; never message text. */
    const mine = e => !e.session_id || e.session_id === host.state.focusedSessionId.get()
    const director = () => stage?.director
    let queue = 0
    ctx.onEvent('tool.start', e => {
      if (e.replayed || !director()) return
      director().set({ asking: false })
      if (queue > 6) return
      const near = mine(e), name = String(e.payload?.name ?? '')
      ctx.setTimeout(() => { queue--; director()?.tool(name, near) }, queue++ * 140)
    })
    for (const type of ['approval.request', 'clarify.request']) ctx.onEvent(type, e => { if (!e.replayed && mine(e)) director()?.set({ asking: true }) })
    for (const type of ['message.delta', 'message.complete', 'tool.complete']) ctx.onEvent(type, e => { if (mine(e)) director()?.set({ asking: false }) })

    let began = 0
    ctx.onDispose(host.state.busy.listen(busy => {
      const d = director()
      if (busy) { began = Date.now(); d?.send() }
      else {
        if (began && Date.now() - began > 2500) d?.done()
        began = 0
        d?.set({ asking: false })
      }
      stage?.working(busy)
    }))

    ctx.register({ id: 'theme', area: THEMES_AREA, data: THEME })
    ctx.register({ id: 'chat', area: CHAT_OVERLAY_AREA, render: () => jsx(ChatLayer, { act }) })
    ctx.register({ id: 'sky', area: TRANSCRIPT_DIRECTIVE_AREA, data: { name: 'sky', render: p => jsx(SkyLine, p) } })
    ctx.registerSettingsPage?.({ id: 'settings', title: 'Zero Hour', icon: 'sparkle', render: () => jsx(Settings, { act }) })
    const commands = [
      ['midnight', 'Zero Hour: Play midnight', ['new year', 'countdown', 'show'], act.midnight],
      ['fireworks', 'Zero Hour: Launch fireworks', ['new year', 'volley'], act.fireworks],
      ['wear', 'Zero Hour: Use this theme', ['theme', 'sky', '2027'], wear]
    ]
    for (const [id, label, keywords, run] of commands) ctx.register({ id, area: PALETTE_AREA, data: { id: `zero-hour.${id}`, label, keywords, run } })
    ctx.register({ id: 'midnight-key', area: KEYBINDS_AREA, data: { id: 'zero-hour.midnight', label: 'Play midnight', category: 'Zero Hour', defaults: [], run: act.midnight } })

    sync()
    if (!stage && !ctx.storage.get('greeted', false)) {
      ctx.storage.set('greeted', true)
      host.notify({ kind: 'info', title: `Zero Hour is ready for ${occasion(Date.now()).year}`, message: 'It’s a theme, so your look stays put until you choose it.', action: { label: 'Turn it on', onClick: wear }, durationMs: 20000 })
    }
  }
}
