import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAKE, getTerrainHeight, shoreRadius } from './terrain.js';
import { add, block, blocks, grey, pillar, seeded } from './greybox.js';

const TAU = Math.PI * 2;

/** 8 m jetty off the west bank, relative to the middle of the lake. Deck height is above y = 0. */
export const JETTY = { from: -24.6, to: -16.6, width: 2.2, deck: 0.05 };

/** Boulders round the shoreline, relative to the middle of the lake. */
export const BOULDERS = (() => {
  const random = seeded(11);
  const count = 14;
  return Array.from({ length: count }, (_, i) => {
    // Spread over the shore, leaving the west bank clear for the jetty and path.
    const angle = -Math.PI + 0.42 + ((i + 0.2 + random() * 0.6) / count) * (TAU - 0.84);
    const distance = shoreRadius(angle) * (0.98 + random() * 0.12);
    const radius = 0.7 + random() * 1.1;
    return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance, radius, spin: random() * TAU, squash: 0.6 + random() * 0.25 };
  });
})();

/** Origin: middle of the lake at y = 0. The water itself is createWater() in terrain.js. */
export function createLakeDock() {
  const lake = new THREE.Group();
  lake.name = 'lakeShore';
  const plank = grey(0x6b5a45);
  const post = grey(0x4d4032);
  const stone = grey(0x6d7072);

  const length = JETTY.to - JETTY.from;
  const boards = 20;
  blocks(lake, plank, [length / boards - 0.05, 0.1, JETTY.width],
    Array.from({ length: boards }, (_, i) => [JETTY.from + (i + 0.5) * (length / boards), JETTY.deck - 0.1, 0]));
  for (const s of [-1, 1]) {
    block(lake, post, [length, 0.14, 0.14], [(JETTY.from + JETTY.to) / 2, JETTY.deck - 0.24, s * 0.8]);
    for (let x = JETTY.from + 0.6; x <= JETTY.to; x += 2.25) {
      const floor = getTerrainHeight(LAKE.x + x, LAKE.z + s) - 0.4;
      pillar(lake, post, [0.11, JETTY.deck + 0.45 - floor], [x, floor, s * (JETTY.width / 2 + 0.05)], 8);
    }
  }
  // Lantern post at the tip (its light is in landmarks.js)
  pillar(lake, post, [0.07, 2.4], [JETTY.to - 0.25, JETTY.deck, 0.85], 8);
  block(lake, post, [0.08, 0.08, 0.6], [JETTY.to - 0.25, JETTY.deck + 2.3, 0.6]);

  // Smooth boulders: a sphere pushed about by low waves
  const facets = new THREE.IcosahedronGeometry(1, 4);
  facets.deleteAttribute('normal');
  facets.deleteAttribute('uv');
  const boulder = mergeVertices(facets); // shared corners, so it shades smooth
  const p = boulder.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.1 * Math.sin(x * 2.3 + 1) * Math.cos(z * 2.1) + 0.07 * Math.sin(y * 3 + x * 1.7);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  boulder.computeVertexNormals();
  for (const { x, z, radius, spin, squash } of BOULDERS) {
    const y = getTerrainHeight(LAKE.x + x, LAKE.z + z);
    const mesh = add(lake, boulder, stone, x, y + radius * squash * 0.35, z);
    mesh.scale.set(radius, radius * squash, radius * 0.9);
    mesh.rotation.y = spin;
  }
  return lake;
}
