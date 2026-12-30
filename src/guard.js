import * as THREE from 'three';
import { TRUNK, createFrame, lengthOf, sample } from './moves/clips.js';

/**
 * Holding a guard: with a shield, it's held out in front; without, the sword slants across the
 * chest and the free hand braces behind it. Laid over the upper body, so the legs can keep
 * walking. How well it protects is up to fight.js.
 */
const DEG = Math.PI / 180;
const { damp, smoothstep } = THREE.MathUtils;
const RECOIL = 0.28; // seconds a blocked blow shakes the arms

// Degrees. The sword arm was solved to put the blade across the body in front of the chest.
const SWORD_POSE = {
  clavicleR: [10, 2], shoulderR: [2, 11, -13], elbowR: [105], wristR: [30, -10, 2],
  clavicleL: [8, 4], shoulderL: [34, 4, -38], elbowL: [104], wristL: [-20, 0, 20],
  lumbar: [5, 0, 3], thorax: [7, 0, 5], neck: [-4, 0, -4], head: [-2, 0, -4],
};
// With a shield: the end of the recorded block, left shoulder leading and the sword held back. There
// the whole body stands side on; here the legs may be walking, so the turn is all in the spine, and
// the body is brought round by this much for the shield to face straight ahead.
const SQUARE = 21 * DEG;
// A parry: the shield is punched out and swept to the left, taking the blade with it.
const PARRY_POSE = {
  clavicleL: [-6, 27], shoulderL: [62, 34, -10], elbowL: [38], wristL: [0],
  clavicleR: [-4, 6], shoulderR: [-18, 24, -20], elbowR: [78], wristR: [4, -14, 10],
  lumbar: [6, 0, 6], thorax: [7, 0, 16], neck: [-3, 0, -8], head: [-2, 0, -10],
};
const PARRY = 0.42; // seconds the sweep takes
const JOINTS = Object.keys(SWORD_POSE);

/** The recorded block as rotations of JOINTS. */
function shieldPose() {
  const { turns } = sample('block', lengthOf('block'), createFrame());
  const of = (name) => turns[TRUNK.indexOf(name)];
  const square = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), SQUARE);
  const chest = of('pelvis').clone().multiply(of('lumbar')).multiply(of('thorax')); // seen from the body
  const nape = chest.clone().multiply(of('neck'));
  const gaze = nape.clone().multiply(of('head'));
  chest.premultiply(square);
  const spine = {
    lumbar: new THREE.Quaternion().slerp(chest, 0.35),
    neck: chest.clone().invert().multiply(new THREE.Quaternion().slerpQuaternions(chest, gaze, 0.5)),
  };
  spine.thorax = spine.lumbar.clone().invert().multiply(chest);
  spine.head = chest.clone().multiply(spine.neck).invert().multiply(gaze);
  return JOINTS.map((name) => spine[name] ?? of(name).clone());
}

/** swordPose: how a sword is held up, without a shield. */
export function createGuard(figure, swordPose = SWORD_POSE) {
  const { joints, pose } = figure;
  const degrees = (angles) => JOINTS.map((name) => {
    const before = joints[name].quaternion.clone();
    pose(name, ...angles[name]);
    const turn = joints[name].quaternion.clone();
    joints[name].quaternion.copy(before);
    return turn;
  });
  const raisedPose = figure.shield ? shieldPose() : degrees(swordPose);
  const parryPose = degrees(PARRY_POSE);
  const under = JOINTS.map(() => new THREE.Quaternion());
  const over = new THREE.Quaternion();
  let weight = 0;
  let recoil = 0; // counts down after a blocked blow
  let parry = 0; // counts down after a parry

  // With the hips turned side on by a strafe, the spine makes up for it, so that the shield stays in front.
  const hips = new THREE.Quaternion();
  const chest = new THREE.Quaternion();
  const share = new THREE.Quaternion();
  function untwist(sideOn) {
    const { lumbar, thorax } = joints;
    hips.identity().slerp(joints.pelvis.quaternion, sideOn).invert();
    chest.copy(lumbar.quaternion).multiply(thorax.quaternion).premultiply(hips);
    lumbar.quaternion.slerp(share.identity().slerp(chest, 0.5), sideOn);
    thorax.quaternion.copy(lumbar.quaternion).invert().multiply(chest);
  }

  /** Call after the rest of the body is posed. sideOn: 0..1, how far the hips are turned by a strafe. free: the arms aren't busy with something else. */
  function update(dt, held, free, sideOn = 0) {
    parry = free ? Math.max(parry - dt, 0) : 0;
    const raised = free && (held || parry > 0); // a parry plays out even if the button is let go
    weight = damp(weight, raised ? 1 : 0, raised ? 11 : 16, dt);
    recoil = Math.max(recoil - dt, 0);
    if (weight < 0.005) {
      weight = 0;
      return;
    }
    JOINTS.forEach((name, i) => under[i].copy(joints[name].quaternion));
    const p = 1 - parry / PARRY;
    const sweep = parry > 0 ? smoothstep(p, 0, 0.22) * (1 - smoothstep(p, 0.45, 1)) : 0;
    JOINTS.forEach((name, i) => joints[name].quaternion.copy(raisedPose[i]).slerp(parryPose[i], sweep));
    if (sideOn > 0) untwist(sideOn);
    // Knocked back towards the chest at once, then pushed out again.
    const t = 1 - recoil / RECOIL;
    const jolt = recoil > 0 ? smoothstep(t, 0, 0.15) * (1 - smoothstep(t, 0.15, 1)) : 0;
    joints.thorax.rotation.x -= 15 * DEG * jolt;
    joints.elbowR.rotation.x -= 22 * DEG * jolt;
    joints.elbowL.rotation.x -= 16 * DEG * jolt;
    if (figure.shield) joints.shoulderL.rotation.x += 14 * DEG * jolt;
    else joints.shoulderR.rotation.y += 14 * DEG * jolt;
    JOINTS.forEach((name, i) => {
      over.copy(joints[name].quaternion);
      joints[name].quaternion.copy(under[i]).slerp(over, weight);
    });
  }

  return {
    update,
    block() { recoil = RECOIL; },
    parry() {
      parry = PARRY;
      recoil = 0;
      weight = 1;
    },
    drop() { weight = 0; recoil = 0; parry = 0; },
    /** Far enough up to stop a blade. */
    get up() { return weight > 0.6; },
  };
}
