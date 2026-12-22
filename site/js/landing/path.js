// The flight, written down. Two lists of camera keys (wide screens and tall
// ones) and one list of what the marina is doing.
//
// `at` is [pass, h]: h screens after the top of that pass reached the top of the
// window. A pass holds its text still from h = 0 until its own height runs out,
// so negative h is the approach.
// `shift` slides the picture in the frame like the rising front of a view
// camera: [0.2, 0] moves everything a fifth of a screen to the right. It keeps
// lighthouses upright and leaves room for the words.

import { LAYOUT as L } from '../model/layout.js';

const E = L.breakwater.entrance;
const pier = Object.fromEntries(L.piers.map((p) => [p.id, p]));
const midX = (L.piers[0].x + L.fuel.x) / 2; // middle of the piers
const midZ = L.pierEnd / 2;
const C = L.land.clubhouse;

export const WIDE = [
  // In from the sea, low, with the evening sun standing in the gap
  { at: ['hero', 0], pos: [E.mid.x + 218, 25, E.mid.z - 127], target: [E.mid.x - 150, 25, E.mid.z + 24], fov: 40, shift: [0, 0.14] },
  { at: ['hero', 0.55], pos: [E.mid.x + 212, 42, E.mid.z - 84], target: [E.mid.x - 168, 12, E.mid.z + 30], fov: 43, shift: [0, -0.28] },
  // Wait outside while the words are read: a light on each end, and the gap between them
  { at: ['entrance', -0.3], pos: [E.mid.x + 204, 64, E.mid.z - 24], target: [E.mid.x - 160, 0, E.mid.z - 4], fov: 50, shift: [-0.08, -0.16] },
  { at: ['entrance', 0.3], pos: [E.mid.x + 188, 60, E.mid.z - 14], target: [E.mid.x - 160, 0, E.mid.z], fov: 51, shift: [-0.08, -0.16] },
  // Through it, then up over the wall: rough sea one side, still water the other
  { at: ['entrance', 0.6], pos: [E.mid.x - 10, 46, E.mid.z + 90], target: [E.mid.x - 380, 0, E.mid.z + 180], fov: 50, shift: [-0.05, -0.04] },
  { at: ['entrance', 0.95], pos: [E.mid.x - 130, 66, E.mid.z + 168], target: [E.mid.x - 560, 0, E.mid.z + 200], fov: 50, shift: [-0.06, 0] },
  // Round the empty bay to the west, so the piers grow out towards the right
  { at: ['empty', 0], pos: [820, 330, 1030], target: [midX - 40, 0, 210], fov: 42, shift: [0.1, 0.02] },
  { at: ['phase1', 0], pos: [-250, 262, 840], target: [205, 0, 250], fov: 42, shift: [0.13, 0.02] },
  { at: ['phase2', 0], pos: [-130, 330, 1010], target: [330, 0, 225], fov: 42, shift: [0.12, 0.02] },
  // Down to the cabins and the terrace
  { at: ['phase3', 0], pos: [372, 104, 182], target: [150, 0, -150], fov: 42, shift: [0.14, 0.02] },
  { at: ['phase3', 0.2], pos: [360, 102, 176], target: [146, 0, -150], fov: 42, shift: [0.14, 0.02] },
  // Straight down on the berths
  { at: ['earns', 0], pos: [348, 1130, midZ + 160], target: [348, 0, midZ + 6], fov: 42, shift: [0.222, 0.02] },
  { at: ['earns', 0.7], pos: [348, 1080, midZ + 230], target: [348, 0, midZ + 6], fov: 42, shift: [0.222, 0.02] },
  // The lanes, then the corner that was wrong
  { at: ['checked', 0], pos: [380, 1010, midZ + 700], target: [380, 0, midZ + 60], fov: 42, shift: [-0.2, 0] },
  { at: ['checked', 0.45], pos: [pier.A.x + 230, 330, pier.A.z1 + 440], target: [pier.A.x - 6, 0, pier.A.z1 + 92], fov: 42, shift: [-0.2, 0] },
  { at: ['checked', 0.85], pos: [pier.A.x + 200, 306, pier.A.z1 + 430], target: [pier.A.x - 8, 0, pier.A.z1 + 96], fov: 42, shift: [-0.2, 0] },
  // Night, down on the water, the lit shore ahead
  { at: ['cost', 0], pos: [pier.C.x + 128, 34, 330], target: [C.cx - 40, 10, C.cz], fov: 48, shift: [0.18, 0] },
  { at: ['cost', 1], pos: [pier.B.x + 84, 24, 262], target: [C.cx - 30, 12, C.cz], fov: 48, shift: [0.16, 0] },
  { at: ['cost', 2], pos: [pier.B.x + 78, 22, 200], target: [C.cx - 20, 14, C.cz], fov: 48, shift: [0.08, 0] },
];

