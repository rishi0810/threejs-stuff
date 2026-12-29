/**
 * The attack string. Left/right are the figure's own; it holds the sword in its right hand.
 *
 * Each attack has five key poses: wind-up, start of the cut, contact, exit, follow-through.
 *   at        seconds from the start of the attack
 *   hips      drop/forward in the figure's own lengths, like every length here (see SIZE in figure.js); lean/turn in degrees
 *   chest     flex/side/turn in degrees, shared between lumbar and thorax
 *   <joint>   [flex, abduct, twist] in degrees, limited by LIMITS in figure.js
 * Positive turn and side are towards the figure's left. The hips lead the chest and
 * the chest leads the arm, which is where the whip of the cut comes from.
 *
 *   step      the foot that steps through: when, how far the body advances, and where it lands
 *             relative to the body (x outwards, z forwards, yaw outwards in degrees)
 *   drive     the back foot: heel lift and outward turn in degrees as it pushes
 *   end       when the next attack may start
 *   hit       when the blade can hurt, how much, and which way it turns whoever it hits (+ = their left)
 *             poise: how much of that it takes, if not the same as damage
 */
export const ATTACKS = [
  {
    name: 'Falling diagonal, right to left',
    step: { foot: 'R', from: 0.12, to: 0.36, advance: 0.5, x: 0.14, z: 0.4, yaw: 4 },
    drive: { heel: 28, yaw: 28 },
    end: 0.62,
    hit: { from: 0.33, to: 0.45, damage: 16, twist: 1 },
    keys: [
      {
        at: 0.26,
        hips: { drop: 0.05, forward: -0.05, lean: -2, turn: -26 },
        chest: { flex: -6, side: -6, turn: -32 },
        clavicleR: [-9, 3], shoulderR: [50, -12, -10], elbowR: [112], wristR: [-13, 8, 36],
        shoulderL: [55, 25, -10], elbowL: [55],
      },
      {
        at: 0.33,
        hips: { drop: 0.08, forward: 0, lean: 3, turn: -6 },
        chest: { flex: 0, side: -2, turn: -12 },
        clavicleR: [-7, 28], shoulderR: [31, -13, 12], elbowR: [115], wristR: [-14, -13, 46],
        shoulderL: [40, 30, -10], elbowL: [60],
      },
      {
        at: 0.38,
        hips: { drop: 0.12, forward: 0.06, lean: 8, turn: 12 },
        chest: { flex: 8, side: 4, turn: 6 },
        clavicleR: [6, 29], shoulderR: [28, -3, 1], elbowR: [72], wristR: [-14, -21, 70],
        shoulderL: [10, 30, -10], elbowL: [70],
      },
      {
        at: 0.43,
        hips: { drop: 0.14, forward: 0.08, lean: 10, turn: 24 },
        chest: { flex: 14, side: 8, turn: 22 },
        clavicleR: [-7, 29], shoulderR: [21, 1, -9], elbowR: [70], wristR: [1, -34, 86],
        shoulderL: [-15, 28, -10], elbowL: [75],
      },
      {
        at: 0.55,
        hips: { drop: 0.15, forward: 0.08, lean: 11, turn: 32 },
        chest: { flex: 18, side: 8, turn: 34 },
        clavicleR: [-13, 12], shoulderR: [41, -3, -37], elbowR: [42], wristR: [11, -34, 72],
        shoulderL: [-32, 26, -10], elbowL: [70],
      },
    ],
  },
  {
    name: 'Level cut, left to right',
    step: { foot: 'L', from: 0.08, to: 0.3, advance: 0.6, x: 0.14, z: 0.4, yaw: 4 },
    drive: { heel: 28, yaw: 28 },
    end: 0.58,
    hit: { from: 0.28, to: 0.4, damage: 16, twist: -1 },
    keys: [
      {
        at: 0.21,
        hips: { drop: 0.12, forward: 0, lean: 6, turn: 34 },
        chest: { flex: 8, side: 2, turn: 36 },
        clavicleR: [-4, 28], shoulderR: [25, -14, -41], elbowR: [93], wristR: [-2, -27, -69],
        shoulderL: [20, 35, -10], elbowL: [80],
      },
      {
        at: 0.28,
        hips: { drop: 0.14, forward: 0.03, lean: 6, turn: 14 },
        chest: { flex: 7, side: 0, turn: 20 },
        clavicleR: [2, 12], shoulderR: [30, -29, -17], elbowR: [84], wristR: [12, -34, -86],
        shoulderL: [25, 45, -10], elbowL: [70],
      },
      {
        at: 0.33,
        hips: { drop: 0.15, forward: 0.06, lean: 6, turn: -6 },
        chest: { flex: 6, side: 0, turn: 0 },
        clavicleR: [3, 29], shoulderR: [45, -43, 32], elbowR: [21], wristR: [-22, -34, -86],
        shoulderL: [10, 60, -10], elbowL: [55],
      },
      {
        at: 0.38,
        hips: { drop: 0.15, forward: 0.07, lean: 5, turn: -22 },
        chest: { flex: 5, side: -1, turn: -20 },
        clavicleR: [-6, 29], shoulderR: [49, -43, 44], elbowR: [8], wristR: [-40, -34, -60],
        shoulderL: [-10, 65, -10], elbowL: [45],
      },
      {
        at: 0.5,
        hips: { drop: 0.14, forward: 0.06, lean: 4, turn: -32 },
        chest: { flex: 3, side: -2, turn: -36 },
        clavicleR: [5, 18], shoulderR: [15, -43, 31], elbowR: [58], wristR: [-48, -34, -13],
        shoulderL: [-25, 62, -10], elbowL: [40],
      },
    ],
  },
  {
    name: 'Rising diagonal, right to left',
    step: { foot: 'R', from: 0.1, to: 0.33, advance: 0.6, x: 0.14, z: 0.4, yaw: 4 },
    drive: { heel: 32, yaw: 28 },
    end: 0.6,
    hit: { from: 0.31, to: 0.43, damage: 18, twist: 1 },
    keys: [
      {
        at: 0.24,
        hips: { drop: 0.22, forward: -0.02, lean: 12, turn: -30 },
        chest: { flex: 16, side: -14, turn: -34 },
        clavicleR: [-13, 5], shoulderR: [20, -20, 30], elbowR: [62], wristR: [-13, -4, 78],
        shoulderL: [50, 20, -10], elbowL: [60],
      },
      {
        at: 0.31,
        hips: { drop: 0.2, forward: 0.02, lean: 9, turn: -10 },
        chest: { flex: 12, side: -10, turn: -14 },
        clavicleR: [-3, -5], shoulderR: [19, -4, 19], elbowR: [60], wristR: [2, -34, 86],
        shoulderL: [40, 28, -10], elbowL: [65],
      },
      {
        at: 0.36,
        hips: { drop: 0.14, forward: 0.06, lean: 4, turn: 10 },
        chest: { flex: 4, side: -4, turn: 6 },
        clavicleR: [14, -5], shoulderR: [31, -5, 22], elbowR: [46], wristR: [9, -34, 86],
        shoulderL: [15, 35, -10], elbowL: [70],
      },
      {
        at: 0.41,
        hips: { drop: 0.09, forward: 0.08, lean: 0, turn: 24 },
        chest: { flex: -4, side: 2, turn: 24 },
        clavicleR: [-6, 5], shoulderR: [34, 15, 0], elbowR: [79], wristR: [8, -34, 86],
        shoulderL: [-10, 35, -10], elbowL: [70],
      },
      {
        at: 0.53,
        hips: { drop: 0.07, forward: 0.07, lean: -3, turn: 32 },
        chest: { flex: -10, side: 6, turn: 36 },
        clavicleR: [12, 15], shoulderR: [16, 14, -14], elbowR: [103], wristR: [2, -33, 86],
        shoulderL: [-28, 32, -10], elbowL: [65],
      },
    ],
  },
  {
    name: 'Falling diagonal, left to right',
    step: { foot: 'L', from: 0.12, to: 0.38, advance: 0.8, x: 0.15, z: 0.5, yaw: 4 },
    drive: { heel: 38, yaw: 28 },
    end: 0.78,
    hit: { from: 0.37, to: 0.49, damage: 24, twist: -1 },
    keys: [
      {
        at: 0.3,
        hips: { drop: 0.05, forward: -0.04, lean: -3, turn: 34 },
        chest: { flex: -8, side: 6, turn: 38 },
        clavicleR: [-3, 27], shoulderR: [9, -33, 27], elbowR: [118], wristR: [15, 14, -66],
        shoulderL: [15, 45, -10], elbowL: [85],
      },
      {
        at: 0.37,
        hips: { drop: 0.1, forward: 0, lean: 4, turn: 14 },
        chest: { flex: 2, side: 2, turn: 20 },
        clavicleR: [-1, 19], shoulderR: [38, -43, 15], elbowR: [114], wristR: [25, -22, -80],
        shoulderL: [30, 50, -10], elbowL: [70],
      },
      {
        at: 0.42,
        hips: { drop: 0.18, forward: 0.06, lean: 10, turn: -8 },
        chest: { flex: 12, side: -4, turn: 0 },
        clavicleR: [6, 3], shoulderR: [40, -43, 19], elbowR: [57], wristR: [4, -34, -86],
        shoulderL: [10, 60, -10], elbowL: [55],
      },
      {
        at: 0.47,
        hips: { drop: 0.23, forward: 0.09, lean: 14, turn: -24 },
        chest: { flex: 20, side: -8, turn: -20 },
        clavicleR: [12, 29], shoulderR: [45, -43, 22], elbowR: [8], wristR: [-39, -34, -42],
        shoulderL: [-15, 62, -10], elbowL: [45],
      },
      {
        at: 0.62,
        hips: { drop: 0.25, forward: 0.09, lean: 15, turn: -34 },
        chest: { flex: 24, side: -10, turn: -36 },
        clavicleR: [1, 12], shoulderR: [14, -42, 56], elbowR: [22], wristR: [-39, -34, -49],
        shoulderL: [-35, 58, -10], elbowL: [40],
      },
    ],
  },
];

