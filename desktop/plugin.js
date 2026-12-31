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

/* ── Shaders ────────────────────────────────────────────────────────────────
 * WebGL2, no libraries. World units are roughly "one drone light = 0.15".
 * Water is the plane y = 0, the camera looks down -z, the city stands at z < -110.
 */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`

const MAX_LIGHTS = 6

const VS_FULL = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
`

/* Sky above the horizon, black water below it. Bursts light the smoke and the swell. */
const FS_WORLD = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uReflect;
uniform vec3 uEye, uR, uU, uF;
uniform vec2 uP, uShift, uRes;
uniform float uTime, uHeat;
uniform vec3 uLp[${MAX_LIGHTS}];
uniform vec3 uLc[${MAX_LIGHTS}];
${NOISE}
vec3 gradient(float h) {
  vec3 zenith = vec3(0.0009, 0.0013, 0.0040);
  vec3 mid = mix(vec3(0.0022, 0.0032, 0.0105), vec3(0.0085, 0.0032, 0.0090), uHeat);
  vec3 low = mix(vec3(0.030, 0.0125, 0.0135), vec3(0.085, 0.024, 0.014), uHeat);
  vec3 c = mix(mid, zenith, smoothstep(0.08, 0.6, h));
  return mix(low, c, 1.0 - exp(-max(h, 0.0) * 13.0));
}
vec3 burstGlow(vec3 rd, float smoke) {
  vec3 g = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    vec3 L = uLp[i] - uEye;
    float along = max(dot(L, rd), 0.0);
    float d2 = dot(L, L) - along * along;
    g += uLc[i] * (0.008 / (1.0 + d2 * 0.014) + smoke * 0.034 / (1.0 + d2 * 0.0060));
  }
  return g;
}
vec3 sky(vec3 rd) {
  vec3 c = gradient(rd.y);
  vec2 q = rd.xz / (rd.y + 0.22);
  float smoke = smoothstep(0.42, 0.95, fbm(q * 1.5 + vec2(uTime * 0.012, 0.0)));
  c += vec3(0.0042, 0.0034, 0.0058) * smoke * exp(-rd.y * 2.0);
  c += burstGlow(rd, smoke + 0.06);
  vec2 sg = vec2(atan(rd.x, -rd.z), rd.y) * 190.0;
  vec2 id = floor(sg);
  float r = hash(id);
  if (r > 0.9865) {
    vec2 f = fract(sg) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.6;
    float tw = 0.65 + 0.35 * sin(uTime * (0.6 + r * 2.0) + r * 900.0);
    c += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.86, 0.7), hash(id + 1.7)) * smoothstep(0.17, 0.0, length(f)) * tw
       * (r - 0.9865) * 48.0 * smoothstep(0.04, 0.35, rd.y) * (1.0 - smoke * 0.8);
  }
  return c;
}
float swell(vec2 p) {
  float t = uTime;
  return noise(p * 0.22 + vec2(t * 0.16, t * 0.10)) * 1.2
       + noise(p * 0.62 + vec2(-t * 0.28, t * 0.22)) * 0.5
       + noise(p * 1.75 + vec2(t * 0.45, -t * 0.32)) * 0.20;
}
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(uR * ((ndc.x - uShift.x) / uP.x) + uU * ((ndc.y - uShift.y) / uP.y) + uF);
  if (rd.y >= 0.0) { o = vec4(sky(rd), 1.0); return; }

  float t = uEye.y / max(-rd.y, 1e-4);
  vec3 p = uEye + rd * min(t, 900.0);
  float e = 0.12 + t * 0.0045;
  float h0 = swell(p.xz);
  vec2 g = vec2(swell(p.xz + vec2(e, 0.0)) - h0, swell(p.xz + vec2(0.0, e)) - h0) / e;
  float calm = 1.0 / (1.0 + t * 0.014);
  vec3 n = normalize(vec3(-g.x * 0.26 * calm, 1.0, -g.y * 0.26 * calm));

  float fres = 0.05 + 0.95 * pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 4.0);
  vec2 off = vec2(n.x * 0.16, n.z * 0.42);
  vec3 refl = vec3(0.0);
  float wsum = 0.0;
  // Vertical taps stretch every light into the long streak calm water gives it.
  for (int i = -4; i <= 4; i++) {
    float fi = float(i);
    float w = exp(-fi * fi * 0.11);
    vec2 uv = vUv + off + vec2(0.0, fi * 0.0085);
    refl += texture(uReflect, clamp(uv, 0.001, 0.999)).rgb * w;
    wsum += w;
  }
  refl /= wsum;
  vec3 rr = reflect(rd, n);
  rr.y = abs(rr.y);
  vec3 skyR = gradient(rr.y) + burstGlow(rr, 0.35) * 0.8;
  vec3 c = vec3(0.0005, 0.0009, 0.0022) + skyR * fres * 0.75 + refl * mix(0.42, 1.0, fres);
  c = mix(c, gradient(0.0) * 0.55, smoothstep(120.0, 600.0, t) * 0.7);
  o = vec4(c, 1.0);
}`

/* The skyline: one instanced box per building, lit windows, lit by the bursts. */
const VS_CITY = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNor;
layout(location = 2) in vec4 iBox;   // x, z, width, depth
layout(location = 3) in vec2 iInfo;  // height, seed
uniform mat4 uVP;
uniform float uMirror;
out vec3 vW, vN, vL;
flat out vec4 vI;
void main() {
  vec3 s = vec3(iBox.z, iInfo.x, iBox.w);
  vec3 w = vec3(iBox.x, 0.0, iBox.y) + aPos * s;
  vW = w; vN = aNor; vL = aPos * s;
  vI = vec4(s, iInfo.y);
  gl_Position = uVP * vec4(w.x, w.y * uMirror, w.z, 1.0);
}`

