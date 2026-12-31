# Zero Hour

A New Year's Eve sky for [Hermes Desktop](https://github.com/NousResearch/hermes-agent). It runs behind the app, in 3D, and your agent sets off the fireworks.

![Zero Hour behind Hermes Desktop](docs/landing.png)

Twelve thousand lights hover over black water and spell a live countdown to **your** midnight. Every second, the digits that change take off and fly into the next number.

| When this happens | The sky does this |
|---|---|
| You send a message | A rocket goes up from the composer |
| Your agent is working | The swarm becomes the staff of Hermes, serpents turning, wings beating |
| It calls a tool | A firework. Gold for the terminal, blue for the web, green for files, violet for subagents |
| It needs an answer from you | A giant question mark |
| It finishes a real piece of work | Gold willows fall and the countdown reassembles |
| Midnight | The app steps aside for the last ten seconds, then the year changes |

![The staff of Hermes while the agent runs tools](docs/working.png)

![Midnight](docs/midnight.png)

It isn't only for one night. After January it counts the days to the next one.

[Watch the 31-second video](https://github.com/tony-simons-aiowa/hermes-zero-hour/releases/tag/v1.0.0)

## Install

```bash
hermes plugins install tony-simons-aiowa/hermes-zero-hour
```

Then, in Hermes Desktop:

1. Find Zero Hour under **Hermes Market → Plugins** and turn it on. If it isn't listed, press ⌘K (Ctrl+K) and run **Reload desktop plugins**.
2. Press ⌘K and run **Zero Hour: Use this theme**.

By hand: put `desktop/plugin.js` at `~/.hermes/desktop-plugins/zero-hour/plugin.js` and run **Reload desktop plugins** from ⌘K.

## Play with it

- **Can't wait?** Click the sparkle in the top right of a chat and choose **Play midnight**. After the first second, any key or click brings the app back.
- **Write in the sky.** Same menu. Up to 36 characters.
- **Let your agent write in the sky.** Tell it: *put `::sky{text="SHIP IT"}` on its own line when you're done.*
- **Every midnight on Earth.** On New Year's Eve the sky salutes 32 cities, one for each midnight as it crosses the planet. Yours gets the whole show.

Settings live in **Settings → Plugins → Zero Hour**: detail level, midnight takeover, time zones, fewer flashes, and sound (off until you ask for it).

## Flashing lights

Fireworks flash. **Fewer flashes** makes bursts smaller and removes most of the flash at midnight. If your system asks for reduced motion, nothing flies, flashes or takes over: the formations simply change.

## What it does to your machine

- Draws one WebGL 2 canvas behind the window, only while the theme is selected. It pauses when the window is hidden, runs at a lower rate when idle or in the background, and drops its own resolution if frames run late. On an M5 Pro a frame takes about 2.7 ms at 2560 × 1440.
- Restyles parts of Desktop's own interface while active: clears its backgrounds, tints the sidebar and composer, and hides the app during the midnight show.
- Listens for the *kind* of agent events (a tool started, a question is waiting) and the tool's name, to choose a colour. It doesn't read your messages, except the text inside a `::sky` line.
- No network, no telemetry, no agent tools, no dependencies.

## Limits

- Tested in Hermes Desktop 1.1.2 on macOS, in the redesigned and classic interfaces. Windows and Linux haven't been tested.
- Dark only. In light mode the theme stays dark.
- Without WebGL 2 you get the colours but not the sky.

## Build

```bash
node build.mjs                       # joins src/ into desktop/plugin.js
node --test tests/director.test.mjs  # Node 22.7 or newer
```

`desktop/plugin.js` is plain concatenated source, not minified. `tests/bench.html` runs the sky in a browser.

Two ideas here were Adolanium's first: a live canvas behind the window ([Borealis](https://github.com/Adolanium/hermes-borealis)) and things that settle on the message box ([Snowdrift](https://github.com/Adolanium/hermes-snowdrift)). The code is new.

MIT. Unofficial; not affiliated with Nous Research.
