// Everything you walk or drive on: the land plate with its beaches and hills,
// the quay wall, the promenade, paths, roads and the car park. Also the street
// furniture that belongs to those places.

import * as THREE from '../../vendor/three.bundle.min.js';
import { SHADE, clamp, lerp, smooth, rng } from './shore-kit.js';
import { COLOR } from './materials.js';

/** Height to ask for a light pool on the paving. lamps.js lifts pools by 0.12 ft and draws them
 *  slightly forward, which would wash over the feet of chairs and posts, so ask a little lower. */
export const POOL = 3.91;

// ---- Terrain ---------------------------------------------------------------

const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth value noise, 0 to 1. */
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j;
  const u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), w);
}

/**
 * The lie of the land. Inside the quay the plate is dead flat; to either side a
 * natural shore bends away and the ground climbs gently inland.
 */
export function makeTerrain(ctx) {
  const { x0: qx0, x1: qx1 } = ctx.layout.bounds;
  const flat = ctx.quayY - 0.12; // grass sits just under paving, so edges read
  const span = qx1 - qx0;
  // Offsets from the quay ends; positive z is out to sea.
  const west = [[0, 0], [90, -6], [230, -52], [410, -128], [640, -190], [880, -176], [1240, -40], [1640, 120], [2060, 60], [2700, -420]];
  const east = [[0, 0], [100, -10], [250, -66], [450, -150], [700, -214], [980, -190], [1350, -70], [1800, 70], [2250, 0], [2900, -420]];
  const along = (pts, d) => {
    if (d <= 0) return 0;
    for (let i = 0; i < pts.length - 1; i++) if (d <= pts[i + 1][0]) return lerp(pts[i][1], pts[i + 1][1], smooth(pts[i][0], pts[i + 1][0], d));
    return pts[pts.length - 1][1];
  };
  const coast = (x) => (x < qx0 ? along(west, qx0 - x) : x > qx1 ? along(east, x - qx1) : 0);
  // The coastline is bent into the grid, so beaches stay smooth on few vertices.
  const bend = (d) => 1 - smooth(120, 1100, d);
  const zOf = (x, d) => coast(x) * bend(Math.max(0, d)) - d;
  /** Height at a distance d inland of the waterline. */
  function heightD(x, d) {
    const inQuay = x >= qx0 && x <= qx1;
    const z = zOf(x, d);
    if (inQuay && d < 0.6) return -18;
    let y = flat;
    if (!inQuay) {
      const out = Math.min(1, (x < qx0 ? qx0 - x : x - qx1) / 60);
      if (d <= 0) return Math.max(-18, d * 0.13 - (d < -40 ? (-d - 40) * 0.05 : 0));
      const dune = smooth(16, 58, d) * (1 - smooth(70, 170, d)) * (1.2 + 3.4 * noise(x / 46, z / 38)) * out;
      y = flat * Math.pow(smooth(-14, 62, d) * 1.02 - 0.02, 1.0) - flat * (1 - smooth(0, 14, d)) * smooth(-14, 62, 0) + dune;
      y += smooth(120, 520, d) * smooth(60, 420, x < qx0 ? qx0 - x : x - qx1) * (5 + 14 * noise(x / 260, z / 220));
    }
    const back = -z;
    y += smooth(470, 1250, back) * (13 + 26 * noise(x / 420 + 3, z / 380)) + smooth(1100, 3000, back) * (60 + 170 * noise(x / 900 + 9, z / 800));
    return y;
  }
  const dOf = (x, z) => { let d = -z; for (let i = 0; i < 6; i++) d = coast(x) * bend(Math.max(0, d)) - z; return d; };
  const height = (x, z) => heightD(x, dOf(x, z));
  return { height, heightD, zOf, dOf, coast, flat, qx0, qx1, span };
}

