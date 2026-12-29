import * as THREE from 'three';
import { seeded } from './greybox.js';
import { createSprites } from './sprites.js';
import { FOREST, HALF, forestDepth, getTerrainHeight } from './terrain.js';

const { clamp } = THREE.MathUtils;

/** Mist lying in the woods, and fireflies in them and round their edges. */
export function createAmbience() {
  const ambience = new THREE.Group();
  ambience.name = 'ambience';

  ambience.add(createSprites({
    name: 'mist',
    homes: spread(61, 150, 1, (x, z) => [x, getTerrainHeight(x, z) + 0.95, z]),
    varyings: { vFade: 'float', vPatch: 'float' },
    reach: 8,
    place: `
      vPatch = n;
      at.xz += 1.5 * vec2(sin(clock * 0.07 + n), cos(clock * 0.05 + n * 1.7));
      float away = distance(at, cameraPosition);
      vFade = smoothstep(4.0, 11.0, away) * (1.0 - smoothstep(48.0, 70.0, away));
      size = vFade > 0.0 ? vec2(5.0 + 3.0 * luck(n), 0.7 + 0.25 * luck(n + 0.3)) // clear of the ground, or it would cut them off in a line
         : vec2(0.0);`,
    paint: `
      vec2 p = vAt * vec2(2.2, 1.1) + vPatch * 3.1 + vec2(clock * 0.05, 0.0);
      float cloud = 0.6 * grain(p) + 0.4 * grain(p * 2.4);
      float body = smoothstep(1.0, 0.0, length(vAt)) * (0.35 + cloud);
      gl_FragColor = vec4(vec3(0.06, 0.072, 0.09), 0.3 * body * vFade);`,
  }));

  ambience.add(createSprites({
    name: 'fireflies',
    homes: spread(67, 420, -4, (x, z, random) => [x, getTerrainHeight(x, z) + 0.4 + random() * 1.8, z]),
    varyings: { vLit: 'float' },
    reach: 3,
    glow: true,
    place: `
      float t = clock * (0.25 + 0.2 * luck(n)) + n;
      at += vec3(sin(t * 1.3) * 1.3, sin(t * 2.1) * 0.35, cos(t) * 1.3);
      float away = distance(at, cameraPosition);
      vLit = pow(max(sin(clock * (0.7 + 0.8 * luck(n + 0.7)) + n * 2.4), 0.0), 3.0) * (1.0 - smoothstep(28.0, 45.0, away));
      size *= vLit > 0.01 ? 0.05 + 0.0015 * away : 0.0;`,
    paint: `
      float d = length(vAt);
      gl_FragColor = vec4(vec3(1.0, 0.95, 0.3) * 1.6, (smoothstep(0.35, 0.1, d) + 0.35 * pow(max(1.0 - d, 0.0), 2.0)) * vLit);`,
  }));
  return ambience;
}

/** `count` places in the woods, at least `depth` metres in from the edge. */
function spread(seed, count, depth, make) {
  const random = seeded(seed);
  const homes = [];
  for (let tries = 0; homes.length < count && tries < count * 10; tries++) {
    const x = clamp(FOREST.x + (random() * 2 - 1) * FOREST.halfX, 4 - HALF, HALF - 4);
    const z = clamp(FOREST.z + (random() * 2 - 1) * FOREST.halfZ, 4 - HALF, HALF - 4);
    if (forestDepth(x, z) > depth) homes.push(make(x, z, random));
  }
  return homes;
}
