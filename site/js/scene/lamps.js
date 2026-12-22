// Every lamp in the marina, drawn cheaply: a soft glow sprite at the head and a
// warm pool on the surface below. No real light sources, so 400 lamps cost two
// draw calls. Modules call ctx.lamp(...) while they build.

import * as THREE from '../../vendor/three.bundle.min.js';

const quadVert = /* glsl */ `
attribute vec3 iPos; attribute vec3 iColor; attribute vec4 iData; // size, float?, phase, seed
uniform float uWater; uniform vec3 uPhase; uniform float uBill; varying vec2 vUv; varying vec3 vC; varying float vK;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){ vUv=uv; vC=iColor; float k=iData.z<1.5?uPhase.x:(iData.z<2.5?uPhase.y:uPhase.z); vK=smoothstep(.6,1.,k);
  vec3 p=iPos; p.y+=iData.y*uWater;
  vec4 mv;
  if(uBill>.5){ mv=viewMatrix*vec4(p,1.); mv.xy+=position.xy*iData.x; }
  else { mv=viewMatrix*vec4(p+vec3(position.x,0.,position.y)*iData.x,1.); }
  gl_Position=projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`;
const quadFrag = /* glsl */ `
uniform float uNight; uniform float uGain; uniform float uSharp; varying vec2 vUv; varying vec3 vC; varying float vK;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
  #include <logdepthbuf_fragment>
  float d=length(vUv-.5)*2.; float a=pow(max(0.,1.-d),uSharp); gl_FragColor=vec4(vC*a*uGain*uNight*vK,1.); if(a*uNight*vK<.003) discard; }`;

export function createLamps() {
  const list = [];
  const uniforms = { uWater: { value: 0 }, uNight: { value: 0 }, uPhase: { value: new THREE.Vector3(1, 1, 1) } };
  const group = new THREE.Group();
  group.name = 'lamps';
  return {
    group, uniforms, list,
    /** float: y is measured from the water line. pool: radius of the ground pool (0 = none), poolY its height. */
    add({ x, y, z, color = '#ffcf8a', size = 7, float = false, phase = 1, pool = 0, poolY = 0, power = 1 }) {
      list.push({ x, y, z, c: new THREE.Color(color).multiplyScalar(power), size, float: float ? 1 : 0, phase, pool, poolY });
    },
    build() {
      const make = (items, bill, gain, sharp) => {
        const g = new THREE.InstancedBufferGeometry();
        const q = new THREE.PlaneGeometry(1, 1);
        g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
        const P = [], C = [], D = [];
        for (const l of items) { P.push(l.x, bill ? l.y : l.poolY + 0.12, l.z); C.push(l.c.r, l.c.g, l.c.b); D.push(bill ? l.size : l.pool * 2, l.float, l.phase, 0); }
        g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3));
        g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(C), 3));
        g.setAttribute('iData', new THREE.InstancedBufferAttribute(new Float32Array(D), 4));
        g.instanceCount = items.length;
        const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: quadFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...uniforms, uBill: { value: bill ? 1 : 0 }, uGain: { value: gain }, uSharp: { value: sharp } } }));
        m.frustumCulled = false; m.renderOrder = bill ? 12 : 11;
        return m;
      };
      if (list.length) group.add(make(list, true, 0.9, 3.2));
      const pools = list.filter((l) => l.pool > 0);
      if (pools.length) { const m = make(pools, false, 0.42, 1.7); m.material.polygonOffset = true; m.material.polygonOffsetFactor = -4; m.material.polygonOffsetUnits = -4; group.add(m); }
    },
  };
}
