/**
 * GPU latte surface: the same model as `core/fluid.ts` (Stable Fluids with the
 * pour as a volume source, a sink along the cup wall, fine foam/tint dye) run
 * in GLSL ES 3.00 on half-float textures, plus the surface renderer.
 *
 * Framework-agnostic: takes any WebGL2 context (expo-gl on iOS/Android, the
 * browser's on web) and has no React or Expo imports.
 *
 * Coordinates: inputs use cup coordinates (x right, y down, [0, 1]); textures
 * use GL uv (y up). The conversion happens once, in `splat` and `step`.
 */

import { RIM_SINK_FROM } from '../core/fluid';
import type { StreamSplat } from '../core/pour';

export interface GpuFluidOptions {
  /** Velocity/pressure texels per side. */
  simSize: number;
  /** Foam/tint texels per side. */
  dyeSize: number;
  /** Jacobi iterations per step (warm-started, so modest counts suffice). */
  pressureIterations: number;
  /** Vorticity confinement strength: keeps small swirls (feathering) alive. */
  vorticity: number;
}

export interface GpuStepParams {
  dt: number;
  /** Cup tilt in the surface plane, cup-widths/s² (+x right, +y down). */
  gravity: { x: number; y: number };
  /** Surface friction, 1/s. */
  damping: number;
  /** Foam slide toward the low side, cup-widths/s per unit gravity. */
  surfaceDrift: number;
}

/** Where to draw the liquid, in drawing-buffer pixels with y down. */
export interface GpuView {
  cx: number;
  cy: number;
  r: number;
}

export interface GpuFluid {
  /** Queue the stream for the next step (one per frame). */
  splat(s: StreamSplat): void;
  step(p: GpuStepParams): void;
  /** Draw the surface into the default framebuffer. `wholeTint` is the cup-wide browning. */
  render(view: GpuView, wholeTint: number): void;
  reset(): void;
  dispose(): void;
}

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
const float PI = 3.14159265;
float inside(vec2 uv) {
  vec2 d = uv - 0.5;
  return step(dot(d, d), 0.25);
}
`;

/** Pour source minus the wall sink, 1/s. */
const SOURCE = `
uniform vec3 uSrc;      // xy: stream centre (uv), z: footprint radius (uv)
uniform float uSpread;  // area pushed out per second
uniform float uSinkW;   // 1 / integral of the wall-sink weight
float source(vec2 uv) {
  if (uSpread == 0.0) return 0.0;
  vec2 d = uv - uSrc.xy;
  float r2 = uSrc.z * uSrc.z;
  float s = uSpread * exp(-dot(d, d) / r2) / (PI * r2);
  float r = length(uv - 0.5);
  float t = clamp((r - ${RIM_SINK_FROM.toFixed(4)}) / (0.5 - ${RIM_SINK_FROM.toFixed(4)}), 0.0, 1.0);
  return (s - uSpread * t * t * uSinkW) * inside(uv);
}
`;

const FRAG = {
  clear: `${HEAD}
void main() { o = vec4(0.0); }`,

  splatVelocity: `${HEAD}
uniform sampler2D uVel;
uniform vec3 uPoint;   // xy centre, z wake radius
uniform vec2 uTarget;
void main() {
  vec2 v = texture(uVel, vUv).xy;
  vec2 d = vUv - uPoint.xy;
  float w = exp(-dot(d, d) / (uPoint.z * uPoint.z));
  v += (uTarget - v) * w;
  o = vec4(v * inside(vUv), 0.0, 1.0);
}`,

  splatDye: `${HEAD}
uniform sampler2D uDye;
uniform vec2 uPoint;
uniform float uRadius;
uniform float uFoam;
uniform float uTintRadius;
uniform float uTint;
void main() {
  vec4 c = texture(uDye, vUv);
  vec2 d = vUv - uPoint;
  float r2 = uRadius * uRadius;
  c.r += uFoam * exp(-dot(d, d) / r2) / (PI * r2);
  c.g = min(c.g + uTint * exp(-dot(d, d) / (uTintRadius * uTintRadius)), 1.0);
  o = c;
}`,

  curl: `${HEAD}
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  float l = texture(uVel, vUv - vec2(uTexel.x, 0.0)).y;
  float r = texture(uVel, vUv + vec2(uTexel.x, 0.0)).y;
  float b = texture(uVel, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uVel, vUv + vec2(0.0, uTexel.y)).x;
  o = vec4((r - l) / (2.0 * uTexel.x) - (t - b) / (2.0 * uTexel.y), 0.0, 0.0, 1.0);
}`,

  forces: `${HEAD}