const FS_CITY = `${HEAD}
in vec3 vW, vN, vL;
flat in vec4 vI;
out vec4 o;
uniform float uTime, uHeat;
uniform vec3 uLp[${MAX_LIGHTS}];
uniform vec3 uLc[${MAX_LIGHTS}];
${NOISE}
void main() {
  float seed = vI.w;
  vec3 c = vec3(0.0011, 0.0012, 0.0026);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    vec3 L = uLp[i] - vW;
    float d2 = dot(L, L);
    c += uLc[i] * (max(dot(vN, normalize(L)), 0.0) * 0.9 + 0.10) * 0.013 / (1.0 + d2 * 0.00042) * (0.25 + 0.75 * vL.y / vI.y);
  }
  if (abs(vN.y) < 0.5) {
    float u = abs(vN.x) > 0.5 ? vL.z : vL.x;
    vec2 g = vec2(u / 0.95, vL.y / 1.25);
    vec2 id = floor(g), f = fract(g);
    float r = hash(id + seed * 91.7);
    float floorLit = step(0.86, hash(vec2(id.y, seed * 13.0)));
    float on = step(0.70 - floorLit * 0.4, r);
    float blink = step(0.02, fract(r * 57.0 + uTime * 0.004));
    float win = step(0.22, f.x) * step(f.x, 0.80) * step(0.28, f.y) * step(f.y, 0.78);
    vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(0.62, 0.78, 1.0), step(0.80, hash(id * 1.7 + seed)));
    c += warm * win * on * blink * (0.03 + 0.17 * pow(hash(id + seed), 2.0));
    c += vec3(1.0, 0.45, 0.22) * exp(-vL.y * 0.55) * 0.02;
  }
  float fog = smoothstep(100.0, 330.0, -vW.z);
  c = mix(c, mix(vec3(0.016, 0.0075, 0.0095), vec3(0.045, 0.014, 0.010), uHeat), fog * 0.75);
  o = vec4(c, 1.0);
}`

