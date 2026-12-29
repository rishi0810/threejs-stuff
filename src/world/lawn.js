import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGrassMaterial } from './grass.js';
import { seeded } from './greybox.js';
import { inLandmark } from './landmarks.js';
import { createPatches } from './patches.js';
import { instances } from './scatter.js';
import { loadSurface } from './surfaces.js';
import { forestAmount, getTerrainHeight, hillAmount, lakeDistance, pathDistance } from './terrain.js';

const REACH = 30; // it's ankle high, so nobody sees it further off
const DENSITY = 5; // tufts per square metre in the open

/** Short grass underfoot. skip(x, z): where to leave it out. */
export function createLawn(skip) {
  const lawn = new THREE.Group();
  lawn.name = 'lawn';
  lawn.userData.update = () => {};
  loadSurface('lawn', (texture) => {
    const geometry = createTuft();
    const material = createLawnMaterial(texture);
    const patches = createPatches({ name: 'tufts', cell: 12, reach: REACH, perFrame: 2 }, (x, z, cell, seed) => {
      const tufts = plant(x, z, cell, seed, skip);
      return tufts.length ? [instances('tufts', geometry, material, tufts)] : [];
    });
    lawn.add(patches);
    lawn.userData.update = patches.userData.update;
  }, { color: true });
  return lawn;
}

function plant(x0, z0, cell, seed, skip) {
  const random = seeded(seed + 9000);
  const tufts = [];
  for (let n = 0; n < cell * cell * DENSITY; n++) {
    const x = x0 + random() * cell;
    const z = z0 + random() * cell;
    const luck = random();
    const size = 1 + random() * 0.7;
    const spin = random() * Math.PI * 2;
    const tint = random();
    const woods = forestAmount(x, z);
    if (luck < woods * 0.1 || hillAmount(x, z) > 0.15 + luck * 0.2 || lakeDistance(x, z) < 1.16 + luck * 0.15) continue;
    if (pathDistance(x, z) < 1.7 + luck * 0.7 || inLandmark(x, z, 0.15) || skip(x, z)) continue;
    tufts.push({
      x, z, y: getTerrainHeight(x, z) - 0.01, spin, scale: [size, size * (0.75 + luck * 0.4), size],
      color: new THREE.Color(0xb9b394).lerp(new THREE.Color(0xe2cf9f), tint).multiplyScalar(2.3 * (1 - 0.3 * woods)), // the pictures are dark: they have their own shade in them
    });
  }
  return tufts;
}

/** Three upright cards crossing each other, 0.64 x 0.32 m, lit like the ground. */
function createTuft() {
  const tuft = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(0.64, 0.32)
    .translate(0, 0.16, 0.05).rotateY((k * Math.PI) / 3)));
  const { normal, uv } = tuft.attributes;
  for (let i = 0; i < normal.count; i++) {
    normal.setXYZ(i, 0, 1, 0);
    uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.485); // one of the four pictures, short of the roots of the one above
  }
  return tuft;
}

function createLawnMaterial(texture) {
  return createGrassMaterial(texture, REACH, (shader) => {
    // Which of the four, by where it grows.
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vec2 pick = floor(2.0 * fract(sin(vec2(dot(instanceMatrix[3].xz, vec2(12.99, 78.23)), dot(instanceMatrix[3].xz, vec2(39.35, 11.14)))) * 4375.85));
      vMapUv += 0.5 * min(pick, 1.0);`);
  });
}
