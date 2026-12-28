import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, getTerrainHeight, lakeDistance, pathDistance } from './terrain.js';
import { inLandmark } from './landmarks.js';
import { grey, seeded } from './greybox.js';

const TAU = Math.PI * 2;
export const FOREST = { x: -35, z: 55, inner: 12.5, outer: 27, count: 90 };

/** Trees as data, so collision knows about them without the meshes. */
export const TREES = (() => {
  const random = seeded(5);
  const trees = [];
  for (let tries = 0; trees.length < FOREST.count && tries < 5000; tries++) {
    const angle = random() * TAU;
    const distance = Math.sqrt(random() * (FOREST.outer ** 2 - FOREST.inner ** 2) + FOREST.inner ** 2);
    const x = FOREST.x + Math.cos(angle) * distance;
    const z = FOREST.z + Math.sin(angle) * distance;
    if (pathDistance(x, z) < 3.4) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.5)) continue;
    trees.push({ x, z, scale: 0.75 + random() * 0.65, spin: random() * TAU, tint: random() });
  }
  return trees;
})();

/** One draw call for many copies. items: { x, y, z, spin, scale: [x, y, z], color? } */
function instances(name, geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.name = name;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  items.forEach((item, i) => {
    position.set(item.x, item.y, item.z);
    rotation.setFromAxisAngle(up, item.spin);
    mesh.setMatrixAt(i, matrix.compose(position, rotation, scale.set(...item.scale)));
    if (item.color) mesh.setColorAt(i, item.color);
  });
  mesh.receiveShadow = true;
  return mesh;
}

/** Ring of pines round the cottage clearing. About 10 m tall at scale 1. */
export function createForest() {
  const forest = new THREE.Group();
  forest.name = 'forest';
  const place = TREES.map((t) => ({
    ...t,
    y: getTerrainHeight(t.x, t.z) - 0.15,
    scale: [t.scale, t.scale, t.scale],
    color: new THREE.Color(0x2c3a2c).lerp(new THREE.Color(0x46523a), t.tint),
  }));
  const trunk = new THREE.CylinderGeometry(0.2, 0.32, 3, 7).translate(0, 1.5, 0);
  const crown = mergeGeometries([
    new THREE.ConeGeometry(2.3, 5, 8).translate(0, 4.6, 0),
    new THREE.ConeGeometry(1.6, 4.4, 8).translate(0, 7.8, 0),
  ]);
  const trunks = instances('pineTrunks', trunk, grey(0x43372b), place.map((t) => ({ ...t, color: null })));
  const crowns = instances('pineCrowns', crown, grey(0xffffff, { flatShading: true }), place);
  trunks.castShadow = true;
  crowns.castShadow = true;
  forest.add(trunks, crowns);
  return forest;
}

function scatter(count, random, margins, make) {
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

/** Loose rocks and grass over the open ground. skip(x, z): anywhere else to keep clear. */
export function createScatter(skip) {
  const group = new THREE.Group();
  group.name = 'scatter';
  const random = seeded(23);

  const rocks = scatter(320, random, { path: 2.6, landmark: 2, skip }, (x, z) => {
    const s = 0.12 + random() ** 3 * 0.5;
    return {
      x, z, y: getTerrainHeight(x, z) + s * 0.15, spin: random() * TAU,
      scale: [s * (0.8 + random() * 0.5), s * 0.7, s],
      color: new THREE.Color(0x5b5d5c).lerp(new THREE.Color(0x77756e), random()),
    };
  });
  const rockMesh = instances('rocks', new THREE.DodecahedronGeometry(1), grey(0xffffff, { flatShading: true }), rocks);
  rockMesh.castShadow = true;

  // A tuft is a handful of thin leaning blades. Both sides are modelled, since a double-sided
  // material would flip the normals and turn half of them black.
  const blade = new THREE.BufferGeometry();
  const points = [];
  const normals = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + (i % 2) * 0.4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const lean = 0.16 + (i % 3) * 0.07;
    const h = 0.24 + (i % 2) * 0.12;
    const left = [c * 0.05 - s * 0.03, 0, s * 0.05 + c * 0.03];
    const right = [c * 0.05 + s * 0.03, 0, s * 0.05 - c * 0.03];
    const tip = [c * (0.05 + lean), h, s * (0.05 + lean)];
    points.push(...left, ...right, ...tip, ...right, ...left, ...tip);
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0); // lit like the ground they grow from
  }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const tufts = scatter(9000, random, { path: 2.1, landmark: 0.6, skip }, (x, z) => {
    const s = 0.7 + random() * 0.8;
    return {
      x, z, y: getTerrainHeight(x, z) - 0.02, spin: random() * TAU, scale: [s, s * (0.8 + random() * 0.5), s],
      color: new THREE.Color(0x5d6140).lerp(new THREE.Color(0x7d7850), random()),
    };
  });
  group.add(rockMesh, instances('grassTufts', blade, grey(0xffffff), tufts));
  return group;
}
