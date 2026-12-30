import * as THREE from 'three';
import { HALF, LAKE, getTerrainHeight } from './world/terrain.js';
import { landmarks, placeInWorld } from './world/landmarks.js';
import { LOGS, ROCKS, STUMPS, TREES } from './world/scatter.js';

/**
 * What the player can stand on, bump into and climb. Built from the layout in world/landmarks.js,
 * never from the meshes, so models can change without touching it.
 */
export const STEP = 0.35; // anything lower than this is walked over rather than bumped into
const WADE = 0.6; // how deep you can walk into the lake
const EDGE = HALF - 2;

// Solids are boxes { x, z, yaw, halfX, halfZ, top } or cylinders { x, z, radius, top }.
function box(x, z, yaw, width, depth, height) {
  return { x, z, yaw, halfX: width / 2, halfZ: depth / 2, height, top: getTerrainHeight(x, z) + height };
}

/** Boxes with ledges to climb: just the training container for now. */
export const BOXES = [box(22, -22, 0.2, 6.1, 2.44, 2.6)];

const solids = landmarks.flatMap((landmark) => landmark.colliders.map((c) => ({
  ...placeInWorld(landmark, c.x, c.z),
  yaw: landmark.rotation,
  halfX: c.width / 2,
  halfZ: c.depth / 2,
  radius: c.radius,
  top: landmark.position.y + c.height,
  walkable: c.walkable,
})));
const PLATFORMS = [...BOXES, ...solids.filter((s) => s.walkable)];
const BLOCK_BOXES = [...PLATFORMS, ...solids.filter((s) => !s.walkable && !s.radius)];
const BLOCK_ROUND = [
  ...solids.filter((s) => s.radius),
  ...TREES.map(({ x, z, scale }) => ({ x, z, radius: 0.26 * scale, top: 20 })),
  ...[...ROCKS, ...STUMPS].map(({ x, z, radius }) => ({ x, z, radius, top: 20 })), // nothing to stand on: they're too uneven
  ...LOGS.flatMap(({ blocks }) => blocks), // low enough to jump over
];

const rotate = (x, z, yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), z * Math.cos(yaw) - x * Math.sin(yaw)];
const toLocal = (b, x, z) => rotate(x - b.x, z - b.z, -b.yaw);
const toWorld = (b, lx, lz) => {
  const [x, z] = rotate(lx, lz, b.yaw);
  return [x + b.x, z + b.z];
};

/** Highest surface at (x, z) that something at height `y` could be standing on. */
export function groundAt(x, z, y) {
  let ground = getTerrainHeight(x, z);
  for (const b of PLATFORMS) {
    if (y < b.top - STEP || b.top <= ground) continue;
    const [lx, lz] = toLocal(b, x, z);
    if (Math.abs(lx) <= b.halfX && Math.abs(lz) <= b.halfZ) ground = b.top;
  }
  return ground;
}

const tooDeep = (x, z, y) => groundAt(x, z, y) < LAKE.waterLevel - WADE;

/** Push a standing circle out of solid things, at most `limit` far each. True if it touched. */
function pushOut(position, radius, limit) {
  let touched = false;
  for (const b of BLOCK_BOXES) {
    if (position.y >= b.top - STEP) continue;
    let [lx, lz] = toLocal(b, position.x, position.z);
    const dx = b.halfX + radius - Math.abs(lx);
    const dz = b.halfZ + radius - Math.abs(lz);
    if (dx <= 0 || dz <= 0) continue;
    if (dx < dz) lx += Math.sign(lx || 1) * Math.min(dx, limit);
    else lz += Math.sign(lz || 1) * Math.min(dz, limit);
    [position.x, position.z] = toWorld(b, lx, lz);
    touched = true;
  }
  for (const c of BLOCK_ROUND) {
    if (position.y >= c.top) continue;
    const dx = position.x - c.x;
    const dz = position.z - c.z;
    const distance = Math.hypot(dx, dz) || 1e-6;
    const depth = c.radius + radius - distance;
    if (depth <= 0) continue;
    const push = Math.min(depth, limit) / distance;
    position.x += dx * push;
    position.z += dz * push;
    touched = true;
  }
  return touched;
}

