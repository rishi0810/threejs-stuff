import * as THREE from 'three';
import { add, block, grey, pillar } from './greybox.js';
import { createSmoke } from './smoke.js';
import { createBrick, createDoorWood, createRoofStone, inMetres } from './surfaces.js';

/** 7 x 5 m. Origin: centre of the house at ground level. Front (porch) faces +Z. */
export function createCottage() {
  const cottage = new THREE.Group();
  cottage.name = 'forestCottage';
  const brick = createBrick();
  const timber = grey(0x4b3d30);
  const slabs = createRoofStone();
  const iron = grey(0x24252a, { roughness: 0.55, metalness: 0.6 });
  const stone = grey(0x6b6a66);

  block(cottage, stone, [7, 0.7, 5], [0, -0.4, 0]);
  inMetres(block(cottage, brick, [6.8, 2.4, 4.8], [0, 0.3, 0]));
  // Brick up into the gables, and a stone roof 0.2 m thick over it. Profiles run along Z; turn them to the long side.
  prism(cottage, brick, [[-2.4, 0], [2.4, 0], [2.4, 0.24], [0, 2.08], [-2.4, 0.24]], 6.8, 2.7);
  alongSlopes(prism(cottage, slabs, [[-3, 0], [-2.74, 0], [0, 2.1], [2.74, 0], [3, 0], [0, 2.3]], 7.8, 2.7));
  inMetres(block(cottage, brick, [1, 6.4, 1.1], [-2.7, -0.4, -1]));
  // Chimney top: a rim of stone round a black flue, and the smoke
  for (const s of [-1, 1]) {
    inMetres(block(cottage, slabs, [1.16, 0.16, 0.3], [-2.7, 5.96, -1 + s * 0.48]));
    inMetres(block(cottage, slabs, [0.28, 0.16, 0.66], [-2.7 + s * 0.44, 5.96, -1]));
  }
  block(cottage, grey(0x080808), [0.6, 0.02, 0.66], [-2.7, 6, -1]);
  const smoke = createSmoke();
  smoke.position.set(-2.7, 6.1, -1);
  cottage.add(smoke);

  // Door and the lit window
  block(cottage, createDoorWood(), [1, 2, 0.08], [-0.9, 0.25, 2.42]);
  for (const s of [-1, 1]) block(cottage, timber, [0.12, 2, 0.16], [-0.9 + s * 0.56, 0.25, 2.44]);
  block(cottage, timber, [1.36, 0.13, 0.18], [-0.9, 2.25, 2.44]);
  for (const y of [0.55, 1.85]) block(cottage, iron, [0.6, 0.06, 0.02], [-1.09, y, 2.465]);
  block(cottage, iron, [0.07, 0.2, 0.02], [-0.52, 1.14, 2.465]);
  add(cottage, new THREE.TorusGeometry(0.055, 0.012, 6, 16), iron, -0.52, 1.2, 2.485);
  block(cottage, timber, [1.5, 1.2, 0.06], [1.6, 1, 2.42]);
  const glow = new THREE.MeshStandardMaterial({ color: 0xffb04a, emissive: 0xff9a2e, emissiveIntensity: 2.2 });
  add(cottage, new THREE.PlaneGeometry(1.2, 0.9), glow, 1.6, 1.6, 2.47).castShadow = false;

  // Porch
  block(cottage, timber, [3.4, 0.65, 1.6], [-0.9, -0.4, 3.3]);
  for (const x of [-2.4, 0.6]) pillar(cottage, timber, [0.08, 2.1], [x, 0.25, 3.95], 8);
  const roof = inMetres(block(cottage, slabs, [3.8, 0.12, 2], [-0.9, 2.42, 3.25]));
  roof.rotation.x = 0.16;
  return cottage;
}

/** An outline ([x, y] in metres) drawn out to `length` along the cottage's long side. */
function prism(parent, material, outline, length, y) {
  const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geometry.translate(0, 0, -length / 2).rotateY(Math.PI / 2);
  return add(parent, geometry, material, 0, y, 0);
}

/** Give a prism's long sides UVs in metres, with the rows of stone running level and climbing the slope. */
function alongSlopes(mesh) {
  const { position, normal, uv } = mesh.geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getX(i)) > 0.5) continue; // the ends are in metres already
    const side = Math.sign(normal.getZ(i)) || 1;
    uv.setXY(i, position.getX(i) * side, side * (position.getY(i) * normal.getZ(i) - position.getZ(i) * normal.getY(i)));
  }
  return mesh;
}
