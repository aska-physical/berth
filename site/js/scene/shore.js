// The people side of the marina: land, quay, promenade, clubhouse, shop, lawn,
// car park, cabins, trees and visitors. This file only sets up the materials and
// calls the parts in order; the drawing is in the shore-*.js files.

import * as THREE from '../../vendor/three.bundle.min.js';
import { createKit, rng } from './shore-kit.js';
import { buildBuildings, signSheet } from './shore-buildings.js';
import { buildGreen, buildHouses } from './shore-green.js';
import { buildCars } from './shore-cars.js';
import { buildPeople, buildGulls, buildFlags, buildShade } from './shore-people.js';
import { makeTerrain, makePlan, buildGround, bladeTexture } from './shore-ground.js';

function defineMaterials(kit) {
  const { tex, lampHead } = kit.ctx.mats;
  const std = (o) => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.85, metalness: 0, ...o });
  const matte = std({ map: tex.concrete, roughness: 0.78 });
  kit.define('matte', matte, { uv: 11 });
  kit.define('railgap', matte, { uv: 11 }); // same look, own mesh, so phase 3 can take it away
  kit.define('paving', std({ map: tex.paving, roughness: 0.88 }), { uv: 8, cast: false });
  kit.define('asphalt', std({ map: tex.asphalt, roughness: 0.95 }), { uv: 12, cast: false });
  // Paint lies in the road, pulled a hair towards the eye so it never flickers.
  kit.define('mark', std({ roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -20 }), { cast: false });
  kit.define('slat', std({ map: tex.slats, roughness: 0.8 }), { uv: 6 });
  kit.define('deck', std({ map: tex.planks, roughness: 0.88 }), { uv: 4 });
  kit.define('roof', std({ map: tex.planks, roughness: 0.82 }), { uv: 9 });
  // Interiors and soffits: lamps are on indoors by day too, so these follow uInside.
  kit.define('lining', std({ map: tex.planks, roughness: 0.75 }), { uv: 5, glow: 'inside' });
  kit.blades = bladeTexture(kit.ctx.high ? 512 : 256);
  const lawn = kit.blades.clone(); lawn.colorSpace = THREE.SRGBColorSpace; // mown grass wants more contrast than meadow
  kit.define('turf', std({ map: lawn, roughness: 1 }), { uv: 5, cast: false });
  kit.define('fabric', std({ roughness: 0.9, side: THREE.DoubleSide }));
  kit.define('glass', glassMaterial(), { glow: null, cast: false, receive: false, order: 4 });
  kit.define('window', windowMaterial(kit), { uv: 16, glow: null, cast: false });
  kit.define('lamp', lampHead, { glow: null, cast: false });
}

/** Rooms we never model: dark, reflective glass by day; blinds and lamplit walls behind it at night. */
function windowMaterial(kit) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), r = rng(12);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = 0.45 + r() * 0.55, a = g.createLinearGradient(0, j * 64, 0, j * 64 + 64);
    const tone = (k) => `rgb(${Math.round(255 * v * k)},${Math.round(196 * v * k)},${Math.round(122 * v * k)})`;
    a.addColorStop(0, tone(0.95)); a.addColorStop(0.45, tone(0.75)); a.addColorStop(1, tone(0.32));
    g.fillStyle = a; g.fillRect(i * 64, j * 64, 64, 64);
    g.fillStyle = `rgba(60,34,14,${0.25 + r() * 0.3})`; // furniture and frames, only hinted at
    g.fillRect(i * 64 + r() * 30, j * 64 + 40, 14 + r() * 22, 24); if (r() < 0.5) g.fillRect(i * 64 + 10 + r() * 30, j * 64 + 12, 12, 14);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ color: '#1a2629', roughness: 0.12, metalness: 0.1, envMapIntensity: 1.5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0 });
  kit.panes = m;
  return m;
}

/** Clear from the front, a mirror from the side, the way real glazing behaves. */
function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#0f1c1e', roughness: 0.04, metalness: 0.0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
      diffuseColor.a = mix(0.13, 0.86, pow(1.0 - facing, 3.2));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'shore-glass';
  return m;
}

export async function create(ctx) {
  const kit = createKit(ctx);
  defineMaterials(kit);
  const sheet = await signSheet();
  const letters = { map: sheet.texture, color: '#ffffff', vertexColors: true, roughness: 0.6, alphaTest: 0.45 };
  kit.letters = kit.define('sign', new THREE.MeshStandardMaterial({ ...letters, emissive: '#ffe2b0', emissiveMap: sheet.texture, emissiveIntensity: 0 }), { cast: false, glow: null });
  kit.define('icon', new THREE.MeshStandardMaterial({ ...letters, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 }), { cast: false, glow: null });
  const terrain = makeTerrain(ctx);
  const plan = makePlan(ctx, terrain);
  plan.signs = sheet.map;
  buildGround(kit, plan);
  buildBuildings(kit, plan);
  buildHouses(kit, plan);
  buildGreen(kit, plan); // also sets the gust the banners use
  buildFlags(kit, plan);
  buildCars(kit, plan);
  const people = buildPeople(kit, plan), gulls = buildGulls(kit);
  buildShade(kit, plan);
  const letterMat = kit.letters;
  const meshes = kit.flush();
  const railgap = meshes.find((m) => m.name === 'shore-railgap-1');
  const L = ctx.layout.land, C = L.clubhouse, spot = (id, name, x, y, z, phase = 1) => ({ id, name, x, y, z, phase });
  return {
    /** Footprints a walking visitor should not cross: [x0, z0, x1, z1, phase]. Trunks are [x, z, radius, phase]. */
    solids: plan.solids, trunks: plan.trunks,
    /** Places worth a label or a camera stop. y is a good height for a marker. */
    spots: [
      spot('clubhouse', 'Clubhouse', C.cx, 34, C.cz), spot('restaurant', 'Restaurant', C.x0 + 90, 18, C.z1 + 6), spot('office', 'Office', C.x0 + 15, 13, C.z1 + 6),
      spot('terrace', 'Terrace', L.terrace.cx, 15, L.terrace.cz), spot('shop', 'Boat shop', L.shop.cx, 26, L.shop.z1), spot('lawn', 'Events lawn', L.lawn.cx, 26, plan.stage.z, 2),
      spot('parking', 'Parking', L.parking.cx, 16, L.parking.cz), spot('ev', 'Electric car charging', L.parking.rows[0].x0 + 288, 12, L.parking.rows[0].z1), spot('promenade', 'Promenade', plan.spine.x0 - 4.5, 15, -23),
      spot('cabins', 'Cabins', plan.cabins[0].cx + 68, 24, plan.cabins[0].cz, 3), spot('quaydeck', 'Terrace extension', C.cx, 16, 7, 3),
    ],
    apply(state) { railgap.visible = state.phase < 3; },
    update(dt, t) {
      kit.uniforms.uTime.value = t;
      kit.uniforms.uGust.value = 0.55 + 1.5 * ctx.live.storm;
      people.update(t); gulls.update(t);
      kit.uniforms.uNight.value = ctx.live.night;
      kit.panes.emissiveIntensity = 1.25 * Math.pow(ctx.live.night, 1.4);
      letterMat.emissiveIntensity = 0.12 + 0.6 * ctx.live.night;
      kit.uniforms.uInside.value = 0.55 + 0.6 * ctx.live.night;
    },
  };
}
