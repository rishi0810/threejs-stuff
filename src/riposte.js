import * as THREE from 'three';
import { THRUST } from './attacks.js';
import { BODY, SIZE } from './figure.js';
import { BLADE } from './sword.js';
import { wrapAngle } from './gait.js';
import { collide, groundAt } from './world.js';

/**
 * The answer to a parry: a thrust right through the chest that bears the enemy down, then the
 * blade is pulled out and the enemy topples onto its back. RIPOSTE is the attacker's part, in the
 * format of attacks.js; createFelled is the victim's, which hangs on the blade while it's in.
 */
const DEG = Math.PI / 180;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

/** In seconds from the start. in: the point reaches the chest. pull: it starts back out. out: it's clear. */
export const TIMES = { in: 0.38, pull: 1.14, out: 1.33 };
export const DISTANCE = 2.35 * SIZE; // between the two when the point goes in
const DEPTH = [0.45 * SIZE, 0.72 * SIZE]; // blade past the middle of the chest: as it goes in, and pressed down

const thrustKey = (index, at) => ({ ...THRUST.keys[index], at });
export const RIPOSTE = {
  name: 'Riposte',
  step: { foot: 'R', from: 0.14, to: 0.36, advance: [-0.6, 1.4], x: 0.15, z: 0.54, yaw: 6 }, // advance: see combat.js, power
  drive: { heel: 40, yaw: 30, from: 0.16, to: 0.36, settle: [1.2, 1.4] },
  aim: { rate: 0, until: 0 },
  still: [0, 4, 5, 9],
  end: 1.75,
  keys: [
    { // sword drawn back, point on the chest
      at: 0.2,
      hips: { drop: 0.16, forward: -0.12, lean: 3, turn: -36 },
      chest: { flex: 3, side: -4, turn: -36 },
      clavicleR: [-6, 29], shoulderR: [-50, 95, -39], elbowR: [106], wristR: [2, 7, 46],
      shoulderL: [78, 12, -10], elbowL: [30],
    },
    thrustKey(1, 0.29),
    thrustKey(2, 0.335),
    thrustKey(3, 0.39),
    thrustKey(4, 0.52),
    { // all the weight on it, bearing down
      at: 0.94,
      hips: { drop: 0.42, forward: 0.24, lean: 27, turn: 20 },
      chest: { flex: 18, side: 3, turn: 30 },
      clavicleR: [9, 30], shoulderR: [-1, 62, 20], elbowR: [103], wristR: [-42, -34, 90],
      shoulderL: [20, 34, -10], elbowL: [60],
    },
    { // leans in a last time
      at: 1.12,
      hips: { drop: 0.43, forward: 0.25, lean: 27, turn: 21 },
      chest: { flex: 18, side: 3, turn: 31 },
      clavicleR: [9, 30], shoulderR: [-1, 62, 20], elbowR: [103], wristR: [-42, -34, 90],
      shoulderL: [30, 34, -10], elbowL: [64],
    },
    { // drags it back
      at: 1.24,
      hips: { drop: 0.36, forward: 0.06, lean: 14, turn: 4 },
      chest: { flex: 8, side: 0, turn: 4 },
      clavicleR: [2, 13], shoulderR: [12, 51, -45], elbowR: [97], wristR: [-55, -34, 78],
      shoulderL: [54, 22, -10], elbowL: [50],
    },
    { // it comes free, the body recoils over the back leg
      at: 1.36,
      hips: { drop: 0.26, forward: -0.14, lean: 2, turn: -22 },
      chest: { flex: 0, side: -3, turn: -30 },
      clavicleR: [-5, 29], shoulderR: [5, 56, -88], elbowR: [94], wristR: [-34, -34, 62],
      shoulderL: [62, 20, -10], elbowL: [35],
    },
    thrustKey(9, 1.7),
  ],
};

const LEG = BODY.thigh + BODY.shank;
const HEEL_LIFT = 0.2; // how much higher the ankles get when the shins lean further than the ankles bend
const ANKLE = 28;
const CHEST = new THREE.Vector3(0, 0.12, 0); // where the blade goes in, from the thorax joint
const TOPPLE = 0.7;
const LIE = 0.9;
const RISE = 1.25;
const SLUMP = 0.5;

