/**
 * Flinches, in the same key-pose format as attacks.js, so they flow out of any pose and the feet
 * really take the step that catches the body.
 *   gaze   how far the head stays on target: 1 = fully, below 0 = whipped along with the body
 */
function stagger(fromFront, twist, heavy) {
  const side = twist > 0 ? 'L' : 'R'; // the struck shoulder goes back, and its foot catches the body
  const s = twist;
  const k = heavy ? 1.35 : 1;
  const t = heavy ? 1.3 : 1;
  const d = fromFront ? 1 : -1;
  return {
    name: 'Stagger',
    step: { foot: side, from: 0.02 * t, to: 0.24 * t, advance: -d * (heavy ? 0.95 : 0.5), x: 0.17, z: -d * 0.32, yaw: fromFront ? 22 : 6 },
    drive: { heel: fromFront ? -6 : 22, yaw: 8 },
    aim: { rate: 0, until: 0 },
    still: [2],
    end: 0.5 * t,
    keys: [
      { // struck: the chest gives, head and arms are left behind
        at: 0.08,
        hips: { drop: 0.07, forward: -0.05 * d, lean: -5 * d * k, turn: 7 * s * k },
        chest: { flex: -15 * d * k, side: -5 * s, turn: 22 * s * k },
        gaze: -0.25,
        clavicleR: [6, 10], shoulderR: [38, 30, -5], elbowR: [48], wristR: [0, -10, 20],
        clavicleL: [6, 10], shoulderL: [38, 38, -5], elbowL: [50],
      },
      { // caught on the back foot, curled over the blow
        at: 0.24 * t,
        hips: { drop: 0.16 * k, forward: -0.04 * d, lean: 6, turn: 9 * s * k },
        chest: { flex: 17 * k, side: -7 * s, turn: 15 * s * k },
        gaze: 0.35,
        clavicleR: [4, 14], shoulderR: [22, 34, -20], elbowR: [72], wristR: [0, -15, 25],
        clavicleL: [10, 8], shoulderL: [48, 8, -35], elbowL: [98],
      },
      { // gathering again
        at: 0.46 * t,
        hips: { drop: 0.11, forward: 0, lean: 6, turn: 3 * s },
        chest: { flex: 9, side: -2 * s, turn: 4 * s },
        gaze: 0.9,
        clavicleR: [2, 5], shoulderR: [16, 16, -14], elbowR: [52], wristR: [2, -6, 12],
        clavicleL: [4, 4], shoulderL: [26, 12, -20], elbowL: [62],
      },
    ],
  };
}

const variants = {};
for (const front of [true, false]) {
  for (const twist of [1, -1]) {
    for (const heavy of [true, false]) variants[[front, twist, heavy]] = stagger(front, twist, heavy);
  }
}
export const STAGGERS = Object.values(variants);
export const pickStagger = (front, twist, heavy) => variants[[front, twist < 0 ? -1 : 1, Boolean(heavy)]];
