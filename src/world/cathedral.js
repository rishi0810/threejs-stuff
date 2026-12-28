import * as THREE from 'three';
import { add, archPath, block, gable, grey } from './greybox.js';

/** 22 x 40 m. Origin: centre of the footprint at ground level. Front (towers, steps) faces +Z. */
export function createCathedral() {
  const cathedral = new THREE.Group();
  cathedral.name = 'bigCathedral';
  const stone = grey(0x8a857b);
  const pale = grey(0x969187);
  const slate = grey(0x484d57);
  const dark = grey(0x26272c);
  const base = -0.4;

  // Nave: walls to 12 m, ridge at 18 m; lower aisles either side
  block(cathedral, stone, [12, 12 - base, 33], [0, base, -3.5]);
  gable(cathedral, slate, [13, 6, 33.4], [0, 12, -3.5]);
  for (const s of [-1, 1]) {
    block(cathedral, stone, [4.6, 6.5 - base, 27], [s * 8.3, base, -5.5]);
    // Lean-to aisle roof
    const lean = new THREE.Shape([[0, 0], [5, 0], [0, 2.4]].map(([x, y]) => new THREE.Vector2(s * x, y)));
    const roof = new THREE.ExtrudeGeometry(lean, { depth: 27.2, bevelEnabled: false });
    add(cathedral, roof, slate, s * 6, 6.5, -19.1).material.side = THREE.DoubleSide;
    // Buttresses
    for (let z = -17; z <= 5; z += 5.5) block(cathedral, pale, [0.8, 7.5 - base, 1], [s * 10.6, base, z]);
  }

  // Twin bell towers, 28 m to the tip
  for (const s of [-1, 1]) {
    block(cathedral, pale, [6.6, 21 - base, 7], [s * 7.7, base, 12]);
    block(cathedral, pale, [7, 0.6, 7.4], [s * 7.5, 21, 12]);
    const spire = add(cathedral, new THREE.ConeGeometry(4.3, 6.4, 4), slate, s * 7.7, 24.8, 12);
    spire.rotation.y = Math.PI / 4;
    const belfry = add(cathedral, new THREE.ShapeGeometry(archPath(2, 4.4, THREE.Shape)), dark, s * 7.7, 15, 15.53);
    belfry.castShadow = false;
  }

  // Front: door, rose window
  const platform = 0.72;
  add(cathedral, new THREE.ShapeGeometry(archPath(3.4, 6, THREE.Shape)), dark, 0, platform, 13.03);
  add(cathedral, new THREE.CircleGeometry(1.9, 24), dark, 0, 10, 13.04);

  // Wide steps up to the door; heights match the colliders in landmarks.js
  block(cathedral, pale, [18, platform - base, 4.2], [0, base, 15.1]);
  [0.54, 0.36, 0.18].forEach((h, i) => {
    block(cathedral, pale, [18, h - base, 0.9], [0, base, 17.65 + i * 0.9]);
  });
  return cathedral;
}
