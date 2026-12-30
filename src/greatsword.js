import { strike } from './strike.js';

/**
 * How the boss fights: a greatsword in both hands, and a crossbow strapped to the left forearm.
 * Same format as attacks.js. The left arm's angles are only a starting point: twohand.js keeps that
 * hand on the grip. His times pass more slowly, see SWING_SPEED in mob.js.
 *   impact    when the blade meets the ground
 *   release   when each bolt leaves the crossbow
 */

/** All five make the long combo, and the last three the short one. See COMBOS. */
export const GREATSWORD = [
  {
    name: 'Falling diagonal, right to left',
    beats: { up: 0.29, coil: 0.43, cut: 0.085, end: 0.74 },
    step: { foot: 'R', advance: 0.75, x: 0.17, z: 0.42, yaw: 6 },
    drive: { heel: 26, yaw: 28 },
    hit: { damage: 18, twist: 1 },
    keys: [
      {
        hips: { drop: 0.06, forward: -0.06, lean: -3, turn: -28 },
        chest: { flex: -6, side: -6, turn: -34 },
        clavicleR: [11, 13], shoulderR: [49, -28, -18], elbowR: [108], wristR: [-29, 15, 41],
        clavicleL: [14, 29], shoulderL: [25, 5, -27], elbowL: [122], wristL: [0, -32, 7],
      },
      {
        hips: { drop: 0.09, forward: 0, lean: 4, turn: -8 },
        chest: { flex: 0, side: -2, turn: -14 },
        clavicleR: [14, 29], shoulderR: [48, -19, -4], elbowR: [113], wristR: [-38, -19, 39],
        clavicleL: [11, 29], shoulderL: [46, -6, -28], elbowL: [108], wristL: [2, -21, 69],
      },
      {
        hips: { drop: 0.14, forward: 0.06, lean: 10, turn: 12 },
        chest: { flex: 10, side: 4, turn: 6 },
        clavicleR: [-3, 26], shoulderR: [27, -10, 3], elbowR: [118], wristR: [-39, -33, 50],
        clavicleL: [0, 29], shoulderL: [58, -31, -40], elbowL: [94], wristL: [2, -15, 90],
      },
      {
        hips: { drop: 0.18, forward: 0.09, lean: 13, turn: 24 },
        chest: { flex: 18, side: 8, turn: 22 },
        clavicleR: [-14, 13], shoulderR: [24, -3, -6], elbowR: [94], wristR: [-18, -29, 64],
        clavicleL: [-1, 26], shoulderL: [57, -41, -52], elbowL: [75], wristL: [1, 2, 91],
      },
      {
        hips: { drop: 0.2, forward: 0.09, lean: 14, turn: 32 },
        chest: { flex: 22, side: 8, turn: 34 },
        clavicleR: [-14, 20], shoulderR: [50, -14, -33], elbowR: [52], wristR: [2, -33, 75],
        clavicleL: [-14, 6], shoulderL: [30, -13, -51], elbowL: [78], wristL: [1, 25, 99],
      },
    ],
  },
  {
    name: 'Level sweep, left to right',
    beats: { up: 0.25, coil: 0.37, cut: 0.085, end: 0.68 },
    step: { foot: 'L', advance: 0.7, x: 0.17, z: 0.42, yaw: 6 },
    drive: { heel: 26, yaw: 28 },
    hit: { damage: 18, twist: -1 },
    keys: [
      {
        hips: { drop: 0.14, forward: -0.02, lean: 6, turn: 34 },
        chest: { flex: 8, side: 2, turn: 34 },
        clavicleR: [14, 29], shoulderR: [30, -29, -15], elbowR: [111], wristR: [17, -33, -53],
        clavicleL: [11, -4], shoulderL: [52, -33, -49], elbowL: [76], wristL: [0, 53, 59],
      },
      {
        hips: { drop: 0.16, forward: 0.02, lean: 7, turn: 14 },
        chest: { flex: 8, side: 0, turn: 20 },
        clavicleR: [14, 29], shoulderR: [42, -35, -6], elbowR: [51], wristR: [0, -33, -31],
        clavicleL: [5, -4], shoulderL: [32, -11, -45], elbowL: [70], wristL: [1, 31, 86],
      },
      {
        hips: { drop: 0.18, forward: 0.06, lean: 7, turn: -6 },
        chest: { flex: 7, side: 0, turn: 0 },
        clavicleR: [8, 25], shoulderR: [44, -33, -4], elbowR: [48], wristR: [6, -33, 52],
        clavicleL: [-7, 11], shoulderL: [27, -2, -38], elbowL: [89], wristL: [1, 7, 92],
      },
      {
        hips: { drop: 0.18, forward: 0.07, lean: 6, turn: -22 },
        chest: { flex: 6, side: -1, turn: -20 },
        clavicleR: [4, 18], shoulderR: [38, -27, -16], elbowR: [66], wristR: [-5, -5, 78],
        clavicleL: [-1, 29], shoulderL: [21, -1, -41], elbowL: [91], wristL: [2, -15, 92],
      },
      {
        hips: { drop: 0.16, forward: 0.06, lean: 5, turn: -32 },
        chest: { flex: 4, side: -2, turn: -34 },
        clavicleR: [-14, 15], shoulderR: [8, -21, -9], elbowR: [103], wristR: [-2, 18, 74],
        clavicleL: [14, 29], shoulderL: [32, -21, -62], elbowL: [89], wristL: [10, -37, 85],
      },
    ],
  },
  {
    name: 'Rising diagonal, right to left',
    beats: { up: 0.29, coil: 0.43, cut: 0.085, end: 0.74 },
    step: { foot: 'R', advance: 0.75, x: 0.17, z: 0.42, yaw: 6 },
    drive: { heel: 28, yaw: 28 },
    hit: { damage: 20, twist: 1 },
    keys: [
      {
        hips: { drop: 0.26, forward: -0.04, lean: 13, turn: -32 },
        chest: { flex: 16, side: -12, turn: -34 },
        clavicleR: [-13, 17], shoulderR: [19, -20, 11], elbowR: [58], wristR: [2, 3, 85],
        clavicleL: [12, 29], shoulderL: [65, -47, -46], elbowL: [41], wristL: [15, -44, 70],
      },
      {
        hips: { drop: 0.24, forward: 0.02, lean: 10, turn: -12 },
        chest: { flex: 12, side: -8, turn: -16 },
        clavicleR: [-1, 6], shoulderR: [15, -8, -6], elbowR: [63], wristR: [-1, -22, 85],
        clavicleL: [-14, 29], shoulderL: [55, -31, -44], elbowL: [61], wristL: [2, -14, 95],
      },
      {
        hips: { drop: 0.17, forward: 0.06, lean: 5, turn: 8 },
        chest: { flex: 4, side: -3, turn: 4 },
        clavicleR: [10, -4], shoulderR: [21, -6, 7], elbowR: [64], wristR: [3, -33, 85],
        clavicleL: [0, 29], shoulderL: [58, -32, -41], elbowL: [58], wristL: [3, -16, 93],
      },
      {
        hips: { drop: 0.1, forward: 0.08, lean: 0, turn: 22 },
        chest: { flex: -4, side: 2, turn: 22 },
        clavicleR: [0, 15], shoulderR: [27, -4, -4], elbowR: [95], wristR: [1, -33, 85],
        clavicleL: [9, 20], shoulderL: [56, -38, -50], elbowL: [80], wristL: [1, 11, 81],
      },
      {
        hips: { drop: 0.07, forward: 0.06, lean: -4, turn: 30 },
        chest: { flex: -10, side: 6, turn: 34 },
        clavicleR: [5, 29], shoulderR: [36, 2, -9], elbowR: [111], wristR: [6, -33, 85],
        clavicleL: [14, 4], shoulderL: [54, -35, -48], elbowL: [86], wristL: [0, 22, 55],
      },
    ],
  },
  {
    name: 'Falling diagonal, left to right',
    beats: { up: 0.27, coil: 0.39, cut: 0.085, end: 0.72 },
    step: { foot: 'L', advance: 0.75, x: 0.17, z: 0.44, yaw: 6 },
    drive: { heel: 28, yaw: 28 },
    hit: { damage: 20, twist: -1 },
    keys: [
      {
        hips: { drop: 0.06, forward: -0.05, lean: -3, turn: 34 },
        chest: { flex: -8, side: 6, turn: 36 },
        clavicleR: [13, 29], shoulderR: [41, -27, 7], elbowR: [130], wristR: [33, -33, -64],
        clavicleL: [14, -4], shoulderL: [72, -48, -38], elbowL: [73], wristL: [0, 35, 47],
      },
      {
        hips: { drop: 0.11, forward: 0, lean: 4, turn: 14 },
        chest: { flex: 2, side: 2, turn: 20 },
        clavicleR: [13, 29], shoulderR: [36, -38, 20], elbowR: [117], wristR: [25, -33, -59],
        clavicleL: [14, 4], shoulderL: [69, -40, -36], elbowL: [74], wristL: [0, 20, 53],
      },
      {
        hips: { drop: 0.18, forward: 0.06, lean: 10, turn: -8 },
        chest: { flex: 12, side: -4, turn: 0 },
        clavicleR: [4, 29], shoulderR: [56, -34, -15], elbowR: [86], wristR: [-19, -33, 46],
        clavicleL: [-6, 20], shoulderL: [19, 3, -35], elbowL: [114], wristL: [1, 11, 85],
      },
      {
        hips: { drop: 0.23, forward: 0.09, lean: 14, turn: -24 },
        chest: { flex: 20, side: -8, turn: -20 },
        clavicleR: [-7, 18], shoulderR: [53, -27, -34], elbowR: [79], wristR: [-14, -7, 83],
        clavicleL: [-14, 18], shoulderL: [4, 11, -38], elbowL: [113], wristL: [1, 1, 92],
      },
      {
        hips: { drop: 0.25, forward: 0.09, lean: 15, turn: -34 },
        chest: { flex: 24, side: -10, turn: -34 },
        clavicleR: [-14, 9], shoulderR: [18, -14, -26], elbowR: [91], wristR: [-12, 16, 85],
        clavicleL: [-14, 29], shoulderL: [19, -3, -49], elbowL: [93], wristL: [6, -31, 92],
      },
    ],
  },
  {
    name: 'Overhead slam',
    step: { foot: 'R', from: 0.42, to: 0.65, advance: 1.2, x: 0.2, z: 0.5, yaw: 8 },
    drive: { heel: 34, yaw: 24, from: 0.58, to: 0.68 },
    end: 1.42,
    hit: { from: 0.625, to: 0.71, damage: 34, twist: 1 },
    impact: 0.69,
    trail: { from: 0.6, to: 0.71 },
    aim: { rate: 3, until: 0.5 }, // held up there long enough to be read
    still: [1, 5, 7],
    keys: [
      {
        at: 0.3,
        hips: { drop: 0.04, forward: -0.08, lean: -6, turn: -6 },
        chest: { flex: -12, side: 0, turn: -8 },
        clavicleR: [10, 4], shoulderR: [68, -15, -27], elbowR: [93], wristR: [-33, 11, 6],
        clavicleL: [-8, 14], shoulderL: [64, 0, -18], elbowL: [89], wristL: [0, 22, 0],
      },
      {
        at: 0.58,
        hips: { drop: 0.02, forward: -0.12, lean: -9, turn: -6 },
        chest: { flex: -18, side: 0, turn: -8 },
        clavicleR: [14, 0], shoulderR: [71, -9, -34], elbowR: [87], wristR: [-31, 18, 17],
        clavicleL: [-14, 22], shoulderL: [71, 5, -16], elbowL: [86], wristL: [0, 28, 6],
      },
      {
        at: 0.635,
        hips: { drop: 0.06, forward: 0, lean: 2, turn: -2 },
        chest: { flex: -6, side: 0, turn: -3 },
        clavicleR: [14, 29], shoulderR: [73, 4, -23], elbowR: [90], wristR: [-46, -33, 46],
        clavicleL: [-6, 29], shoulderL: [65, -2, -19], elbowL: [102], wristL: [1, -1, 84],
      },
      {
        at: 0.663,
        hips: { drop: 0.17, forward: 0.1, lean: 14, turn: 2 },
        chest: { flex: 16, side: 0, turn: 2 },
        clavicleR: [14, 29], shoulderR: [50, 3, -29], elbowR: [116], wristR: [-66, -33, 63],
        clavicleL: [-14, 29], shoulderL: [55, -19, -33], elbowL: [120], wristL: [1, 1, 93],
      },
      {
        at: 0.69,
        hips: { drop: 0.34, forward: 0.16, lean: 27, turn: 4 },
        chest: { flex: 30, side: 0, turn: 3 },
        clavicleR: [3, 29], shoulderR: [37, 1, -33], elbowR: [110], wristR: [-61, -33, 56],
        clavicleL: [-14, 27], shoulderL: [47, -21, -42], elbowL: [106], wristL: [1, 3, 92],
      },
      {
        at: 0.78,
        hips: { drop: 0.38, forward: 0.17, lean: 29, turn: 4 },
        chest: { flex: 32, side: 0, turn: 3 },
        clavicleR: [4, 23], shoulderR: [36, -7, -24], elbowR: [113], wristR: [-49, -33, 55],
        clavicleL: [-14, 23], shoulderL: [43, -18, -42], elbowL: [110], wristL: [1, -2, 89],
      },
      {
        at: 1.12,
        hips: { drop: 0.36, forward: 0.13, lean: 26, turn: 3 },
        chest: { flex: 30, side: 0, turn: 3 },
        clavicleR: [4, 23], shoulderR: [33, -9, -23], elbowR: [106], wristR: [-42, -33, 56],
        clavicleL: [-14, 20], shoulderL: [42, -17, -43], elbowL: [105], wristL: [1, -1, 90],
      },
      {
        at: 1.38,
        hips: { drop: 0.16, forward: 0, lean: 6, turn: -8 },
        chest: { flex: 8, side: -2, turn: -10 },
        clavicleR: [0, 9], shoulderR: [32, -7, -34], elbowR: [67], wristR: [-25, -33, 52],
        clavicleL: [-14, 12], shoulderL: [30, -10, -46], elbowL: [78], wristL: [1, 4, 93],
      },
    ],
  },
].map((attack) => (attack.beats ? strike(attack) : attack));