uniform sampler2D uVel;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform vec2 uTexel;
uniform float uDt;
uniform float uEps;
uniform float uKeep;
uniform vec2 uGravity;
void main() {
  float l = abs(texture(uCurl, vUv - vec2(uTexel.x, 0.0)).x);
  float r = abs(texture(uCurl, vUv + vec2(uTexel.x, 0.0)).x);
  float b = abs(texture(uCurl, vUv - vec2(0.0, uTexel.y)).x);
  float t = abs(texture(uCurl, vUv + vec2(0.0, uTexel.y)).x);
  float w = texture(uCurl, vUv).x;
  // Vorticity confinement: push along N x w, N = direction of growing |w|.
  vec2 n = vec2(r - l, t - b);
  n /= length(n) + 1e-5;
  vec2 f = uEps * w * vec2(n.y, -n.x);
  // Foam is denser than crema: tilt pulls foamy surface downhill.
  float foam = min(texture(uDye, vUv).r, 1.0);
  vec2 v = texture(uVel, vUv).xy + uDt * (f + uGravity * foam);
  o = vec4(v * uKeep * inside(vUv), 0.0, 1.0);
}`,

  advectVelocity: `${HEAD}
uniform sampler2D uVel;
uniform float uDt;
void main() {
  vec2 v = texture(uVel, vUv).xy;
  o = vec4(texture(uVel, vUv - uDt * v).xy * inside(vUv), 0.0, 1.0);
}`,

  divergence: `${HEAD}
${SOURCE}
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  float l = texture(uVel, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uVel, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uVel, vUv - vec2(0.0, uTexel.y)).y;
  float t = texture(uVel, vUv + vec2(0.0, uTexel.y)).y;
  float div = (r - l) / (2.0 * uTexel.x) + (t - b) / (2.0 * uTexel.y);
  // Solve lap(p) = div - source, so the corrected flow keeps the pour's push.
  o = vec4(div - source(vUv), 0.0, 0.0, 1.0);
}`,

  jacobi: `${HEAD}
uniform sampler2D uP;
uniform sampler2D uRhs;
uniform vec2 uTexel;
float at(vec2 uv, float c) {
  // The cup wall: no flow through it (pressure mirrors the cell inside).
  return inside(uv) > 0.5 ? texture(uP, uv).x : c;
}
void main() {
  float c = texture(uP, vUv).x;
  float l = at(vUv - vec2(uTexel.x, 0.0), c);
  float r = at(vUv + vec2(uTexel.x, 0.0), c);
  float b = at(vUv - vec2(0.0, uTexel.y), c);
  float t = at(vUv + vec2(0.0, uTexel.y), c);
  float rhs = texture(uRhs, vUv).x;
  o = vec4((l + r + b + t - uTexel.x * uTexel.x * rhs) * 0.25, 0.0, 0.0, 1.0);
}`,

  subtractGradient: `${HEAD}
uniform sampler2D uP;
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  float c = texture(uP, vUv).x;
  vec2 dl = vUv - vec2(uTexel.x, 0.0);
  vec2 dr = vUv + vec2(uTexel.x, 0.0);
  vec2 db = vUv - vec2(0.0, uTexel.y);
  vec2 dt = vUv + vec2(0.0, uTexel.y);
  float l = inside(dl) > 0.5 ? texture(uP, dl).x : c;
  float r = inside(dr) > 0.5 ? texture(uP, dr).x : c;
  float b = inside(db) > 0.5 ? texture(uP, db).x : c;
  float t = inside(dt) > 0.5 ? texture(uP, dt).x : c;
  vec2 v = texture(uVel, vUv).xy - vec2(r - l, t - b) / (2.0 * uTexel.x);
  o = vec4(v * inside(vUv), 0.0, 1.0);
}`,

  advectDye: `${HEAD}
${SOURCE}
uniform sampler2D uVel;
uniform sampler2D uDye;
uniform float uDt;
uniform vec2 uDrift;
void main() {
  vec2 v = (texture(uVel, vUv).xy + uDrift) * inside(vUv);
  vec4 c = texture(uDye, vUv - uDt * v);
  // Foam is a layer: it thins where the push spreads it (continuity).
  c.r *= exp(-uDt * source(vUv));
  o = c;
}`,

  surface: `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform sampler2D uDye;
