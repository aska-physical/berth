// One wave function, used twice: in the water shader and, in plain JavaScript,
// to bob everything that floats. A shelter field (0 = flat, 1 = open sea) is
// computed from the breakwater layout, so calm water is where the design puts
// it. This is an illustration of shelter, not a wave model of any site.

import * as THREE from '../../vendor/three.bundle.min.js';
import { inPolygon } from '../model/measure.js';

// direction (unit), wavelength ft, amplitude ft at storm = 1, phase
export const WAVES = [
  { dx: -0.28, dz: -0.96, len: 150, amp: 1.55, ph: 0.0 },
  { dx: 0.22, dz: -0.975, len: 92, amp: 0.8, ph: 1.7 },
  { dx: -0.62, dz: -0.785, len: 57, amp: 0.42, ph: 4.1 },
  { dx: 0.55, dz: -0.835, len: 33, amp: 0.2, ph: 2.6 },
].map((w) => {
  const k = (2 * Math.PI) / w.len;
  return { ...w, k, om: Math.sqrt(32.2 * k) }; // deep-water dispersion, ft units
});

export const CALM = 0.16; // share of storm amplitude present on a quiet day

const N = 160;
export const FIELD = { x0: -500, z0: -40, x1: 1500, z1: 1560, n: N };

/** Build the shelter field once per layout. */
export function makeShelter(layout) {
  const data = new Float32Array(N * N);
  const e = layout.breakwater.entrance.mid;
  const sx = (FIELD.x1 - FIELD.x0) / (N - 1);
  const sz = (FIELD.z1 - FIELD.z0) / (N - 1);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = FIELD.x0 + i * sx;
      const z = FIELD.z0 + j * sz;
      let s = 1;
      if (inPolygon(layout.basin, x, z)) {
        const d = Math.hypot(x - e.x, z - e.z);
        s = 0.045 + 0.3 * Math.exp(-d / 95);
      } else {
        // a little lee behind the breakwater head, just outside the entrance
        const d = Math.hypot(x - (e.x + 60), z - (e.z - 60));
        s = Math.min(1, 0.36 + d / 420);
        if (z < 0) s = 0.05;
      }
      data[j * N + i] = s;
    }
  }
  // two soft passes so the edge is a gradient, not a step
  for (let p = 0; p < 3; p++) {
    const c = data.slice();
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const q = j * N + i;
      data[q] = (c[q] * 2 + c[q - 1] + c[q + 1] + c[q - N] + c[q + N]) / 6;
    }
  }
  const texture = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const at = (x, z) => {
    const u = Math.max(0, Math.min(N - 1.001, (x - FIELD.x0) / sx));
    const v = Math.max(0, Math.min(N - 1.001, (z - FIELD.z0) / sz));
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j;
    const q = j * N + i;
    return (data[q] * (1 - fu) + data[q + 1] * fu) * (1 - fv) + (data[q + N] * (1 - fu) + data[q + N + 1] * fu) * fv;
  };
  return { texture, at };
}

/** Surface height above still water at (x, z), feet. */
export function waveHeight(shelter, x, z, t, storm) {
  const a = (CALM + (1 - CALM) * storm) * shelter.at(x, z);
  let y = 0;
  for (const w of WAVES) y += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.om * t + w.ph);
  return y * a;
}

/** Height and the slopes along x and z, for rolling a hull. */
export function waveMotion(shelter, x, z, t, storm, out = {}) {
  const a = (CALM + (1 - CALM) * storm) * shelter.at(x, z);
  let y = 0, sx = 0, sz = 0;
  for (const w of WAVES) {
    const p = w.k * (w.dx * x + w.dz * z) - w.om * t + w.ph;
    y += w.amp * Math.sin(p);
    const c = w.amp * w.k * Math.cos(p);
    sx += c * w.dx;
    sz += c * w.dz;
  }
  out.y = y * a; out.sx = sx * a; out.sz = sz * a;
  return out;
}

// The same function for shaders. Needs uniforms uShelter (sampler2D), uTime, uStorm.
export const WAVES_GLSL = /* glsl */ `
uniform sampler2D uShelter; uniform float uTime; uniform float uStorm;
float berthShelter(vec2 p){ vec2 uv=(p-vec2(${FIELD.x0.toFixed(1)},${FIELD.z0.toFixed(1)}))/vec2(${(FIELD.x1 - FIELD.x0).toFixed(1)},${(FIELD.z1 - FIELD.z0).toFixed(1)}); return texture2D(uShelter,clamp(uv,0.002,0.998)).r; }
// returns height in x, d/dx in y, d/dz in z
vec3 berthWave(vec2 p){
  float a=(${CALM.toFixed(3)}+${(1 - CALM).toFixed(3)}*uStorm)*berthShelter(p); vec3 r=vec3(0.0); float q;
${WAVES.map((w) => `  q=${w.k.toFixed(6)}*dot(vec2(${w.dx.toFixed(4)},${w.dz.toFixed(4)}),p)-${w.om.toFixed(5)}*uTime+${w.ph.toFixed(3)}; r+=vec3(sin(q)*${w.amp.toFixed(3)}, cos(q)*${(w.amp * w.k * w.dx).toFixed(6)}, cos(q)*${(w.amp * w.k * w.dz).toFixed(6)});`).join('\n')}
  return r*a;
}`;