/**
 * Charged thrust, in two parts. CHARGE is held for as long as the button is: it reaches the first
 * key, then coils towards the second as power builds. THRUST plays on release. Extra fields:
 *   stance    where the feet settle and stay under the body while it can still turn to aim
 *   aim       turning allowed: rad/s, until a time in seconds
 *   still     keys the body comes to a stop on (default: first and last)
 *   drive     also from/to for the push, and settle: when the back heel comes down again
 */
export const CHARGE = {
  name: 'Charge',
  stance: {
    L: { x: 0.14, z: 0.32, yaw: 6, heel: 0 },
    R: { x: 0.18, z: -0.34, yaw: 48, heel: 10 },
  },
  aim: { rate: 1.8, until: Infinity },
  end: Infinity,
  keys: [
    // sword drawn back, free hand out along the line of the thrust
    {
      at: 0.32,
      hips: { drop: 0.13, forward: -0.08, lean: 2, turn: -34 },
      chest: { flex: 2, side: -3, turn: -34 },
      clavicleR: [-6, 29], shoulderR: [-50, 95, -39], elbowR: [106], wristR: [2, 7, 46],
      shoulderL: [78, 12, -10], elbowL: [30],
    },
    // fully coiled
    {
      at: 1.2,
      hips: { drop: 0.21, forward: -0.16, lean: 4, turn: -42 },
      chest: { flex: 4, side: -6, turn: -42 },
      clavicleR: [-5, 29], shoulderR: [-36, 89, -37], elbowR: [117], wristR: [7, -4, 38],
      shoulderL: [84, 8, -10], elbowL: [22],
    },
  ],
};

