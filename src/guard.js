import * as THREE from 'three';

/**
 * Holding a guard: with a shield, it's held out in front; without, the sword slants across the
 * chest and the free hand braces behind it. Laid over the upper body, so the legs can keep
 * walking. How well it protects is up to fight.js.
 */
const DEG = Math.PI / 180;
const { damp, lerp, smoothstep } = THREE.MathUtils;
const RECOIL = 0.28; // seconds a blocked blow shakes the arms

// Degrees. The sword arm was solved to put the blade across the body in front of the chest.
const SWORD_POSE = {
  clavicleR: [10, 2], shoulderR: [2, 11, -13], elbowR: [105], wristR: [30, -10, 2],
  clavicleL: [8, 4], shoulderL: [34, 4, -38], elbowL: [104], wristL: [-20, 0, 20],
  lumbar: [5, 0, 3], thorax: [7, 0, 5], neck: [-4, 0, -4], head: [-2, 0, -4],
};
// Shield square to the front, left shoulder leading, sword held back and ready.
const SHIELD_POSE = {
  clavicleL: [-4, 25], shoulderL: [43, -13, -35], elbowL: [91], wristL: [0],
  clavicleR: [-4, 6], shoulderR: [-18, 24, -20], elbowR: [78], wristR: [4, -14, 10],
  lumbar: [4, 0, -6], thorax: [5, 0, -14], neck: [-3, 0, 9], head: [-2, 0, 10],
};
// A parry: the shield is punched out and swept to the left, taking the blade with it.
const PARRY_POSE = {
  ...SHIELD_POSE,
  clavicleL: [-6, 27], shoulderL: [62, 34, -10], elbowL: [38],
  lumbar: [6, 0, 6], thorax: [7, 0, 16], neck: [-3, 0, -8], head: [-2, 0, -10],
};
const PARRY = 0.42; // seconds the sweep takes
const JOINTS = Object.keys(SWORD_POSE);

/** swordPose: how a sword is held up, without a shield. */
export function createGuard(figure, swordPose = SWORD_POSE) {
  const { joints, pose } = figure;
  const POSE = figure.shield ? SHIELD_POSE : swordPose;
  const under = JOINTS.map(() => new THREE.Quaternion());
  const over = new THREE.Quaternion();
  let weight = 0;
  let recoil = 0; // counts down after a blocked blow
  let parry = 0; // counts down after a parry

  /** Call after the rest of the body is posed. free: the arms aren't busy with something else. */
  function update(dt, held, free) {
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
    for (const name of JOINTS) pose(name, ...POSE[name].map((angle, i) => lerp(angle, PARRY_POSE[name][i] ?? angle, sweep)));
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
