import * as THREE from 'three';
import { FOREST, HALF, forestDepth, getTerrainHeight, lakeDistance, pathDistance } from './terrain.js';
import { SEATS } from './camp.js';
import { inLandmark, landmarks, placeInWorld } from './landmarks.js';
import { seeded } from './greybox.js';

const TAU = Math.PI * 2;
const { clamp } = THREE.MathUtils;

/** Fill the woods with `count` things at least `apart` metres from each other and clear of `others`. make() may turn a place down. */
function inWoods(seed, count, apart, others, clear, make) {
  const random = seeded(seed);
  const found = [];
  for (let tries = 0; found.length < count && tries < count * 14; tries++) {
    const x = clamp(FOREST.x + (random() * 2 - 1) * FOREST.halfX, 4 - HALF, HALF - 4);
    const z = clamp(FOREST.z + (random() * 2 - 1) * FOREST.halfZ, 4 - HALF, HALF - 4);
    if (forestDepth(x, z) < 1 || pathDistance(x, z) < clear) continue;
    if (found.some((t) => Math.hypot(t.x - x, t.z - z) < apart)) continue;
    if (others.some((t) => Math.hypot(t.x - x, t.z - z) < 1.9)) continue;
    const item = make(x, z, random);
    if (item) found.push(item);
  }
  return found;
}

// What stands in the woods, as data, so collision knows about it without the meshes.
/** Drawn by forest.js. */
export const TREES = inWoods(5, 620, 3, [], 3.2, (x, z, random) => (
  { x, z, scale: 0.75 + random() * 0.65, spin: random() * TAU, tint: random() }));
/** Rocks to walk round, drawn by props.js. About 2 m across at scale 1. */
export const ROCKS = inWoods(31, 130, 5, TREES, 3.2, (x, z, random) => {
  const scale = 0.5 + random() ** 2 * 0.8;
  return { x, z, scale, spin: random() * TAU, radius: 0.75 * scale };
});
/** Old stumps, drawn by props.js. */
export const STUMPS = inWoods(47, 95, 6, [...TREES, ...ROCKS], 2.8, (x, z, random) => {
  const scale = 0.8 + random() * 0.5;
  return { x, z, scale, spin: random() * TAU, radius: 0.5 * scale };
});

const LOG = { length: 3.05, radius: 0.14 }; // as modelled
/** A fallen trunk lying on the ground. blocks: circles along it to walk round, or jump over. */
function layLog({ x, z, spin, long, thick }) {
  const half = (LOG.length * long) / 2;
  const along = (d) => [x + Math.cos(spin) * d, z - Math.sin(spin) * d];
  const [a, b] = [getTerrainHeight(...along(-half)), getTerrainHeight(...along(half))];
  const radius = LOG.radius * thick;
  const steps = Math.ceil((2 * half) / 0.35);
  const blocks = Array.from({ length: steps + 1 }, (_, i) => {
    const [bx, bz] = along(-half + radius + ((2 * half - 2 * radius) * i) / steps);
    return { x: bx, z: bz, radius, top: getTerrainHeight(bx, bz) + 2 * radius };
  });
  return { x, z, y: (a + b) / 2, spin, tilt: Math.atan2(b - a, 2 * half), scale: [long, thick, thick], blocks };
}
const camp = landmarks.find(({ id }) => id === 'camp');
const standing = [...TREES, ...ROCKS, ...STUMPS];
/** Dead trunks on the ground, drawn by props.js, and the seats at the camp. */
export const LOGS = [
  ...SEATS.map((seat) => layLog({ ...seat, ...placeInWorld(camp, seat.x, seat.z) })),
  ...inWoods(59, 70, 7, standing, 3.4, (x, z, random) => {
    const log = layLog({ x, z, spin: random() * TAU, long: 1.2 + random() * 1.1, thick: 1.5 + random() * 1.2 });
    const free = log.blocks.every((b) => pathDistance(b.x, b.z) > 2.6
      && standing.every((t) => Math.hypot(t.x - b.x, t.z - b.z) > (t.radius ?? 0.3) + b.radius + 0.1));
    return free ? log : null;
  }),
];

/** One draw call for many copies. items: { x, y, z, spin, tilt?, scale: [x, y, z], color? } */
export function instances(name, geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.name = name;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const across = new THREE.Vector3(0, 0, 1);
  const leaning = new THREE.Quaternion();
  items.forEach((item, i) => {
    position.set(item.x, item.y, item.z);
    rotation.setFromAxisAngle(up, item.spin);
    if (item.tilt) rotation.multiply(leaning.setFromAxisAngle(across, item.tilt));
    mesh.setMatrixAt(i, matrix.compose(position, rotation, scale.set(...item.scale)));
    if (item.color) mesh.setColorAt(i, item.color);
  });
  mesh.receiveShadow = true;
  return mesh;
}

export function scatter(count, random, margins, make) {
  const items = [];
  for (let tries = 0; items.length < count && tries < count * 8; tries++) {
    const x = (random() * 2 - 1) * (HALF - 3);
    const z = (random() * 2 - 1) * (HALF - 3);
    if (lakeDistance(x, z) < 1.12 || pathDistance(x, z) < margins.path || inLandmark(x, z, margins.landmark)) continue;
    if (margins.skip?.(x, z)) continue;
    items.push(make(x, z));
  }
  return items;
}
