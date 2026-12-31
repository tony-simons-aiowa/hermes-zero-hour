/* ── Theme: black glass and champagne ─────────────────────────────────────── */

export const THEME_NAME = 'zero-hour'
export const isZeroHour = name => name === THEME_NAME || name.startsWith(`${THEME_NAME}-accent-`)

const T = `:root:is([data-hermes-theme="${THEME_NAME}"], [data-hermes-theme^="${THEME_NAME}-accent-"])`

const CSS = `
${T} {
  background-color: #030409 !important;
  --ui-chat-surface-background: transparent;
  --ui-sidebar-surface-background: transparent;
  --ui-editor-surface-background: transparent;
  --zero-glass: color-mix(in srgb, #06070d 66%, transparent);
  --zero-hair: color-mix(in srgb, #ffcf87 15%, transparent);
}
${T} body { background: transparent !important; }
${T} [data-contrib-shell],
${T} [data-slot='sidebar-wrapper'] { background-color: transparent !important; }

/* Anything that covers its own siblings stays solid, or words show through words. */
${T} [data-glass-opaque],
${T} [data-glass-raised] {
  --ui-chat-surface-background: var(--ui-bg-chrome);
  --ui-editor-surface-background: var(--ui-bg-chrome);
  --ui-sidebar-surface-background: var(--ui-bg-sidebar);
}
${T} [data-slot="sidebar"] { background-color: var(--zero-glass) !important; border-right: 1px solid var(--zero-hair) !important; }

/* The redesign paints from its own tokens. Clear the ground, keep covers solid. */
${T}[data-shell='portal'] {
  --portal-surface-canvas: transparent !important;
  --portal-surface-stage: #06070d !important;
  --ui-chat-surface-background: transparent !important;
  --ui-editor-surface-background: transparent !important;
  --artwork-paint: linear-gradient(transparent) !important;
  --artwork-panel-noise: linear-gradient(transparent) !important;
  --artwork-stage-noise: linear-gradient(transparent) !important;
  --portal-surface-stage-veil: transparent !important;
  --portal-surface-stage-veil-conversation: transparent !important;
  --portal-sidebar-panel-background: var(--zero-glass) !important;
}
/* Champagne instead of the house blue, unless you picked an accent yourself. */
${T}[data-shell='portal']:not([data-portal-accent]) {
  --portal-raw-accent: #ffcf87;
  --portal-raw-accent-on: #1c1204;
  --portal-raw-accent-ink-light: #ffcf87;
  --portal-raw-accent-ink-dark: #ffcf87;
}
@media (max-width: 639.98px) {
  ${T}[data-shell='portal'][data-portal-sheet] { --portal-surface-canvas: #06070d !important; }
}

/* The composer is a slab of black glass with a lit edge. */
${T} [data-slot="composer-surface"] {
  border-color: var(--zero-hair) !important;
  box-shadow: 0 0 0 1px color-mix(in srgb, #ffcf87 9%, transparent), 0 18px 60px -20px #000, 0 0 70px -30px #ffb14a !important;
}
${T} [data-slot="composer-surface"]:focus-within { border-color: color-mix(in srgb, #ffcf87 46%, transparent) !important; }

/* A halo of night around loose text, so a burst behind it never costs a word. */
${T} [data-chat-surface] [data-slot="aui_thread-viewport"] { text-shadow: 0 0 3px #030409, 0 0 10px color-mix(in srgb, #030409 80%, transparent); }
${T} [data-chat-surface] [data-slot="aui_thread-viewport"] :is(button, pre, [data-slot="aui_user-message-root"]) { text-shadow: none; }

/* Midnight: the app steps back, then returns. */
${T}[data-zero-hour-show] body > :not([data-zero-hour]) { transition: opacity 900ms ease; }
${T}[data-zero-hour-show='in'] body > :not([data-zero-hour]) { opacity: 0 !important; }
`

const INK = {
  background: '#06070d', foreground: '#f6efe2', card: '#0d0e16', cardForeground: '#f6efe2', muted: '#14151f', mutedForeground: '#a39d92',
  popover: '#10111a', popoverForeground: '#f6efe2', primary: '#ffcf87', primaryForeground: '#1c1204', secondary: '#171822', secondaryForeground: '#f6efe2',
  accent: '#1d1c25', accentForeground: '#f6efe2', border: '#262530', input: '#2c2a35', ring: '#ffcf87', midground: '#ffcf87', midgroundForeground: '#1c1204',
  composerRing: '#ffcf87', destructive: '#ff6b62', destructiveForeground: '#1a0504', sidebarBackground: '#06070d', sidebarBorder: '#201f2a',
  userBubble: '#191720', userBubbleBorder: '#34303a'
}

const ANSI = {
  foreground: '#f6efe2', cursor: '#ffcf87', selectionBackground: '#ffcf8738', black: '#0d0e16', red: '#ff6b62', green: '#5fe0a0', yellow: '#ffcf87', blue: '#6db4ff',
  magenta: '#ff7ba0', cyan: '#7fdcf0', white: '#d8d1c4', brightBlack: '#6c6878', brightRed: '#ff938b', brightGreen: '#8ff0be', brightYellow: '#ffe0ad',
  brightBlue: '#9accff', brightMagenta: '#ffa3bd', brightCyan: '#aeeaf7', brightWhite: '#fffaf0'
}

export const THEME = {
  name: THEME_NAME,
  label: 'Zero Hour',
  description: 'New Year’s Eve over black water: a swarm of lights counts down to your midnight, and your agent sets off the fireworks',
  colors: INK, darkColors: INK, terminal: ANSI, darkTerminal: ANSI,
  customCSS: CSS
}
