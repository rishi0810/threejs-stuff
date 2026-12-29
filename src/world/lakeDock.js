import * as THREE from 'three';
import { LAKE, getTerrainHeight } from './terrain.js';
import { block, blocks, grey, pillar } from './greybox.js';

/** 8 m jetty off the west bank, relative to the middle of the lake. Deck height is above y = 0. */
export const JETTY = { from: -24.6, to: -16.6, width: 2.2, deck: 0.05 };

/** Origin: middle of the lake at y = 0. The water itself is createWater() in water.js. */
export function createLakeDock() {
  const lake = new THREE.Group();
  lake.name = 'lakeShore';
  const plank = grey(0x6b5a45);
  const post = grey(0x4d4032);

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
  return lake;
}