/** first: where in GREATSWORD it starts. length: how many follow. */
export const COMBOS = {
  long: { first: 0, length: 5 },
  short: { first: 2, length: 3 },
};

// Aiming down the forearm, the sword let down in the other hand.
const LOWERED = {
  hips: { drop: 0.12, forward: -0.02, lean: 3, turn: -30 },
  chest: { flex: 4, side: 0, turn: -26 },
  clavicleR: [-11, 3], shoulderR: [9, -25, 55], elbowR: [35], wristR: [-34, -14, 23],
  clavicleL: [15, -5], shoulderL: [-30, 59, 20], elbowL: [49],
};
const AIMED = {
  hips: { drop: 0.13, forward: -0.03, lean: 0, turn: -34 },
  chest: { flex: 0, side: -2, turn: -30 },
  clavicleR: [3, -3], shoulderR: [0, -17, 47], elbowR: [48], wristR: [-37, -17, 22],
  clavicleL: [15, -5], shoulderL: [-15, 91, -15], elbowL: [12],
};
const KICKED = {
  hips: { drop: 0.14, forward: -0.06, lean: -3, turn: -36 },
  chest: { flex: -5, side: -3, turn: -34 },
  clavicleR: [-6, -5], shoulderR: [11, -15, 50], elbowR: [39], wristR: [-19, 0, 32],
  clavicleL: [15, -5], shoulderL: [-19, 93, -13], elbowL: [8],
};
const AIM = 0.62; // seconds of taking aim: the warning
const RELOAD = 0.34; // seconds between bolts; it cocks itself

