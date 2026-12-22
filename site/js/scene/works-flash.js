// Marks that flash. The shared lamps are steady, so entrance lights, buoys and
// the forklift beacon get their own small set: one instanced lens each and one
// soft glow each, two draw calls for all of them.

import * as THREE from '../../vendor/three.bundle.min.js';

export function createFlashes(ctx) {
  const list = [];
  let heads = null, glows = null;
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
  return {
    /**
     * period and on are seconds. `day` keeps a little of the flash in daylight.
     * The set hangs from the scene, so a mark that belongs to a later phase names
     * its `parent` group and comes and goes with it.
     */
    add(o) { list.push({ day: 0, offset: 0, live: 1, ...o, c: new THREE.Color(o.color) }); return list.length - 1; },
    move(i, x, y, z) { const l = list[i]; l.x = x; l.y = y; l.z = z; },
    /** Turn one mark on or off (0–1). */
    power(i, k) { list[i].live = k; },
    build(parent) {
      const n = list.length;
      heads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, ctx.high ? 14 : 8, ctx.high ? 10 : 6), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: true }), n);
      heads.frustumCulled = false; heads.name = 'flash-heads';
      list.forEach((_, i) => heads.setColorAt(i, c.set('#fff')));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('aSize', new THREE.Float32BufferAttribute(list.map((l) => l.glow), 1));
      glows = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 720 } },
        vertexShader: `attribute vec3 color; attribute float aSize; uniform float uH; varying vec3 vC;
          void main(){ vC=color; vec4 mv=viewMatrix*modelMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=min(900.,aSize*uH*projectionMatrix[1][1]*.5/max(1.,-mv.z)); }`,
        fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-d),3.)*.8+pow(max(0.,1.-d),14.)*1.6; if(a*max(vC.r,max(vC.g,vC.b))<.004) discard; gl_FragColor=vec4(vC*a,1.); }`,
      }));
      glows.frustumCulled = false; glows.renderOrder = 13; glows.name = 'flash-glows';
      parent.add(heads, glows);
    },
    update(t) {
      if (!heads) return;
      const night = ctx.live.night, gp = glows.geometry.attributes.position, gc = glows.geometry.attributes.color;
      glows.material.uniforms.uH.value = ctx.renderer.domElement.height;
      list.forEach((l, i) => {
        // quick rise, short hold, soft fall: how an LED marine lantern looks
        const p = (((t + l.offset) % l.period) + l.period) % l.period;
        const k = Math.min(1, p / 0.08) * (1 - Math.min(1, Math.max(0, (p - l.on) / 0.22))) * l.live;
        const built = l.parent ? l.parent.visible : true, y = l.y + (l.parent ? l.parent.position.y : 0);
        const lit = built ? k * Math.max(l.day, night) : 0;
        heads.setMatrixAt(i, m.compose(v.set(l.x, y, l.z), q, s.setScalar(built ? l.r : 0)));
        heads.setColorAt(i, c.copy(l.c).multiplyScalar(0.16 + 0.3 * (1 - night) + lit * 3.4));
        gp.setXYZ(i, l.x, y, l.z);
        gc.setXYZ(i, l.c.r * lit, l.c.g * lit, l.c.b * lit);
      });
      heads.instanceMatrix.needsUpdate = heads.instanceColor.needsUpdate = gp.needsUpdate = gc.needsUpdate = true;
    },
  };
}