/** Is something this big, floating at `position`, inside a wall, tree or rock? */
export const inSolid = ({ x, y, z }, radius) => pushOut({ x, y, z }, radius, Infinity);

/**
 * Keep a body that just moved from `from` to `position` out of walls, deep water and the edge of
 * the map. Edits `position`; true if anything was in the way.
 */
export function collide(position, from, radius, limit = Infinity) {
  let touched = pushOut(position, radius, limit);
  if (touched) pushOut(position, radius, limit); // corners: the first push may lead into the next wall
  if (tooDeep(position.x, position.z, position.y) && !tooDeep(from.x, from.z, position.y)) {
    // Slide along the shore if one direction is still fine.
    if (!tooDeep(position.x, from.z, position.y)) position.z = from.z;
    else if (!tooDeep(from.x, position.z, position.y)) position.x = from.x;
    else Object.assign(position, { x: from.x, z: from.z });
    touched = true;
  }
  const x = THREE.MathUtils.clamp(position.x, -EDGE, EDGE);
  const z = THREE.MathUtils.clamp(position.z, -EDGE, EDGE);
  if (x !== position.x || z !== position.z) touched = true;
  position.x = x;
  position.z = z;
  return touched;
}

/**
 * The top edge someone at (x, z) facing `yaw` would reach for, if there is one in front of them.
 * Returns the point on the edge, its height, and the direction facing squarely into the wall.
 */
export function findLedge({ x, z }, yaw, reach = 0.8, margin = 0.5) {
  for (const b of BOXES) {
    const [lx, lz] = toLocal(b, x, z);
    const facing = yaw - b.yaw;
    const faces = [
      { out: -b.halfZ - lz, along: lx, half: b.halfX, yaw: 0, at: (s) => [s, -b.halfZ] },
      { out: lz - b.halfZ, along: lx, half: b.halfX, yaw: Math.PI, at: (s) => [s, b.halfZ] },
      { out: -b.halfX - lx, along: lz, half: b.halfZ, yaw: Math.PI / 2, at: (s) => [-b.halfX, s] },
      { out: lx - b.halfX, along: lz, half: b.halfZ, yaw: -Math.PI / 2, at: (s) => [b.halfX, s] },
    ];
    for (const face of faces) {
      if (face.out < 0 || face.out > reach || Math.abs(face.along) > face.half) continue;
      if (Math.cos(facing - face.yaw) < 0.64) continue; // within ~50 degrees of square on
      const s = THREE.MathUtils.clamp(face.along, margin - face.half, face.half - margin);
      const [ex, ez] = toWorld(b, ...face.at(s));
      return { x: ex, z: ez, y: b.top, yaw: b.yaw + face.yaw };
    }
  }
  return null;
}

/** How far along from -> to (0..1) you get before hitting a box grown by `pad`. */
export function clearFraction(from, to, pad) {
  let nearest = 1;
  for (const b of BLOCK_BOXES) {
    const [ax, az] = toLocal(b, from.x, from.z);
    const [bx, bz] = toLocal(b, to.x, to.z);
    let enter = 0;
    let exit = 1;
    const slab = (a, d, lo, hi) => {
      if (Math.abs(d) < 1e-9) {
        if (a < lo || a > hi) exit = -1;
        return;
      }
      const t1 = (lo - a) / d;
      const t2 = (hi - a) / d;
      enter = Math.max(enter, Math.min(t1, t2));
      exit = Math.min(exit, Math.max(t1, t2));
    };
    slab(ax, bx - ax, -b.halfX - pad, b.halfX + pad);
    slab(az, bz - az, -b.halfZ - pad, b.halfZ + pad);
    slab(from.y, to.y - from.y, -Infinity, b.top + pad);
    // Ignore a box we start inside of: that's the player pressed up against it.
    if (enter < exit && enter > 0) nearest = Math.min(nearest, enter);
  }
  return nearest;
}
