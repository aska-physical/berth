// Before Phase 1 there is no breakwater, so there should be no foam along its
// rocks and no calm behind it. The water keeps both in uniforms that are worked
// out once for the finished wall; this fades them with the first phase.

export function bareWater({ scene, THREE }) {
  const u = scene.getObjectByName('water')?.material?.uniforms;
  const toe = u?.uToe?.value, calm = u?.uShelter?.value;
  const { toHalfFloat, fromHalfFloat } = THREE.DataUtils;
  const live = calm?.image?.data;
  const n = Math.sqrt(live?.length || 0);
  const built = live instanceof Uint16Array && Number.isInteger(n) ? Float32Array.from(live, fromHalfFloat) : null;
  const toeX = toe?.x;
  let at = 1;
  /** @param {number} k how much of the breakwater stands, 0 to 1 */
  return (k) => {
    if (k === at || (Math.abs(k - at) < 0.03 && k > 0.001 && k < 0.999)) return;
    at = k;
    if (toe) toe.x = toeX - (1 - k) * 400; // pushes the foam line away
    if (!built) return;
    // The first column of the field is open sea that no wall ever touches.
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * n + i; live[q] = toHalfFloat(built[j * n] + (built[q] - built[j * n]) * k); }
    calm.needsUpdate = true;
  };
}
