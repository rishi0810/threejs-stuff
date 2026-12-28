import * as THREE from 'three';
import { add, block, gable, grey, pillar } from './greybox.js';

/** 7 x 5 m. Origin: centre of the house at ground level. Front (porch) faces +Z. */
export function createCottage() {
  const cottage = new THREE.Group();
  cottage.name = 'forestCottage';
  const plaster = grey(0x8d8270);
  const timber = grey(0x4b3d30);
  const thatch = grey(0x5f5238);
  const stone = grey(0x6b6a66);

  block(cottage, stone, [7, 0.7, 5], [0, -0.4, 0]);
  block(cottage, plaster, [6.8, 2.4, 4.8], [0, 0.3, 0]);
  // The gable helper's ridge runs along Z; turn it to run along the long side.
  gable(cottage, thatch, [6, 2.3, 7.8], [0, 2.7, 0]).rotation.y = Math.PI / 2;
  block(cottage, stone, [1, 6.4, 1.1], [-2.7, -0.4, -1]);

  // Door and the lit window
  block(cottage, timber, [1, 2, 0.08], [-0.9, 0.25, 2.42]);
  block(cottage, timber, [1.5, 1.2, 0.06], [1.6, 1, 2.42]);
  const glow = new THREE.MeshStandardMaterial({ color: 0xffb04a, emissive: 0xff9a2e, emissiveIntensity: 2.2 });
  add(cottage, new THREE.PlaneGeometry(1.2, 0.9), glow, 1.6, 1.6, 2.47).castShadow = false;

  // Porch
  block(cottage, timber, [3.4, 0.65, 1.6], [-0.9, -0.4, 3.3]);
  for (const x of [-2.4, 0.6]) pillar(cottage, timber, [0.08, 2.1], [x, 0.25, 3.95], 8);
  const roof = block(cottage, thatch, [3.8, 0.12, 2], [-0.9, 2.42, 3.25]);
  roof.rotation.x = 0.16;
  return cottage;
}
