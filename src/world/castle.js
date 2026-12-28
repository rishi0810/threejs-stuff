import * as THREE from 'three';
import { add, archPath, block, blocks, grey, pillar } from './greybox.js';

/** 36 x 28 m. Origin: centre of the footprint at ground level. Front (gate) faces +Z. */
export function createCastle() {
  const castle = new THREE.Group();
  castle.name = 'bigCastle';
  const wall = grey(0x74777c);
  const tower = grey(0x686b71);
  const keep = grey(0x7d7f83);
  const dark = grey(0x2b2d31);
  const iron = grey(0x26241f);

  // Curtain walls, 10 m including the battlements
  const base = -0.5; // sunk a little into the hill
  const walk = 9 - base;
  block(castle, wall, [30, walk, 1.6], [0, base, -11]);
  for (const s of [-1, 1]) {
    block(castle, wall, [1.6, walk, 22], [s * 15, base, 0]);
    block(castle, wall, [10, walk, 1.6], [s * 10, base, 11]);
  }
  const merlons = [];
  for (let x = -11; x <= 11; x += 2) {
    merlons.push([x, 9, -11]);
    if (Math.abs(x) > 5) merlons.push([x, 9, 11]);
  }
  blocks(castle, wall, [1.1, 1, 1.6], merlons);
  const sideMerlons = [];
  for (let z = -7; z <= 7; z += 2) sideMerlons.push([-15, 9, z], [15, 9, z]);
  blocks(castle, wall, [1.6, 1, 1.1], sideMerlons);

  // Corner towers, 18 m
  for (const x of [-15, 15]) {
    for (const z of [-11, 11]) {
      pillar(castle, tower, [2.7, 16 - base], [x, base, z], 24);
      pillar(castle, tower, [3, 2], [x, 16, z], 24);
    }
  }

  // Gatehouse, 12 m, with an open arch 4 m wide
  const front = new THREE.Shape([[-5, 0], [5, 0], [5, 12], [-5, 12]].map(([x, y]) => new THREE.Vector2(x, y)));
  front.holes.push(archPath(4, 6));
  const gate = new THREE.ExtrudeGeometry(front, { depth: 5, bevelEnabled: false, curveSegments: 16 });
  add(castle, gate, tower, 0, 0, 9);
  blocks(castle, tower, [1.2, 1, 1], [-4.4, -2.2, 0, 2.2, 4.4].map((x) => [x, 12, 13.5]));

  // Keep, 28 m
  block(castle, keep, [12, 27 - base, 10], [0, base, -3.5]);
  const top = [];
  for (let x = -5.4; x <= 5.5; x += 2.16) top.push([x, 27, -8], [x, 27, 1]);
  for (let z = -5.75; z <= -1; z += 2.25) top.push([-5.5, 27, z], [5.5, 27, z]);
  blocks(castle, keep, [1, 1, 1], top);
  add(castle, new THREE.ShapeGeometry(archPath(2.4, 3.6, THREE.Shape)), dark, 0, 0, 1.53);
  blocks(castle, dark, [0.7, 2, 0.1], [-3, 0, 3].flatMap((x) => [9, 15, 21].map((y) => [x, y, 1.5])));

  // Brazier stands at the gate (their fire is a light in landmarks.js)
  for (const s of [-1, 1]) {
    pillar(castle, iron, [0.09, 1.1], [s * 3.4, 0, 15.2], 8);
    add(castle, new THREE.CylinderGeometry(0.42, 0.2, 0.35, 10), iron, s * 3.4, 1.2, 15.2);
  }
  return castle;
}
