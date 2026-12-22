// The guided tour: the whole marina first, then every station in walking order.
// It flies with the overview camera, drifts a little at each stop, and gives way
// the moment the visitor wants to look for themselves.

import { STATIONS } from '../model/stations.js';

const HOLD = 9; // seconds at a stop

export function createTour(rig, orbit) {
  const { state } = rig.world;
  const stops = [...STATIONS.filter((s) => s.id === 'whole'), ...STATIONS.filter((s) => s.id !== 'whole')];
  const need = (s) => ({ pierD: 2, stack: 2 })[s.id] || 1; // parts that open in Phase 2
  let index = 0, paused = true, held = 0, moving = false, away = false, begun = false;

  function visit(i, { instant } = {}) {
    index = (i + stops.length) % stops.length; held = 0; moving = true; away = false;
    const s = stops[index], to = orbit.fromView(s.view);
    // Show what is on sale: a stop in a part not built yet still gets its place in the tour
    orbit.drift = 0;
    const far = Math.hypot(to.x - orbit.target.x, to.z - orbit.target.z);
    orbit.fly(to, { instant, seconds: index === 0 && !begun ? 3.2 : Math.min(8.5, 4.4 + far / 170), then: arrive });
    begun = true;
  }
  function arrive() {
    moving = false; held = 0; orbit.station = stops[index].id;
    orbit.drift = state.motion ? 0.014 : 0;
    rig.emit('station', { id: stops[index].id, tour: true });
  }

  const api = {
    get index() { return index; }, get paused() { return paused; }, stops,
    /** Start from the top, or carry on from where it was left. */
    enter({ restart } = {}) { if (restart || !begun) { index = 0; begun = false; } orbit.fromCamera(); orbit.idle = false; paused = false; visit(index); },
    leave() { orbit.drift = 0; if (moving) orbit.land(); moving = false; paused = true; },
    next() { if (index >= stops.length - 1) { begun = false; rig.go('orbit', { station: 'whole' }); return; } paused = false; visit(index + 1); },
    prev() { paused = false; visit(Math.max(0, index - 1)); },
    pause() { if (paused) return; paused = true; orbit.drift = 0; if (moving) { orbit.land(); moving = false; away = true; } },
    resume() { if (rig.mode() !== 'tour') { rig.go('tour'); return; } if (!paused) return; paused = false; if (away) visit(index); else orbit.drift = state.motion ? 0.014 : 0; },
    /** The visitor has taken hold of the view. */
    interrupt() { api.pause(); away = true; },
    update(dt) {
      if (paused || moving) return;
      held += dt;
      if (held < HOLD) return;
      if (index < stops.length - 1) visit(index + 1);
      else { paused = true; orbit.drift = 0; }
    },
    status: () => ({ index, total: stops.length, id: stops[index].id, paused, moving, progress: moving ? 0 : Math.min(1, held / HOLD), last: index === stops.length - 1, built: need(stops[index]) <= state.phase }),
  };
  return api;
}