function shooting(name, bolts) {
  const release = Array.from({ length: bolts }, (_, i) => AIM + i * RELOAD);
  const last = release.at(-1);
  return {
    name,
    stance: {
      L: { x: 0.14, z: 0.26, yaw: 4, heel: 0 },
      R: { x: 0.18, z: -0.28, yaw: 46, heel: 6 },
    },
    aim: { rate: 2.6, until: last - 0.06 },
    release,
    end: last + 0.5,
    still: [1, 2 * bolts + 2],
    keys: [
      { at: 0.18, ...LOWERED },
      { at: 0.4, ...AIMED },
      ...release.flatMap((at) => [{ at: at - 0.01, ...AIMED }, { at: at + 0.06, ...KICKED }]),
      { at: last + 0.5, ...LOWERED },
    ],
  };
}
export const SHOT = shooting('Crossbow', 1);
export const VOLLEY = shooting('Crossbow volley', 3);

/** The sword held upright in front, in both hands. For guard.js. */
export const GREATSWORD_GUARD = {
  clavicleR: [14, -4], shoulderR: [29, -11, -51], elbowR: [56], wristR: [17, 11, 42],
  clavicleL: [-14, -4], shoulderL: [16, 8, -29], elbowL: [66], wristL: [0, 38, 31],
  lumbar: [1, 0, -3], thorax: [2, 0, -11], neck: [-2, 0, 7], head: [-1, 0, 6],
};

