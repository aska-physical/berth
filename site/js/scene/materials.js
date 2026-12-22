// Shared colours, textures and materials, so everything in the marina looks
// like it was built from one parts list.

import * as THREE from '../../vendor/three.bundle.min.js';

export const COLOR = {
  deck: '#b9a68c', deckDark: '#8d7a63', concrete: '#c9c5ba', concreteDark: '#8f8d86', galv: '#9aa3a6', pile: '#4a4f50', pileCap: '#f2efe6',
  hull: '#f6f4ee', hullNavy: '#1f3b57', hullRed: '#b23a2e', hullTeal: '#1f6f73', hullSand: '#d9c9a3', boot: '#22282b', antifoul: '#7c2f2a', glass: '#1c2b30', teak: '#a9743f', canvas: '#2d5b78', canvasRed: '#a63b32', sail: '#e9e4d5',
  timber: '#a8794c', timberDark: '#6d4c31', render: '#efe9dc', roof: '#3f4b4d', roofPale: '#d8d3c4', steel: '#5b6466',
  paving: '#cdbfa4', pavingDark: '#b3a486', asphalt: '#4c5152', line: '#ece7d8', grass: '#76874f', grassDark: '#5c6e3e', soil: '#8b7a5c', sand: '#d9c49a', rock: '#8c8a82', rockDark: '#66655f',
  buoyRed: '#d8352a', buoyGreen: '#1f9d5b', yellow: '#f5c02c', magenta: '#ff4fa0', shoal: '#8fdbe8', buff: '#f7e3a0', lampWarm: '#ffcf8a', lampWhite: '#fff1d6',
};

const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export { rng };

function canvasTexture(size, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const speckle = (g, s, n, lo, hi, a, seed) => {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const v = Math.round(lo + r() * (hi - lo));
    g.fillStyle = `rgba(${v},${v},${v},${a})`;
    const q = 0.5 + r() * 2.2;
    g.fillRect(r() * s, r() * s, q, q);
  }
};

/** Greyscale-ish detail maps; the material colour does the tinting. */
export function makeTextures() {
  return {
    planks: canvasTexture(256, (g, s) => {
      const r = rng(7);
      for (let i = 0; i < 8; i++) {
        const v = 205 + Math.round(r() * 42);
        g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
        g.fillRect(0, (i * s) / 8, s, s / 8);
        for (let k = 0; k < 22; k++) { g.fillStyle = `rgba(90,70,50,${0.03 + r() * 0.06})`; g.fillRect(r() * s, (i * s) / 8 + r() * (s / 8), 20 + r() * 120, 0.8); }
        g.fillStyle = 'rgba(30,22,16,.62)';
        g.fillRect(0, (i * s) / 8, s, 1.6);
      }
    }),
    concrete: canvasTexture(256, (g, s) => { g.fillStyle = '#e9e7e2'; g.fillRect(0, 0, s, s); speckle(g, s, 5200, 120, 255, 0.12, 3); }),
    paving: canvasTexture(256, (g, s) => {
      const r = rng(11);
      const n = 4;
      for (let j = 0; j < n * 2; j++) for (let i = -1; i < n; i++) {
        const v = 214 + Math.round(r() * 36);
        g.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
        g.fillRect((i + (j % 2) * 0.5) * (s / n), (j * s) / (n * 2), s / n, s / (n * 2));
        g.strokeStyle = 'rgba(80,68,48,.32)'; g.lineWidth = 1.4;
        g.strokeRect((i + (j % 2) * 0.5) * (s / n), (j * s) / (n * 2), s / n, s / (n * 2));
      }
    }),
    asphalt: canvasTexture(256, (g, s) => { g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, s, s); speckle(g, s, 9000, 70, 255, 0.2, 5); }),
    grass: canvasTexture(256, (g, s) => { g.fillStyle = '#e4e6d8'; g.fillRect(0, 0, s, s); const r = rng(9); for (let i = 0; i < 9000; i++) { const v = 150 + r() * 105; g.fillStyle = `rgba(${v},${v},${v * 0.8},.28)`; g.fillRect(r() * s, r() * s, 1, 2 + r() * 4); } }),
    slats: canvasTexture(256, (g, s) => { const r = rng(21); for (let i = 0; i < 16; i++) { const v = 196 + Math.round(r() * 52); g.fillStyle = `rgb(${v},${v - 5},${v - 12})`; g.fillRect((i * s) / 16, 0, s / 16, s); g.fillStyle = 'rgba(25,16,8,.7)'; g.fillRect((i * s) / 16, 0, 3, s); } }),
  };
}

/** World-space box UVs so textures keep one scale on any size of box. */
export function boxUV(geo, scale = 16) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / scale; uv[i * 2 + 1] = v / scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Paint a whole geometry one colour, for merging parts into a single mesh. */
export function tint(geo, color) {
  const c = new THREE.Color(color);
  const a = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

export function makeMaterials() {
  const tex = makeTextures();
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
  const m = {
    tex,
    deck: std({ color: COLOR.deck, map: tex.planks, roughness: 0.9 }),
    concrete: std({ color: COLOR.concrete, map: tex.concrete }),
    concreteDark: std({ color: COLOR.concreteDark, map: tex.concrete }),
    paving: std({ color: COLOR.paving, map: tex.paving }),
    asphalt: std({ color: COLOR.asphalt, map: tex.asphalt, roughness: 0.95 }),
    grass: std({ color: COLOR.grass, map: tex.grass, roughness: 1 }),
    timber: std({ color: COLOR.timber, map: tex.slats }),
    render: std({ color: COLOR.render }),
    steel: std({ color: COLOR.steel, roughness: 0.45, metalness: 0.6 }),
    galv: std({ color: COLOR.galv, roughness: 0.4, metalness: 0.7 }),
    rock: std({ color: '#ffffff', roughness: 0.96, flatShading: true }),
    // For merged, vertex-coloured parts
    painted: std({ color: '#ffffff', vertexColors: true, roughness: 0.6 }),
    gloss: new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#223338', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.72 }),
    // Lit windows and lamp heads: emissiveIntensity follows the night (see world.js)
    window: std({ color: '#2b3a3c', emissive: '#ffc47a', emissiveIntensity: 0, roughness: 0.25 }),
    lampHead: std({ color: '#fff4dd', emissive: '#ffd79a', emissiveIntensity: 0 }),
  };
  m.night = [[m.window, 1.5], [m.lampHead, 3.2]]; // [material, intensity at full night]
  return m;
}
