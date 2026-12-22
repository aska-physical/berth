// Every boat on the water: the fleet in the berths, the catamarans that move in
// when flex fingers come out, three boats under way, and the visitor's own boat.
//
// Shapes come from boatkit.js. Here they are shared: one InstancedMesh per hull
// shape and phase, with hull and accent colour per boat, and two levels of
// detail. The boats nearest the camera are drawn in full, the rest simply.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR, rng } from './materials.js';
import { DOCK } from '../model/reference.js';
import { FIELD } from './waves.js';
import { boatGeometry, sailGeometry, PART } from './boatkit.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
/** The water flattens beyond the shelter field (see swellReach in water.js); boats out there must agree. */
const swellReach = (x, z) => 1 - smooth(0, 260, Math.hypot(Math.max(FIELD.x0 - x, x - FIELD.x1, 0), Math.max(FIELD.z0 - z, z - FIELD.z1, 0)));

// ---------------------------------------------------------------- the fleet

// Share of each type per size band. About three boats in ten are sail.
const MIX = {
  s30: { centre: 0.45, express: 0.28, sloop: 0.27 },
  s35: { express: 0.42, sloop: 0.34, trawler: 0.24 },
  s40: { express: 0.36, sloop: 0.34, trawler: 0.3 },
  s50: { flybridge: 0.46, sloop: 0.32, trawler: 0.22 },
  s60: { flybridge: 0.75, sloop: 0.25 },
};
const MIX_B40 = { express: 0.5, sloop: 0.5 }; // the few 40 ft berths on Pier B reuse two shapes
// Hull lengths drawn for each band. Each boat is then stretched a little.
const SHAPES = {
  s30: { centre: [25, 28.4], express: [28.6], sloop: [28.4] },
  s35: { express: [33], sloop: [33], trawler: [34] },
  s40: { express: [38], sloop: [38], trawler: [38.4] },
  s50: { flybridge: [46.5], sloop: [46], trawler: [45.5] },
  s60: { flybridge: [56.5], sloop: [46] },
};
const RANGE = { s30: [22.5, 28.9], s35: [31, 33.9], s40: [36, 38.8], s50: [41.5, 48.6], s60: [51, 58.6] };

const WHITE = ['#f6f4ee', '#f4f2ec', '#eef0ee', '#f7f3e8'];
const HULLS = { // [colour, weight]
  centre: [['white', 46], ['#a9c3cd', 14], ['#a7cbbd', 10], [COLOR.hullNavy, 10], [COLOR.hullSand, 10], [COLOR.hullTeal, 5], [COLOR.hullRed, 5]],
  trawler: [['white', 40], [COLOR.hullNavy, 24], [COLOR.hullTeal, 12], [COLOR.hullSand, 12], [COLOR.hullRed, 5], ['#3a4b44', 7]],
  sloop: [['white', 66], [COLOR.hullNavy, 16], [COLOR.hullSand, 5], [COLOR.hullTeal, 4], [COLOR.hullRed, 5], ['#c3c8ca', 4]],
  express: [['white', 74], [COLOR.hullNavy, 12], [COLOR.hullSand, 4], ['#c3c8ca', 5], [COLOR.hullRed, 2], ['#3b4447', 3]],
  flybridge: [['white', 82], [COLOR.hullNavy, 14], ['#c9ccc9', 4]],
};
const ACCENTS = {
  white: ['#1f3b57', '#2d5b78', '#2d5b78', '#a63b32', '#1f6f73', '#c2a877', '#40494c', '#2f5a4a'],
  dark: ['#d9c9a3', '#e6ddc6', '#a63b32', '#c2a877'],
  mid: ['#1f3b57', '#6d4c31', '#e6ddc6', '#40494c'],
};

/** Deal out one boat per berth. Same marina, same boats, every visit. */
function assignFleet(layout) {
  const rand = rng(48271);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (list) => { let r = rand() * list.reduce((s, q) => s + q[1], 0); for (const [v, w] of list) if ((r -= w) <= 0) return v; return list[0][0]; };
  const decks = {};
  const deal = (key, mix, n) => {
    if (!decks[key]) {
      decks[key] = [];
      for (const [type, share] of Object.entries(mix)) for (let i = 0; i < Math.round(share * n) + 1; i++) decks[key].push(type);
      shuffle(decks[key]);
    }
    return decks[key].pop() || Object.keys(mix)[0];
  };
  const count = {};
  for (const b of layout.berths) { const k = b.band + b.phase; count[k] = (count[k] || 0) + 1; }
  // Even spread of thresholds, so 'filled' at 70% means 70% of berths.
  const order = shuffle(layout.berths.map((_, i) => i)), rank = [];
  order.forEach((b, i) => { rank[b] = (i + 0.5) / order.length; });

  return layout.berths.map((berth, i) => {
    const pier = layout.piers.find((p) => p.id === berth.pier);
    const type = berth.tie ? (berth.pier === 'C' ? 'sloop' : 'flybridge') : deal(berth.band + berth.phase, berth.band === 's40' && berth.phase === 1 ? MIX_B40 : MIX[berth.band], count[berth.band + berth.phase]);
    const shapes = SHAPES[berth.band][type], shape = shapes[Math.floor(rand() * shapes.length)];
    const length = clamp(shape * (berth.band === 's60' && type === 'sloop' ? 1.115 : 1) * lerp(0.94, 1.055, rand()), ...RANGE[berth.band]);
    const h = pick(HULLS[type]), white = h === 'white';
    const hull = new THREE.Color(white ? WHITE[Math.floor(rand() * WHITE.length)] : h);
    const lum = hull.r * 0.3 + hull.g * 0.6 + hull.b * 0.1;
    const acc = ACCENTS[white ? 'white' : lum < 0.16 ? 'dark' : 'mid'];
    const bowIn = rand() < (type === 'flybridge' || type === 'sloop' ? 0.42 : 0.66);
    // Along the berth: a step off the walk, the rest of the slack outside.
    const slack = Math.max(0.3, berth.length - length), gap = clamp(slack * lerp(0.4, 0.75, rand()), 0.75, 3.2);
    const out = berth.dir, x = berth.tie ? berth.x + (rand() - 0.5) * 2 : pier.x + out * (pier.half + gap + length / 2);
    const z = berth.z + (rand() - 0.5) * 0.7;
    const yaw = (berth.tie ? (rand() < 0.5 ? 1 : -1) : bowIn ? -out : out) * (Math.PI / 2) + (rand() - 0.5) * 0.018;
    return {
      berth, pier, type, shape, length, hull, accent: new THREE.Color(acc[Math.floor(rand() * acc.length)]), x, z, yaw,
      lit: rand() < 0.34 && type !== 'centre' ? 0.7 + rand() * 0.6 : 0, mastLight: type === 'sloop' && rand() < 0.16,
      at: rank[i], seed: rand(), p: 1, outX: berth.tie ? 0 : out, outZ: berth.tie ? 1 : 0, phase: berth.phase,
    };
  });
}

