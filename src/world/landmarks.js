import { CASTLE_HILL, LAKE, getTerrainHeight } from './terrain.js';
import { createCastle } from './castle.js';
import { createCathedral } from './cathedral.js';
import { createCottage } from './cottage.js';
import { POST, TENT, createCamp } from './camp.js';
import { JETTY, createLakeDock } from './lakeDock.js';

/**
 * Where every landmark is and what it blocks. To swap in a .glb, replace the inside of its
 * create function and keep returning a THREE.Group with the same origin and its front to +Z;
 * position, rotation, lights and collision all come from here.
 *
 *   rotation   about Y. Everything below it is in the landmark's own space, before rotation.
 *   footprint  overall ground it covers: keeps scatter out, drawn on the minimap
 *   colliders  what you bump into. box: x, z, width, depth, height; round: x, z, radius, height.
 *              walkable: its top can be stood on (steps, decks), if it's low enough to step onto
 *   lights     warm point lights with a small visible flame, or for `fire` (its height in metres) a burning, flickering one
 */
const box = (x, z, width, depth, height, walkable = false) => ({ x, z, width, depth, height, walkable });
const round = (x, z, radius, height) => ({ x, z, radius, height });

export const landmarks = [
  {
    id: 'bigCastle',
    label: 'Castle',
    position: { x: CASTLE_HILL.x, z: CASTLE_HILL.z },
    rotation: 0, // gate faces south, +Z
    footprint: { x: 0, z: 0, width: 36, depth: 28 },
    colliders: [
      box(0, -11, 30, 1.6, 10),
      box(-15, 0, 1.6, 22, 10),
      box(15, 0, 1.6, 22, 10),
      box(-10, 11, 10, 1.6, 10),
      box(10, 11, 10, 1.6, 10),
      ...[[-15, -11], [15, -11], [-15, 11], [15, 11]].map(([x, z]) => round(x, z, 2.8, 18)),
      box(-3.5, 11.5, 3, 5, 12), // gatehouse either side of the arch
      box(3.5, 11.5, 3, 5, 12),
      box(0, -3.5, 12, 10, 28), // keep
      round(-3.4, 15.2, 0.4, 1.4),
      round(3.4, 15.2, 0.4, 1.4),
    ],
    lights: [
      { x: -3.4, y: 1.75, z: 15.2, color: 0xff8a3c, intensity: 60, distance: 22, fire: 0.75, base: 1.4 },
      { x: 3.4, y: 1.75, z: 15.2, color: 0xff8a3c, intensity: 60, distance: 22, fire: 0.75, base: 1.4 },
    ],
    create: createCastle,
  },
  {
    id: 'bigCathedral',
    label: 'Cathedral',
    position: { x: -65, z: -10 },
    rotation: Math.PI / 2, // facade faces east, +X
    footprint: { x: 0, z: 0, width: 22, depth: 40 },
    colliders: [
      box(0, -3.5, 12, 33, 18),
      box(0, -5.5, 22, 27, 9),
      box(-7.6, 12, 6.8, 7, 28),
      box(7.6, 12, 6.8, 7, 28),
      box(0, 15.1, 18, 4.2, 0.72, true), // steps
      box(0, 17.65, 18, 0.9, 0.54, true),
      box(0, 18.55, 18, 0.9, 0.36, true),
      box(0, 19.45, 18, 0.9, 0.18, true),
    ],
    lights: [],
    create: createCathedral,
  },
  {
    id: 'lakeShore',
    label: 'Lake',
    position: { x: LAKE.x, z: LAKE.z, y: 0 },
    rotation: 0,
    footprint: { x: 0, z: 0, radius: LAKE.radius },
    colliders: [
      box((JETTY.from + JETTY.to) / 2, 0, JETTY.to - JETTY.from, JETTY.width, JETTY.deck, true),
    ],
    lights: [
      { x: JETTY.to - 0.25, y: 2.1, z: 0.35, color: 0xffa550, intensity: 28, distance: 16, flame: 0.13 },
    ],
    create: createLakeDock,
  },
  {
    id: 'forestCottage',
    label: 'Cottage',
    position: { x: -35, z: 55 },
    rotation: Math.PI, // porch faces north, -Z
    footprint: { x: 0, z: 0.8, width: 7, depth: 6.6 },
    colliders: [
      box(0, 0, 7, 5, 5),
      box(-0.9, 3.3, 3.4, 1.6, 0.25, true), // porch
    ],
    lights: [
      { x: 0.35, y: 2, z: 3.7, color: 0xffa040, intensity: 22, distance: 14, flame: 0.1 },
    ],
    create: createCottage,
  },
  {
    id: 'camp',
    label: 'Camp',
    position: { x: 12, z: 88 },
    rotation: 0, // the trail comes in from the north, -Z
    footprint: { x: 0, z: 0, radius: 5 },
    colliders: [
      round(0, 0, 0.75, 1),
      box(TENT.x, TENT.z, TENT.width, TENT.depth, TENT.height),
      box(4.3, 3.1, 1.1, 0.6, 0.6),
    ],
    lights: [
      { x: 0, y: 1.1, z: 0, color: 0xff8a3c, intensity: 42, distance: 22, fire: 1.25, base: 0.1 },
    ],
    post: POST,
    create: createCamp,
  },
];

for (const { position } of landmarks) position.y ??= getTerrainHeight(position.x, position.z);

/** Local landmark coordinates to world. */
export function placeInWorld({ position, rotation }, x, z) {
  return {
    x: position.x + x * Math.cos(rotation) + z * Math.sin(rotation),
    z: position.z + z * Math.cos(rotation) - x * Math.sin(rotation),
  };
}

/** Is (x, z) on or within `margin` of any landmark's footprint? */
export function inLandmark(x, z, margin = 0) {
  return landmarks.some(({ position, rotation, footprint: f }) => {
    const dx = x - position.x;
    const dz = z - position.z;
    const lx = dx * Math.cos(rotation) - dz * Math.sin(rotation) - f.x;
    const lz = dz * Math.cos(rotation) + dx * Math.sin(rotation) - f.z;
    if (f.radius) return Math.hypot(lx, lz) < f.radius + margin;
    return Math.abs(lx) < f.width / 2 + margin && Math.abs(lz) < f.depth / 2 + margin;
  });
}