/** Grass seen from standing height: thousands of short strokes, dark at the root and pale at the tip. */
export function bladeTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), r = rng(404);
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 15000; i++) {
    const x = r() * size, y = r() * size, a = -1.57 + (r() - 0.5) * 2.2, l = 7 + r() * 15, v = Math.round(70 + Math.pow(r(), 1.3) * 185);
    g.strokeStyle = `rgba(${v},${v},${v},.62)`; g.lineWidth = 0.9 + r() * 1.1;
    // Strokes that cross an edge are drawn on both sides, so the tile has no seam.
    for (const ox of [0, x > size / 2 ? -size : size]) for (const oy of [0, y > size / 2 ? -size : size]) {
      if ((ox && Math.abs(x + ox - (ox < 0 ? 0 : size)) > 24) || (oy && Math.abs(y + oy - (oy < 0 ? 0 : size)) > 24)) continue;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

function terrainMesh(kit, terrain) {
  const { ctx } = kit;
  const { qx0, qx1, zOf, heightD } = terrain;
  const step = ctx.high ? 15 : 26;
  const xs = [];
  for (let x = qx0; x < qx1 - 1; x += step) xs.push(x);
  xs.push(qx1);
  for (const [from, dir, reach] of [[qx0, -1, 2750], [qx1, 1, 2950]]) {
    let d = 0.4, s = step * 0.6;
    while (d < reach) { xs.push(from + dir * d); d += s; s *= ctx.high ? 1.075 : 1.13; }
  }
  xs.sort((a, b) => a - b);
  const ds = ctx.high ? [-420, -260, -170, -110, -70, -42, -24, -12, -4, 0, 0.7, 4, 9, 15, 22, 30, 39, 49, 60, 74, 92, 114] : [-420, -240, -130, -70, -30, -10, 0, 0.7, 8, 18, 30, 44, 62, 90, 120];
  for (let d = ds[ds.length - 1] + (ctx.high ? 26 : 44), s = ctx.high ? 26 : 44; d < 3400; d += s) { ds.push(d); if (d > 420) s *= ctx.high ? 1.1 : 1.17; }

  const pos = [], colr = [], idx = [];
  const c = new THREE.Color(), t = new THREE.Color();
  const C = Object.fromEntries(Object.entries({ wet: '#a98f66', sand: COLOR.sand, dune: '#b5a873', meadow: SHADE.meadow, mown: SHADE.mown, wood: '#5b6b41', straw: '#bba768', field: '#93994f', bed: '#5f6a5c' }).map(([k, h]) => [k, new THREE.Color(h)]));
  for (const d of ds) for (const x of xs) {
    const z = zOf(x, d), y = heightD(x, d);
    pos.push(x, y, z);
    const inQuay = x >= qx0 && x <= qx1;
    const n = noise(x / 70 + 5, z / 60);
    // Sand and dune colours reach a little way in behind the ends of the quay.
    const shoreward = inQuay ? 1 - smooth(0, 95, Math.min(x - qx0, qx1 - x) + 30 * n) : 1;
    c.copy(d < 0 ? C.bed : C.wet).lerp(C.sand, smooth(-2, 9, inQuay ? 30 : d)).lerp(C.dune, smooth(26, 58, d + 14 * n)).lerp(C.meadow, smooth(80, 190, d + 40 * n));
    if (inQuay) { t.copy(C.meadow).lerp(C.mown, smooth(-90, 20, x) * (1 - smooth(700, 820, x)) * (1 - smooth(380, 520, d))); c.lerp(t, 1 - shoreward); }
    if (d > 380) {
      // Fields in long strips across the hills, darker where the woods are.
      const f = hash(Math.floor((x + z * 0.35) / 210), Math.floor((z - x * 0.2) / 170));
      t.copy(f < 0.36 ? C.straw : f < 0.72 ? C.field : C.meadow).lerp(C.wood, smooth(0.5, 0.75, noise(x / 230 + 3, z / 160)) * 0.8);
      c.lerp(t, smooth(400, 640, d));
      c.lerp(C.wood, smooth(1500, 2600, d) * 0.6);
    }
    colr.push(c.r, c.g, c.b);
  }
  const w = xs.length;
  for (let j = 0; j < ds.length - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, b = a + 1, e = a + w, f = e + 1;
    idx.push(a, b, f, a, f, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The 18 ft drop behind the quay wall would drag its neighbours' normals down.
  for (let i = 0; i < pos.length / 3; i++) if (pos[i * 3] >= qx0 - 1 && pos[i * 3] <= qx1 + 1 && pos[i * 3 + 2] > -60) g.attributes.normal.setXYZ(i, 0, 1, 0);

  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 24 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDetail = { value: ctx.mats.tex.grass }; s.uniforms.uBlade = { value: kit.blades };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uDetail; uniform sampler2D uBlade;
      float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float far=clamp(length(vViewPosition)/900.,0.,1.);
        float grassy=smoothstep(-.03,.03,vColor.g-vColor.r*.86);
        float a=vn(vW.xz*.021), b=vn(vW.xz*.11+7.), e=vn(vW.xz*.55);
        float blades=mix(texture2D(uDetail,vW.xz*.11).r*.62+texture2D(uDetail,vW.zx*.031+.3).r*.38,.86,far*.8);
        vec3 c0=diffuseColor.rgb;
        c0=mix(c0,c0*vec3(1.34,1.16,.86),smoothstep(.42,.86,a*.6+b*.4)*grassy*.75);
        // Close to, individual blades and patches of clover; far off, only broad tone.
        float close=1.-smoothstep(20.,170.,length(vViewPosition));
        float fine=texture2D(uBlade,vW.xz*.155).r*.6+texture2D(uBlade,vW.zx*.071+.4).r*.4, clover=smoothstep(.62,.82,vn(vW.xz*.9+31.))*smoothstep(.45,.7,b);
        c0*=mix(1.,.62+.5*blades,mix(.35,1.,grassy));
        c0*=mix(1.,.28+1.36*fine,mix(.35,1.,close)*mix(.22,1.,grassy));
        c0*=1.+(1.-grassy)*close*.05*sin(vW.x*1.9+vW.z*3.1+vn(vW.xz*.35)*9.); // wind ripples in the sand
        c0=mix(c0,c0*vec3(.72,.86,.7),clover*close*grassy*.7);
        c0*=.86+.2*b+.1*e*(1.-far);
        diffuseColor.rgb=c0*1.12; }`);
  };
  m.customProgramCacheKey = () => 'shore-terrain';
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'shore-terrain';
  mesh.receiveShadow = true;
  ctx.land[1].add(mesh);
}

// ---- Paving helpers --------------------------------------------------------

/** A path or road that follows points, optionally draped on the terrain. */
function ribbon(kit, p, key, pts, width, y, color, { drape = null, lift = 0.25, uvLen = null } = {}) {
  const L = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l, h = width / 2;
    const q = [pts[i][0] + nx * h, pts[i][1] + nz * h], r = [pts[i][0] - nx * h, pts[i][1] - nz * h];
    const at = (s) => (drape ? Math.max(drape(s[0], s[1]), drape(pts[i][0], pts[i][1])) + lift : y);
    L.push([[q[0], at(q), q[1]], [r[0], at(r), r[1]], l]);
  }
  let run = 0;
  for (let i = 0; i < n - 1; i++) {
    const [a, b] = L[i], [c, d] = L[i + 1];
    const len = Math.hypot(c[0] - a[0], c[2] - a[2]);
    // corners in the order that faces up
    kit.quad(p, key, b, a, c, d, color, uvLen ? [[0, run / uvLen], [width / uvLen, run / uvLen], [width / uvLen, (run + len) / uvLen], [0, (run + len) / uvLen]] : undefined);
    run += len;
  }
  return L;
}

const curve = (ctrl, step = 14) => {
  const c = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  return c.getSpacedPoints(Math.max(2, Math.ceil(c.getLength() / step))).map((q) => [q.x, q.z]);
};

/** A kerb around a rectangle, open at the listed sides. */
function kerbRect(kit, p, x0, z0, x1, z1, { w = 0.5, h = 0.42, y = 4, color = SHADE.kerb, skip = '' } = {}) {
  const top = y + h, bot = y - 0.4;
  if (!skip.includes('s')) kit.block(p, 'matte', x0 - w, bot, z1, x1 + w, top, z1 + w, color, 'b');
  if (!skip.includes('n')) kit.block(p, 'matte', x0 - w, bot, z0 - w, x1 + w, top, z0, color, 'b');
  if (!skip.includes('w')) kit.block(p, 'matte', x0 - w, bot, z0, x0, top, z1, color, 'b');
  if (!skip.includes('e')) kit.block(p, 'matte', x1, bot, z0, x1 + w, top, z1, color, 'b');
}

// ---- Furniture -------------------------------------------------------------

/** A slatted timber bench, 7 ft long, facing +z. */
export function bench(kit, p, x, z, ry) {
  kit.place(x, 4, z, ry, () => {
    for (const s of [-2.6, 2.6]) {
      kit.block(p, 'matte', s - 0.12, 0, -0.75, s + 0.12, 1.35, 0.75, SHADE.metal, 'b');
      kit.quad(p, 'matte', [s - 0.1, 1.35, -0.6], [s + 0.1, 1.35, -0.6], [s + 0.1, 2.75, -1.0], [s - 0.1, 2.75, -1.0], SHADE.metal);
      kit.quad(p, 'matte', [s + 0.1, 1.35, -0.75], [s - 0.1, 1.35, -0.75], [s - 0.1, 2.75, -1.12], [s + 0.1, 2.75, -1.12], SHADE.metal);
    }
    for (let i = 0; i < 4; i++) kit.block(p, 'matte', -3.5, 1.36, -0.72 + i * 0.4, 3.5, 1.52, -0.4 + i * 0.4, i % 2 ? '#b0804e' : '#a87846');
    for (let i = 0; i < 3; i++) kit.block(p, 'matte', -3.5, 1.78 + i * 0.36, -0.86 - i * 0.1, 3.5, 2.04 + i * 0.36, -0.74 - i * 0.1, i % 2 ? '#b0804e' : '#a87846');
  });
}

/** A slim promenade light: a tapered post with a flat head reaching over the walk. */
export function lampPost(kit, p, x, z, dir = 1, h = 14.5) {
  const y = 4, zh = z + dir * 1.9;
  kit.bar(p, 'matte', [x, y, z], [x, y + 0.5, z], 0.34, SHADE.metal, 8);
  kit.bar(p, 'matte', [x, y + 0.4, z], [x, y + h, z], 0.19, SHADE.metal, 6, 0.12);
  kit.block(p, 'matte', x - 0.13, y + h - 0.12, Math.min(z - dir * 0.2, zh + dir * 1.1), x + 0.13, y + h + 0.05, Math.max(z - dir * 0.2, zh + dir * 1.1), SHADE.metal);
  kit.block(p, 'matte', x - 0.42, y + h - 0.2, zh - 1.1, x + 0.42, y + h - 0.05, zh + 1.1, SHADE.metal);
  kit.block(p, 'lamp', x - 0.32, y + h - 0.27, zh - 0.95, x + 0.32, y + h - 0.19, zh + 0.95, '#ffffff', 't');
  kit.lamp({ x, y: y + h - 0.35, z: zh, size: 6.5, color: COLOR.lampWarm, pool: 19, poolY: POOL, phase: p, bake: 0.55, reach: 24 });
}

/** A long planter box with a clipped steel edge. Returns the soil rectangle for the planting. */
function planter(kit, p, x0, z0, x1, z1, h = 1.5, color = '#8d6a49') {
  kit.block(p, 'slat', x0, 3.9, z0, x1, 4 + h, z1, color, 'bt');
  kit.block(p, 'matte', x0 + 0.25, 4 + h - 0.3, z0 + 0.25, x1 - 0.25, 4 + h - 0.22, z1 - 0.25, '#4e3f30', 'bnsew');
  const m = SHADE.metal;
  for (const q of [[x0 - 0.05, z0 - 0.05, x1 + 0.05, z0 + 0.25], [x0 - 0.05, z1 - 0.25, x1 + 0.05, z1 + 0.05], [x0 - 0.05, z0 + 0.25, x0 + 0.25, z1 - 0.25], [x1 - 0.25, z0 + 0.25, x1 + 0.05, z1 - 0.25]]) kit.block(p, 'matte', q[0], 4 + h - 0.1, q[1], q[2], 4 + h + 0.06, q[3], m);
  return { x0: x0 + 0.5, z0: z0 + 0.5, x1: x1 - 0.5, z1: z1 - 0.5, y: 4 + h - 0.25 };
}

// ---- The quay --------------------------------------------------------------

function quayWall(kit, plan) {
  const { ctx } = kit;
  const { x0, x1 } = ctx.layout.bounds;
  const r = rng(41);
  // Wall face in panels; colour tells the tide line before any shader does.
  const bands = [[3.0, 0.5, '#bdb6a6'], [0.5, -0.6, '#8b8776'], [-0.6, -4.4, '#565b4a'], [-4.4, -16, '#39423f']];
  const panel = 24;
  for (let x = x0; x < x1 - 0.1; x += panel) {
    const e = Math.min(x + panel, x1), j = 0.96 + r() * 0.08;
    for (const [top, bot, c] of bands) kit.quad(1, 'matte', [x + 0.12, bot, 0], [e - 0.12, bot, 0], [e - 0.12, top, 0], [x + 0.12, top, 0], new THREE.Color(c).multiplyScalar(j));
    kit.quad(1, 'matte', [e - 0.12, -16, -0.02], [e + 0.12, -16, -0.02], [e + 0.12, 3, -0.02], [e - 0.12, 3, -0.02], '#3d3d36');
  }
  // Returns at both ends, where the wall meets the beach.
  for (const [x, s] of [[x0, -1], [x1, 1]]) {
    kit.block(1, 'matte', Math.min(x, x + s * 1.6), -8, -64, Math.max(x, x + s * 1.6), 3.0, 0, '#aaa392', 'b');
    for (let z = -64; z < -2; z += 7.9) kit.block(1, 'matte', x - 1.1 + s * 0.8, 2.95, z + 0.03, x + 1.1 + s * 0.8, 4.05, Math.min(z + 7.87, -2.4), SHADE.cope, 'b');
  }
  // Cope stones: 6.4 ft long, chamfered on the water side, a dark joint between.
  const L = 6.4;
  kit.block(1, 'matte', x0 - 1, 2.6, -2.35, x1 + 1, 3.9, -0.1, '#6f6a5e', 'nb');
  for (let x = x0 - 1.8; x < x1 + 1.7; x += L) {
    const e = Math.min(x + L, x1 + 1.8) - 0.07, c = new THREE.Color(SHADE.cope).multiplyScalar(0.93 + r() * 0.1);
    kit.prism(1, 'matte', [[2.95, -2.4], [4.06, -2.4], [4.06, 0.2], [3.86, 0.42], [3.05, 0.42], [2.95, 0.34]].reverse(), x, e, c, false);
  }
  // Timber fendering between the gates, clear of the launch lane and the boat lift.
  const clear = [...plan.gates.map((g) => [g, 7]), [ctx.layout.land.launch.x, 22], [ctx.layout.land.lift.x, 20]];
  const free = (x, pad = 0) => clear.every(([c, w]) => Math.abs(x - c) > w + pad);
  const dark = ['#5f4a37', '#6a533d', '#574433'];
  const pitch = 12;
  let runStart = null;
  const endRun = (x) => { if (runStart !== null && x - runStart > 3) for (const y of [2.05, -0.9]) kit.block(1, 'matte', runStart - 1, y - 0.45, 0.05, x + 1, y + 0.45, 0.6, '#64503c', 'n'); runStart = null; };
  for (let x = x0 + 34; x < x1 - 34; x += pitch) {
    if (!free(x)) { endRun(x - pitch); continue; }
    if (runStart === null) runStart = x;
    kit.block(1, 'matte', x - 0.5, -8, 0.55, x + 0.5, 3.35, 1.4, dark[Math.floor(r() * 3)], 'nb');
    kit.block(1, 'matte', x - 0.56, 3.35, 0.5, x + 0.56, 3.45, 1.46, '#3b3f3f', 'nb');
  }
  endRun(x1 - 34);
  // Ladders, painted so a swimmer can find them.
  for (let x = x0 + 70; x < x1 - 60; x += 118) {
    if (!free(x, 6)) continue;
    const lx = x + 5.2;
    for (const s of [-0.75, 0.75]) {
      kit.bar(1, 'matte', [lx + s, -7, 0.95], [lx + s, 5.6, 0.95], 0.09, COLOR.yellow, 5);
      kit.bar(1, 'matte', [lx + s, 5.6, 0.95], [lx + s, 6.4, -0.1], 0.09, COLOR.yellow, 5);
      kit.bar(1, 'matte', [lx + s, 6.4, -0.1], [lx + s, 4.05, -0.7], 0.09, COLOR.yellow, 5);
    }
    for (let y = -6.5; y < 4; y += 1) kit.bar(1, 'matte', [lx - 0.75, y, 0.95], [lx + 0.75, y, 0.95], 0.07, COLOR.yellow, 4);
  }
}

function handrail(kit, p, key, x0, x1) {
  if (x1 - x0 < 10) return;
  const n = Math.max(2, Math.round((x1 - x0) / 6)), z = -1.15, y = 4.05;
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    kit.block(p, key, x - 0.05, y, z - 0.16, x + 0.05, y + 3.3, z + 0.12, SHADE.metal, 'b');
    if (kit.ctx.high) kit.block(p, key, x - 0.22, y, z - 0.28, x + 0.22, y + 0.06, z + 0.24, SHADE.metal, 'b');
  }
  for (const h of kit.ctx.high ? [0.55, 1.15, 1.75, 2.35, 2.9] : [0.8, 1.7, 2.6]) kit.bar(p, key, [x0, y + h, z], [x1, y + h, z], 0.025, '#8f9695', 3);
  kit.block(p, key, x0 - 0.35, y + 3.3, z - 0.27, x1 + 0.35, y + 3.44, z + 0.25, '#a9783f');
}

function bollard(kit, p, x, z) {
  kit.bar(p, 'matte', [x, 4.05, z], [x, 4.2, z], 0.62, '#2b3132', 10);
  kit.bar(p, 'matte', [x, 4.2, z], [x, 5.1, z], 0.36, '#2f3637', 10, 0.32);
  kit.bar(p, 'matte', [x, 5.1, z], [x, 5.45, z], 0.55, '#353c3d', 10, 0.45);
}

// ---- Promenade -------------------------------------------------------------

function promenade(kit, plan) {
  const { ctx } = kit;
  const P = ctx.layout.land.promenade, T = ctx.layout.land.terrace;
  const r = rng(77);
  const y = 4;
  // Three zones: edge band, wide walk, furniture strip. Cross bands every 24 ft.
  const zones = [[-6.2, -2.4, SHADE.settDark], [-18.6, -6.2, COLOR.paving], [-26, -18.6, SHADE.sett]];
  const band = 1.6, field = 22.4;
  for (let x = P.x0; x < P.x1 - 0.1; x += band + field) {
    const a = Math.min(x + band, P.x1), b = Math.min(a + field, P.x1);
    kit.tile(1, 'paving', x, -26, a, -2.4, y, '#8b7a5f');
    for (const [z0, z1, c] of zones) kit.tile(1, 'paving', a, z0, b, z1, y, new THREE.Color(c).multiplyScalar(0.96 + r() * 0.08));
  }
  // The quay goes on past the promenade: concrete apron for the working end.
  const lane = ctx.layout.land.lane, ex = ctx.layout.bounds.x1;
  for (const [a, b] of [[P.x1, lane.x0], [lane.x1, ex - 20]]) for (let x = a; x < b - 0.1; x += 20) kit.tile(1, 'matte', x + 0.05, -26, Math.min(x + 20, b) - 0.05, -2.4, y, new THREE.Color(COLOR.concrete).multiplyScalar(0.95 + r() * 0.08));
  kit.tile(1, 'matte', ctx.layout.bounds.x0, -26, P.x0, -2.4, y, '#c2baa6');
  // Under the apron joints and the lane, so no grass shows through.
  kit.tile(1, 'matte', P.x1, -26.2, ex - 20, -2.4, 3.93, '#77736a');

  // Rails between the gates. In front of the terrace the rail is its own piece,
  // because the phase 3 deck takes its place.
  const deck = plan.quayDeck;
  const stops = [P.x0 + 1, ...plan.gates.filter((g) => g > P.x0 && g < P.x1).flatMap((g) => [g - 13, g + 13]), P.x1 - 1];
  for (let i = 0; i < stops.length; i += 2) {
    const [a, b] = [stops[i], stops[i + 1]];
    if (deck.x0 > a && deck.x1 < b) { handrail(kit, 1, 'matte', a, deck.x0); handrail(kit, 1, 'matte', deck.x1, b); handrail(kit, 1, 'railgap', deck.x0 + 6, deck.x1 - 6); } else handrail(kit, 1, 'matte', a, b);
  }
  for (const g of plan.gates) for (const s of [-1, 1]) if (g < P.x1) bollard(kit, 1, g + s * 12.6, -3.6);
  for (let x = P.x1 + 18; x < ex - 40; x += 46) if (Math.abs(x - lane.cx) > 24 && Math.abs(x - ctx.layout.land.lift.x) > 24 && plan.gates.every((g) => Math.abs(g - x) > 13)) bollard(kit, 1, x, -3.6);

  // Lamps on the edge band; benches, planters and trees behind the walk.
  const nearGate = (x, w) => plan.gates.some((g) => Math.abs(g - x) < w);
  for (let x = P.x0 + 22; x < P.x1; x += 48) {
    // The docks module builds a gate with 13 ft wings at each pier; lamps step aside for it.
    const g = plan.gates.find((q) => Math.abs(q - x) < 15.5), lx = g === undefined ? x : g + (x < g ? -15.5 : 15.5);
    lampPost(kit, 1, lx, -4.6, -1); plan.solids.push([lx - 0.4, -5, lx + 0.4, -4.2, 1]);
  }
  const inTerrace = (x) => x > T.x0 - 3 && x < T.x1 + 3;
  let k = 0;
  for (let x = P.x0 + 12; x < P.x1 - 8; x += 24, k++) {
    if (nearGate(x, 10) || Math.abs(x - plan.spine.cx) < 17 || (x > T.x1 && x < ctx.layout.land.shop.x1 + 4)) continue;
    if (inTerrace(x)) { if (k % 2) { bench(kit, 1, x, -21.6, 0); plan.solids.push([x - 3.6, -23, x + 3.6, -20.6, 1]); } continue; }
    if (k % 2 === 0) {
      plan.trees.round.push({ x, z: -22.6, s: 0.62 + r() * 0.12, p: 1 });
      kit.block(1, 'matte', x - 2.6, 3.9, -25.2, x + 2.6, 4.03, -20, '#5a5247', 'b');
      kerbRect(kit, 1, x - 2.4, -25, x + 2.4, -20.2, { w: 0.25, h: 0.12, color: SHADE.metal });
      for (const s of [-1, 1]) if (!nearGate(x + s * 7.4, 9)) bench(kit, 1, x + s * 7.4, -21.8, 0);
      plan.solids.push([x - 11.2, -25.4, x + 11.2, -20.2, 1]);
    } else {
      const q = planter(kit, 1, x - 6.4, -25, x + 6.4, -21.2);
      plan.beds.push({ ...q, p: 1, n: 15, tall: 1 });
      plan.solids.push([x - 6.6, -25.2, x + 6.6, -21, 1]);
    }
  }
  // Bike racks: a row of steel hoops by the path from the car park.
  const bx = plan.spine.x0 - 20;
  for (let i = 0; i < 6; i++) {
    const x = bx + i * 2.6;
    kit.bar(1, 'matte', [x, 4, -29], [x, 6.7, -29], 0.08, SHADE.metalPale, 5);
    kit.bar(1, 'matte', [x, 6.7, -29], [x, 6.7, -31.4], 0.08, SHADE.metalPale, 5);
    kit.bar(1, 'matte', [x, 6.7, -31.4], [x, 4, -31.4], 0.08, SHADE.metalPale, 5);
    if (i % 5 !== 3) bicycle(kit, x + 0.55, -30.2, ['#2c5d73', '#b9513c', '#d9d2c0', '#3d4a42', '#c79a3c'][i % 5]);
  }
  kit.tile(1, 'matte', bx - 2, -33, bx + 16, -26, 4.0, '#b9b09c');
  plan.solids.push([bx - 1.5, -32.5, bx + 15, -27.5, 1]);
}

function bicycle(kit, x, z, color) {
  const wheel = (zc) => { const n = kit.ctx.high ? 16 : 11; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283; kit.bar(1, 'matte', [x, 5.13 + Math.sin(a) * 1.1, zc + Math.cos(a) * 1.1], [x, 5.13 + Math.sin(b) * 1.1, zc + Math.cos(b) * 1.1], 0.06, '#22262a', 3); } };
  wheel(z - 1.75); wheel(z + 1.75);
  const B = (a, b, r = 0.06) => kit.bar(1, 'matte', [x, 4 + a[0], z + a[1]], [x, 4 + b[0], z + b[1]], r, color, 4);
  B([1.13, 1.75], [2.6, 1.2]); B([2.6, 1.2], [2.55, -0.7]); B([1.1, -0.15], [2.4, 1.15]); B([1.1, -0.15], [2.9, -0.75]); B([1.13, -1.75], [1.1, -0.15]); B([1.13, -1.75], [2.5, -0.68]);
  kit.block(1, 'matte', x - 0.85, 6.95, z + 1.02, x + 0.85, 7.03, z + 1.12, '#23282b');
  B([2.6, 1.2], [3.0, 1.07]);
  kit.block(1, 'matte', x - 0.2, 6.85, z - 1.2, x + 0.2, 7.0, z - 0.45, '#23282b');
}

// ---- Paths, roads and parking ----------------------------------------------

function paths(kit, plan) {
  const { ctx } = kit;
  const { clubhouse: C, terrace: T, shop: S, lawn, parking } = ctx.layout.land;
  const r = rng(5);
  const pave = (x0, z0, x1, z1, c = COLOR.paving) => { for (let z = z0; z < z1 - 0.1; z += 16) for (let x = x0; x < x1 - 0.1; x += 16) kit.tile(1, 'paving', x, z, Math.min(x + 16, x1), Math.min(z + 16, z1), 4, new THREE.Color(c).multiplyScalar(0.95 + r() * 0.08)); };
  const { spine, street } = plan;
  pave(spine.x0, street.z1, spine.x1, -26); // car park to water
  pave(spine.x1, street.z1, S.x1, C.z0); // arrival court behind the clubhouse
  pave(C.x1, C.z0, S.x0, C.z1); // passage between clubhouse and shop
  pave(S.x0, C.z0, S.x1, S.z0);
  pave(T.x1, C.z1, S.x1 + 2, -26, SHADE.gravel); // shop forecourt
  // Terrace: larger, paler flags so the dining floor reads as a room.
  for (let x = T.x0; x < T.x1 - 0.1; x += 8) for (let z = T.z0; z < T.z1 - 0.1; z += 8) kit.tile(1, 'matte', x + 0.04, z + 0.04, Math.min(x + 8, T.x1) - 0.04, Math.min(z + 8, T.z1) - 0.04, 4, new THREE.Color('#d9ceb6').multiplyScalar(0.94 + r() * 0.09));
  kit.tile(1, 'matte', T.x0, T.z0, T.x1, T.z1, 3.94, '#8d8371');
  kit.tile(1, 'matte', spine.x0 - 0.5, spine.z0, spine.x0, -26, 4.02, SHADE.kerb);

  // Garden between the shop and the working yard: a gravel loop under the pines.
  const g = plan.garden;
  plan.gardenCurves.forEach((pts, i) => ribbon(kit, 1, 'asphalt', pts, 6, 3.97 + i * 0.012, SHADE.gravel, { uvLen: 12 }));
  // Boules court with timber edges, for the long evenings.
  kit.tile(1, 'asphalt', g.x0 + 88, -62, g.x0 + 142, -50, 3.99, '#d3c29c');
  for (const z of [-62.4, -50]) kit.block(1, 'matte', g.x0 + 87.6, 3.8, z, g.x0 + 142.4, 4.45, z + 0.4, '#8c6843', 'b');
  for (const x of [g.x0 + 87.6, g.x0 + 142]) kit.block(1, 'matte', x, 3.8, -62, x + 0.4, 4.45, -50, '#8c6843', 'b');

  // Boardwalk over the dunes to the west beach.
  const bw = curve([[22, -15], [-6, -26], [-44, -52], [-92, -66], [-128, -50], [-160, -22]], 5);
  const L = ribbon(kit, 1, 'deck', bw, 6, 0, COLOR.deck, { drape: plan.terrain.height, lift: 0.34, uvLen: 4 });
  for (let i = 0; i < L.length - 1; i++) for (const s of [0, 1]) kit.quad(1, 'matte', ...(s ? [L[i][s], L[i + 1][s], L[i + 1][s].map((v, k) => (k === 1 ? v - 0.7 : v)), L[i][s].map((v, k) => (k === 1 ? v - 0.7 : v))] : [L[i + 1][s], L[i][s], L[i][s].map((v, k) => (k === 1 ? v - 0.7 : v)), L[i + 1][s].map((v, k) => (k === 1 ? v - 0.7 : v))]), '#77644c');
  plan.boardwalk = bw;
}

function roads(kit, plan) {
  const { ctx } = kit;
  const { road, parking, lane, stack } = ctx.layout.land;
  const { street } = plan;
  const asphalt = '#6a6b68', y = 4.0, w = road.main.w;
  const mx0 = road.main.x - w / 2, mx1 = road.main.x + w / 2, bz0 = road.back.z - w / 2, bz1 = road.back.z + w / 2;
  // Main drive down to the arrival street, then the street itself along the
  // clubhouse side of the car park. The road stops there: people have the rest.
  kit.tile(1, 'asphalt', mx0, bz1, mx1, street.z0, y, asphalt);
  kit.tile(1, 'asphalt', mx0, street.z0, street.x1, street.z1, y, asphalt);
  kit.tile(1, 'asphalt', road.back.x0, bz0, road.back.x1, bz1, y, asphalt);
  kit.tile(1, 'asphalt', lane.x0, bz1, lane.x1, stack.z0, y, asphalt);
  // Dashes and edge lines
  for (let z = bz1 + 6; z < street.z0 - 8; z += 14) kit.tile(1, 'mark', road.main.x - 0.18, z, road.main.x + 0.18, z + 6, y + 0.01, COLOR.line);
  for (let x = road.back.x0 + 8; x < road.back.x1 - 8; x += 14) if (Math.abs(x + 3 - road.main.x) > 14 && Math.abs(x + 3 - lane.cx) > 20) kit.tile(1, 'mark', x, road.back.z - 0.18, x + 6, road.back.z + 0.18, y + 0.01, COLOR.line);
  // Kerbs either side, broken where something joins.
  const kz = (x, a, b) => kit.block(1, 'matte', x, 3.6, a, x + 0.5, 4.4, b, SHADE.kerb, 'b');
  const kx = (z, a, b) => kit.block(1, 'matte', a, 3.6, z, b, 4.4, z + 0.5, SHADE.kerb, 'b');
  kz(mx0 - 0.5, bz1, street.z1); kx(street.z1, mx0 - 0.5, plan.spine.x0 - 0.5);
  let z0 = bz1;
  for (const a of [...plan.aisles].reverse()) { kz(mx1, z0, a.z0); z0 = a.z1; }
  kz(mx1, z0, street.z0);
  kx(bz0 - 0.5, road.back.x0, road.back.x1); kx(bz1, road.back.x0, mx0); kx(bz1, mx1 + 0.5, lane.x0); kx(bz1, lane.x1, road.back.x1);
  // Out into the country at both ends, laid on the hills.
  const h = plan.terrain.height;
  const out = [curve([[road.back.x0 + 1, road.back.z], [road.back.x0 - 60, road.back.z - 6], [-90, -470], [-190, -600], [-330, -700], [-560, -760], [-860, -900], [-1200, -960]], 22), curve([[road.back.x1 - 1, road.back.z], [road.back.x1 + 70, road.back.z - 8], [1010, -500], [1120, -640], [1290, -740], [1560, -800], [1900, -960]], 22)];
  for (const pts of out) {
    ribbon(kit, 1, 'asphalt', pts, w + 7, 0, '#9d8f70', { drape: h, lift: 0.3, uvLen: 12 });
    ribbon(kit, 1, 'asphalt', pts, w - 2, 0, asphalt, { drape: h, lift: 0.6, uvLen: 12 });
  }
  plan.roadsOut = out;

  // Car park: phase 1 rows on asphalt now, phase 2 rows as meadow until then.
  const rows = parking.rows, st = parking.stall, xa = rows[0].x0, xb = xa + 38 * st.w, east = parking.x1;
  const strips = plan.strips;
  for (const ph of [1, 2]) {
    const mine = rows.filter((q) => q.phase === ph);
    const zTop = ph === 1 ? Math.max(...mine.map((q) => q.z1)) : strips[2].z0;
    const zBot = ph === 1 ? strips[2].z1 : Math.min(...mine.map((q) => q.z0));
    kit.tile(ph, 'asphalt', xa, zBot, east, zTop, y, asphalt);
    for (const a of plan.aisles) if (a.phase === ph) kit.tile(ph, 'asphalt', mx1, a.z0, xa, a.z1, y, asphalt);
    if (ph === 1) kit.tile(1, 'asphalt', xb + 2, zTop, east, street.z0, y, asphalt); // link lane to the street
    // Islands at the west end of each block of stalls
    kit.block(ph, 'matte', xb, 3.6, zBot, xb + 1.4, 4.42, zTop, SHADE.kerb, 'b');
    kit.block(ph, 'matte', east, 3.6, zBot, east + 0.5, 4.42, ph === 1 ? street.z1 : zTop, SHADE.kerb, 'b');
    for (const q of mine) {
      const d = q.nose;
      for (let i = 0; i <= q.n; i++) kit.tile(ph, 'mark', q.x0 + i * st.w - 0.17, q.z0 + (d > 0 ? 0 : 2), q.x0 + i * st.w + 0.17, q.z1 - (d > 0 ? 2 : 0), y + 0.01, plan.evAt(q, i) || (i && plan.evAt(q, i - 1)) ? SHADE.evGreen : COLOR.line);
      for (let i = 0; i < q.n; i++) kit.block(ph, 'matte', q.x0 + i * st.w + 1.6, 4, d > 0 ? q.z1 - 2.7 : q.z0 + 2.2, q.x0 + i * st.w + 7.4, 4.36, d > 0 ? q.z1 - 2.2 : q.z0 + 2.7, '#b9b4a8', 'b');
    }
    // Direction arrows in the aisles
    for (const a of plan.aisles) if (a.phase === ph) for (let i = 0; i < 3; i++) arrow(kit, ph, xa + 60 + i * 110, (a.z0 + a.z1) / 2 + (i % 2 ? 5.5 : -5.5), i % 2 ? 1 : -1);
  }
  // Planted strips between the noses of the cars.
  for (const s of strips) {
    kit.block(s.phase, 'matte', s.x0, 3.6, s.z0, s.x1, 4.42, s.z1, SHADE.kerb, 'b');
    kit.block(s.phase, 'matte', s.x0 + 0.5, 4.4, s.z0 + 0.5, s.x1 - 0.5, 4.5, s.z1 - 0.5, '#6d6245', 'b');
    let k = 0;
    for (let x = s.x0 + 14; x < s.x1 - 8; x += 18, k++) {
      if (s.gaps.some(([a, b]) => x > a - 8 && x < b + 8)) continue;
      if (k % 4 === 2) { column(kit, s.phase, x, s.cz); plan.trunks.push([x, s.cz, 0.6, s.phase]); } else if (k % 2 === 0) plan.trees.round.push({ x, z: s.cz, s: 0.72 + r01(k * 7 + s.z0) * 0.2, p: s.phase, y: 4.4 });
    }
    plan.beds.push({ x0: s.x0 + 1, x1: s.x1 - 1, z0: s.z0 + 0.9, z1: s.z1 - 0.9, y: 4.45, p: s.phase, n: Math.round((s.x1 - s.x0) / 3.4), tall: 0.7, gaps: s.gaps });
    // Crossings cut through the front strip
    for (const [a, b] of s.gaps) kit.block(1, 'matte', a, 3.7, s.z0 - 0.02, b, 4.53, s.z1 + 0.02, '#c9bda2', 'b');
  }
  // Zebra tables across the street, where the car park meets the paths.
  for (const [a, b] of plan.crossings) {
    kit.tile(1, 'mark', a, street.z0, b, street.z1, y + 0.012, '#b9a98a');
    for (let x = a + 1; x < b - 1; x += 3) kit.tile(1, 'mark', x, street.z0 + 1, x + 1.5, street.z1 - 1, y + 0.02, COLOR.line);
  }
}
const r01 = (n) => hash(Math.floor(n), 17);

function arrow(kit, p, x, z, d) {
  kit.tile(p, 'mark', x - 3.5, z - 0.2, x + 3.5, z + 0.2, 4.01, COLOR.line);
  const t = x + d * 5.4;
  kit.quad(p, 'mark', [x + d * 3.5, 4.01, z + d * 0.9], [t, 4.01, z], [t, 4.01, z], [x + d * 3.5, 4.01, z - d * 0.9], COLOR.line);
}

/** Car-park light: a taller column with two flat heads. */
function column(kit, p, x, z, h = 23) {
  kit.bar(p, 'matte', [x, 4.4, z], [x, 5.4, z], 0.4, SHADE.metal, 8);
  kit.bar(p, 'matte', [x, 5.2, z], [x, 4 + h, z], 0.24, SHADE.metal, 6, 0.15);
  kit.block(p, 'matte', x - 0.14, 4 + h - 0.1, z - 4.6, x + 0.14, 4 + h + 0.12, z + 4.6, SHADE.metal);
  for (const s of [-1, 1]) {
    kit.block(p, 'matte', x - 0.6, 4 + h - 0.12, z + s * 4 - 1.2, x + 0.6, 4 + h + 0.06, z + s * 4 + 1.2, SHADE.metal);
    kit.block(p, 'lamp', x - 0.48, 4 + h - 0.2, z + s * 4 - 1, x + 0.48, 4 + h - 0.11, z + s * 4 + 1, '#ffffff', 't');
    kit.lamp({ x, y: 4 + h - 0.3, z: z + s * 4, size: 7.5, color: COLOR.lampWarm, pool: 30, poolY: POOL, phase: p, bake: 0.45, reach: 38, power: 0.5 });
  }
}

/** Everything the ground needs to know about the plan, worked out from the layout. */
export function makePlan(ctx, terrain) {
  const L = ctx.layout, { clubhouse: C, shop: S, lawn, parking, road, stack, yard } = L.land;
  const spine = { x0: lawn.x1 + 1.5, x1: C.x0, z0: -148.5 };
  spine.cx = (spine.x0 + spine.x1) / 2;
  const rows = parking.rows, st = parking.stall;
  const street = { z0: parking.z1, z1: Math.min(lawn.z0 - 0.5, C.z0 - 14), x1: parking.x1 };
  const x0 = rows[0].x0, x1 = x0 + 38 * st.w;
  const crossings = [[spine.x0 + 5, spine.x1 - 5], [C.cx - 6, C.cx + 6]];
  const strip = (z0, z1, phase, gaps = []) => ({ x0, x1, z0, z1, cz: (z0 + z1) / 2, phase, gaps });
  const strips = [strip(rows[0].z1, parking.z1, 1, crossings), strip(rows[1].z0 - 2, rows[2].z1 + 2, 1), strip(rows[3].z0 - 2, rows[4].z1 + 2, 1), strip(rows[5].z0 - 4, rows[5].z0, 2)];
  const aisles = [0, 2, 4].map((i) => ({ z0: rows[i + 1].z1, z1: rows[i].z0, phase: rows[i].phase }));
  // Bays: accessible ones face the clubhouse crossing, chargers take the east end of the first row.
  // The layout draws the cabin rows across the main drive. Slide both rows west
  // together until they clear it; if the layout is corrected this does nothing.
  const over = Math.max(0, Math.max(...L.land.cabins.map((c) => c.x1)) - (road.main.x - road.main.w / 2 - 8));
  const cabins = L.land.cabins.map((c) => ({ ...c, x0: c.x0 - over, x1: c.x1 - over, cx: c.cx - over }));
  const access = new Set([15, 16, 17, 20, 21, 22]);
  const evFrom = 26;
  const garden = { x0: S.x1 + 4, x1: stack.x1, z0: -228, z1: -28 }, gx = garden.x0;
  const gardenCurves = [curve([[gx - 2, -44], [gx + 34, -52], [gx + 74, -88], [gx + 120, -110], [gx + 158, -84], [gx + 160, -52], [gx + 130, -26]], 8), curve([[gx + 74, -88], [gx + 60, -118], [gx + 20, -140], [gx - 2, -140]], 8)];
  return {
    terrain, spine, street, garden, gardenCurves, gardenPaths: gardenCurves.flat(),
    // Houses inland: [x, z, turn, width, depth]
    houses: [[-250, -560, 0.3, 34, 22], [-330, -640, 0.7, 30, 20], [-150, -720, -0.2, 38, 24], [60, -610, 0.1, 32, 22], [150, -690, -0.35, 28, 20], [330, -800, 0.2, 44, 24], [420, -640, -0.1, 30, 21], [610, -720, 0.35, 34, 22], [760, -610, -0.2, 32, 20], [930, -780, 0.15, 40, 24], [1180, -520, -0.6, 32, 22], [1240, -860, 0.4, 36, 22], [-560, -560, 0.9, 34, 22], [-620, -980, 0.2, 40, 24]], crossings, strips, aisles,
    gates: [...L.piers.map((p) => p.gate.x), L.fuel.gate.x],
    accessAt: (row, i) => row === rows[0] && access.has(i),
    evAt: (row, i) => row === rows[0] && i >= evFrom && i < row.n,
    quayDeck: { x0: C.x0 + 8, x1: C.x1 - 8, z0: -2.4, z1: 15 },
    cabins,
    trees: { round: [], pine: [], shrub: [], far: [] }, beds: [], tufts: [], solids: [], trunks: [],
    seats: [], rugs: [],
  };
}

export function buildGround(kit, plan) {
  terrainMesh(kit, plan.terrain);
  quayWall(kit, plan);
  promenade(kit, plan);
  paths(kit, plan);
  roads(kit, plan);
}
export { ribbon, curve, kerbRect, planter, column };