/** One catamaran for each pair of berths that a flex finger can open up. */
function assignCats(layout) {
  const rand = rng(7177), pairs = {};
  for (const b of layout.berths) if (b.flexPair) (pairs[b.flexPair] ||= []).push(b);
  return Object.entries(pairs).filter(([, l]) => l.length === 2).map(([id, [a, b]]) => {
    const pier = layout.piers.find((p) => p.id === a.pier), out = a.dir, length = lerp(33.4, 34.6, rand());
    // Stern to the walk, the dinghy on its davits needs the extra room.
    const z = (a.z + b.z) / 2 + (rand() - 0.5), bowIn = rand() < 0.35;
    return {
      pair: id, pairOf: [a, b], berth: a, pier, type: 'cat', shape: 34, length, hull: new THREE.Color(WHITE[Math.floor(rand() * 4)]), accent: new THREE.Color(ACCENTS.white[Math.floor(rand() * 8)]),
      x: pier.x + out * (pier.half + (bowIn ? 1.2 : 2.3) + length / 2), z, yaw: (bowIn ? -out : out) * (Math.PI / 2),
      lit: rand() < 0.4 ? 1 : 0, mastLight: rand() < 0.2, at: rand() * 0.75, seed: rand(), p: 0, outX: out, outZ: 0, phase: a.phase,
    };
  });
}

// ---------------------------------------------------------------- materials

/** Gloss paint that reads the part code in uv.x (see PART) and per-boat colours. */
function boatMaterial(ctx, uniforms) {
  const m = ctx.high ? ctx.mats.gloss.clone() : new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3 });
  const near = (code) => `(abs(vPart-${code}.0)<0.5)`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 iHull; attribute vec3 iAccent; attribute vec2 iFx; uniform float uFeetPerPixel;
        varying float vPart; varying vec3 vBoat; varying vec2 vFx;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vPart=uv.x; vBoat=position; vFx=iFx;
        if(abs(uv.x-${PART.hull}.0)<0.5) vColor.rgb=iHull;
        else if(abs(uv.x-${PART.accent}.0)<0.5||abs(uv.x-${PART.accentFabric}.0)<0.5) vColor.rgb=iAccent;`)
      // Rails and rigging never get thinner than a fraction of a pixel, so they
      // stay quiet lines at a distance instead of a crawl of broken dots.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if(uv.y>0.0){ vec4 q=vec4(position,1.0);
          #ifdef USE_INSTANCING
          q=instanceMatrix*q;
          #endif
          q=modelViewMatrix*q; float want=-q.z*uFeetPerPixel*(uv.x>${PART.wire}.0-0.5?0.27:0.42);
          transformed+=normal*max(0.0,want-uv.y); }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight; varying float vPart; varying vec3 vBoat; varying vec2 vFx;
        float bHash(float n){ return fract(sin(n*91.345)*47453.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 bw=fwidth(vBoat.xz); float isFabric=(${near(PART.fabric)}||${near(PART.accentFabric)})?1.0:0.0;
        if(${near(PART.teak)}){ // laid planks, 2.5 in wide, with dark caulking
          float w=0.21, id=floor(vBoat.x/w), e=abs(fract(vBoat.x/w)-0.5)*w; float keep=1.0-smoothstep(0.3,0.9,bw.x/w);
          float tone=0.9+0.2*bHash(id+floor(vBoat.z/5.0+bHash(id)*3.0)*17.0);
          diffuseColor.rgb*=mix(1.0,tone,keep);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.02,0.016,0.012),keep*0.8*smoothstep(w*0.5-0.018-bw.x,w*0.5-0.008,e)); }
        if(${near(PART.net)}){ vec2 g=abs(fract(vBoat.xz/0.34)-0.5); float open=step(max(g.x,g.y),0.38); if(open>0.5&&max(bw.x,bw.y)<0.16) discard; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float bCoat=1.0;
        if(${near(PART.glass)}||${near(PART.screen)}) roughnessFactor=0.06;
        else if(isFabric>0.5){ roughnessFactor=0.92; bCoat=0.0; }
        else if(${near(PART.teak)}){ roughnessFactor=0.74; bCoat=0.0; }
        else if(${near(PART.matte)}||${near(PART.net)}){ roughnessFactor=0.62; bCoat=0.1; }
        else if(${near(PART.metal)}||${near(PART.wire)}){ roughnessFactor=0.3; bCoat=0.0; }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        if(${near(PART.metal)}) metalnessFactor=0.55;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(${near(PART.glass)}&&vFx.x>0.0){ // cabin lamps behind the glass, uneven like real rooms
          float cell=vBoat.z/4.6+vFx.y*9.0, spot=(fract(cell)-0.5)*2.0, on=step(0.3,bHash(floor(cell)+floor(vFx.y*77.0)));
          float room=0.1+0.75*on*exp(-spot*spot*2.6);
          totalEmissiveRadiance+=vec3(1.0,0.56,0.23)*vFx.x*uNight*room*0.85; }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat*=bCoat;
        #endif`);
  };
  return m;
}

/** Sailcloth: sunlight on the far side glows through. */
function sailMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*max(0.0,dot(-normal,directionalLights[0].direction))*0.2;
      #endif`);
  };
  return m;
}

// ---------------------------------------------------------------- shapes, shared

