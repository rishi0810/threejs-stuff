import * as THREE from 'three';
import { BODY, SIZE } from './figure.js';
import { makeTrack } from './track.js';

/**
 * Dodge roll: a somersault over a rounded back.
 *
 * Key poses say how far the body has turned over and how tightly it's tucked. Its height isn't
 * animated: whichever part is lowest is laid on the ground, so it always rolls on something.
 * A backward roll is the same motion played in reverse.
 */
const DEG = Math.PI / 180;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const DURATION = 0.68;
const DISTANCE = { forward: 4.2 * SIZE, backward: 3 * SIZE };
const SAFE = { from: 0.03, to: 0.42 }; // seconds in which nothing can hit you

// turn: degrees tipped over; curl: spine flex. reach and tuck: 0..1, see poseArms().
const COLUMNS = ['at', 'turn', 'hipZ', 'curl', 'look', 'hip', 'knee', 'ankle', 'reach', 'tuck'];
const KEYS = [
  [0.00, 24, -0.12, 20, 0, 68, 78, 28, 0.3, 0], // drops into a crouch
  [0.14, 72, 0.02, 46, 30, 84, 62, -10, 1, 0.3], // dives over the hands
  [0.34, 155, 0.00, 72, 55, 112, 118, -20, 0.5, 1], // onto the shoulders, chin tucked in
  [0.54, 250, 0.00, 74, 50, 116, 136, 0, 0, 1], // along the back
  [0.74, 335, -0.06, 54, 20, 112, 138, 10, 0, 0.8], // feet come under
  [1.00, 384, -0.16, 20, -8, 70, 78, 28, 0, 0], // up into a crouch, ready to run on
];
const curve = makeTrack(KEYS.map((k) => k[0]), KEYS.map((k) => k.slice(1)), new Set([0, KEYS.length - 1]));

// Parts that can touch the ground: [joint, local point, radius]
const CONTACTS = [
  ['head', [0, 0.145, 0], 0.125],
  ['neck', [0, 0, 0], 0.05],
  ['thorax', [0, 0.37, 0], 0.05],
  ['thorax', [0, 0.2, 0], 0.06],
  ['lumbar', [0, 0, 0], 0.06],
  ['pelvis', [0, 0.02, -0.03], 0.09],
  ...['L', 'R'].flatMap((side) => [
    [`shoulder${side}`, [0, 0, 0], 0.05],
    [`knee${side}`, [0, 0, 0.03], 0.05],
    [`ankle${side}`, [0, -BODY.ankleHeight, -BODY.heelZ], 0],
    [`ankle${side}`, [0, -BODY.ankleHeight, BODY.ballZ], 0],
    [`toes${side}`, [0, -0.02, BODY.toeLength], 0],
  ]),
].map(([joint, point, radius]) => ({ joint, point: new THREE.Vector3(...point), radius }));

export function createRoll(figure) {
  const { root, joints, pose } = figure;
  const values = new Array(COLUMNS.length - 1).fill(0);
  const point = new THREE.Vector3();
  let time = 0;
  let backward = false;

  function begin(back) {
    time = 0;
    backward = back;
  }

  // Distance covered: quick off the mark. Forwards it ends at a run, backwards at a stop.
  const travel = (u) => (backward ? DISTANCE.backward * u * (2 - u) : DISTANCE.forward * u * (1.5 - 0.5 * u));

  function poseArms(reach, tuck) {
    const mix = (loose, out, tucked) => lerp(lerp(loose, out, reach), tucked, tuck);
    pose('clavicleL', 0, 8);
    pose('shoulderL', mix(25, 105, 62), mix(16, 12, 4), mix(-10, 0, -25));
    pose('elbowL', mix(55, 35, 100));
    pose('wristL', mix(5, -45, 10));
    // The sword is turned to point straight out sideways, so it spins on the spot instead of
    // digging into the ground.
    const across = clamp(Math.max(tuck, reach), 0, 1);
    pose('clavicleR', 0, 8);
    pose('shoulderR', lerp(20, -2, across), lerp(16, -10, across), lerp(-14, 9, across));
    pose('elbowR', lerp(55, 106, across));
    pose('wristR', lerp(2, -80, across), lerp(-6, -35, across), lerp(12, 16, across));
  }

  /** Poses the body. Returns the distance covered (+ = forwards) and whether the roll is over. */
  function update(dt) {
    const before = travel(Math.min(time / DURATION, 1));
    time += dt;
    const u = Math.min(time / DURATION, 1);
    curve(backward ? 1 - u : u, values);
    const [turn, hipZ, curl, look, hip, knee, ankle, reach, tuck] = values;

    joints.pelvis.position.set(0, 0, hipZ);
    joints.pelvis.rotation.set(turn * DEG, 0, 0);
    pose('lumbar', curl * 0.6);
    pose('thorax', curl * 0.4);
    pose('neck', look * 0.65);
    pose('head', look * 0.35);
    for (const [side, stagger] of [['L', 6], ['R', -6]]) {
      pose(`hip${side}`, hip + stagger, 7, 6);
      pose(`knee${side}`, knee + stagger);
      pose(`ankle${side}`, ankle);
      pose(`toes${side}`, 0);
    }
    poseArms(clamp(reach, 0, 1), clamp(tuck, 0, 1));

    root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const contact of CONTACTS) {
      point.copy(contact.point).applyMatrix4(joints[contact.joint].matrixWorld);
      lowest = Math.min(lowest, point.y - contact.radius * SIZE);
    }
    joints.pelvis.position.y = (root.position.y - lowest) / SIZE;

    return { distance: (travel(u) - before) * (backward ? -1 : 1), done: u >= 1 };
  }

  return {
    begin, update,
    get safe() { return time >= SAFE.from && time <= SAFE.to; },
    /** 0..1: how far the body has turned to face the way it rolls. */
    get turned() { return smoothstep(time, 0, 0.12); },
    /** Forward speed to carry on with afterwards. */
    get exitSpeed() { return backward ? 0 : (DISTANCE.forward * 0.5) / DURATION; },
  };
}