uniform vec2 uCenter;   // buffer px, y up
uniform float uRadius;  // buffer px
uniform float uSeed;
uniform float uWholeTint;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 xy = gl_FragCoord.xy;
  vec2 d = (xy - uCenter) / uRadius;      // y up
  float r = length(d);
  // Outside the liquid: covered by the cup overlay, skip the work.
  if (r > 1.02) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 uv = d * 0.5 + 0.5;
  vec4 s = texture(uDye, uv);
  float foam = s.r;
  float milk = uWholeTint + (1.0 - uWholeTint) * s.g;

  // Foam relief from its slope a couple of pixels apart.
  float e = 2.0 / (2.0 * uRadius);
  float fx = min(texture(uDye, uv + vec2(e, 0.0)).r, 1.2) - min(texture(uDye, uv - vec2(e, 0.0)).r, 1.2);
  float fy = min(texture(uDye, uv + vec2(0.0, e)).r, 1.2) - min(texture(uDye, uv - vec2(0.0, e)).r, 1.2);

  // Crema: golden in the middle, deeper toward the wall, tiger-mottled.
  float mott = fbm(d * 5.0 + uSeed);
  float fleck = fbm(d * 24.0 + uSeed * 1.7);
  vec3 deep = vec3(0.27, 0.14, 0.07);
  vec3 gold = vec3(0.60, 0.36, 0.17);
  vec3 crema = mix(gold, deep, clamp(smoothstep(0.15, 1.0, r) * 0.75 + (mott - 0.5) * 0.6, 0.0, 1.0));
  crema *= 0.9 + 0.2 * fleck;
  vec3 caramel = vec3(0.78, 0.57, 0.37);
  crema = mix(crema, caramel, clamp(milk, 0.0, 1.0) * 0.85);
  crema = mix(crema, caramel * 1.06, smoothstep(0.04, 0.4, foam) * 0.5);

  // Microfoam: crisp edge, warm white, soft emboss lit from the top-left.
  float a = smoothstep(0.40, 0.47, foam);
  vec3 n = normalize(vec3(-fx * 2.5, -fy * 2.5, 1.0));
  vec3 L = normalize(vec3(-0.55, 0.65, 0.55));
  vec3 white = vec3(0.988, 0.968, 0.932);
  vec3 c = mix(crema, white * (0.9 + 0.12 * dot(n, L)), a);

  // Wall shade on the side toward the light, meniscus at the edge, soft sheen.
  float towardLight = dot(d, normalize(vec2(-0.6, 0.8)));
  c *= 1.0 - 0.22 * smoothstep(0.55, 1.0, r) * smoothstep(0.0, 0.85, towardLight);
  c *= 1.0 - 0.3 * smoothstep(0.92, 1.0, r);
  vec2 sh = d - vec2(-0.32, 0.4);
  c += 0.05 * exp(-dot(sh, sh) * 5.0);
  o = vec4(c, 1.0);
}`,
} as const;

type ProgramName = keyof typeof FRAG;

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  size: number;
}

interface PingPong {
  read: Target;
  write: Target;
  swap(): void;
}

/** Integral over the cup of the wall-sink weight t² (t: 0 at RIM_SINK_FROM, 1 at the wall). */
function sinkWeightIntegral(): number {
  const steps = 2000;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const r = RIM_SINK_FROM + ((i + 0.5) / steps) * (0.5 - RIM_SINK_FROM);
    const t = (r - RIM_SINK_FROM) / (0.5 - RIM_SINK_FROM);
    sum += t * t * 2 * Math.PI * r * ((0.5 - RIM_SINK_FROM) / steps);
  }
  return sum;
}

/** Returns null when the device cannot render to half-float textures. */
export function createGpuFluid(gl: WebGL2RenderingContext, opts: GpuFluidOptions): GpuFluid | null {
  // Rendering to float textures needs one of these (core on GLES 3.2).
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('EXT_color_buffer_half_float');

  const programs = new Map<ProgramName, { prog: WebGLProgram; uniforms: Map<string, WebGLUniformLocation | null> }>();
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`latte GPU shader failed to compile: ${log}`);
    }
    return sh;
  };
  const vert = compile(gl.VERTEX_SHADER, VERT);
  for (const name of Object.keys(FRAG) as ProgramName[]) {
    const frag = compile(gl.FRAGMENT_SHADER, FRAG[name]);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vert);
    gl.attachShader(prog, frag);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`latte GPU program ${name} failed to link: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(frag);
    programs.set(name, { prog, uniforms: new Map() });
  }
  gl.deleteShader(vert);

  // One full-screen quad for every pass.
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const targets: Target[] = [];
  const makeTarget = (size: number): Target | null => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    const t = { tex, fbo, size };
    targets.push(t);
    return ok ? t : null;
  };
  const makePingPong = (size: number): PingPong | null => {
    const a = makeTarget(size);
    const b = makeTarget(size);
    if (!a || !b) return null;
    const pp = {
      read: a,
      write: b,
      swap() {
        const t = pp.read;
        pp.read = pp.write;
        pp.write = t;
      },
    };
    return pp;
  };

  const dispose = () => {
    for (const t of targets) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    }
    for (const { prog } of programs.values()) gl.deleteProgram(prog);
    gl.deleteBuffer(quad);
    gl.deleteVertexArray(vao);
  };

  const velocity = makePingPong(opts.simSize);
  const pressure = makePingPong(opts.simSize);
  const dye = makePingPong(opts.dyeSize);
  const curl = makeTarget(opts.simSize);
  const rhs = makeTarget(opts.simSize);
  if (!velocity || !pressure || !dye || !curl || !rhs) {
    dispose();
    return null;
  }

  const simTexel = [1 / opts.simSize, 1 / opts.simSize] as const;
  const sinkW = 1 / sinkWeightIntegral();

  let current: ProgramName | null = null;
  let unit = 0;
  const program = (name: ProgramName) => {
    const p = programs.get(name)!;
    gl.useProgram(p.prog);
    current = name;
    unit = 0;
    return p;
  };
  const loc = (name: string) => {
    const p = programs.get(current!)!;
    let l = p.uniforms.get(name);
    if (l === undefined) {
      l = gl.getUniformLocation(p.prog, name);
      p.uniforms.set(name, l);
    }
    return l;
  };
  const tex = (name: string, t: Target) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.uniform1i(loc(name), unit);
    unit++;
  };
  const f1 = (name: string, v: number) => gl.uniform1f(loc(name), v);
  const f2 = (name: string, x: number, y: number) => gl.uniform2f(loc(name), x, y);
  const f3 = (name: string, x: number, y: number, z: number) => gl.uniform3f(loc(name), x, y, z);
  const draw = (into: Target) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, into.fbo);
    gl.viewport(0, 0, into.size, into.size);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const clearTarget = (t: Target) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };

  let pending: StreamSplat | null = null;

  const reset = () => {
    for (const t of targets) clearTarget(t);
    pending = null;
  };
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  reset();

  const setSource = (s: StreamSplat | null) => {
    if (s && s.spread > 0) {
      f3('uSrc', s.x, 1 - s.y, Math.max(s.radius * s.wake, 1e-3));
      f1('uSpread', s.spread);
    } else {
      f3('uSrc', 0.5, 0.5, 0.1);
      f1('uSpread', 0);
    }
    f1('uSinkW', sinkW);
  };

  return {
    splat(s) {
      pending = s;
    },

    step({ dt, gravity, damping, surfaceDrift }) {
      if (dt <= 0) return;
      const s = pending;
      pending = null;
      gl.bindVertexArray(vao);

      if (s) {
        program('splatVelocity');
        tex('uVel', velocity.read);
        f3('uPoint', s.x, 1 - s.y, Math.max(s.radius * s.wake, 1e-3));
        f2('uTarget', s.vx, -s.vy);
        draw(velocity.write);
        velocity.swap();

        program('splatDye');
        tex('uDye', dye.read);
        f2('uPoint', s.x, 1 - s.y);
        f1('uRadius', Math.max(s.radius, 1e-3));
        f1('uFoam', s.foam);
        f1('uTintRadius', Math.max(s.tintRadius, 1e-3));
        f1('uTint', s.tint);
        draw(dye.write);
        dye.swap();
      }

      program('curl');
      tex('uVel', velocity.read);
      f2('uTexel', ...simTexel);
      draw(curl);

      program('forces');
      tex('uVel', velocity.read);
      tex('uCurl', curl);
      tex('uDye', dye.read);
      f2('uTexel', ...simTexel);
      f1('uDt', dt);
      f1('uEps', opts.vorticity);
      f1('uKeep', Math.exp(-damping * dt));
      f2('uGravity', gravity.x, -gravity.y);
      draw(velocity.write);
      velocity.swap();

      program('advectVelocity');
      tex('uVel', velocity.read);
      f1('uDt', dt);
      draw(velocity.write);
      velocity.swap();

      program('divergence');
      tex('uVel', velocity.read);
      f2('uTexel', ...simTexel);
      setSource(s);
      draw(rhs);

      // Pressure keeps the last solve as its starting guess (warm start).
      program('jacobi');
      f2('uTexel', ...simTexel);
      for (let i = 0; i < opts.pressureIterations; i++) {
        unit = 0;
        tex('uP', pressure.read);
        tex('uRhs', rhs);
        draw(pressure.write);
        pressure.swap();
      }

      program('subtractGradient');
      tex('uP', pressure.read);
      tex('uVel', velocity.read);
      f2('uTexel', ...simTexel);
      draw(velocity.write);
      velocity.swap();

      program('advectDye');
      tex('uVel', velocity.read);
      tex('uDye', dye.read);
      f1('uDt', dt);
      f2('uDrift', gravity.x * surfaceDrift, -gravity.y * surfaceDrift);
      setSource(s);
      draw(dye.write);
      dye.swap();
    },

    render({ cx, cy, r }, wholeTint) {
      gl.bindVertexArray(vao);
      program('surface');
      tex('uDye', dye.read);
      const h = gl.drawingBufferHeight;
      f2('uCenter', cx, h - cy);
      f1('uRadius', Math.max(r, 1));
      f1('uSeed', 3.7);
      f1('uWholeTint', wholeTint);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },

    reset,
    dispose,
  };
}