// Tall screens: the words take the lower half, so every subject sits high and
// has to fit a view about thirty degrees wide.
export const TALL = [
  { at: ['hero', 0], pos: [E.mid.x + 368, 27, E.mid.z - 206], target: [E.mid.x - 150, 27, E.mid.z + 60], fov: 60, shift: [0, 0.125] },
  { at: ['hero', 0.55], pos: [E.mid.x + 390, 50, E.mid.z - 150], target: [E.mid.x - 160, 14, E.mid.z + 40], fov: 60, shift: [0, -0.26] },
  { at: ['entrance', -0.3], pos: [E.mid.x + 420, 112, E.mid.z - 50], target: [E.mid.x - 180, 0, E.mid.z + 2], fov: 60, shift: [0.03, -0.17] },
  { at: ['entrance', 0.3], pos: [E.mid.x + 404, 108, E.mid.z - 46], target: [E.mid.x - 180, 0, E.mid.z + 4], fov: 60, shift: [0.03, -0.17] },
  // Too narrow to look along the wall from inside, so rise over it instead
  { at: ['entrance', 0.6], pos: [E.mid.x + 140, 148, E.mid.z + 220], target: [E.mid.x - 430, 0, E.mid.z + 145], fov: 60, shift: [0, -0.17] },
  { at: ['entrance', 0.95], pos: [E.mid.x + 95, 154, E.mid.z + 238], target: [E.mid.x - 455, 0, E.mid.z + 138], fov: 60, shift: [0, -0.17] },
  { at: ['empty', 0], pos: [midX + 160, 520, 1290], target: [midX - 60, 0, 170], fov: 60, shift: [0, -0.1] },
  { at: ['phase1', 0], pos: [330, 395, 1020], target: [186, 0, 180], fov: 60, shift: [0, -0.13] },
  { at: ['phase2', 0], pos: [510, 565, 1330], target: [midX - 80, 0, 190], fov: 60, shift: [0, -0.13] },
  { at: ['phase3', 0], pos: [250, 130, 200], target: [110, 0, -170], fov: 60, shift: [0, -0.13] },
  { at: ['phase3', 0.2], pos: [244, 126, 194], target: [108, 0, -170], fov: 60, shift: [0, -0.13] },
  { at: ['earns', 0], pos: [midX - 70, 1730, midZ + 130], target: [midX - 70, 0, midZ + 6], fov: 60, shift: [0, -0.3] },
  { at: ['earns', 0.7], pos: [midX - 70, 1690, midZ + 190], target: [midX - 70, 0, midZ + 6], fov: 60, shift: [0, -0.3] },
  { at: ['checked', 0], pos: [midX - 50, 1360, midZ + 800], target: [midX - 50, 0, midZ + 60], fov: 60, shift: [0, -0.24] },
  { at: ['checked', 0.45], pos: [pier.A.x + 170, 420, pier.A.z1 + 480], target: [pier.A.x + 4, 0, pier.A.z1 + 96], fov: 60, shift: [0, -0.22] },
  { at: ['checked', 0.85], pos: [pier.A.x + 140, 400, pier.A.z1 + 470], target: [pier.A.x + 2, 0, pier.A.z1 + 98], fov: 60, shift: [0, -0.22] },
  { at: ['cost', 0], pos: [pier.C.x + 40, 32, 330], target: [C.cx - 30, 10, C.cz], fov: 60, shift: [0, -0.3] },
  { at: ['cost', 1], pos: [pier.B.x + 78, 24, 262], target: [C.cx - 16, 12, C.cz], fov: 60, shift: [0, -0.31] },
  { at: ['cost', 2], pos: [pier.B.x + 74, 22, 200], target: [C.cx - 10, 14, C.cz], fov: 60, shift: [0, -0.16] },
];

// What the marina is doing. Numbers run smoothly from one row to the next.
export const STATE = [
  { at: ['hero', 0], hour: 18.8, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.1], hour: 18.8, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.35], hour: 18.6, storm: 0.45, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.6], hour: 18.4, storm: 1, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.85], hour: 18.4, storm: 1, filled: 0.85, k: [1, 1, 0] },
  // The clock runs back, and the marina with it: the boats leave first, then the piers go
  { at: ['empty', -0.45], hour: 15, storm: 0.2, filled: 0, k: [1, 1, 0] },
  { at: ['empty', -0.32], hour: 12.8, storm: 0, filled: 0, k: [1, 0, 0] },
  { at: ['empty', -0.14], hour: 10.2, storm: 0, filled: 0, k: [0, 0, 0] },
  { at: ['empty', 0.35], hour: 9.4, storm: 0, filled: 0, k: [0, 0, 0] },
  { at: ['phase1', 0], hour: 10.6, storm: 0, filled: 0.85, k: [1, 0, 0] },
  { at: ['phase1', 0.3], hour: 11.2, storm: 0, filled: 0.85, k: [1, 0, 0] },
  { at: ['phase2', 0], hour: 13.2, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['phase2', 0.3], hour: 14, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['phase3', 0], hour: 16, storm: 0, filled: 0.85, k: [1, 1, 1] },
  { at: ['phase3', 0.3], hour: 16.2, storm: 0, filled: 0.85, k: [1, 1, 1] },
  { at: ['earns', -0.35], hour: 16.4, storm: 0, filled: 0.6, k: [1, 1, 0.2] },
  // Most boats go out for the afternoon, so the colour of each berth shows
  { at: ['earns', 0], hour: 16.5, storm: 0, filled: 0.1, k: [1, 1, 0] },
  { at: ['earns', 0.75], hour: 16.9, storm: 0, filled: 0.1, k: [1, 1, 0] },
  { at: ['checked', 0], hour: 17.1, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['checked', 0.8], hour: 17.4, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['cost', -0.4], hour: 19.4, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['cost', 0.1], hour: 21.3, storm: 0, filled: 0.85, k: [1, 1, 0] },
];

// Research layers, on from the first mark to the second.
export const LENSES = [
  { lens: 'yield', from: ['earns', -0.4], to: ['earns', 0.95] },
  { lens: 'fairways', from: ['checked', -0.35], to: ['checked', 1.05] },
];

// The pink circle waits until the camera is on its way down to it.
export const MEASURE = { from: ['checked', 0.16], to: ['checked', 1.05] };
