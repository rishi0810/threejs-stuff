import { createSprites } from './sprites.js';

const PUFFS = 26;
const LIFE = 9; // seconds from the fire to nothing

/** A column of smoke, rising from wherever this is put. rise: metres; density: 1 for a chimney. */
export function createSmoke({ rise = 6.5, density = 1 } = {}) {
  return createSprites({
    name: 'smoke',
    homes: Array.from({ length: PUFFS }, () => [0, 0, 0]),
    reach: rise + 4,
    varyings: { vAge: 'float', vPuff: 'float' },
    place: `
      float turn = clock / ${LIFE.toFixed(1)} + n / ${PUFFS.toFixed(1)};
      float age = fract(turn);
      float chance = luck(n + floor(turn) * 0.37); // new each time round
      vAge = age;
      vPuff = n + chance * 9.0;
      at.y += ${rise.toFixed(1)} * pow(age, 0.85);
      at.xz += vec2(3.6, 1.5) * pow(age, 1.6); // downwind
      at.xz += (0.05 + 0.6 * age) * vec2(sin(chance * 6.3 + age * 4.0), cos(chance * 9.1 + age * 3.0));
      angle = chance * 6.3 + (chance - 0.5) * age * 3.0;
      size *= mix(0.28, 1.7, age);`,
    paint: `
      vec2 p = vAt * 1.6 + vPuff * 3.7;
      float cloud = 0.65 * grain(p) + 0.35 * grain(p * 2.3);
      float body = smoothstep(1.0, 0.1, length(vAt) + (0.5 - cloud) * 0.7) * smoothstep(1.0, 0.8, length(vAt));
      float alpha = ${(0.34 * density).toFixed(3)} * body * smoothstep(0.0, 0.06, vAge) * pow(1.0 - vAge, 1.4);
      gl_FragColor = vec4(vec3(0.323, 0.333, 0.366) * (0.75 + 0.5 * cloud), alpha);`,
  });
}
