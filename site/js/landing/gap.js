// The corner our first drawing got wrong, shown with the lanes: the widest clear
// circle off the end of Pier A, now that the breakwater has been moved.

import { turningRoom } from '../model/layout.js';

const PINK = '#ff69ae';

export function cornerCircle({ layout, modules: { lenses } }) {
  const { x, z, width } = turningRoom(layout).find((r) => r.pier === 'A'), R = width / 2;
  let on = false;
  const g = lenses.lens('corner', () => on);
  lenses.ring(g, x, z, 0, R, lenses.flat(PINK, 0.14));
  lenses.ring(g, x, z, R - 4.5, R, lenses.flat(PINK, 1));
  lenses.label(g, x, 0, z + R * 0.3, [`${Math.round(width)} ft circle`, 'The corner we moved'], PINK, 18);
  return { show(want) { on = want; } };
}
