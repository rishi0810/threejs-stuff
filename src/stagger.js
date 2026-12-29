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

/** Guard broken: the sword is beaten wide, then the body sags, wide open, before it recovers. */
export const GUARD_BREAK = {
  name: 'Guard broken',
  step: { foot: 'L', from: 0.02, to: 0.26, advance: -0.75, x: 0.2, z: -0.34, yaw: 24 },
  drive: { heel: -8, yaw: 10, settle: [0.3, 0.45] },
  aim: { rate: 0, until: 0 },
  still: [2, 3, 4],
  end: 1.4,
  keys: [
    { // arms thrown open, chest exposed
      at: 0.1,
      hips: { drop: 0.08, forward: -0.08, lean: -9, turn: -14 },
      chest: { flex: -20, side: -6, turn: -26 },
      gaze: -0.3,
      clavicleR: [0, 16], shoulderR: [18, 92, 10], elbowR: [34], wristR: [-10, -10, 30],
      clavicleL: [0, 14], shoulderL: [30, 74, 5], elbowL: [44],
    },
    { // caught on the back foot
      at: 0.32,
      hips: { drop: 0.24, forward: -0.1, lean: 6, turn: -10 },
      chest: { flex: 12, side: -5, turn: -14 },
      gaze: 0,
      clavicleR: [0, 8], shoulderR: [2, 52, 0], elbowR: [30], wristR: [0, -10, 20],
      clavicleL: [2, 8], shoulderL: [26, 40, -10], elbowL: [52],
    },
    { // sagging, sword hanging, head down
      at: 0.55,
      hips: { drop: 0.32, forward: -0.05, lean: 14, turn: -6 },
      chest: { flex: 30, side: -4, turn: -6 },
      gaze: -0.2,
      clavicleR: [2, 2], shoulderR: [18, 24, -6], elbowR: [16], wristR: [4, -6, 10],
      clavicleL: [4, 2], shoulderL: [38, 14, -20], elbowL: [38],
    },
    { // still swaying there
      at: 1.05,
      hips: { drop: 0.3, forward: -0.03, lean: 13, turn: -2 },
      chest: { flex: 27, side: 2, turn: -2 },
      gaze: 0,
      clavicleR: [2, 2], shoulderR: [16, 22, -6], elbowR: [20], wristR: [4, -6, 10],
      clavicleL: [4, 2], shoulderL: [36, 12, -20], elbowL: [42],
    },
    { // gathering again
      at: 1.36,
      hips: { drop: 0.12, forward: 0, lean: 6, turn: 0 },
      chest: { flex: 9, side: 0, turn: 0 },
      gaze: 0.9,
      clavicleR: [2, 5], shoulderR: [16, 16, -14], elbowR: [52], wristR: [2, -6, 12],
      clavicleL: [4, 4], shoulderL: [26, 12, -20], elbowL: [62],
    },
  ],
};

/** Shield beaten aside: it's flung out wide to the left and drags the body round after it. */
export const SHIELD_BREAK = {
  name: 'Shield deflected',
  step: { foot: 'L', from: 0.02, to: 0.26, advance: -0.85, x: 0.24, z: -0.36, yaw: 40 },
  drive: { heel: -8, yaw: 6, settle: [0.3, 0.45] },
  aim: { rate: 0, until: 0 },
  still: [2, 3],
  end: 1.12,
  keys: [
    { // the shield is torn away to the side
      at: 0.09,
      hips: { drop: 0.08, forward: -0.08, lean: -8, turn: 18 },
      chest: { flex: -16, side: 8, turn: 30 },
      gaze: 0.5,
      clavicleL: [-10, 28], shoulderL: [-8, 104, 30], elbowL: [38],
      clavicleR: [6, 8], shoulderR: [36, 26, -10], elbowR: [58], wristR: [0, -10, 20],
    },
    { // arm still out, stumbling back
      at: 0.3,
      hips: { drop: 0.2, forward: -0.12, lean: -2, turn: 26 },
      chest: { flex: -6, side: 12, turn: 34 },
      gaze: 0.5,
      clavicleL: [-10, 22], shoulderL: [-28, 82, 40], elbowL: [24],
      clavicleR: [4, 8], shoulderR: [30, 40, -10], elbowR: [40], wristR: [0, -10, 20],
    },
    { // the shield's weight drags the arm down
      at: 0.62,
      hips: { drop: 0.26, forward: -0.06, lean: 9, turn: 16 },
      chest: { flex: 20, side: 9, turn: 16 },
      gaze: 0.6,
      clavicleL: [-4, 4], shoulderL: [-8, 36, 10], elbowL: [22],
      clavicleR: [2, 4], shoulderR: [20, 26, -10], elbowR: [42], wristR: [2, -8, 14],
    },
    { // gathering again
      at: 1.08,
      hips: { drop: 0.1, forward: 0, lean: 5, turn: 2 },
      chest: { flex: 8, side: 0, turn: 0 },
      gaze: 0.9,
      clavicleL: [2, 8], shoulderL: [28, 6, -24], elbowL: [74],
      clavicleR: [2, 5], shoulderR: [6, 18, -14], elbowR: [56], wristR: [2, -6, 12],
    },
  ],
};
export const STAGGERS = [...Object.values(variants), GUARD_BREAK, SHIELD_BREAK];
export const pickStagger = (front, twist, heavy) => variants[[front, twist < 0 ? -1 : 1, Boolean(heavy)]];
