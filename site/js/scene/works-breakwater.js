// The breakwater: two rubble-mound arms, the walkway on top, the light on each
// head and the buoys outside. The arms follow layout.breakwater exactly, so the
// 3D scene, the plan and the wave shelter field all describe the same wall.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR, rng } from './materials.js';
import { Parts, SURF, convex, place, smooth } from './works-kit.js';

const CORE_FOOT = -16; // where the slope meets the sea bed, ft below high water
const STONE = ['#c3c2ba', '#b2b2ab', '#cdc7b8', '#a3a49f', '#b8ad9b', '#d0ccc0', '#abaaa3']; // quarried grey with some warm

/**
 * Quarried stone: a block broken along a handful of flat faces. The fine
 * version is the same block with its edges worn, so one can stand in for the
 * other without anyone noticing.
 */
function stone(seed, fine) {
  const r = rng(seed);
  const planes = [];
  // six rough faces, none quite square to its neighbour
  for (let a = 0; a < 3; a++) for (const e of [-1, 1]) {
    const n = [(r() - 0.5) * 0.62, (r() - 0.5) * 0.62, (r() - 0.5) * 0.62]; n[a] = e;
    planes.push([...n, (0.76 + r() * 0.2) * Math.hypot(...n)]);
  }
  // then the worst corners knocked off, so no stone is a spike
  let g = convex(planes);
  for (let i = 0; i < (seed % 2 ? 4 : 2); i++) {
    const p = g.attributes.position; let far = 0, k = 0;
    for (let j = 0; j < p.count; j++) { const l = Math.hypot(p.getX(j), p.getY(j), p.getZ(j)); if (l > far) { far = l; k = j; } }
    const n = [p.getX(k) / far + (r() - 0.5) * 0.5, p.getY(k) / far + (r() - 0.5) * 0.5, p.getZ(k) / far + (r() - 0.5) * 0.5], l = Math.hypot(...n);
    planes.push([n[0] / l, n[1] / l, n[2] / l, 0.92 + r() * 0.12]);
    g = convex(planes);
  }
  if (fine) {
    // wear the edges: a narrow extra face along every sharp edge
    const p = g.attributes.position, unit = planes.map(([x, y, z, d]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d / l]; });
    const more = [];
    for (let i = 0; i < unit.length; i++) for (let j = i + 1; j < unit.length; j++) {
      const a = unit[i], b = unit[j];
      if (Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) > 0.6) continue; // blunt edges stay as they are
      const n = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; const l = Math.hypot(...n); n.forEach((v, q) => { n[q] = v / l; });
      let s = -9; for (let k = 0; k < p.count; k++) s = Math.max(s, n[0] * p.getX(k) + n[1] * p.getY(k) + n[2] * p.getZ(k));
      more.push([...n, s - 0.035 - r() * 0.05]);
    }
    g = convex([...unit, ...more]);
  }
  // Lean each face normal a little towards round, so a face shades like worn
  // stone and not like cut card.
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); q.fromBufferAttribute(n, i);
    const ax = Math.abs(q.x), ay = Math.abs(q.y), az = Math.abs(q.z);
    const [s, t] = ay >= ax && ay >= az ? [v.x, v.z] : ax >= az ? [v.z, v.y] : [v.x, v.y];
    uv[i * 2] = s * 0.42 + (seed % 7) * 0.13; uv[i * 2 + 1] = t * 0.42 + (seed % 5) * 0.21;
    q.addScaledVector(v.normalize(), 0.3).normalize(); n.setXYZ(i, q.x, q.y, q.z);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Mottled stone with cracks, used both as colour and as relief. */