/** Hanging on the blade, toppling, lying there, and getting up again unless it was fatal. */
export function createFelled(figure) {
  const { root, joints, pose } = figure;
  let held = null; // the attacker, while the blade is in
  let time = 0; // since the blade went in, then since it came out
  let hanging = 0; // buckle of the legs when it came out
  let buckle = 0;

  const chest = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const along = new THREE.Vector3();

  const hipHeight = (bend) => BODY.ankleHeight + LEG * Math.cos(bend * DEG)
    + HEEL_LIFT * Math.sin(Math.max(bend - ANKLE, 0) * DEG);
  // The bend that puts the hips at a height.
  function bendFor(height) {
    let low = 0;
    let high = 68;
    for (let i = 0; i < 16; i++) {
      const middle = (low + high) / 2;
      if (hipHeight(middle) > height) low = middle;
      else high = middle;
    }
    return low;
  }

  /** bend: of the legs. curl: of the back, degrees. flat: 0 = upright, 1 = lying on its back. limp: arms, 0..1. */
  function apply(bend, curl, flat, limp) {
    buckle = bend;
    joints.pelvis.position.set(0, hipHeight(bend), 0);
    joints.pelvis.rotation.set(0, 0, 0);
    pose('lumbar', curl * 0.4, 0, 3 * flat);
    pose('thorax', curl * 0.6, 2 * flat, 5 * flat);
    pose('neck', curl * 0.7 - 4 * flat, 4 * flat, 12 * flat);
    pose('head', curl * 0.4, 0, 18 * flat);
    for (const [side, spread] of [['L', 48], ['R', 34]]) {
      pose(`hip${side}`, bend, lerp(10, spread * 0.25, flat), 12);
      pose(`knee${side}`, bend * 2);
      pose(`ankle${side}`, lerp(bend, -32, flat));
      pose(`toes${side}`, -Math.max(bend - ANKLE, 0) * 0.8 * (1 - flat));
      pose(`clavicle${side}`, 0, 4);
      pose(`shoulder${side}`, lerp(48 - 18 * limp, -15, flat), lerp(20, spread + 8, flat), lerp(-20, 0, flat));
      pose(`elbow${side}`, lerp(82 - 40 * limp, 4, flat));
      pose(`wrist${side}`, 20 * flat, 0, -60 * flat);
    }
  }

  function begin(attacker) {
    held = attacker;
    time = 0;
    buckle = bendFor(joints.pelvis.position.y); // from however low it was
  }

  /** Returns true once it stands again. */
  function update(dt, motion, fatal) {
    time += dt;
    if (held) {
      const { action } = held.body.combat;
      if (action?.attack === RIPOSTE && action.time < TIMES.out) {
        hang(dt, motion, action.time);
        return false;
      }
      held = null;
      time = 0;
      hanging = buckle;
    }
    if (time < TOPPLE) {
      const t = time / TOPPLE;
      lie(motion, Math.pow(t, 2.1), lerp(hanging, 7, smoothstep(t, 0.15, 1)), lerp(30, 0, t));
      return false;
    }
    if (fatal || time < TOPPLE + LIE) {
      if (time < TOPPLE + 0.3) {
        const settle = Math.sin(Math.PI * (time - TOPPLE) / 0.3) * 0.028;
        lie(motion, 1 - settle, 7, 0);
      }
      return false; // when it was fatal, fight.js takes the body from here
    }
    // Rolls up onto its feet: draws the knees in, rocks forward into a crouch, stands.
    const t = (time - TOPPLE - LIE) / RISE;
    const tuck = smoothstep(t, 0, 0.45);
    const stand = smoothstep(t, 0.6, 1);
    lie(motion, 1 - smoothstep(t, 0.12, 0.66), lerp(lerp(7, 66, tuck), 6, stand), 44 * tuck * (1 - stand));
    return t >= 1;
  }

  function lie(motion, flat, bend, curl) {
    apply(bend, curl, flat, 1);
    const p = root.position;
    p.y = groundAt(p.x, p.z, p.y + 0.3) + 0.15 * SIZE * flat;
    root.rotation.set(-flat * 90 * DEG, motion.yaw, 0);
  }

  // The legs give way at whatever rate the blade is pressed down, so the chest stays on it.
  function hang(dt, motion, clock) {
    const { body, figure: { weapon, root: other } } = held;
    motion.yaw += wrapAngle(body.motion.yaw + Math.PI - motion.yaw) * (1 - Math.exp(-12 * dt));
    root.rotation.set(0, motion.yaw, 0);
    const pressed = smoothstep(clock, 0.5, 0.94);
    apply(buckle, lerp(6, 34, smoothstep(time, 0, SLUMP)), 0, pressed);
    if (clock >= TIMES.pull) return; // stays where it is while the blade slides out

    other.updateMatrixWorld(true);
    weapon.object.localToWorld(spot.set(0, 0, BLADE.start + BLADE.length));
    weapon.object.getWorldDirection(along); // of its +Z, the blade
    spot.addScaledVector(along, -lerp(...DEPTH, pressed));
    root.updateMatrixWorld(true);
    joints.thorax.localToWorld(chest.copy(CHEST));
    const p = root.position;
    const { x, z } = p;
    const grip = 1 - Math.exp(-dt * lerp(8, 60, smoothstep(time, 0, 0.12))); // takes hold over a moment
    p.x += (spot.x - chest.x) * grip;
    p.z += (spot.z - chest.z) * grip;
    collide(p, { x, z }, 0.3 * SIZE);
    p.y = groundAt(p.x, p.z, p.y);
    const height = joints.pelvis.position.y + (spot.y - chest.y) / SIZE;
    apply(damp(buckle, bendFor(height), 40, dt), lerp(6, 34, smoothstep(time, 0, SLUMP)), 0, pressed);
  }

  return { begin, update };
}

/** How far to charge the step (see `advance`) so the two end up DISTANCE apart. */
export function stepFor(distance) {
  const [least, most] = RIPOSTE.step.advance;
  return clamp(((distance - DISTANCE) / SIZE - least) / (most - least), 0, 1);
}
