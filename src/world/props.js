import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createGrassMaterial } from './grass.js';
import { seeded } from './greybox.js';
import { createPatches } from './patches.js';
import { LOGS, ROCKS, STUMPS, instances, scatter } from './scatter.js';
import { loadSurface } from './surfaces.js';
import { forestAmount, getTerrainHeight, lakeDistance, noise, pathDistance } from './terrain.js';

const TAU = Math.PI * 2;
const FERN_REACH = 42;
const REACH = 75; // beyond it, rocks and stumps are too small to miss
const OVERVIEW = 40; // from this high up, show them all

/** Mossy rocks, stumps, fallen trunks, stones and ferns, from models/woods.glb. skip(x, z): where to put no stones. */
export function createProps(skip) {
  const props = new THREE.Group();
  props.name = 'props';
  const near = []; // see onlyNear()
  let updateFerns = () => {};
  props.userData.update = (camera) => {
    for (const update of near) update(camera);
    updateFerns(camera);
  };
  new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/woods.glb`).then(({ scene }) => {
    const shape = (name) => scene.getObjectByName(name).geometry;
    const rock = createStone();
    const add = (name, material, items) => {
      const mesh = instances(name, shape(name), material, items);
      mesh.castShadow = true;
      near.push(onlyNear(mesh));
      props.add(mesh);
    };

    const standing = (items) => items.map((r) => ({ ...r, y: getTerrainHeight(r.x, r.z), scale: [r.scale, r.scale, r.scale] }));
    const large = standing(ROCKS);
    for (let k = 0; k < 7; k++) add(`rock${k}`, rock, large.filter((_, i) => i % 7 === k));
    const stones = createStones(skip);
    [1, 2, 5].forEach((k, n) => add(`stone${k}`, rock, stones.filter((_, i) => i % 3 === n)));
    add('stump', rock, standing(STUMPS));
    add('log', rock, LOGS);

    loadSurface('fern', (texture) => {
      const ferns = createFerns([0, 1, 2, 3].map((k) => shape(`fern${k}`)), texture);
      props.add(ferns);
      updateFerns = ferns.userData.update;
    }, { color: true, model: true });
  }).catch((error) => console.error('The rocks and ferns did not load.', error));
  return props;
}

/** Draw only the copies within REACH of the camera. Returns what to call every frame. */
function onlyNear(mesh) {
  const all = mesh.instanceMatrix.array.slice();
  const from = new THREE.Vector3(Infinity, 0, 0); // where the camera was when they were last picked
  mesh.frustumCulled = false; // the copies change; what's left is cheap
  return ({ position }) => {
    if (from.distanceTo(position) < 5) return;
    from.copy(position);
    let count = 0;
    for (let i = 0; i < all.length; i += 16) {
      if (position.y < OVERVIEW && Math.hypot(all[i + 12] - position.x, all[i + 14] - position.z) > REACH) continue;
      mesh.instanceMatrix.array.set(all.subarray(i, i + 16), count++ * 16);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  };
}

/** One set of pictures covers all the rocks, the stump and the fallen trunk. */
function createStone() {
  const stone = new THREE.MeshStandardMaterial({ color: 0x6d7072, roughness: 0.95 });
  loadSurface('rocks', (map) => { stone.map = map; stone.color.setScalar(1.3); stone.needsUpdate = true; }, { color: true, model: true });
  loadSurface('rocks_normal', (map) => { stone.normalMap = map; stone.needsUpdate = true; }, { model: true });
  return stone;
}

/** Loose stones, small enough to walk over: most in the woods, some in the open, none by the lake. */
function createStones(skip) {
  const random = seeded(23);
  const unlikely = (x, z) => skip(x, z) || lakeDistance(x, z) < 1.7 || random() > 0.25 + forestAmount(x, z);
  return scatter(320, random, { path: 2.6, landmark: 2, skip: unlikely }, (x, z) => {
    const s = 0.1 + random() ** 3 * 0.32;
    return { x, z, y: getTerrainHeight(x, z), spin: random() * TAU, scale: [s, s * (0.7 + random() * 0.4), s] };
  });
}

/** Ferns under the trees, thicker in some places than others. */
function createFerns(shapes, texture) {
  for (const { attributes: { normal } } of shapes) {
    // Half lit like the ground: their own normals alone are too harsh for something so thin.
    const n = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i);
      n.set(n.x, Math.abs(n.y) + 0.8, n.z).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }
  const material = createGrassMaterial(texture, FERN_REACH);
  return createPatches({ name: 'ferns', cell: 16, reach: FERN_REACH, perFrame: 1 }, (x0, z0, cell, seed) => {
    const random = seeded(seed + 500);
    const ferns = [];
    for (let n = 0; n < 170; n++) {
      const x = x0 + random() * cell;
      const z = z0 + random() * cell;
      const luck = random();
      const size = 1.1 + random() * 0.9;
      const spin = random() * TAU;
      if (noise(x / 8 + 7, z / 8 + 31) < 0.2 + luck * 0.35 || forestAmount(x, z) < 0.75 || pathDistance(x, z) < 2.3) continue;
      ferns.push({
        x, z, y: getTerrainHeight(x, z), spin, scale: [size, size, size],
        color: new THREE.Color(0xc9c9a0).lerp(new THREE.Color(0xffffff), luck).multiplyScalar(1.5),
      });
    }
    // Two of the four shapes in each cell.
    return [0, 1].map((half) => {
      const some = ferns.filter((_, i) => i % 2 === half);
      return some.length ? instances('ferns', shapes[(seed + half * 2 + (seed % 3)) % 4], material, some) : null;
    }).filter(Boolean);
  });
}