/* The swarm. Each light flies from formation A to formation B on its own delay and arc. */
const PLACE = `
vec3 place(vec4 q) {
  vec3 p = q.xyz;
  if (q.w > 0.0) { float a = uSpin * q.w; float c = cos(a), s = sin(a); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
  else if (q.w < 0.0) { float f = sin(uTime * 2.4) * 0.5 + 0.2; p.y += abs(p.x) * f * 0.22; p.z -= abs(p.x) * f * 0.20; }
  return p;
}`

const VS_DRONE = `${HEAD}
layout(location = 0) in vec4 aA;
layout(location = 1) in vec4 aB;
layout(location = 2) in vec4 cA;
layout(location = 3) in vec4 cB;
layout(location = 4) in vec4 aR;
uniform mat4 uVP;
uniform vec3 uCenter;
uniform float uTime, uSpin, uT, uDur, uStag, uArc, uMirror, uPx, uGain, uKick;
out vec3 vC;
${PLACE}
void main() {
  float k = clamp((uT - aR.x * uStag) / uDur, 0.0, 1.0);
  float e = uKick > 0.5 ? 1.0 - pow(1.0 - k, 4.0) : k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
  vec3 a = place(aA), b = place(aB);
  vec3 p = mix(a, b, e);
  float arc = sin(3.14159 * e) * uArc * min(length(b - a) * 0.30, 9.0);
  p += arc * vec3(sin(aR.y * 6.283 + e * 5.0), cos(aR.z * 6.283 + e * 4.0), sin(aR.w * 6.283 + e * 6.0));
  p += 0.045 * sin(uTime * (0.8 + aR.yzw) + aR.wyz * 40.0);
  p += uCenter;
  vec4 c = mix(cA, cB, e);
  gl_Position = uVP * vec4(p.x, p.y * uMirror, p.z, 1.0);
  float size = uPx * c.w * 0.31 / gl_Position.w;
  gl_PointSize = clamp(size, 1.6, 42.0);
  float tw = 0.86 + 0.14 * sin(uTime * (1.5 + aR.z * 3.0) + aR.y * 60.0);
  vC = c.rgb * uGain * 0.30 * tw * min(1.0, size * size / 2.56) * (1.0 + 1.6 * sin(3.14159 * e) * step(0.01, uArc));
  if (p.y < 0.0) vC = vec3(0.0);
}`

const FS_DRONE = `${HEAD}
in vec3 vC;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r = dot(d, d);
  if (r > 1.0) discard;
  float core = exp(-r * 7.0);
  o = vec4(vC * core + vec3(dot(vC, vec3(0.3))) * exp(-r * 22.0) * 0.55, 1.0);
}`

/* Fireworks: a ribbon per star, solved from launch time, so nothing is simulated on the CPU. */
const SEGMENTS = 16