function stoneTexture(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), r = rng(77);
  // tiling value noise, a few octaves
  const layers = [4, 9, 19, 41, 83].map((n) => ({ n, v: Float32Array.from({ length: n * n }, r) }));
  const at = (L, x, y) => {
    const fx = (x / size) * L.n, fy = (y / size) * L.n, i = fx | 0, j = fy | 0, u = smooth(fx - i), w = smooth(fy - j), i1 = (i + 1) % L.n, j1 = (j + 1) % L.n;
    return (L.v[j * L.n + i] * (1 - u) + L.v[j * L.n + i1] * u) * (1 - w) + (L.v[j1 * L.n + i] * (1 - u) + L.v[j1 * L.n + i1] * u) * w;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0, a = 0.5; for (const L of layers) { s += at(L, x, y) * a; a *= 0.7; }
    // a second pass folded about its middle gives the sharp ridges of broken stone
    const fold = 1 - Math.abs(at(layers[2], y, x) * 2 - 1), fine = Math.abs(at(layers[3], (x + 9) % size, y) * 2 - 1), grit = r() < 0.08 ? (r() - 0.5) * 70 : 0;
    const q = (y * size + x) * 4, val = Math.max(20, Math.min(255, 92 + (s / 1.15) * 150 - fold ** 5 * 46 + fine * 26 + grit));
    img.data[q] = val; img.data[q + 1] = val * 0.99; img.data[q + 2] = val * 0.965; img.data[q + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 9; i++) { // joints: long, nearly straight, broken into short steps
    let x = r() * size, y = r() * size; const d = r() * 6.28;
    g.strokeStyle = `rgba(38,34,28,${0.16 + r() * 0.2})`; g.lineWidth = 0.5 + r() * 0.8; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { const e = d + (r() - 0.5) * 1.5, l = size * (0.02 + r() * 0.05); x += Math.cos(e) * l; y += Math.sin(e) * l; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(232,228,212,${0.08 + r() * 0.16})`; g.beginPath(); g.arc(r() * size, r() * size, 0.6 + r() * size * 0.014, 0, 7); g.fill(); } // pale lichen
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Stone that knows about the tide: dark splash zone, weed below it, wet just above today's water. */
function rockMaterial(ctx) {
  const tex = stoneTexture(ctx.high ? 512 : 256);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, metalness: 0, map: tex, bumpMap: tex, bumpScale: 0.3 }); // relief in feet
  m.onBeforeCompile = (s) => {
    s.uniforms.uWater = ctx.lamps.uniforms.uWater;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRw; varying float vLow;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 rkW=vec4(transformed,1.); vLow=1.;
        #ifdef USE_INSTANCING
          rkW=instanceMatrix*rkW; vLow=(rkW.y-instanceMatrix[3].y)/length(instanceMatrix[0].xyz);
        #endif
        vRw=(modelMatrix*rkW).xyz;`);
    s.fragmentShader = s.fragmentShader
      // Relief with its true size in feet. The built-in version fades out close
      // up, which is exactly where visitors stand.
      .replace('#include <bumpmap_pars_fragment>', `uniform sampler2D bumpMap; uniform float bumpScale;
        float rkHt(vec2 u){ return texture2D(bumpMap,u).g${ctx.high ? '+.34*texture2D(bumpMap,u*3.7+.3).g' : ''}; }
        vec2 dHdxy_fwd(){ vec2 dx=dFdx(vBumpMapUv), dy=dFdy(vBumpMapUv); float h=rkHt(vBumpMapUv); return bumpScale*vec2(rkHt(vBumpMapUv+dx)-h,rkHt(vBumpMapUv+dy)-h); }
        vec3 perturbNormalArb(vec3 p,vec3 n,vec2 dH,float fd){ vec3 sx=dFdx(p), sy=dFdy(p), R1=cross(sy,n), R2=cross(n,sx); float det=dot(sx,R1)*fd; vec3 g=sign(det)*(dH.x*R1+dH.y*R2); return normalize(abs(det)*n-g); }`)
      .replace('#include <common>', `#include <common>
        varying vec3 vRw; varying float vLow; uniform float uWater;
        float rkH(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
        float rkN(vec2 x){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(rkH(i),rkH(i+vec2(1,0)),f.x),mix(rkH(i+vec2(0,1)),rkH(i+vec2(1,1)),f.x),f.y); }
        float rkWet;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_MAP
          { float g2=texture2D(map,vMapUv*3.7+.3).g; diffuseColor.rgb*=.5+1.05*g2; } // close-up grain
        #endif
        float rn=rkN(vRw.xz*.55+vRw.y*.4), rf=rkN(vRw.xz*2.7+vRw.y*2.1);
        // stones shade each other: the low side of each one sits in the dark
        diffuseColor.rgb*=mix(.26,1.,smoothstep(-.75,.3,vLow));
        diffuseColor.rgb*=.9+.2*rkN(vRw.xz*.05);
        float rh=vRw.y+(rn-.5)*2.2+(rf-.5)*.9;
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.40,.385,.35),1.-smoothstep(-.3,2.6,rh));
        float weed=1.-smoothstep(-2.1,-.5,rh);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.052,.062,.022)*(.55+.9*rf),weed*.88);
        diffuseColor.rgb+=vec3(.12,.115,.095)*step(.8,rf)*(1.-weed)*(1.-smoothstep(-.2,.7,abs(rh+.1)));
        rkWet=1.-smoothstep(.15,1.3,vRw.y-uWater+rn*.7);
        diffuseColor.rgb*=1.-.35*rkWet;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.3,rkWet*.8);');
  };
  return m;
}

/** One arm as something you can ask questions of: where is the crest at s, where is offset o from it. */
function makeArm(pts, centre, seaLevelRoot) {
  const end = pts[pts.length - 1];
  const mid = pts[Math.floor(pts.length / 2)];
  const inward = (centre.x - mid.x) * mid.nx + (centre.z - mid.z) * mid.nz > 0 ? 1 : -1;
  // The crest ramps from the quay up to full height, 1 in 15, so the walk is step-free.
  const crest = (s) => seaLevelRoot.quay + (seaLevelRoot.crest - seaLevelRoot.quay) * Math.max(0, Math.min(1, (s - 14) / 60));
  const at = (s) => {
    let i = Math.min(pts.length - 2, Math.floor((s / end.s) * pts.length)); // samples are nearly even, so start close
    while (i > 0 && pts[i].s > s) i--;
    while (i < pts.length - 2 && pts[i + 1].s < s) i++;
    const a = pts[i], b = pts[i + 1], t = (s - a.s) / (b.s - a.s || 1), m = (k) => a[k] + (b[k] - a[k]) * t;
    const L = Math.hypot(m('nx'), m('nz'));
    return { x: m('x'), z: m('z'), nx: m('nx') / L, nz: m('nz') / L };
  };
  const headAngle = Math.atan2(end.tz, end.tx);
  return { pts, end, length: end.s, inward, sea: -inward, crest, at, headAngle };
}

/** Outline of the arm at a horizontal offset from its centre line, round the head and back. */
function ring(arm, o, y, headSteps) {
  const out = [];
  for (const p of arm.pts) out.push([p.x + p.nx * o, y(arm.crest(p.s)), p.z + p.nz * o]);
  const top = y(arm.crest(arm.length));
  for (let i = 1; i < headSteps; i++) { // from the +n side, round the seaward end, to the −n side
    const f = arm.headAngle + Math.PI / 2 - (i / headSteps) * Math.PI;
    out.push([arm.end.x + Math.cos(f) * o, top, arm.end.z + Math.sin(f) * o]);
  }
  for (let i = arm.pts.length - 1; i >= 0; i--) { const p = arm.pts[i]; out.push([p.x - p.nx * o, y(arm.crest(p.s)), p.z - p.nz * o]); }
  return out;
}

const tone = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

export function buildBreakwater(ctx, solid) {
  const { breakwater: bw, basin } = ctx.layout;
  const group = ctx.land[1];
  const centre = basin.reduce((t, p) => ({ x: t.x + p.x / basin.length, z: t.z + p.z / basin.length }), { x: 0, z: 0 });
  const half = bw.crestWidth / 2;
  const { high } = ctx;
  const root = { quay: ctx.quayY + 0.05, crest: bw.crest };
  const arms = [makeArm(bw.main, centre, root), makeArm(bw.spur, centre, root)];
  const mat = rockMaterial(ctx);

  // Core: a closed dark mass just under the armour, so gaps between stones read as shadow.
  const pos = [], idx = [];
  const bury = 2.4; // how far the core sits inside the finished slope
  for (const full of arms) {
    const arm = high ? full : { ...full, pts: full.pts.filter((_, i, a) => i % 2 === 0 || i === a.length - 1) };
    const rings = [
      ring(arm, half - 0.4, (crest) => crest - 1.6, 14), // hidden under the walkway
      ...[1, -6, CORE_FOOT].map((y) => ring(arm, half + (bw.crest - y) * bw.slope - bury, (crest) => Math.min(crest - 1.7, y), 14)),
    ];
    const n = rings[0].length;
    const base = pos.length / 3;
    rings.forEach((r) => r.forEach((p) => pos.push(...p)));
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i + 1 < n; i++) { const a = base + k * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
  }
  const core = new THREE.BufferGeometry();
  core.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  core.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1).map((v) => v / 9), 2));
  core.setIndex(idx); core.computeVertexNormals();
  const coreMat = mat.clone(); coreMat.onBeforeCompile = mat.onBeforeCompile; coreMat.color.set('#4a4841'); coreMat.side = THREE.DoubleSide;
  const coreMesh = new THREE.Mesh(core, coreMat); coreMesh.castShadow = coreMesh.receiveShadow = true; coreMesh.name = 'breakwater-core';
  group.add(coreMesh);

  const stones = layStone(ctx, group, arms, half, bw, mat);
  buildWalk(ctx, solid, arms, half);
  return stones;
}

/** Scatter the armour: biggest stones first, then fill what is left, like the real job. */
function layStone(ctx, group, arms, half, bw, mat) {
  const r = rng(4021);
  const high = ctx.high;
  const cosA = bw.slope / Math.hypot(1, bw.slope), sinA = 1 / Math.hypot(1, bw.slope);
  const yLow = high ? -5.8 : -4.6;
  const cell = 7, grid = new Map(), placed = [];
  const key = (x, z) => Math.floor(x / cell) * 4096 + Math.floor(z / cell);
  const free = (p, rad, snug) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = grid.get(key(p.x + i * cell, p.z + j * cell));
      if (list) for (const o of list) { const a = p.x - o.x, b = p.y - o.y, c = p.z - o.z, d = (rad + o.r) * snug; if (a * a + b * b + c * c < d * d) return false; }
    }
    return true;
  };
  const passes = high ? [[3.3, 0.5, 0.8], [2.6, 0.5, 0.78], [2.0, 0.4, 0.76], [1.55, 0.25, 0.76]] : [[4.0, 0.4, 0.82], [3.2, 0.5, 0.8], [2.5, 0.3, 0.8]];
  for (const [r0, dr, snug] of passes) for (const arm of arms) {
    const slopeLen = (bw.crest - yLow) / sinA;
    const roundArea = Math.PI * (half + (slopeLen * cosA) / 2) * slopeLen;
    const sideArea = arm.length * slopeLen * 2;
    const tries = Math.round(((roundArea + sideArea) / (r0 * r0)) * (high ? 2.2 : 1.8));
    for (let k = 0; k < tries; k++) {
      const rad = r0 + (r() - 0.5) * 2 * dr;
      let x, z, ox, oz, crest;
      const d = r() * slopeLen;
      if (r() < roundArea / (roundArea + sideArea)) {
        const f = arm.headAngle + (r() - 0.5) * Math.PI;
        ox = Math.cos(f); oz = Math.sin(f); x = arm.end.x; z = arm.end.z; crest = bw.crest;
      } else {
        const s = r() * arm.length, a = arm.at(s), side = r() < 0.5 ? 1 : -1;
        ox = a.nx * side; oz = a.nz * side; x = a.x; z = a.z; crest = arm.crest(s);
      }
      const off = half + d * cosA;
      // Near the shore the crest is lower, so the same offset sits on lower ground.
      const y = Math.min(bw.crest - d * sinA, crest - 0.9 * rad + (off - half) * 0.12);
      if (y < yLow || off < half + rad * 1.12) continue;
      const sink = rad * 0.34; // bedded into the layer below
      const p = { x: x + ox * (off - sink * sinA), y: y - sink * cosA, z: z + oz * (off - sink * sinA), r: rad };
      if (p.z < rad * 1.25 + 0.6) continue; // nothing through the quay wall
      if (!free(p, rad, snug)) continue;
      const c = key(p.x, p.z); if (!grid.has(c)) grid.set(c, []);
      grid.get(c).push(p); placed.push(p);
    }
  }

  // Each stone gets a shape, a pose and a tone once. It is drawn from the plain
  // shape until the camera is close, then from the worn one.
  const seeds = high ? [5, 18, 43, 62] : [8, 18, 62], K = seeds.length;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  const reach = high ? 62 : 34, room = high ? 150 : 30;
  const sets = seeds.map((seed, i) => {
    const mine = placed.filter((_, k) => k % K === i);
    const make = (fine, n) => { const mesh = new THREE.InstancedMesh(stone(seed, fine), mat, n); mesh.castShadow = high; mesh.receiveShadow = true; mesh.name = `breakwater-stone-${fine ? 'near' : 'far'}-${i}`; group.add(mesh); return mesh; };
    const far = make(false, mine.length), near = make(true, room);
    mine.forEach((p, k) => {
      e.set(r() * 6.28, r() * 6.28, r() * 6.28); q.setFromEuler(e);
      s.set(1.08 + r() * 0.2, 0.86 + r() * 0.24, 0.92 + r() * 0.26).multiplyScalar(p.r * 1.12);
      p.m = m.compose(v.set(p.x, p.y, p.z), q, s).clone();
      p.c = c.set(STONE[Math.floor(r() * STONE.length)]).multiplyScalar(0.86 + r() * 0.42).clone();
      far.setMatrixAt(k, p.m); far.setColorAt(k, p.c);
    });
    far.computeBoundingSphere();
    for (let k = 0; k < room; k++) near.setColorAt(k, c);
    near.count = 0; near.frustumCulled = false;
    return { mine, far, near };
  });
  const seen = new THREE.Vector3(1e9, 0, 0), gone = new THREE.Matrix4().makeScale(0, 0, 0);
  return {
    /** Swap stones between the two versions as the camera moves. Cheap: it runs every few steps, not every frame. */
    update() {
      const cam = ctx.camera.position;
      if (cam.distanceToSquared(seen) < 64) return;
      seen.copy(cam);
      for (const { mine, far, near } of sets) {
        const close = [];
        let moved = false;
        mine.forEach((p, k) => {
          const d = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2, was = !!p.near;
          p.near = d < reach * reach;
          if (p.near) { p.d = d; close.push(p); p.k = k; }
          if (was !== p.near) { far.setMatrixAt(k, p.near ? gone : p.m); moved = true; }
        });
        if (close.length > room) { // more than there is room for: the nearest win
          close.sort((a, b) => a.d - b.d);
          for (const p of close.splice(room)) { p.near = false; far.setMatrixAt(p.k, p.m); moved = true; }
        }
        close.forEach((p, k) => { near.setMatrixAt(k, p.m); near.setColorAt(k, p.c); });
        if (moved) far.instanceMatrix.needsUpdate = true;
        if (moved || near.count !== close.length) { near.count = close.length; near.visible = close.length > 0; near.instanceMatrix.needsUpdate = near.instanceColor.needsUpdate = true; }
      }
    },
  };
}

/** The pale walkway, its wave wall, low lights and lifebuoys. */
function buildWalk(ctx, solid, arms, half) {
  const base = '#d5d0c4';
  const r = rng(91);
  for (const arm of arms) {
    const { pts, sea, end } = arm;
    // a frame is a place on the centre line plus the sideways direction, +u towards the sea
    // wallK lets the wave wall rise out of the deck instead of starting as a blunt end
    const frames = (ctx.high ? pts : pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1)).map((p) => ({ x: p.x, y: arm.crest(p.s), z: p.z, ux: p.nx * sea, uz: p.nz * sea, s: p.s, wallK: smooth((p.s - 34) / 40) }));
    const put = (f, u, y) => [f.x + f.ux * u, f.y + y, f.z + f.uz * u];
    const deck = [[-half, -3.2], [-half, 0.32], [-half + 0.12, 0.45], [-half + 0.9, 0.45], [-half + 1, 0.32], [-half + 1, 0], [half - 0.25, 0], [half, -0.25], [half, -3.2]];
    const wall = [[half - 2.3, 0], [half - 2.05, 3.05], [half - 1.85, 3.3], [half - 0.32, 3.3], [half - 0.2, 3.05], [half - 0.62, 2.45], [half - 0.78, 1.5], [half - 0.5, 0]];
    const strip = (profile, a, b, col, ka = 1, kb = 1) => {
      for (let k = 0; k + 1 < profile.length; k++) {
        const [u0, y0] = profile[k], [u1, y1] = profile[k + 1];
        const q = [put(a, u0, y0 * ka), put(b, u0, y0 * kb), put(b, u1, y1 * kb), put(a, u1, y1 * ka)];
        // which way round the corners go depends on which side of the line the sea is
        if (arm.sea === 1) solid.quad(q[3], q[2], q[1], q[0], col); else solid.quad(q[0], q[1], q[2], q[3], col);
      }
    };
    for (let i = 0; i + 1 < frames.length; i++) {
      const col = tone(base, 0.94 + r() * 0.09); // each pour cures a slightly different shade
      strip(deck, frames[i], frames[i + 1], col);
      if (frames[i + 1].wallK > 0) strip(wall, frames[i], frames[i + 1], tone(base, 0.97 + r() * 0.06), frames[i].wallK, frames[i + 1].wallK);
    }
    // rounded head: turn the same sections about the end of the crest line
    const last = frames[frames.length - 1];
    const turn = (g) => { // g runs from the sea side (0) round to the basin side (π)
      const c = Math.cos(g), s2 = Math.sin(g);
      return { x: last.x, y: last.y, z: last.z, ux: last.ux * c + end.tx * s2, uz: last.uz * c + end.tz * s2, s: 0 };
    };
    const HN = ctx.high ? 18 : 12;
    const rim = [[0, 0], [half - 0.25, 0], [half, -0.25], [half, -3.2]];
    const kerb = [[half - 1, 0], [half - 1, 0.32], [half - 0.9, 0.45], [half - 0.12, 0.45], [half, 0.32], [half, -0.3]];
    for (let i = 0; i < HN; i++) {
      const a = turn((i / HN) * Math.PI), b = turn(((i + 1) / HN) * Math.PI);
      strip(rim, a, b, tone(base, 0.99));
      if (i < HN / 2) strip(wall, a, b, base); else strip(kerb, a, b, base);
    }
    // close the wave wall where it stops, half way round the head
    const stop = turn(Math.PI / 2), c = put(stop, half - 1.3, 1.6);
    for (let k = 0; k < wall.length; k++) {
      const p = put(stop, ...wall[k]), q = put(stop, ...wall[(k + 1) % wall.length]);
      if (arm.sea === 1) solid.quad(c, q, p, p, base); else solid.quad(c, p, q, q, base);
    }

    // Low lights set in the inner face of the wall: enough to walk by, no glare on the water.
    for (let s = 76; s < arm.length - 14; s += 46) {
      const a = arm.at(s), y = arm.crest(s), ux = a.nx * sea, uz = a.nz * sea, ry = Math.atan2(ux, uz);
      const lx = a.x + ux * (half - 2.28), lz = a.z + uz * (half - 2.28);
      solid.box(1.5, 0.3, 0.16, lx, y + 1.35, lz, '#ffe2b0', SURF.lamp, { ry });
      solid.box(1.74, 0.54, 0.12, lx + ux * 0.03, y + 1.35, lz + uz * 0.03, '#4d5557', SURF.steel, { ry });
      ctx.lamp({ x: a.x + ux * (half - 2.7), y: y + 1.3, z: a.z + uz * (half - 2.7), color: COLOR.lampWarm, size: 5, phase: 1, pool: 6.4, poolY: y, power: 0.8 });
    }
    // Lifebuoys on slim posts, basin side.
    for (let s = 150; s < arm.length - 60; s += 260) {
      const a = arm.at(s), y = arm.crest(s), ux = a.nx * sea, uz = a.nz * sea, ry = Math.atan2(ux, uz);
      const x = a.x - ux * (half - 0.5), z = a.z - uz * (half - 0.5);
      solid.box(0.28, 5.2, 0.28, x, y + 3, z, '#e8e4d8', SURF.paint, { ry });
      solid.box(2.5, 2.7, 0.16, x + ux * 0.2, y + 4.3, z + uz * 0.2, '#efe9dc', SURF.paint, { ry });
      solid.add(new THREE.TorusGeometry(0.88, 0.24, ctx.high ? 8 : 5, ctx.high ? 20 : 10), '#e2572b', SURF.paint, place(x + ux * 0.45, y + 4.25, z + uz * 0.45, ry));
    }
  }
}

/**
 * Entrance marks. ASSUMPTION: IALA Region A (Europe, Africa, most of Asia,
 * Australia), where a boat coming in from sea keeps red to port and green to
 * starboard. Region B (the Americas, Japan, Korea, the Philippines) swaps the
 * colours. The country is not fixed yet, so this is one constant.
 */
export const IALA_REGION = 'A';

export function buildEntrance(ctx, solid, flashes) {
  const { entrance, main, spur } = ctx.layout.breakwater;
  const heads = [
    { ...entrance.a, end: main[main.length - 1] },
    { ...entrance.b, end: spur[spur.length - 1] },
  ];
  // Heading in: from the open side towards the middle of the basin.
  const gap = { x: entrance.b.x - entrance.a.x, z: entrance.b.z - entrance.a.z };
  const L = Math.hypot(gap.x, gap.z);
  let inX = -gap.z / L, inZ = gap.x / L;
  const mid = entrance.mid, b = ctx.layout.basin;
  const cx = b.reduce((t, p) => t + p.x, 0) / b.length, cz = b.reduce((t, p) => t + p.z, 0) / b.length;
  if ((cx - mid.x) * inX + (cz - mid.z) * inZ < 0) { inX = -inX; inZ = -inZ; }
  // Which hand is a point on, for a boat heading along (dx, dz)? With x east and
  // z south, a boat heading west (−1, 0) has port to the south (+z).
  const isPort = (dx, dz, ox, oz) => dx * oz - dz * ox < 0;
  const red = { hull: COLOR.buoyRed, light: '#ff3b26' }, green = { hull: '#168a55', light: '#2dff8c' };
  const coloursFor = (port) => (port === (IALA_REGION === 'A') ? red : green);

  const y = ctx.layout.breakwater.crest;
  for (const h of heads) {
    const port = isPort(inX, inZ, h.x - mid.x, h.z - mid.z), c = coloursFor(port);
    tower(solid, h, y, c, ctx);
    ctx.lamp({ x: h.x, y: y + 21.6, z: h.z, color: c.light, size: 6, phase: 1, power: 0.28 });
    flashes.add({ x: h.x, y: y + 21.6, z: h.z, r: 0.62, glow: 34, color: c.light, period: 4, on: 0.9, offset: port ? 0 : 2, parent: ctx.land[1] });
    // small downlights so the tower is a shape at night, not only a light
    ctx.lamp({ x: h.x + h.end.tx * 2.6, y: y + 2.2, z: h.z + h.end.tz * 2.6, color: COLOR.lampWarm, size: 4, phase: 1, pool: 6.2, poolY: y, power: 0.7 });
  }

  // Lateral buoys, two pairs, on a short straight channel that opens towards the
  // sea. Wide enough for one boat in and one boat out to pass inside them.
  const out = Math.atan2(-inZ, -inX) + 0.12 * Math.sign(-inX), dx = Math.cos(out), dz = Math.sin(out);
  const buoys = [];
  [[80, 57], [185, 74]].forEach(([dist, halfWidth], i) => {
    for (const side of [-halfWidth, halfWidth]) {
      const ox = dz * side, oz = -dx * side;
      buoys.push({ x: mid.x + dx * dist + ox, z: mid.z + dz * dist + oz, port: isPort(-dx, -dz, ox, oz), i });
    }
  });
  const group = ctx.float[1];
  const made = [];
  for (const port of [true, false]) {
    const list = buoys.filter((q) => q.port === port);
    const mesh = new THREE.InstancedMesh(buoyParts(port, coloursFor(port).hull, ctx.high).geometry(), ctx.worksMat, list.length);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = port ? 'buoys-port' : 'buoys-starboard';
    group.add(mesh);
    list.forEach((q, k) => { q.mesh = mesh; q.k = k; q.flash = flashes.add({ x: q.x, y: 11, z: q.z, r: 0.36, glow: 15, color: coloursFor(port).light, period: 3, on: 0.5, offset: q.i * 0.7 + (port ? 0 : 1.5), parent: group }); });
    made.push(...list);
  }
  const mo = {}, m = new THREE.Matrix4(), e = new THREE.Euler(), qn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), top = new THREE.Vector3(), v = new THREE.Vector3();
  return {
    update(dt, t) {
      for (const b2 of made) {
        ctx.motion(b2.x, b2.z, t, mo);
        // a buoy leans with the slope but its keel weight holds it back, and it nods slowly on its chain
        e.set(mo.sz * 1.4 + Math.sin(t * 1.1 + b2.x) * 0.035, 0, -mo.sx * 1.4 + Math.cos(t * 0.9 + b2.z) * 0.035);
        qn.setFromEuler(e);
        b2.mesh.setMatrixAt(b2.k, m.compose(v.set(b2.x, mo.y, b2.z), qn, one));
        b2.mesh.instanceMatrix.needsUpdate = true;
        top.set(0, 11.15, 0).applyMatrix4(m);
        flashes.move(b2.flash, top.x, top.y, top.z);
      }
    },
  };
}

/** A slim 24 ft light: round steel column, gallery, lantern. */
function tower(P, h, y, c, ctx) {
  const { x, z } = h, seg = ctx.high ? 28 : 16;
  const pale = '#ece8dc', dark = '#3c4446';
  P.cyl(3.1, 2.9, 0.9, x, y, z, '#cfcabd', SURF.concrete, seg);
  P.cyl(2.35, 2.2, 0.5, x, y + 0.9, z, '#bdb8ab', SURF.concrete, seg);
  P.cyl(1.7, 1.12, 16.6, x, y + 1.4, z, c.hull, SURF.paint, seg);
  P.cyl(1.78, 1.76, 0.5, x, y + 1.4, z, pale, SURF.paint, seg);
  // gallery on a flared collar
  P.cyl(1.12, 2.35, 0.9, x, y + 17.6, z, c.hull, SURF.paint, seg);
  P.cyl(2.45, 2.45, 0.22, x, y + 18.5, z, pale, SURF.paint, seg);
  const n = 12;
  for (let i = 0; i < n; i++) { const f = (i / n) * 6.283; P.rod([x + Math.cos(f) * 2.3, y + 18.7, z + Math.sin(f) * 2.3], [x + Math.cos(f) * 2.3, y + 21.9, z + Math.sin(f) * 2.3], 0.05, pale, SURF.paint, 5); }
  for (const hh of [20.2, 21.9]) P.add(new THREE.TorusGeometry(2.3, 0.065, 6, seg), pale, SURF.paint, place(x, y + hh, z, 0, 1, Math.PI / 2));
  // lantern: base, glazed ring with slim bars, cap and vent
  P.cyl(0.95, 0.95, 1.1, x, y + 18.7, z, c.hull, SURF.paint, seg);
  P.cyl(1.02, 1.02, 0.12, x, y + 19.8, z, pale, SURF.paint, seg);
  P.cyl(0.34, 0.34, 0.5, x, y + 19.9, z, dark, SURF.steel, 12);
  for (let i = 0; i < 8; i++) { const f = (i / 8) * 6.283; P.rod([x + Math.cos(f) * 0.94, y + 19.9, z + Math.sin(f) * 0.94], [x + Math.cos(f) * 0.94, y + 22.7, z + Math.sin(f) * 0.94], 0.045, pale, SURF.paint, 4); }
  P.cyl(1.2, 1.12, 0.2, x, y + 22.7, z, pale, SURF.paint, seg);
  P.cyl(1.1, 0.2, 0.75, x, y + 22.9, z, c.hull, SURF.paint, seg);
  P.cyl(0.16, 0.16, 0.45, x, y + 23.6, z, pale, SURF.paint, 8);
  // door and ladder face the walkway
  const bx = -h.end.tx, bz = -h.end.tz, ry = Math.atan2(bx, bz);
  P.box(1.7, 4.7, 0.5, x + bx * 1.42, y + 3.8, z + bz * 1.42, pale, SURF.paint, { ry, c: 0.08 });
  P.box(1.35, 4.2, 0.2, x + bx * 1.66, y + 3.75, z + bz * 1.66, dark, SURF.paint, { ry });
  const sx = bz, sz = -bx;
  for (const e of [-0.5, 0.5]) P.rod([x + bx * 1.72 + sx * e, y + 7.2, z + bz * 1.72 + sz * e], [x + bx * 2.4 + sx * e, y + 21.6, z + bz * 2.4 + sz * e], 0.05, pale, SURF.paint, 5);
  for (let k = 0; k < 13; k++) { const t = k / 14.4, o = 1.72 + 0.68 * t; P.rod([x + bx * o - sx * 0.5, y + 7.5 + k, z + bz * o - sz * 0.5], [x + bx * o + sx * 0.5, y + 7.5 + k, z + bz * o + sz * 0.5], 0.035, pale, SURF.paint, 4); }
  for (const k of [0.04, 0.34, 0.64, 0.94]) for (const e of [-0.5, 0.5]) { // brackets hold the ladder off the column
    const yy = y + 7.2 + 14.4 * k, o = 1.72 + 0.68 * k, rad = 1.7 - 0.58 * Math.min(1, (yy - y - 1.4) / 16.6);
    P.rod([x + bx * rad * 0.8 + sx * e, yy, z + bz * rad * 0.8 + sz * e], [x + bx * o + sx * e, yy, z + bz * o + sz * e], 0.045, pale, SURF.paint, 4);
  }
  for (const yy of [7, 12.6]) P.cyl(1.7 - 0.035 * (yy - 1.4) + 0.05, 1.7 - 0.035 * (yy - 1.2) + 0.05, 0.22, x, y + yy, z, c.hull, SURF.paint, seg); // joint flanges, for scale
}

/** Pillar buoy: float, open tower, topmark (can for port, cone for starboard), lantern on top at 11 ft. */
function buoyParts(port, color, high) {
  const P = new Parts(), seg = high ? 24 : 14, dark = '#33393a';
  P.cyl(1.7, 2.9, 1.0, 0, -2.0, 0, dark, SURF.rubber, seg);
  P.cyl(2.9, 2.9, 1.7, 0, -1.0, 0, color, SURF.paint, seg);
  P.cyl(2.9, 2.35, 0.55, 0, 0.7, 0, color, SURF.paint, seg);
  P.add(new THREE.TorusGeometry(2.9, 0.16, high ? 6 : 4, seg), dark, SURF.rubber, place(0, 0.35, 0, 0, 1, Math.PI / 2));
  P.cyl(0.9, 0.9, 0.35, 0, 1.2, 0, dark, SURF.steel, 12);
  for (let i = 0; i < 4; i++) {
    const f = (i / 4) * 6.283 + 0.785, a = [Math.cos(f) * 1.75, 1.2, Math.sin(f) * 1.75], b = [Math.cos(f) * 0.55, 7.4, Math.sin(f) * 0.55];
    P.rod(a, b, 0.11, color, SURF.paint, 6);
    const g = f + 1.571, a2 = [Math.cos(g) * 1.36, 3.2, Math.sin(g) * 1.36], a1 = [Math.cos(f) * 1.36, 3.2, Math.sin(f) * 1.36];
    P.rod(a1, a2, 0.07, color, SURF.paint, 5);
  }
  // radar reflector panels fill the upper tower so the colour reads from far away
  P.box(1.7, 2.6, 0.08, 0, 5.5, 0, color, SURF.paint); P.box(0.08, 2.6, 1.7, 0, 5.5, 0, color, SURF.paint);
  P.cyl(0.85, 0.85, 0.16, 0, 7.4, 0, color, SURF.paint, 14);
  P.cyl(0.1, 0.1, 3.4, 0, 7.5, 0, dark, SURF.steel, 6);
  if (port) P.cyl(0.72, 0.72, 1.5, 0, 8.6, 0, color, SURF.paint, 18); else P.cyl(0.9, 0.02, 1.7, 0, 8.5, 0, color, SURF.paint, 18);
  P.cyl(0.3, 0.3, 0.22, 0, 10.7, 0, dark, SURF.steel, 10);
  // lifting eyes
  for (const e of [-1, 1]) P.add(new THREE.TorusGeometry(0.28, 0.07, high ? 6 : 4, high ? 10 : 6), dark, SURF.steel, place(e * 2.1, 1.45, 0));
  return P;
}
