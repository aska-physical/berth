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
  { at: ['hero', 0.55], pos: [E.mid.x + 190, 40, E.mid.z - 98], target: [E.mid.x - 170, 14, E.mid.z + 40], fov: 41, shift: [0, -0.3] },
  { at: ['entrance', -0.35], pos: [E.mid.x + 120, 46, E.mid.z - 24], target: [E.mid.x - 180, 6, E.mid.z + 20], fov: 46, shift: [0, -0.12] },
  // Through it, then up over the wall: rough sea one side, still water the other
  { at: ['entrance', 0.05], pos: [E.mid.x - 10, 42, E.mid.z + 96], target: [E.mid.x - 380, 0, E.mid.z + 190], fov: 50, shift: [-0.04, 0] },
  { at: ['entrance', 0.8], pos: [E.mid.x - 130, 66, E.mid.z + 168], target: [E.mid.x - 560, 0, E.mid.z + 200], fov: 50, shift: [-0.06, 0] },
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
  { at: ['checked', 0], pos: [380, 980, midZ + 700], target: [380, 0, midZ + 40], fov: 42, shift: [-0.19, 0.02] },
  { at: ['checked', 0.45], pos: [pier.A.x + 250, 250, pier.A.z1 + 340], target: [pier.A.x + 30, 0, pier.A.z1 + 50], fov: 42, shift: [-0.2, 0] },
  { at: ['checked', 0.85], pos: [pier.A.x + 214, 224, pier.A.z1 + 330], target: [pier.A.x + 24, 0, pier.A.z1 + 54], fov: 42, shift: [-0.2, 0] },
  // Night, down on the water, the lit shore ahead
  { at: ['cost', 0], pos: [pier.C.x + 128, 34, 330], target: [C.cx - 40, 10, C.cz], fov: 48, shift: [0.18, 0] },
  { at: ['cost', 1], pos: [pier.B.x + 84, 24, 262], target: [C.cx - 30, 12, C.cz], fov: 48, shift: [0.16, 0] },
  { at: ['cost', 2], pos: [pier.B.x + 78, 22, 200], target: [C.cx - 20, 14, C.cz], fov: 48, shift: [0.08, 0] },
];

// Tall screens: the words take the lower half, so every subject sits high and
// has to fit a view about thirty degrees wide.
export const TALL = [
  { at: ['hero', 0], pos: [E.mid.x + 368, 27, E.mid.z - 206], target: [E.mid.x - 150, 27, E.mid.z + 60], fov: 60, shift: [0, 0.125] },
  { at: ['hero', 0.55], pos: [E.mid.x + 300, 42, E.mid.z - 160], target: [E.mid.x - 160, 14, E.mid.z + 62], fov: 60, shift: [0, -0.28] },
  { at: ['entrance', -0.3], pos: [E.mid.x + 150, 44, E.mid.z - 46], target: [E.mid.x - 180, 6, E.mid.z + 40], fov: 60, shift: [0, -0.24] },
  { at: ['entrance', 0.05], pos: [E.mid.x - 4, 46, E.mid.z + 100], target: [E.mid.x - 380, 0, E.mid.z + 196], fov: 60, shift: [0, -0.2] },
  { at: ['entrance', 0.8], pos: [E.mid.x - 120, 78, E.mid.z + 176], target: [E.mid.x - 540, 0, E.mid.z + 108], fov: 60, shift: [0, -0.2] },
  { at: ['empty', 0], pos: [midX + 160, 520, 1290], target: [midX - 60, 0, 170], fov: 60, shift: [0, -0.1] },
  { at: ['phase1', 0], pos: [330, 395, 1020], target: [186, 0, 180], fov: 60, shift: [0, -0.13] },
  { at: ['phase2', 0], pos: [510, 565, 1330], target: [midX - 80, 0, 190], fov: 60, shift: [0, -0.13] },
  { at: ['phase3', 0], pos: [250, 130, 200], target: [110, 0, -170], fov: 60, shift: [0, -0.13] },
  { at: ['phase3', 0.2], pos: [244, 126, 194], target: [108, 0, -170], fov: 60, shift: [0, -0.13] },
  { at: ['earns', 0], pos: [midX - 95, 1330, midZ + 130], target: [midX - 95, 0, midZ + 6], fov: 60, shift: [0, -0.2] },
  { at: ['earns', 0.7], pos: [midX - 95, 1290, midZ + 190], target: [midX - 95, 0, midZ + 6], fov: 60, shift: [0, -0.2] },
  { at: ['checked', 0], pos: [midX - 28, 1050, midZ + 640], target: [midX - 28, 0, midZ + 60], fov: 60, shift: [0, -0.2] },
  { at: ['checked', 0.45], pos: [pier.A.x + 170, 286, pier.A.z1 + 340], target: [pier.A.x + 10, 0, pier.A.z1 + 66], fov: 60, shift: [0, -0.2] },
  { at: ['checked', 0.85], pos: [pier.A.x + 140, 262, pier.A.z1 + 330], target: [pier.A.x + 6, 0, pier.A.z1 + 68], fov: 60, shift: [0, -0.2] },
  { at: ['cost', 0], pos: [pier.C.x + 40, 32, 330], target: [C.cx - 30, 10, C.cz], fov: 60, shift: [0, -0.3] },
  { at: ['cost', 1], pos: [pier.B.x + 78, 24, 262], target: [C.cx - 16, 12, C.cz], fov: 60, shift: [0, -0.31] },
  { at: ['cost', 2], pos: [pier.B.x + 74, 22, 200], target: [C.cx - 10, 14, C.cz], fov: 60, shift: [0, -0.16] },
];

// What the marina is doing. Numbers run smoothly from one row to the next.
export const STATE = [
  { at: ['hero', 0], hour: 18.8, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', -0.35], hour: 18.8, storm: 0, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.15], hour: 18.5, storm: 0.55, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.5], hour: 18.4, storm: 1, filled: 0.85, k: [1, 1, 0] },
  { at: ['entrance', 0.85], hour: 18.4, storm: 1, filled: 0.85, k: [1, 1, 0] },
  // The clock runs back, and the marina with it
  { at: ['empty', -0.45], hour: 15, storm: 0.2, filled: 0.85, k: [1, 0.6, 0] },
  { at: ['empty', -0.12], hour: 10.5, storm: 0, filled: 0.85, k: [0.45, 0, 0] },
  { at: ['empty', 0.05], hour: 9.4, storm: 0, filled: 0.85, k: [0, 0, 0] },
  { at: ['empty', 0.35], hour: 9.4, storm: 0, filled: 0.85, k: [0, 0, 0] },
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

// The pink measured line waits until the camera is on its way down to it.
export const MEASURE = { from: ['checked', 0.16], to: ['checked', 1.05] };
