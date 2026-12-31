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

export { MAX_LIGHTS, SEGMENTS, VS_FULL, FS_WORLD, VS_CITY, FS_CITY, VS_DRONE, FS_DRONE, VS_FIRE, FS_FIRE, FS_DOWN, FS_UP, FS_GRADE }