const VS_FIRE = `${HEAD}
layout(location = 0) in vec4 iO;  // origin, start time
layout(location = 1) in vec4 iV;  // velocity, life
layout(location = 2) in vec4 iC;  // colour, kind (0 star, 1 glitter, 2 willow, 3 rocket, 4 crackle)
layout(location = 3) in vec4 iK;  // drag, gravity, trail seconds, width
uniform mat4 uVP;
uniform float uTime, uMirror, uAspect, uPx;
out vec3 vC;
out float vS;
float h1(float n) { return fract(sin(n) * 43758.5453); }
vec3 at(float a) {
  float d = iK.x;
  float q = (1.0 - exp(-d * a)) / d;
  return iO.xyz + iV.xyz * q - vec3(0.0, iK.y / d * (a - q), 0.0);
}
void main() {
  float age = uTime - iO.w;
  float life = iV.w;
  if (age <= 0.0 || age >= life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = vec3(0.0); vS = 0.0; return; }
  float seg = float(gl_VertexID >> 1) / float(${SEGMENTS});
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float back = min(iK.z, age) * seg;
  vec3 p = at(age - back);
  vec3 p2 = at(max(age - back - 0.02, 0.0));
  p.y *= uMirror; p2.y *= uMirror;
  vec4 c = uVP * vec4(p, 1.0), c2 = uVP * vec4(p2, 1.0);
  vec2 dir = (c.xy / c.w - c2.xy / c2.w) * vec2(uAspect, 1.0);
  float L = length(dir);
  dir = L > 1e-6 ? dir / L : vec2(0.0, 1.0);
  vec2 nrm = vec2(-dir.y, dir.x) / vec2(uAspect, 1.0);
  float u = age / life;
  float width = max(uPx * iK.w / c.w, 1.1) * mix(1.0, 0.30, seg);
  c.xy += nrm * side * width / uPx * 2.0 * c.w;
  gl_Position = c;
  vS = side;

  float kind = iC.w;
  float seed = dot(iV.xyz, vec3(12.9, 78.2, 37.7));
  float fade = pow(1.0 - u, 1.35) * pow(1.0 - seg, 1.5);
  vec3 hot = vec3(1.0, 0.88, 0.70);
  vec3 col = mix(hot * 1.6, iC.rgb, smoothstep(0.0, 0.16, u));
  col = mix(col, iC.rgb * vec3(0.9, 0.42, 0.25), smoothstep(0.55, 1.0, u) * 0.65);
  if (kind > 0.5 && kind < 1.5) fade *= 0.35 + 1.6 * step(0.62, h1(floor((uTime - back) * 22.0) + seed));
  if (kind > 1.5 && kind < 2.5) { col = mix(iC.rgb, vec3(1.0, 0.50, 0.16), seg * 0.8); fade = pow(1.0 - u, 0.8) * pow(1.0 - seg, 1.1) * (0.6 + 0.6 * h1(floor(uTime * 26.0) + seed + seg * 9.0)); }
  if (kind > 2.5 && kind < 3.5) { col = vec3(1.0, 0.72, 0.38); fade = (1.0 - seg) * (0.5 + 0.5 * h1(floor(uTime * 40.0) + seg * 31.0)); }
  if (kind > 3.5) fade *= u < 0.62 ? 0.7 : 3.2 * step(0.72, h1(floor(uTime * 30.0) + seed)) * (1.0 - seg);
  if (p.y * uMirror < 0.0) fade = 0.0;
  vC = col * fade * 2.5;
}`

const FS_FIRE = `${HEAD}
in vec3 vC;
in float vS;
out vec4 o;
void main() { o = vec4(vC * (1.0 - vS * vS), 1.0); }`

const FS_DOWN = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
vec3 s(float x, float y) { vec3 c = texture(uTex, vUv + vec2(x, y) * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.18) : c; }
void main() {
  vec3 c = s(0.0, 0.0) * 0.125;
  c += (s(-2.0, 2.0) + s(2.0, 2.0) + s(-2.0, -2.0) + s(2.0, -2.0)) * 0.03125;
  c += (s(0.0, 2.0) + s(2.0, 0.0) + s(-2.0, 0.0) + s(0.0, -2.0)) * 0.0625;
  c += (s(-1.0, 1.0) + s(1.0, 1.0) + s(-1.0, -1.0) + s(1.0, -1.0)) * 0.125;
  o = vec4(min(c, vec3(60.0)), 1.0);
}`

const FS_UP = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uGain;
vec3 s(float x, float y) { return texture(uTex, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = s(0.0, 0.0) * 4.0 + (s(1.0, 0.0) + s(-1.0, 0.0) + s(0.0, 1.0) + s(0.0, -1.0)) * 2.0
         + s(1.0, 1.0) + s(-1.0, 1.0) + s(1.0, -1.0) + s(-1.0, -1.0);
  o = vec4(c / 16.0 * uGain, 1.0);
}`

