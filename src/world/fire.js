import * as THREE from 'three';
import { createSprites } from './sprites.js';

/** Flames and sparks standing on wherever this is put. `size`: metres, about how high the flames are. */
export function createFire(size) {
  const fire = new THREE.Group();
  fire.name = 'fire';
  const s = size.toFixed(2);

  const tongues = [[0, 0, 0], [0.16, 0, 0.08], [-0.15, 0, 0.1], [0.05, 0, -0.17], [-0.08, 0, -0.1]];
  fire.add(createSprites({
    name: 'flames',
    homes: tongues.map((home) => home.map((v) => v * size)),
    reach: size * 2,
    upright: true,
    glow: true,
    varyings: { vTongue: 'float' },
    place: `
      vTongue = n;
      float lively = 0.85 + 0.15 * sin(clock * (5.0 + n) + n * 2.0);
      size = ${s} * vec2(0.42, 0.62 * lively) * (n < 0.5 ? 1.15 : 0.6 + 0.35 * luck(n));`,
    paint: `
      float y = vAt.y * 0.5 + 0.5;
      vec2 p = vec2(vAt.x * 1.4 + vTongue * 5.3, y * 1.7 - clock * (1.5 + 0.17 * vTongue));
      float lick = 0.6 * grain(p * 1.6) + 0.4 * grain(p * 3.7);
      float x = vAt.x + (grain(vec2(vTongue * 9.0, y * 1.5 - clock * 1.3)) - 0.5) * y * 1.1; // sways more the higher up
      float width = 0.8 * pow(y + 0.03, 0.3) * pow(1.0 - y, 0.75);
      float heat = smoothstep(0.0, 0.42, width - abs(x) - (lick - 0.35) * (0.25 + 0.7 * y));
      heat *= smoothstep(0.0, 0.1, y);
      vec3 color = mix(vec3(1.0, 0.12, 0.01), vec3(1.0, 0.5, 0.1), smoothstep(0.1, 0.75, heat));
      color = mix(color, vec3(1.0, 0.8, 0.4), smoothstep(0.7, 1.0, heat) * (1.0 - y));
      gl_FragColor = vec4(color * 1.7, heat * 0.8);`,
  }));

  fire.add(createSprites({
    name: 'sparks',
    homes: Array.from({ length: 22 }, () => [0, size * 0.3, 0]),
    reach: size * 4,
    glow: true,
    varyings: { vAge: 'float' },
    place: `
      float turn = clock * (0.35 + 0.3 * luck(n)) + luck(n + 0.5);
      float chance = luck(n + floor(turn) * 0.37);
      vAge = fract(turn);
      float way = chance * 6.3 + sin(vAge * 5.0 + n) * 0.8;
      at += ${s} * vec3(cos(way) * vAge * 0.7 + vAge * vAge * 0.8, vAge * (1.4 + 1.3 * chance), sin(way) * vAge * 0.7);
      size *= 0.014 * (1.0 + chance) * (1.0 - 0.6 * vAge);`,
    paint: `
      gl_FragColor = vec4(vec3(3.0, 1.1, 0.25), smoothstep(1.0, 0.3, length(vAt)) * (1.0 - vAge));`,
  }));
  return fire;
}

/** How brightly a fire burns just now, about 1. seed: so that no two flicker together. */
export const flicker = (time, seed) => 1 + 0.09 * Math.sin(time * 11 + seed) + 0.07 * Math.sin(time * 17.3 + seed * 2.1)
  + 0.08 * Math.sin(time * 5.1 + seed * 3.7);