/**
 * How the sword is carried between attacks, over the walk or standing still. For carry.js.
 *   arms    as in attacks.js
 *   trunk   added to what the spine is doing: [flex, side, turn]
 */
export const CARRY = {
  // in the right hand alone, held out from the body, the point low and a little behind: the usual
  side: {
    arms: {
      clavicleR: [14, -2], shoulderR: [8, 17, 44], elbowR: [6], wristR: [-35, -18, 32],
    },
    trunk: { lumbar: [2, 0, -2], thorax: [2, -1, -6], neck: [-1, 0, 4], head: [-1, 0, 4] },
  },
  // in the right hand alone, the point trailing on the ground
  drag: {
    arms: { clavicleR: [12, -5], shoulderR: [4, 23, 48], elbowR: [7], wristR: [-39, -33, 42], },
    trunk: { lumbar: [2, 0, -2], thorax: [3, -2, -6], neck: [-2, 0, 4], head: [-1, 0, 4] },
  },
};

// Sitting on a log, bent over the sword, its point on the ground.
const SEATED = {
  hips: { drop: 0.46, forward: -0.72, lean: 10, turn: 0 },
  chest: { flex: 30, side: 0, turn: 4 },
  clavicleR: [1, 30], shoulderR: [16, -16, 11], elbowR: [81], wristR: [-20, -35, 62],
  clavicleL: [15, -5], shoulderL: [27, -9, -2], elbowL: [68],
};
const SEEN = {
  hips: { drop: 0.46, forward: -0.72, lean: 8, turn: 0 },
  chest: { flex: 22, side: 0, turn: 2 },
  clavicleR: [2, 30], shoulderR: [19, -16, 6], elbowR: [67], wristR: [-21, -35, 60],
  clavicleL: [15, -5], shoulderL: [25, -6, 0], elbowL: [57],
};
const LEANING = {
  hips: { drop: 0.45, forward: -0.6, lean: 34, turn: 0 },
  chest: { flex: 24, side: 0, turn: 0 },
  clavicleR: [2, 30], shoulderR: [2, -11, 5], elbowR: [120], wristR: [-33, -35, 65],
  clavicleL: [15, 8], shoulderL: [14, -9, -6], elbowL: [110],
};
const PUSHING = {
  hips: { drop: 0.26, forward: -0.3, lean: 36, turn: -3 },
  chest: { flex: 18, side: -2, turn: -3 },
  clavicleR: [-5, 17], shoulderR: [0, -13, 7], elbowR: [102], wristR: [-31, -29, 51],
  clavicleL: [9, 3], shoulderL: [3, 0, 1], elbowL: [86],
};
const RISEN = {
  hips: { drop: 0.03, forward: 0, lean: -2, turn: -6 },
  chest: { flex: -4, side: -1, turn: -6 },
  clavicleR: [0, -5], shoulderR: [-2, 11, 27], elbowR: [28], wristR: [-29, -26, 33],
  clavicleL: [15, -5], shoulderL: [-20, 7, 3], elbowL: [9],
};