/* Grade. uDim fades the sky behind the reading column: x0, x1, column level, side level. */
const FS_GRADE = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex, uBloom;
uniform vec4 uDim;
uniform float uTime, uAspect, uFlash;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 curve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
// Half per-channel, half hue-preserving: hot cores still go white, everything else keeps its colour.
vec3 aces(vec3 x) {
  float m = max(x.r, max(x.g, x.b)) + 1e-5;
  return mix(curve(x), x / m * curve(vec3(m)), 0.62);
}
void main() {
  vec2 d = vUv - 0.5;
  vec3 c;
  vec2 ca = d * dot(d, d) * 0.0055;
  c.r = texture(uTex, vUv + ca).r; c.g = texture(uTex, vUv).g; c.b = texture(uTex, vUv - ca).b;
  c += texture(uBloom, vUv).rgb * 0.34;
  c += vec3(1.0, 0.72, 0.38) * uFlash * exp(-dot(d * vec2(uAspect, 1.0), d * vec2(uAspect, 1.0)) * 7.0);
  c *= 1.0 - dot(d * vec2(min(uAspect, 1.4), 1.0), d) * 0.62;
  c = aces(c * 1.35);
  c = pow(c, vec3(1.0 / 2.2));
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.22);
  c = clamp(mix(c, c * c * (3.0 - 2.0 * c), 0.42), 0.0, 1.0);
  float inCol = smoothstep(uDim.x - 0.09, uDim.x + 0.05, vUv.x) * (1.0 - smoothstep(uDim.y - 0.05, uDim.y + 0.09, vUv.x));
  c *= mix(uDim.w, uDim.z, inCol);
  c += (hash(vUv * 913.0 + fract(uTime)) - 0.5) * 0.016;
  o = vec4(c, 1.0);
}`


/* ── Formations: point clouds the swarm can fly ─────────────────────────────
 * A formation is { pos: Float32Array(n * 4), col: Float32Array(n * 4) }.
 * pos.w says how a light moves in place: > 0 orbits the vertical axis, < 0 flaps.
 * col.w is the light's size.
 */

function makeRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const INKS = {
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
function writeText(out, at, count, text, opt) {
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

const blank = n => ({ pos: new Float32Array(n * 4), col: new Float32Array(n * 4) })

/* The caduceus: Hermes' staff, two serpents climbing it, wings that beat. */
function caduceus(n, random) {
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
function shell(n, random, radius = 46) {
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
function drift(n, random) {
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

/* ── Engine: draws the world, knows nothing about Hermes ──────────────────── */


const CENTER = [0, 17.5, -4]
const FOV = 50
const MAX_STARS = 9000
const STAR_FLOATS = 16
const VERTS = (SEGMENTS + 1) * 2

const lerp = (a, b, t) => a + (b - a) * t
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

const QUALITY = {
  high: { drones: 12000, scale: 1, reflect: 0.5, mips: 6 },
  medium: { drones: 8500, scale: 0.8, reflect: 0.4, mips: 5 },
  low: { drones: 5200, scale: 0.6, reflect: 0.33, mips: 5 }
}

function createEngine(canvas, { quality = 'high', seed = 2027, capture = false } = {}) {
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
  const world = program(VS_FULL, FS_WORLD)
  const city = program(VS_CITY, FS_CITY)
  const drone = program(VS_DRONE, FS_DRONE)
  const fire = program(VS_FIRE, FS_FIRE)
  const down = program(VS_FULL, FS_DOWN)
  const up = program(VS_FULL, FS_UP)
  const grade = program(VS_FULL, FS_GRADE)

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

  const lp = new Float32Array(MAX_LIGHTS * 3), lc = new Float32Array(MAX_LIGHTS * 3)
  function gatherLights() {
    const live = []
    for (const l of lights) {
      const a = time - l.t
      if (a < 0 || a > 4) continue
      live.push([l, l.power * Math.exp(-a * l.fall) * Math.min(1, a * 24 + 0.1)])
    }
    live.sort((a, b) => b[1] - a[1])
    lc.fill(0)
    for (let i = 0; i < Math.min(live.length, MAX_LIGHTS); i++) {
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

/* ── Director: decides what the sky is doing ────────────────────────────────
 * Clock in, events in, formations and fireworks out. No DOM, no Hermes.
 */


const SEC = 1000
const HOUR = 3600 * SEC
const DAY = 24 * HOUR

const HUES = {
  gold: [1.0, 0.62, 0.20], coral: [1.0, 0.24, 0.16], rose: [1.0, 0.20, 0.42], violet: [0.52, 0.24, 1.0],
  ice: [0.24, 0.62, 1.0], jade: [0.16, 1.0, 0.52], white: [1.0, 0.86, 0.68]
}

/* One city per midnight, west of the date line to the last one standing. Offsets in minutes, January. */
const CITIES = [
  [840, 'KIRITIMATI'], [780, 'AUCKLAND'], [720, 'FIJI'], [660, 'SYDNEY'], [600, 'BRISBANE'], [570, 'DARWIN'], [540, 'TOKYO'],
  [480, 'SINGAPORE'], [420, 'BANGKOK'], [390, 'YANGON'], [360, 'DHAKA'], [345, 'KATHMANDU'], [330, 'MUMBAI'], [300, 'KARACHI'],
  [270, 'KABUL'], [240, 'DUBAI'], [210, 'TEHRAN'], [180, 'ISTANBUL'], [120, 'ATHENS'], [60, 'PARIS'], [0, 'LONDON'],
  [-60, 'CABO VERDE'], [-180, 'RIO'], [-210, "ST JOHN'S"], [-240, 'HALIFAX'], [-300, 'NEW YORK'], [-360, 'CHICAGO'],
  [-420, 'DENVER'], [-480, 'LOS ANGELES'], [-540, 'ANCHORAGE'], [-600, 'HONOLULU'], [-660, 'PAGO PAGO']
]

/* What the calendar says the sky should hold. Works every year, not just this one. */
function occasion(now) {
  const d = new Date(now)
  const year = d.getFullYear()
  if (d.getMonth() === 0) return { kind: 'year', year }
  const next = new Date(year + 1, 0, 1).getTime()
  const left = next - now
  return left > 99 * HOUR ? { kind: 'days', year: year + 1, days: Math.ceil(left / DAY), next } : { kind: 'clock', year: year + 1, left, next }
}

const clockText = left => {
  const s = Math.max(0, Math.ceil(left / SEC))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, '0')).join(':')
}

/* Cities whose midnight fell in (from, to]. */
function midnights(from, to) {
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
const toolHue = name => { const m = TOOL_HUES.find(([re]) => re.test(name || '')); return m ? [m[1], m[2]] : ['coral', 'peony'] }

// Upper-case, printable, two short lines at most: what the swarm can spell and still be read.
function skyText(raw) {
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

const SHOW_START = -10.6
const SHOW_END = 29

function createDirector(engine, { clock = () => Date.now(), calm = false, onShow = () => {}, onConfetti = () => {} } = {}) {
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

/* ── Sound: synthesised, off until asked for ──────────────────────────────── */

function createAudio() {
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

/* ── Confetti: foil that tumbles in 3D and settles on the composer ────────── */

const FOIL = ['#ffd27a', '#ffb547', '#fff1cf', '#ff6b57', '#ff4f7b', '#7cc4ff', '#9a7bff']

function createConfetti(canvas) {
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

/* ── Theme: black glass and champagne ─────────────────────────────────────── */

const THEME_NAME = 'zero-hour'
const isZeroHour = name => name === THEME_NAME || name.startsWith(`${THEME_NAME}-accent-`)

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

const THEME = {
  name: THEME_NAME,
  label: 'Zero Hour',
  description: 'New Year’s Eve over black water: a swarm of lights counts down to your midnight, and your agent sets off the fireworks',
  colors: INK, darkColors: INK, terminal: ANSI, darkTerminal: ANSI,
  customCSS: CSS
}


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