/** Instances of one hull shape at one level of detail. */
function instanced(geometry, material, n, parent, shadow = true) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'color']) g.setAttribute(k, geometry.attributes[k]);
  g.setIndex(geometry.index);
  const add = (k, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
  const hull = add('iHull', 3), accent = add('iAccent', 3), fx = add('iFx', 2);
  const mesh = new THREE.InstancedMesh(g, material, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = shadow; mesh.receiveShadow = true;
  mesh.count = 0; mesh.visible = false;
  parent.add(mesh);
  const who = new Array(n).fill(null);
  let k = 0;
  return {
    mesh, triangles: geometry.index.count / 3,
    begin() { k = 0; },
    put(boat, matrix) {
      if (k >= n) return;
      matrix.toArray(mesh.instanceMatrix.array, k * 16);
      if (who[k] !== boat) {
        who[k] = boat;
        boat.hull.toArray(hull.array, k * 3); boat.accent.toArray(accent.array, k * 3); fx.array[k * 2] = boat.lit || 0; fx.array[k * 2 + 1] = boat.seed || 0;
        hull.needsUpdate = accent.needsUpdate = fx.needsUpdate = true;
      }
      k++;
    },
    end() { mesh.count = k; mesh.visible = k > 0; if (k) mesh.instanceMatrix.needsUpdate = true; },
  };
}

// ---------------------------------------------------------------- wakes

const WAKE_POINTS = 44, WAKE_COLS = [-1, -0.55, 0, 0.55, 1];

/** Foam ribbons laid on the water, all in one mesh. */
function makeWakes(ctx, max) {
  const cols = WAKE_COLS.length, n = max * WAKE_POINTS * cols;
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const foam = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); // across ft, along ft, strength, beam
  const nor = new Float32Array(n * 3); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute('position', pos); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aFoam', foam);
  const idx = [];
  for (let r = 0; r < max; r++) for (let i = 0; i < WAKE_POINTS - 1; i++) for (let c = 0; c < cols - 1; c++) { const a = (r * WAKE_POINTS + i) * cols + c; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
  g.setIndex(idx);
  const m = new THREE.MeshStandardMaterial({ color: '#f3f6f4', roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFoam; varying vec4 vFoam; varying vec2 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoam=aFoam; vSea=position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vFoam; varying vec2 vSea;
      float wH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float wN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(wH(i),wH(i+vec2(1,0)),f.x),mix(wH(i+vec2(0,1)),wH(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float across=abs(vFoam.x), along=vFoam.y, beam=vFoam.w, hullL=beam*3.1;
      float churn=wN(vSea*0.62)*0.42+wN(vSea*1.9+7.)*0.34+wN(vSea*4.7+3.)*0.24;
      float arm=beam*0.36*smoothstep(0.,hullL*0.35,along)+max(0.,along-hullL*0.2)*0.24; // the V opens from the bow
      float wide=0.45+along*0.036;
      float v=exp(-pow((across-arm)/wide,2.))*exp(-along/(hullL*1.9))*smoothstep(0.,3.,along);
      float back=max(0.,along-hullL*0.94);
      float wash=exp(-pow(across/(beam*0.3+back*0.05),2.))*exp(-back/(hullL*1.5))*step(0.001,back)*smoothstep(0.,2.,back);
      float body=min(1.15,(v+wash*1.25)*vFoam.z);
      // As the foam ages it breaks into lace instead of fading like paint.
      diffuseColor.a=smoothstep(0.92-body*0.85,1.14-body*0.85,churn+0.16)*min(1.,body*1.7)*0.92;
      if(diffuseColor.a<0.004) discard;`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.receiveShadow = false; mesh.name = 'boat-wakes';
  ctx.scene.add(mesh);
  const used = new Array(max).fill(false);
  return {
    mesh,
    claim() { const i = used.indexOf(false); if (i >= 0) used[i] = true; return i; },
    free(i) { if (i < 0) return; used[i] = false; this.hide(i); },
    hide(i) { for (let q = i * WAKE_POINTS * cols; q < (i + 1) * WAKE_POINTS * cols; q++) foam.array[q * 4 + 2] = 0; foam.needsUpdate = true; },
    /** line: points from the bow back, each { x, z, along, power }. */
    write(i, line, beam, t) {
      const water = ctx.waterY();
      for (let q = 0; q < WAKE_POINTS; q++) {
        const p = line[Math.min(q, line.length - 1)], a = line[Math.min(Math.max(0, q - 1), line.length - 1)], b = line[Math.min(q + 1, line.length - 1)];
        const L = Math.hypot(a.x - b.x, a.z - b.z) || 1, nx = -(a.z - b.z) / L, nz = (a.x - b.x) / L;
        const half = Math.min(26, beam * 0.75 + p.along * 0.3);
        for (let c = 0; c < cols; c++) {
          const k = (i * WAKE_POINTS + q) * cols + c, w = WAKE_COLS[c] * half, x = p.x + nx * w, z = p.z + nz * w;
          pos.array[k * 3] = x; pos.array[k * 3 + 1] = water + ctx.wave(x, z, t) * swellReach(x, z) + 0.09; pos.array[k * 3 + 2] = z;
          foam.array[k * 4] = w; foam.array[k * 4 + 1] = p.along; foam.array[k * 4 + 2] = q >= line.length - 1 ? 0 : p.power; foam.array[k * 4 + 3] = beam;
        }
      }
      pos.needsUpdate = foam.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- boats under way

/** A closed route with its own speeds. Position depends only on the clock. */
function makeRoute(points, shift = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const n = 900, xs = curve.getPoints(n), time = [0], speeds = points.map((p) => p[2]);
  const speedAt = (u) => { const q = u * points.length, i = Math.floor(q) % points.length; return lerp(speeds[i], speeds[(i + 1) % points.length], smooth(0, 1, q - Math.floor(q))); };
  for (let i = 1; i <= n; i++) time.push(time[i - 1] + xs[i].distanceTo(xs[i - 1]) / speedAt((i - 0.5) / n));
  const total = time[n];
  return {
    total,
    /** Place and heading at clock time t. */
    at(t, out = {}) {
      const q = (((t + shift * total) % total) + total) % total;
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (time[m] <= q) lo = m; else hi = m; }
      const f = (q - time[lo]) / (time[hi] - time[lo] || 1), a = xs[lo], b = xs[hi], z = xs[(hi + 1) % n], y = xs[(lo + n - 1) % n];
      out.x = lerp(a.x, b.x, f); out.z = lerp(a.z, b.z, f);
      const dx = lerp(b.x - y.x, z.x - a.x, f), dz = lerp(b.z - y.z, z.z - a.z, f), L = Math.hypot(dx, dz) || 1;
      out.dx = dx / L; out.dz = dz / L; out.yaw = Math.atan2(dx, dz); out.speed = speedAt((lo + f) / n);
      return out;
    },
  };
}

/** Routes, set out from the layout so they stay in the fairway and clear of the rock. */
function trafficRoutes(layout) {
  const e = layout.breakwater.entrance.mid, by = Object.fromEntries(layout.piers.map((p) => [p.id, p]));
  const C = by.C || layout.piers[layout.piers.length - 2], D = by.D || layout.piers[layout.piers.length - 1];
  const x0 = C.x + C.half + C.longest, x1 = D.x - D.half - D.longest, mid = (x0 + x1) / 2, q = Math.min(19, (x1 - x0) * 0.22);
  const south = D.head.z + D.head.width / 2 + 22; // outside the end tie
  const wall = Math.max(...layout.breakwater.main.map((p) => p.z)) + layout.breakwater.half;
  const slow = 6.5, idle = 5, sea = 17;
  // Keep right: in along the north side of the entrance, up the east side of the fairway, back down the west.
  const motor = makeRoute([
    [e.x + 420, e.z - 150, sea], [e.x + 220, e.z - 70, 15], [e.x + 60, e.z - 22, 10], [e.x - 60, e.z + 8, slow], [D.x + D.longest + 6, south + 24, slow],
    [D.x - 10, south + 30, slow], [x1 - 6, south - 4, slow], [mid + q, south - 90, slow], [mid + q, C.z1 - 60, slow], [mid + q, 320, slow], [mid + q, 200, idle], [mid + q * 0.92, 150, idle],
    [mid, 128, idle * 0.8], [mid - q * 0.92, 150, idle], [mid - q, 200, slow], [mid - q, 320, slow], [mid - q, C.z1 - 60, slow], [mid - q, south - 90, slow], [mid + 6, south + 28, slow], [mid + 70, south + 66, slow],
    [D.x + D.longest * 0.7, south + 58, slow], [e.x - 60, e.z + 44, slow], [e.x + 60, e.z + 24, 10], [e.x + 230, e.z + 40, 15], [e.x + 430, e.z + 20, sea], [e.x + 560, e.z - 70, sea],
  ], 0.1);
  const loop = (cx, cz, rx, rz, v, shift) => makeRoute(Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); return [cx + rx * Math.sign(c) * Math.abs(c) ** 0.75, cz + rz * Math.sign(s) * Math.abs(s) ** 0.8, v]; }), shift);
  const w = (layout.bounds.x0 + layout.bounds.x1) / 2;
  return { motor, sails: [loop(w - 420, wall + 240, 620, 105, 11.5, 0.36), loop(w - 700, wall + 820, 1000, 170, 11, 0.7)] };
}

// ---------------------------------------------------------------- module

export async function create(ctx) {
  const { layout, live, state, high } = ctx;
  const uniforms = { uNight: { value: 0 }, uFeetPerPixel: { value: 0.001 } };
  const paint = boatMaterial(ctx, uniforms);
  const cloth = sailMaterial();
  const plain = high ? 'low' : 'lite';

  // Shapes, built once and shared between phases. Full-detail ones wait until someone comes near.
  const cache = {};
  const shapeOf = (type, length, detail, extra = {}) => (cache[`${type}${length}${detail}${extra.sailing ? 's' : ''}${extra.crew ? 'c' : ''}`] ||= boatGeometry(type, { length, detail, ...extra }));

  const fleet = assignFleet(layout), cats = assignCats(layout), all = [...fleet, ...cats];
  const groups = new Map();
  for (const b of all) {
    const key = `${b.phase}/${b.type}/${b.shape}`;
    if (!groups.has(key)) groups.set(key, { type: b.type, shape: b.shape, phase: b.phase, boats: [], near: null });
    b.group = groups.get(key);
    b.group.boats.push(b);
  }
  for (const g of groups.values()) {
    g.info = shapeOf(g.type, g.shape, plain);
    g.far = instanced(g.info.geometry, paint, g.boats.length, ctx.float[g.phase]);
    g.far.mesh.name = `boats-${g.type}-${g.shape}-p${g.phase}`;
    g.openNear = () => { const s = shapeOf(g.type, g.shape, 'high'); g.near = instanced(s.geometry, paint, Math.min(g.boats.length, 36), ctx.float[g.phase]); g.near.mesh.name = `${g.far.mesh.name}-near`; };
    await null;
  }
  for (const b of all) {
    const k = b.length / b.shape, room = b.type === 'cat' ? 22 : b.berth.width - 2.5;
    b.k = k; b.kx = Math.min(k, room / b.group.info.beam); b.beam = b.group.info.beam * b.kx;
    b.stiff = 1 / (1 + (b.length / 60) ** 2); // long hulls bridge the ripples
    b.roll = (b.type === 'sloop' ? 0.011 : b.type === 'cat' ? 0.004 : 0.008) * lerp(1.25, 0.6, clamp((b.length - 24) / 34));
    b.rate = (2 * Math.PI) / (b.type === 'sloop' ? 3.4 + b.length * 0.03 : 2.1 + b.length * 0.028);
  }
  const catOf = Object.fromEntries(cats.map((c) => [c.pair, c]));
  const byId = Object.fromEntries(fleet.map((b) => [b.berth.id, b]));

  // --- mooring lines: bow, stern and two springs to the cleats docks.js puts on the finger
  for (const b of all) {
    const f = b.berth.tie ? null : b.pier.fingers.filter((q) => q.side === b.berth.side && !q.flex).sort((p, q) => Math.abs(p.z - b.z) - Math.abs(q.z - b.z))[0];
    const { head, half } = b.pier;
    b.edge = f ? f.z + Math.sign(b.z - f.z) * (f.width / 2 - 0.2) : head.z + head.width / 2 - 0.2;
    b.lee = Math.sign(b.edge - b.z) || 1; // which way the dock is, along z
    b.dock = f ? (f.length > 45 ? [0.2, 0.52, 0.84] : [0.24, 0.8]).map((k) => b.pier.x + b.berth.dir * (half + f.length * k))
      : Array.from({ length: 8 }, (_, i) => head.x + (head.length / 2 - 4) * (i / 4 - 1 + 1 / 8));
  }
  const LINES = high ? 4 * 44 : 0;
  const lines = high ? makeLines(ctx, LINES) : null;

  // --- lights that move with the boats
  const glows = makeGlows(ctx, 150);

  // --- traffic
  const routes = trafficRoutes(layout);
  const wakes = makeWakes(ctx, 5);
  const motorShape = shapeOf('express', 34, high ? 'high' : 'low', { crew: true });
  const motor = { type: 'express', hull: new THREE.Color(COLOR.hullNavy), accent: new THREE.Color('#d9c9a3'), lit: 1, seed: 0.3, mesh: instanced(motorShape.geometry, paint, 1, ctx.scene), wake: wakes.claim() };
  const yacht = shapeOf('sloop', 44, high ? 'high' : 'low', { sailing: true, crew: true });
  const yachts = { hulls: instanced(yacht.geometry, paint, 2, ctx.scene), list: [
    { hull: new THREE.Color(COLOR.hullNavy), accent: new THREE.Color('#d9c9a3'), lit: 0.6, seed: 0.1, wake: wakes.claim(), side: 1 },
    { hull: new THREE.Color('#f6f4ee'), accent: new THREE.Color(COLOR.canvasRed), lit: 0.6, seed: 0.7, wake: wakes.claim(), side: 1 },
  ] };
  motor.mesh.mesh.name = 'boats-traffic-motor'; yachts.hulls.mesh.name = 'boats-traffic-yachts';
  const sails = new THREE.InstancedMesh(sailGeometry(yacht.rig, { detail: high ? 'high' : 'low' }), cloth, 2);
  sails.frustumCulled = false; sails.castShadow = high; sails.name = 'boats-sails';
  ctx.scene.add(sails);

  const ring = makeHighlight(ctx);
  const own = new Set(); // boats made for the visitor

  let marked = null;
  /** Ring the marked berth, or the whole double space while its flex finger is out. */
  function mark() {
    if (!marked) { ring.set(null); return; }
    const b = marked.berth, c = b.flexPair && catOf[b.flexPair];
    if (!c || live.fingersOut < 0.5) { ring.set(b); return; }
    ring.set(c.space ||= { x: b.x, length: b.length, z: (c.pairOf[0].z + c.pairOf[1].z) / 2, width: Math.abs(c.pairOf[0].z - c.pairOf[1].z) + b.width });
  }

  // --- per-frame work
  const M = new THREE.Matrix4(), S = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), W = new THREE.Vector3(), mo = {};
  const place = (x, y, z, yaw, pitch, roll, kx, ky, kz) => { M.makeRotationFromEuler(E.set(pitch, yaw, roll)); S.makeScale(kx, ky, kz); M.multiply(S); M.setPosition(x, y, z); return M; };
  /** Pitch and roll a hull heading `yaw` takes from the slope of the water. */
  const tilt = (yaw, gainP, gainR) => { const s = Math.sin(yaw), c = Math.cos(yaw); return [-(mo.sx * s + mo.sz * c) * gainP, (mo.sx * c - mo.sz * s) * gainR]; };

  const wanted = (b) => {
    if (live.k[b.phase - 1] < 0.97) return false; // boats leave before their pier goes, and come once it stands
    const out = live.fingersOut, going = state.fingersOut;
    if (b.type === 'cat') return going > 0.5 && out > 0.88 && b.at < live.filled + 1e-3;
    if (b.berth.flexPair && (going > 0.02 || out > 0.06)) return false;
    return b.at < live.filled;
  };

  let clock = 1e9;
  const camAt = new THREE.Vector3(1e6, 0, 0), camNow = new THREE.Vector3();
  /** Choose which boats are close enough to deserve full detail. */
  function chooseNear() {
    ctx.camera.getWorldPosition(camNow);
    // Full-detail shapes are built one at a time as you walk, all at once if the view jumps.
    const jumped = camNow.distanceTo(camAt) > 80;
    camAt.copy(camNow);
    const zoom = Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2)) / 0.445, reach = high ? 190 : 80;
    let budget = high ? 225000 : 9500;
    const near = [];
    for (const b of all) { b.near = false; if (b.p > 0) { b.d = Math.hypot(b.x - camAt.x, camAt.y - 4, b.z - camAt.z) * zoom; if (b.d < reach * (b.length > 40 ? 1.3 : 1)) near.push(b); } }
    near.sort((p, q) => p.d - q.d);
    let built = 0;
    for (const b of near) {
      if (!live.k[b.phase - 1]) continue;
      if (!b.group.near) { if (built++ && !jumped) continue; b.group.openNear(); }
      if ((budget -= b.group.near.triangles) < 0) break;
      b.near = true;
    }
  }

  function moored(dt, t) {
    const rough = 0.5 + 1.7 * live.storm, jump = !state.motion || dt < 0.002; // world.settle() steps by a millisecond
    for (const g of groups.values()) { g.far.begin(); g.near?.begin(); }
    for (const b of all) {
      const to = wanted(b) ? 1 : 0;
      b.p = jump ? to : clamp(b.p + Math.sign(to - b.p) * Math.min(Math.abs(to - b.p), dt / 0.9));
      if (b.p <= 0) continue;
      const gone = 1 - b.p, slide = gone * gone * (b.length * 0.7 + 4), k = smooth(0, 0.55, b.p);
      const s = b.seed * 40;
      ctx.motion(b.x, b.z, t, mo);
      const [p, r] = tilt(b.yaw, 0.9 * b.stiff + 0.1, 1.5);
      const roll = r + b.roll * rough * (Math.sin(t * b.rate + s) + 0.45 * Math.sin(t * b.rate * 0.61 + s * 1.7));
      const pitch = p + b.roll * 0.22 * rough * Math.sin(t * b.rate * 0.8 + s * 2.3);
      const surge = 0.11 * rough * Math.sin(t * 0.37 + s), sway = 0.07 * rough * Math.sin(t * 0.29 + s * 1.3);
      place(b.x + b.outX * slide + surge, mo.y * (0.35 + 0.65 * b.stiff) - gone * 0.4, b.z + b.outZ * slide + sway, b.yaw + 0.004 * rough * Math.sin(t * 0.23 + s), pitch, roll, b.kx * k, b.k * k, b.k * k);
      (b.near && b.group.near ? b.group.near : b.group.far).put(b, M);
      if (b.p > 0.98) {
        if (lines && b.near) lines.moor(b, M);
        if (live.night > 0.02) {
          const lift = ctx.float[b.phase].position.y, on = smooth(0.7, 1, live.k[b.phase - 1]);
          if (b.lit) { V.fromArray(b.group.info.cabin).applyMatrix4(M); glows.put(V.x, V.y + lift, V.z, b.length * 0.42, 1, 0.62, 0.3, 0.16 * b.lit * on); }
          if (b.mastLight) { V.fromArray(b.group.info.mast).applyMatrix4(M); glows.put(V.x, V.y + lift, V.z, 3.4, 1, 0.93, 0.8, 0.95 * on); }
        }
      }
    }
    for (const g of groups.values()) { g.far.end(); g.near?.end(); }
  }

  const P = {}, line = Array.from({ length: WAKE_POINTS }, () => ({ x: 0, z: 0, along: 0, power: 0 }));
  const trail = (route, t, length, power) => {
    const now = route.at(t), lead = length / 2 / now.speed;
    let along = 0, px, pz;
    for (let i = 0; i < WAKE_POINTS; i++) {
      const q = route.at(t + lead - (i < 8 ? i * 0.125 * lead * 2 : lead * 2 + (i - 7) ** 1.25 * 0.22), P);
      if (i) along += Math.hypot(q.x - px, q.z - pz);
      px = q.x; pz = q.z;
      Object.assign(line[i], { x: q.x, z: q.z, along, power: power * (0.5 + 0.75 * smooth(3, 16, q.speed)) });
    }
    return line;
  };
  const lamp = (x, y, z, size, r, g, b, a) => { V.set(x, y, z).applyMatrix4(M); glows.put(V.x, V.y, V.z, size, r, g, b, a); };

  function traffic(t) {
    const water = ctx.waterY(), open = live.k[0] > 0.97;
    motor.mesh.begin(); yachts.hulls.begin();
    sails.count = 0;
    if (open) {
      const q = routes.motor.at(t), a = routes.motor.at(t + 1.2, {}), turn = Math.atan2(Math.sin(a.yaw - q.yaw), Math.cos(a.yaw - q.yaw));
      ctx.motion(q.x, q.z, t, mo);
      const [p, r] = tilt(q.yaw, 0.8, 1.1), fast = smooth(8, 18, q.speed);
      place(q.x, water + mo.y, q.z, q.yaw, p - 0.045 * fast, r - turn * 0.12 * fast + 0.008 * Math.sin(t * 1.7), 1, 1, 1);
      motor.mesh.put(motor, M);
      if (live.night > 0.02) { lamp(1.6, 6.4, 12, 3.2, 1, 0.12, 0.06, 1.2); lamp(-1.6, 6.4, 12, 3.2, 0.1, 1, 0.35, 1.1); lamp(0, 10.5, -9, 4.2, 1, 0.95, 0.85, 1.1); }
      wakes.write(motor.wake, trail(routes.motor, t, 32, 1), motorShape.beam, t);
      yachts.list.forEach((y, i) => {
        const v = routes.sails[i].at(t);
        ctx.motion(v.x, v.z, t, mo);
        const calm = swellReach(v.x, v.z); mo.y *= calm; mo.sx *= calm; mo.sz *= calm;
        const [pp, rr] = tilt(v.yaw, 0.55, 0.5);
        // Wind blows onshore. Heel and set the sails away from it; both ease as she turns through it.
        const lee = 0.25 * Math.cos(v.yaw) + 0.97 * Math.sin(v.yaw), set = clamp(lee * 2.4, -1, 1);
        const gust = 1 + 0.14 * Math.sin(t * 0.41 + i * 2) + 0.08 * Math.sin(t * 0.97 + i);
        place(v.x, water + mo.y * 0.8, v.z, v.yaw, pp, rr - 0.235 * set * gust, 1, 1, 1);
        yachts.hulls.put(y, M);
        if (live.night > 0.02) { lamp(1.2, 6.5, 20, 3.4, 1, 0.12, 0.06, 1); lamp(-1.2, 6.5, 20, 3.4, 0.1, 1, 0.35, 1); V.fromArray(yacht.mast); lamp(V.x, V.y, V.z, 5, 1, 0.95, 0.84, 1.1); }
        S.makeScale(Math.abs(set) < 0.05 ? 0.05 : set, 1, 1);
        sails.setMatrixAt(i, M.multiply(S));
        wakes.write(y.wake, trail(routes.sails[i], t, 42, 0.8), yacht.beam * 0.8, t);
      });
      sails.count = 2; sails.instanceMatrix.needsUpdate = true;
    } else { wakes.hide(motor.wake); yachts.list.forEach((y) => wakes.hide(y.wake)); }
    sails.visible = open;
    motor.mesh.end(); yachts.hulls.end();
  }

  /** The visitor's boat: bob the hull, lean into turns, lay the wake where it has been. */
  function mine(dt, t) {
    for (const g of own) {
      const d = g.userData.sea;
      g.updateWorldMatrix(true, false);
      V.setFromMatrixPosition(g.matrixWorld);
      W.set(0, 0, 1).transformDirection(g.matrixWorld);
      const yaw = Math.atan2(W.x, W.z), water = ctx.waterY();
      ctx.motion(V.x, V.z, t, mo);
      const [p, r] = tilt(yaw, 0.8, 1.2), v = Math.abs(d.speed), fast = smooth(9, 30, v);
      const spin = dt > 0 && d.yaw !== null ? Math.atan2(Math.sin(yaw - d.yaw), Math.cos(yaw - d.yaw)) / dt : 0;
      d.lean = lerp(d.lean, clamp(-spin * Math.min(v, 22) * 0.012, -0.16, 0.16), 1 - Math.exp(-dt * 3));
      d.trim = lerp(d.trim, -0.05 * fast, 1 - Math.exp(-dt * 1.6));
      d.yaw = yaw;
      d.body.position.y = water + mo.y - V.y;
      d.body.rotation.set(p + d.trim + 0.004 * Math.sin(t * 1.3), 0, r + d.lean + 0.007 * Math.sin(t * 1.9));
      if (d.wake < 0) continue;
      // Drop a crumb every couple of feet, then draw from the bow back through them.
      const sx = V.x - W.x * d.length * 0.5, sz = V.z - W.z * d.length * 0.5, last = d.crumbs[0];
      const gap = last ? Math.hypot(sx - last.x, sz - last.z) : 1e9;
      if (gap > 60 && last) d.crumbs.length = 0; // moved by hand, not under way
      if (gap > 2.4) { d.crumbs.unshift({ x: sx, z: sz, v }); if (d.crumbs.length > WAKE_POINTS) d.crumbs.pop(); }
      for (const c of d.crumbs) c.v *= Math.exp(-dt * 0.28);
      const pts = [];
      for (let i = 0; i < 6; i++) { const f = 0.5 - i / 5; pts.push({ x: V.x + W.x * d.length * f, z: V.z + W.z * d.length * f, along: (i / 5) * d.length, power: 1.15 * smooth(1, 16, v) }); }
      let q = pts[5];
      for (const c of d.crumbs) { const L = Math.hypot(c.x - q.x, c.z - q.z); if (L < 0.8) continue; q = { x: c.x, z: c.z, along: q.along + L, power: 1.15 * smooth(1, 16, c.v) }; pts.push(q); if (pts.length === WAKE_POINTS) break; }
      wakes.write(d.wake, pts, d.beam, t);
    }
  }

  return {
    apply() { clock = 1e9; },
    update(dt, t) {
      uniforms.uNight.value = smooth(0.3, 0.95, live.night); // cabin lamps go on after sunset
      const h = ctx.renderer.domElement.height || 720;
      uniforms.uFeetPerPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2))) / h;
      if ((clock += dt) > 0.2 || ctx.camera.position.distanceToSquared(camAt) > 6400) { chooseNear(); clock = 0; }
      glows.begin(); lines?.begin();
      moored(dt, t); traffic(t); mine(dt, t);
      lines?.end(); glows.end();
      if (marked) mark();
      ring.update(dt, t);
    },

    /** What is in a berth now. With its flex finger out, a pair answers with its catamaran. */
    berthInfo(id) {
      const b = byId[id];
      if (!b) return null;
      const c = b.berth.flexPair && catOf[b.berth.flexPair], shown = c && wanted(c) ? c : b;
      const occupied = wanted(shown);
      return { occupied, type: occupied ? shown.type : null, length: occupied ? Math.round(shown.length) : 0, beam: occupied ? Math.round(shown.beam * 10) / 10 : 0 };
    },
    /** Ring a berth in magenta, or pass null to clear it. */
    highlight(id) { const was = marked; marked = byId[id] || null; mark(); if (marked !== was) ctx.wake?.(); }, // the helm asks again every second
    /** True while a visitor's own boat moves or its wake still shows. The helm keeps its boat, hidden, after they leave. */
    get underWay() { return [...own].some((g) => { const d = g.userData.sea; return g.parent?.visible && (Math.abs(d.speed) > 0.05 || d.crumbs.some((c) => c.v > 1)); }); },

    /**
     * A boat for the visitor to drive. Add it to the scene, set position.x, position.z
     * and rotation.y (0 = bow to +z), and call setWake(speed in ft/s) as it moves.
     * This module floats it on the waves, leans it and lays its wake every frame.
     * Call dispose() when done.
     */
    makeBoat({ type = 'centre', length = 26, hull = COLOR.hull, accent = COLOR.canvas, crew = true } = {}) {
      const s = boatGeometry(type, { length, detail: high ? 'high' : 'low', crew });
      const g = new THREE.Group(), body = new THREE.Group();
      g.name = 'visitor-boat'; g.add(body);
      const mesh = instanced(s.geometry, paint, 1, body);
      const who = { hull: new THREE.Color(hull), accent: new THREE.Color(accent), lit: type === 'centre' ? 0 : 1, seed: 0.5 };
      mesh.begin(); mesh.put(who, new THREE.Matrix4()); mesh.end();
      const sea = { body, length, beam: s.beam, speed: 0, yaw: null, lean: 0, trim: 0, crumbs: [], wake: wakes.claim() };
      Object.assign(g.userData, { type, length, beam: s.beam, draft: s.draft, sea });
      g.setWake = (speed) => { sea.speed = speed || 0; };
      g.clearWake = () => { sea.crumbs.length = 0; sea.speed = 0; if (sea.wake >= 0) wakes.hide(sea.wake); };
      g.dispose = () => { own.delete(g); wakes.free(sea.wake); g.removeFromParent(); s.geometry.dispose(); mesh.mesh.geometry.dispose(); mesh.mesh.dispose(); };
      own.add(g);
      return g;
    },
    fleet, cats, routes,
  };
}

// ---------------------------------------------------------------- small parts

/** Slack rope between two points, instanced: the curve is made in the vertex shader. */
function makeLines(ctx, max) {
  const seg = 6, sides = 3, P = [], I = [];
  for (let i = 0; i <= seg; i++) for (let k = 0; k < sides; k++) { const a = (k / sides) * 2 * Math.PI; P.push(i / seg, Math.cos(a), Math.sin(a)); }
  for (let i = 0; i < seg; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + ((k + 1) % sides); I.push(a, b, a + sides, b, b + sides, a + sides); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((v, i) => (i % 3 ? v : 0)), 3));
  g.setIndex(I);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage), B = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', A); g.setAttribute('iB', B);
  const m = new THREE.MeshStandardMaterial({ color: '#d8d0bd', roughness: 0.95, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iA; attribute vec3 iB;')
      .replace('#include <beginnormal_vertex>', 'vec3 dir=normalize(iB-iA); vec3 sideV=normalize(cross(dir,vec3(0.,1.,0.))); vec3 upV=cross(sideV,dir); vec3 objectNormal=upV*position.y+sideV*position.z;')
      .replace('#include <begin_vertex>', 'float q=position.x; vec3 transformed=mix(iA,iB,q); transformed.y-=distance(iA,iB)*0.09*4.*q*(1.-q); transformed+=objectNormal*0.045;');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.name = 'boats-mooring-lines';
  ctx.scene.add(mesh);
  const a = new THREE.Vector3();
  let n = 0;
  const yDock = DOCK.deckAboveWater + 0.12;
  return {
    begin() { n = 0; },
    moor(b, M) {
      const lift = ctx.float[b.phase].position.y, c = b.group.info.cleats;
      // +x on the boat faces the dock when its yaw points that way
      const port = -Math.sin(b.yaw) * b.lee > 0 ? 1 : -1, ahead = Math.sin(b.yaw) > 0 ? 1 : -1;
      const tie = (cl, dx) => {
        if (n >= max) return;
        a.set(cl[0] * port, cl[1], cl[2]).applyMatrix4(M);
        const to = a.x + dx, x = b.dock.reduce((p, q) => (Math.abs(q - to) < Math.abs(p - to) ? q : p));
        A.setXYZ(n, a.x, a.y + lift, a.z); B.setXYZ(n, x, yDock + lift, b.edge); n++;
      };
      tie(c.bow, ahead * 3.5); tie(c.stern, -ahead * 3.5); tie(c.mid, ahead * b.length * 0.24); tie(c.mid, -ahead * b.length * 0.24);
    },
    end() { g.instanceCount = n; mesh.visible = n > 0; A.needsUpdate = B.needsUpdate = true; },
  };
}

/** Soft light sprites that can move, for mastheads, running lights and lit cabins. */
function makeGlows(ctx, max) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage), col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iAt', at); g.setAttribute('iCol', col);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: { value: 0 } },
    vertexShader: `attribute vec4 iAt; attribute vec3 iCol; varying vec2 vUv; varying vec3 vC;
      void main(){ vUv=uv; vC=iCol; vec4 mv=viewMatrix*vec4(iAt.xyz,1.); float s=max(iAt.w,-mv.z*0.0042); mv.xy+=position.xy*s; mv.z+=0.6; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uNight; varying vec2 vUv; varying vec3 vC;
      void main(){ float d=length(vUv-.5)*2.; float a=pow(max(0.,1.-d),2.6)*uNight; if(a<.003) discard; gl_FragColor=vec4(vC*a,1.); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.name = 'boats-lights';
  ctx.scene.add(mesh);
  let n = 0;
  return {
    begin() { n = 0; m.uniforms.uNight.value = smooth(0.2, 0.85, ctx.live.night); },
    put(x, y, z, size, r, gr, b, a) { if (n >= max) return; at.setXYZW(n, x, y, z, size); col.setXYZ(n, r * a, gr * a, b * a); n++; },
    end() { g.instanceCount = n; mesh.visible = n > 0 && ctx.live.night > 0.02; at.needsUpdate = col.needsUpdate = true; },
  };
}

/** The chosen berth: a magenta line on the water with a low curtain of light. */
function makeHighlight(ctx) {
  const g = new THREE.BufferGeometry(), P = [], U = [], I = [];
  // Unit rectangle for the water, and four short walls. aEdge: x, z in -1…1, height 0–1, kind.
  const quad = (pts, kind) => { const k = P.length / 3; for (const p of pts) { P.push(...p); U.push(kind); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  quad([[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]], 0);
  for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) quad([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 1, b[1]], [a[0], 1, a[1]]], 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(U, 1)); g.setIndex(I);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uHalf: { value: new THREE.Vector2(15, 6) }, uOn: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(COLOR.magenta) } },
    vertexShader: `attribute float aKind; uniform vec2 uHalf; varying vec3 vP; varying float vKind;
      void main(){ vKind=aKind; vec2 h=uHalf+(aKind<.5?vec2(2.):vec2(0.)); vP=vec3(position.x*h.x,position.y,position.z*h.y); gl_Position=projectionMatrix*modelViewMatrix*vec4(vP.x,position.y*2.6,vP.z,1.); }`,
    fragmentShader: `uniform vec2 uHalf; uniform float uOn; uniform float uTime; uniform vec3 uColor; varying vec3 vP; varying float vKind;
      void main(){ float a, beat=.82+.18*sin(uTime*3.);
        if(vKind<.5){ vec2 q=abs(vP.xz)-uHalf+1.2; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-1.2; float w=fwidth(d);
          a=1.-smoothstep(.32,.32+w,abs(d)); a=max(a,.42*exp(-abs(d)*1.1)); a=max(a,d<0.?.13:0.); }
        else a=.55*pow(1.-vP.y,2.2);
        a*=beat*uOn; if(a<.004) discard; gl_FragColor=vec4(uColor*1.25,a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.visible = false; mesh.name = 'boats-highlight';
  ctx.scene.add(mesh);
  let berth = null, on = 0;
  return {
    /** box: { x, z, length, width } */
    set(box) { if (box) { if (box !== berth) on = 0; berth = box; mesh.position.set(box.x, 0, box.z); m.uniforms.uHalf.value.set(box.length / 2 - 0.4, box.width / 2 - 0.4); } else berth = null; },
    update(dt, t) {
      const to = berth ? 1 : 0;
      on = ctx.state.motion ? on + (to - on) * (1 - Math.exp(-dt * 9)) : to;
      mesh.visible = on > 0.01;
      mesh.position.y = ctx.waterY() + 0.3; m.uniforms.uOn.value = on; m.uniforms.uTime.value = t;
    },
  };
}