const FEET = {
  L: { x: 0.17, z: 0.04, yaw: 14, heel: 0 },
  R: { x: 0.19, z: 0.0, yaw: 20, heel: 0 },
};
export const SIT = {
  name: 'Sitting',
  stance: FEET,
  aim: { rate: 0, until: 0 },
  end: Infinity,
  keys: [{ at: 0.02, ...SEATED, gaze: 0.1 }, { at: 1, ...SEATED, gaze: 0.1 }],
};
/** Going back to his seat. */
export const SIT_DOWN = {
  ...SIT,
  name: 'Sitting down',
  still: [0, 2, 3],
  keys: [{ at: 0.3, ...RISEN }, { at: 0.75, ...PUSHING }, { at: 1.25, ...SEATED, gaze: 0.6 }, { at: 1.8, ...SEATED, gaze: 0.1 }],
};
/** He goes on staring into the fire, looks up, and gets to his feet. */
export const RISE = {
  name: 'Rising',
  stance: FEET,
  aim: { rate: 0, until: 0 },
  notices: 0.85, // when he starts to look up
  still: [0, 1, 2, 5, 6],
  end: 3.6,
  keys: [
    { at: 0.02, ...SEATED, gaze: 0.1 },
    { at: 0.85, ...SEATED, gaze: 0.1 },
    { at: 1.3, ...SEEN, gaze: 1.15 },
    { at: 1.95, ...LEANING, gaze: 1 },
    { at: 2.4, ...PUSHING, gaze: 1 },
    { at: 2.95, ...RISEN },
    { at: 3.6, ...RISEN },
  ],
};
