import * as THREE from 'three';
import { HALF } from './terrain.js';

/**
 * Small plants, a square cell at a time, planted when the camera first comes near. At most
 * `perFrame` cells in one frame, so that running into new ground doesn't stutter.
 * plant(x, z, cell, seed) returns the meshes for the cell whose corner is at (x, z).
 */
export function createPatches({ name, cell, reach, perFrame }, plant) {
  const group = new THREE.Group();
  group.name = name;
  const planted = new Set();
  const across = Math.ceil((2 * HALF) / cell);
  const near = Math.ceil(reach / cell);

  group.userData.update = ({ position }) => {
    let budget = perFrame;
    const ci = Math.floor((position.x + HALF) / cell);
    const cj = Math.floor((position.z + HALF) / cell);
    for (let j = Math.max(cj - near, 0); j <= Math.min(cj + near, across - 1); j++) {
      for (let i = Math.max(ci - near, 0); i <= Math.min(ci + near, across - 1); i++) {
        const seed = j * across + i;
        if (budget <= 0 || planted.has(seed)) continue;
        const x = i * cell - HALF;
        const z = j * cell - HALF;
        if (Math.hypot(x + cell / 2 - position.x, z + cell / 2 - position.z) > reach + cell * 0.75) continue;
        planted.add(seed);
        budget--;
        for (const mesh of plant(x, z, cell, seed)) {
          mesh.computeBoundingSphere();
          group.add(mesh);
        }
      }
    }
    for (const mesh of group.children) {
      mesh.visible = mesh.boundingSphere.center.distanceTo(position) < reach + mesh.boundingSphere.radius;
    }
  };
  return group;
}
