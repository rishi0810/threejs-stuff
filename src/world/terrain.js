import * as THREE from 'three';

/**
 * Ground shape and paint. 1 unit = 1 m, Y up, north is -Z.
 *
 * getTerrainHeight() is the single source of truth: it reads the very triangles that are drawn, so
 * anything placed with it sits exactly on the visible ground.
 */
export const WORLD_SIZE = 240;
export const HALF = WORLD_SIZE / 2;

export const CASTLE_HILL = { x: 0, z: -70, height: 4 };
/** The woods: an oval over the whole south-west, less its clearings: the cottage's, an empty one and the camp's. */
export const FOREST = { x: -30, z: 74, halfX: 84, halfZ: 52 };
export const CLEARINGS = [{ x: -35, z: 55, radius: 12.5 }, { x: -78, z: 82, radius: 9 }, { x: 12, z: 88, radius: 13 }];
export const LAKE = { x: 55, z: 20, radius: 22.5, bottom: -2, waterLevel: -0.3 };

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Smooth random field, 0..1, with features about 1 unit across. */
export function noise(x, z) {
  const hash = (i, j) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = smoothstep(x - i, 0, 1);
  const v = smoothstep(z - j, 0, 1);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

// --- Paths: dirt tracks from the crossroads at (0, 0) to each landmark's entrance ---
const PATH_POINTS = {
  castle: [[0, 0], [2.5, -16], [-2, -36], [0, -52], [0, -66]],
  cathedral: [[0, 0], [-16, 2], [-31, -6], [-44, -10]],
  lake: [[0, 0], [12, 1], [22, 12], [31.5, 20]],
  cottage: [[0, 0], [-7, 16], [-23, 31], [-34, 42], [-35, 50.5]],
  // Trails through the woods to the other clearings
  westWoods: [[-34, 42], [-51, 45], [-66, 60], [-78, 80]],
  camp: [[-19, 28], [-9, 46], [3, 66], [10, 82], [14.6, 86.5], [13, 91], [9.4, 89]], // ends in a loop round the fire
};
export const PATH_WIDTH = 3.4;
export const PATHS = Object.fromEntries(Object.entries(PATH_POINTS).map(([name, points]) => {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  return [name, curve.getSpacedPoints(28).map(({ x, z }) => [x, z])];
}));
const TRACKS = Object.values(PATHS).map((path) => ({
  segments: path.slice(1).map((b, i) => [path[i], b]),
  box: new THREE.Box2().setFromPoints(path.map(([x, z]) => new THREE.Vector2(x, z))),
}));

/** Metres from (x, z) to the middle of the nearest path. */
export function pathDistance(x, z) {
  let nearest = Infinity;
  for (const { segments, box: { min, max } } of TRACKS) {
    if (Math.hypot(Math.max(min.x - x, x - max.x, 0), Math.max(min.y - z, z - max.y, 0)) >= nearest) continue;
    for (const [[ax, az], [bx, bz]] of segments) {
      const dx = bx - ax;
      const dz = bz - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return nearest;
}

// --- Shape ---
/** Shoreline radius in a given direction (angle from +X towards +Z). */
export function shoreRadius(angle) {
  return LAKE.radius * (1 + 0.07 * Math.sin(2 * angle + 0.6) + 0.05 * Math.sin(3 * angle + 2.1) + 0.025 * Math.sin(5 * angle));
}

/** 0 at the middle of the lake, 1 on the waterline, more beyond. */
export function lakeDistance(x, z) {
  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  return Math.hypot(dx, dz) / shoreRadius(Math.atan2(dz, dx));
}

/** 1 on the flat top of the castle hill, falling to 0 at its foot. */
export function hillAmount(x, z) {
  const outside = Math.hypot(
    Math.max(Math.abs(x - CASTLE_HILL.x) - 15, 0),
    Math.max(Math.abs(z - CASTLE_HILL.z) - 11, 0),
  );
  return 1 - smoothstep(outside, 8, 30);
}

function shape(x, z) {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const hill = hillAmount(x, z);

  // Level ground under the buildings.
  const pad = Math.max(
    1 - smoothstep(Math.hypot(Math.max(Math.abs(x + 65) - 20, 0), Math.max(Math.abs(z + 10) - 11, 0)), 2, 12),
    1 - smoothstep(Math.hypot(x + 35, z - 55), 7, 14),
  );
  const swell = 0.1 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.06) + 0.06 * Math.sin((x - z) * 0.13);
  const plains = swell * (1 - pad);

  const crest = 6 + 1.6 * Math.sin(angle * 5 + 1) + 1.1 * Math.sin(angle * 11 + 2) + 0.7 * Math.sin(x * 0.11) * Math.sin(z * 0.13);
  const ridge = smoothstep(r, 100, 124) * crest;

  const crags = ((noise(x / 4.5, z / 4.5) - 0.5) * 1.1 + (noise(x / 2.2 + 9, z / 2.2) - 0.5) * 0.5) * 4 * hill * (1 - hill)
    * smoothstep(pathDistance(x, z), 2, 6);
  let h = (plains + ridge) * (1 - hill) + CASTLE_HILL.height * hill + crags;

  const d = lakeDistance(x, z);
  if (d < 1) h = lerp(LAKE.bottom, LAKE.waterLevel, Math.pow(d, 2.4));
  else if (d < 1.4) h = lerp(h, LAKE.waterLevel, ((1.4 - d) / 0.4) ** 2);
  return h;
}

// --- Heightfield on a 1 m grid ---
const N = WORLD_SIZE + 1;
const field = new Float32Array(N * N);
for (let iz = 0; iz < N; iz++) {
  for (let ix = 0; ix < N; ix++) field[iz * N + ix] = shape(ix - HALF, iz - HALF);
}

export function getTerrainHeight(x, z) {
  const gx = clamp(x + HALF, 0, WORLD_SIZE);
  const gz = clamp(z + HALF, 0, WORLD_SIZE);
  const ix = Math.min(Math.floor(gx), WORLD_SIZE - 1);
  const iz = Math.min(Math.floor(gz), WORLD_SIZE - 1);
  const u = gx - ix;
  const v = gz - iz;
  const i = iz * N + ix;
  // Same diagonal as PlaneGeometry's triangles.
  const right = field[i + 1];
  const down = field[i + N];
  if (u + v <= 1) return field[i] + (right - field[i]) * u + (down - field[i]) * v;
  const far = field[i + N + 1];
  return far + (down - far) * (1 - u) + (right - far) * (1 - v);
}

// --- Paint ---
const OLIVE = new THREE.Color(0x565b3a);
const OLIVE_DRY = new THREE.Color(0x676444);
const RIDGE = new THREE.Color(0x4a4d3c);
const MUD = new THREE.Color(0x40382b);
const LAKEBED = new THREE.Color(0x2a2c26);
const ROCK = new THREE.Color(0x66676a);
const ROCK_DARK = new THREE.Color(0x4f5052);
const DIRT = new THREE.Color(0x7a6248);
const FLOOR = new THREE.Color(0x43462c); // moss and needles under the firs
const mixed = new THREE.Color();

/** 1 on the paths, with ragged edges. */
function pathAmount(x, z) {
  const edge = PATH_WIDTH / 2 + (noise(x / 2.1 + 80, z / 2.1) - 0.5) * 0.7;
  return 1 - smoothstep(pathDistance(x, z), edge - 0.5, edge + 0.9);
}

/** Metres into the forest from its edge; negative outside, in the clearings and by the lake. */
export function forestDepth(x, z) {
  let depth = (1 - Math.hypot((x - FOREST.x) / FOREST.halfX, (z - FOREST.z) / FOREST.halfZ)) * FOREST.halfZ;
  depth = Math.min(depth, (lakeDistance(x, z) - 1.35) * LAKE.radius);
  for (const c of CLEARINGS) depth = Math.min(depth, Math.hypot(x - c.x, z - c.z) - c.radius);
  return depth + (noise(x / 6 + 60, z / 6) - 0.5) * 5;
}

/** 1 under the firs, 0 in the open. */
export const forestAmount = (x, z) => smoothstep(forestDepth(x, z), -3, 1.5);

/**
 * Which of the two ground textures covers (x, z), 0 grass to 1 earth, and how much of its own
 * colour it brings; the rest is getTerrainColor()'s. Rock and mud only borrow the earth's grain.
 */
export function getGroundCover(x, z) {
  const wild = Math.max(smoothstep(hillAmount(x, z), 0.12, 0.6), 1 - smoothstep(lakeDistance(x, z), 1.06, 1.34));
  const earth = Math.max(pathAmount(x, z), forestAmount(x, z) * 0.45); // under the firs, earth shows through the green
  return [Math.max(wild, earth), 0.6 * (1 - wild)];
}

/** Ground colour at (x, z), also used by the minimap. */
export function getTerrainColor(x, z, out = new THREE.Color()) {
  const patch = noise(x / 17, z / 17) * 0.65 + noise(x / 7 + 40, z / 7) * 0.35;
  const grain = noise(x / 2.1 + 80, z / 2.1);
  out.copy(OLIVE).lerp(OLIVE_DRY, patch * 0.8 + grain * 0.2);
  out.lerp(RIDGE, smoothstep(Math.hypot(x, z), 98, 118) * 0.8);
  out.lerp(mixed.copy(ROCK).lerp(ROCK_DARK, grain * 0.7), smoothstep(hillAmount(x, z), 0.12, 0.6));
  out.lerp(FLOOR, forestAmount(x, z) * 0.9);
  const d = lakeDistance(x, z);
  out.lerp(MUD, 1 - smoothstep(d, 1.06, 1.34));
  out.lerp(LAKEBED, 1 - smoothstep(d, 0.6, 1));
  out.lerp(DIRT, pathAmount(x, z) * 0.85);
  return out;
}

/** The bare shape, painted. ground.js makes a mesh of it. */
export function createTerrainGeometry() {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, WORLD_SIZE, WORLD_SIZE);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const cover = new Float32Array(position.count * 2);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    position.setY(i, field[i]);
    getTerrainColor(x, z, color).toArray(colors, i * 3);
    cover.set(getGroundCover(x, z), i * 2);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('cover', new THREE.BufferAttribute(cover, 2));
  geometry.computeVertexNormals();
  return geometry;
}
