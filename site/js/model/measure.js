// Small geometry helpers shared by the checker and the helm view.

/** Shortest distance from a point to the water-side edge of either breakwater arm. */
export function sampleDistance(p, breakwater, half) {
  let d = Infinity;
  for (const arm of [breakwater.main, breakwater.spur]) for (const q of arm) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z) - half);
  return d;
}

/** Is (x, z) inside the polygon? */
export function inPolygon(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}
