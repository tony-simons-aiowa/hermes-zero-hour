// Joins src/ into the single file Hermes Desktop loads. Plain concatenation: what you review is what runs.
import fs from 'node:fs'
import path from 'node:path'

const here = import.meta.dirname
const read = f => fs.readFileSync(path.join(here, 'src', f), 'utf8')
const order = ['shaders.js', 'formations.js', 'engine.js', 'director.js', 'audio.js', 'confetti.js', 'theme.js']

const inline = src => src
  .replace(/^import [^;]*? from '\.\/[^']+'\n/gm, '')
  .replace(/^export \{[^}]*\}\n/gm, '')
  .replace(/^export (const|function)/gm, '$1')

const plugin = read('plugin.js')
const headEnd = plugin.indexOf("import { Fragment, jsx, jsxs } from 'react/jsx-runtime'\n") + "import { Fragment, jsx, jsxs } from 'react/jsx-runtime'\n".length
const out = [
  plugin.slice(0, headEnd),
  ...order.map(f => inline(read(f)).replace(/\bS\.(MAX_LIGHTS|SEGMENTS|VS_\w+|FS_\w+)/g, '$1')),
  inline(plugin.slice(headEnd))
].join('\n')

fs.mkdirSync(path.join(here, 'desktop'), { recursive: true })
fs.writeFileSync(path.join(here, 'desktop', 'plugin.js'), out)
console.log(`desktop/plugin.js ${(out.length / 1024).toFixed(1)} KB`)