export const THRUST = {
  name: 'Charged thrust',
  step: { foot: 'R', from: 0, to: 0.17, advance: [0.8, 1.7], x: 0.13, z: 0.52, yaw: 6 }, // advance: least to full charge
  drive: { heel: 46, yaw: 30, from: 0, to: 0.16, settle: [0.46, 0.68] },
  aim: { rate: 0, until: 0 },
  still: [3, 4, 9],
  end: 0.92,
  hit: { from: 0.04, to: 0.24, damage: [30, 55], poise: [34, 60], twist: -1 }, // least to full charge
  keys: [
    // hips fire first, arm still loaded
    {
      at: 0.04,
      hips: { drop: 0.199, forward: -0.097, lean: 6.1, turn: -30.1 },
      chest: { flex: 4.7, side: -4.6, turn: -30.8 },
      clavicleR: [-10, 29], shoulderR: [-35, 76, -47], elbowR: [134], wristR: [-21, -23, 42],
      shoulderL: [70.35, 15.7, -10], elbowL: [31.8],
    },
    // arm drives forward
    {
      at: 0.08,
      hips: { drop: 0.18, forward: 0.02, lean: 10, turn: -8 },
      chest: { flex: 6, side: -2, turn: -10 },
      clavicleR: [-6, 24], shoulderR: [-4, 57, -55], elbowR: [131], wristR: [-62, -12, 76],
      shoulderL: [45, 30, -10], elbowL: [50],
    },
    // elbow opens
    {
      at: 0.115,
      hips: { drop: 0.202, forward: 0.086, lean: 13.3, turn: 8.5 },
      chest: { flex: 8.2, side: 1.3, turn: 13.1 },
      clavicleR: [1, 25], shoulderR: [16, 53, -23], elbowR: [97], wristR: [-53, -31, 86],
      shoulderL: [3.75, 31.1, -10], elbowL: [41.75],
    },
    // arm shoots out straight
    {
      at: 0.15,
      hips: { drop: 0.22, forward: 0.14, lean: 16, turn: 22 },
      chest: { flex: 10, side: 4, turn: 32 },
      clavicleR: [-3, 29], shoulderR: [24, 62, -9], elbowR: [23], wristR: [-8, -34, 86],
      shoulderL: [-30, 32, -10], elbowL: [35],
    },
    // weight sinks in behind the point
    {
      at: 0.3,
      hips: { drop: 0.24, forward: 0.18, lean: 18, turn: 25 },
      chest: { flex: 11, side: 5, turn: 36 },
      clavicleR: [-2, 29], shoulderR: [18, 68, -4], elbowR: [16], wristR: [-2, -34, 86],
      shoulderL: [-34, 32, -10], elbowL: [35],
    },
    // starts to brace
    {
      at: 0.41,
      hips: { drop: 0.222, forward: 0.117, lean: 11.7, turn: 19.15 },
      chest: { flex: 6.95, side: 3.65, turn: 27.9 },
      clavicleR: [0, 29], shoulderR: [18, 53, -15], elbowR: [38], wristR: [-17, -34, 86],
      shoulderL: [3.8, 27.5, -10], elbowL: [50.75],
    },
    // braces and drags against the grip, free hand pushing away
    {
      at: 0.5,
      hips: { drop: 0.2, forward: 0.04, lean: 4, turn: 12 },
      chest: { flex: 2, side: 2, turn: 18 },
      clavicleR: [-2, 23], shoulderR: [17, 41, -27], elbowR: [65], wristR: [-33, -34, 80],
      shoulderL: [50, 22, -10], elbowL: [70],
    },
    // blade starts to slide
    {
      at: 0.57,
      hips: { drop: 0.165, forward: -0.05, lean: -0.5, turn: -6 },
      chest: { flex: -2, side: -0.5, turn: -7 },
      clavicleR: [-4, 16], shoulderR: [13, 42, -59], elbowR: [89], wristR: [-39, -33, 77],
      shoulderL: [62, 20, -10], elbowL: [47.5],
    },
    // blade rips free, body recoils over the back leg
    {
      at: 0.64,
      hips: { drop: 0.13, forward: -0.14, lean: -5, turn: -24 },
      chest: { flex: -6, side: -3, turn: -32 },
      clavicleR: [0, 27], shoulderR: [-17, 62, -74], elbowR: [98], wristR: [-15, -34, 64],
      shoulderL: [74, 18, -10], elbowL: [25],
    },
    // sword drops back to guard
    {
      at: 0.86,
      hips: { drop: 0.1, forward: -0.06, lean: 0, turn: -12 },
      chest: { flex: 1, side: -1, turn: -14 },
      clavicleR: [9, 11], shoulderR: [-47, 69, -61], elbowR: [63], wristR: [-11, -30, 62],
      shoulderL: [25, 16, -10], elbowL: [40],
    },
  ],
};
