import * as THREE from 'three';
import { BODY, SIZE } from './figure.js';
import { makeTrack } from './track.js';

/**
 * Ledge hang and climb-up.
 *
 * Everything is laid out relative to the ledge: y up from its top, z into the wall, x to the
 * climber's left. Hands and feet are pinned there and the arms and legs solved to reach them,
 * so the same motion works for a ledge of any height. Lengths are the figure's own, see SIZE.
 */
const DEG = Math.PI / 180;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const STAND = BODY.ankleHeight + BODY.thigh + BODY.shank;

/** How far the feet are below the ledge while hanging: grab once the ledge is this close. */
export const HANG = 3.04 * SIZE;
export const CLIMB_TIME = 1.5;
const HAND_SPREAD = 0.31;

// Climb-up key poses. Distances from the ledge, angles in degrees.
//  hipY/hipZ  pelvis          lean/chest/look  pelvis pitch, spine flex, neck flex (- = up)
//  L*/R*      ankle y, z and foot pitch (+ = toes down)
const COLUMNS = ['at', 'hipY', 'hipZ', 'lean', 'chest', 'look', 'Ly', 'Lz', 'Lp', 'Ry', 'Rz', 'Rp'];
const KEYS = [
  // hang
  [0.00, -1.66, -0.36, -4, 0, -28, -2.88, -0.42, 38, -2.84, -0.36, 34],
  // sink, then pull: elbows bend, chest comes up to the edge
  [0.14, -1.69, -0.38, -7, 0, -30, -2.90, -0.46, 40, -2.86, -0.40, 36],
  [0.42, -0.98, -0.42, 2, 6, -18, -2.18, -0.52, 42, -2.02, -0.34, 28],
  // chest over the edge, hands turn from pulling to pushing
  [0.62, -0.34, -0.36, 24, 14, -16, -1.50, -0.60, 48, -1.38, -0.44, 36],
  // arms press straight, right knee drives up
  [0.82, 0.28, -0.36, 40, 14, -20, -0.90, -0.72, 50, -0.72, -0.58, 40],
  [0.95, 0.52, -0.14, 48, 16, -26, -0.62, -0.60, 50, 0.18, -0.34, 16],
  // right foot on top, stand up over it and bring the left through
  [1.07, 0.64, 0.12, 46, 16, -28, -0.38, -0.46, 48, 0.101, 0.26, 0],
  [1.21, 0.90, 0.28, 32, 12, -20, 0.30, -0.20, 38, 0.101, 0.28, 0],
  [1.36, 1.20, 0.40, 14, 6, -9, 0.14, 0.34, 2, 0.101, 0.28, 0],
  [1.50, 1.36, 0.42, 3, 1, -2, 0.101, 0.46, 0, 0.101, 0.28, 0],
];
const curve = makeTrack(KEYS.map((k) => k[0]), KEYS.map((k) => k.slice(1)), new Set([0, KEYS.length - 1]));

export function createClimb(figure, gait) {
  const { root, joints, pose } = figure;
  let ledge = null;
  let time = 0; // position in the climb-up; 0 = hanging
  let hanging = 0; // seconds since the grab
  let climbing = false;
  const start = new THREE.Vector3();
  let startYaw = 0;

  function begin(target, position, yaw) {
    ledge = target;
    time = 0;
    hanging = 0;
    climbing = false;
    start.copy(position);
    startYaw = target.yaw + Math.atan2(Math.sin(yaw - target.yaw), Math.cos(yaw - target.yaw));
  }

  const fromLedge = (out, x, y, z) => out.set(
    ledge.x + (Math.cos(ledge.yaw) * x + Math.sin(ledge.yaw) * z) * SIZE,
    ledge.y + y * SIZE,
    ledge.z + (Math.cos(ledge.yaw) * z - Math.sin(ledge.yaw) * x) * SIZE,
  );

  // --- Two-bone arm: put the wrist on a point, elbow towards `pole`, then orient the hand ---
  const shoulderPos = new THREE.Vector3();
  const up = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const fold = new THREE.Vector3();
  const inv = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const bend = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0);
  const wristEuler = new THREE.Euler();
  const hand = new THREE.Vector3();
  const LIMB = new THREE.Vector3(0, -1, 0);
  function solveArm(side, wrist, handQuat, pole) {
    const s = side === 'L' ? 1 : -1;
    const shoulder = joints[`shoulder${side}`];
    const elbow = joints[`elbow${side}`];
    shoulder.getWorldPosition(shoulderPos);
    shoulder.parent.getWorldQuaternion(inv).invert();
    up.copy(shoulderPos).sub(wrist).applyQuaternion(inv).divideScalar(SIZE);
    const a = BODY.upperArm;
    const b = BODY.forearm;
    const d = clamp(up.length(), 0.25, (a + b) * 0.998);
    up.normalize();
    const flex = Math.acos(clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1));
    const offset = Math.atan2(b * Math.sin(flex), a + b * Math.cos(flex));
    fold.copy(pole).applyQuaternion(inv).negate();
    xAxis.crossVectors(up, fold).normalize();
    fold.crossVectors(xAxis, up);
    shoulder.quaternion.setFromRotationMatrix(basis.makeBasis(xAxis, up, fold))
      .multiply(bend.setFromAxisAngle(X, offset));
    pose(`elbow${side}`, flex / DEG);

    elbow.updateWorldMatrix(true, false);
    elbow.getWorldQuaternion(inv).invert().multiply(handQuat);
    // A wrist can't fold a full 90 degrees; past its limit the heel of the hand lifts instead.
    hand.copy(LIMB).applyQuaternion(inv);
    const excess = hand.angleTo(LIMB) - 78 * DEG;
    if (excess > 0) inv.premultiply(bend.setFromAxisAngle(hand.cross(LIMB).normalize(), excess));
    wristEuler.setFromQuaternion(inv, 'YZX');
    pose(`wrist${side}`, (-s * wristEuler.z) / DEG, -wristEuler.x / DEG, (s * wristEuler.y) / DEG);
  }

  // Hand orientation from where the fingers point and where the palm faces (ledge axes).
  const palmAxis = new THREE.Vector3();
  const back = new THREE.Vector3();
  const third = new THREE.Vector3();
  function handRotation(out, s, fingers, palm) {
    palmAxis.copy(palm).multiplyScalar(-s); // the palm is on the inner side of each hand
    back.copy(fingers).negate();
    third.crossVectors(palmAxis, back);
    return out.setFromRotationMatrix(basis.makeBasis(palmAxis, back, third)).premultiply(ledgeQuat);
  }

  const ledgeQuat = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  const wrist = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const gripQuat = new THREE.Quaternion();
  const pressQuat = new THREE.Quaternion();
  const FINGERS_UP = new THREE.Vector3(0, 1, 0);
  const FORWARD = new THREE.Vector3(0, 0, 1);
  const DOWN = new THREE.Vector3(0, -1, 0);
  const free = new THREE.Quaternion();
  const footEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function poseArm(side) {
    const s = side === 'L' ? 1 : -1;
    // Hands go over one after the other: hooked on the edge -> flat on top, pushing.
    const from = side === 'L' ? 0.44 : 0.52;
    const press = smoothstep(time, from, from + 0.16);
    const hop = Math.sin(Math.PI * press) * 0.07;
    fromLedge(wrist, s * HAND_SPREAD, lerp(-0.115, 0.045, press) + hop, lerp(-0.045, 0.07, press));
    pole.set(
      s * lerp(0.9, 0.55, press),
      lerp(-0.35, 0.25, press),
      lerp(-0.2, -1, press),
    ).applyQuaternion(ledgeQuat);
    handRotation(gripQuat, s, FINGERS_UP, FORWARD);
    handRotation(pressQuat, s, FORWARD, DOWN);
    solveArm(side, wrist, gripQuat.slerp(pressQuat, press), pole);

    pose(`fingers${side}`, lerp(80, 6, press));
    pose(`fingertips${side}`, lerp(15, 8, press));

    // Push off and let the arms fall to the sides.
    const release = smoothstep(time, side === 'L' ? 1.08 : 1.14, 1.42);
    if (release > 0) {
      for (const [name, ...angles] of [['shoulder', 6, 10, -6], ['elbow', 22], ['wrist', 4]]) {
        const joint = joints[`${name}${side}`];
        free.copy(joint.quaternion);
        pose(`${name}${side}`, ...angles);
        joint.quaternion.slerpQuaternions(free, free.clone().copy(joint.quaternion), release);
      }
    }
  }

  const values = new Array(COLUMNS.length - 1).fill(0);
  function applyPose() {
    curve(time, values);
    const [hipY, hipZ, lean, chest, look, ...feet] = values;
    const settle = smoothstep(hanging, 0, 0.16);
    // The catch swings the body in and it sways to rest.
    const swing = climbing && time > 0.3 ? 0 : Math.exp(-hanging * 2.6) * Math.sin(hanging * 7) * (1 - smoothstep(time, 0, 0.3));

    // The root tracks where the feet would be; near the top it's the ledge itself.
    const crouch = smoothstep(time, 0.8, 1.07) * Math.max(0, STAND - hipY);
    fromLedge(root.position, 0, hipY - STAND + crouch - Math.abs(swing) * 0.05, hipZ - swing * 0.04);
    root.position.lerpVectors(start, root.position, settle);
    root.rotation.y = lerp(startYaw, ledge.yaw, settle);
    ledgeQuat.setFromAxisAngle(Y, ledge.yaw);

    joints.pelvis.position.set(0, STAND - crouch, 0);
    joints.pelvis.rotation.set((lean - swing * 7) * DEG, 0, 0);
    pose('lumbar', chest * 0.5);
    pose('thorax', chest * 0.5);
    pose('neck', look * 0.6);
    pose('head', look * 0.5);
    const shrug = 1 - smoothstep(time, 0.2, 0.6); // shoulders stretch up in the hang
    for (const side of ['L', 'R']) pose(`clavicle${side}`, 0, 24 * shrug);
    root.updateMatrixWorld(true);

    poseArm('L');
    poseArm('R');

    gait.legs.forEach((leg, i) => {
      const [y, z, pitch] = feet.slice(i * 3, i * 3 + 3);
      const loose = 1 - smoothstep(time, 0, 0.3);
      fromLedge(leg.ankle, leg.sign * lerp(0.13, 0.15, 1 - loose), y, z - swing * 0.22 * loose);
      leg.foot.yaw = ledge.yaw + leg.sign * 0.12;
      leg.footQuat.setFromEuler(footEuler.set((pitch - swing * 12) * DEG, leg.foot.yaw, 0));
      leg.pitch = 0;
      gait.solveLeg(leg, ledge.yaw);
    });
  }

  /** Returns true once standing on top. `up`: the player wants to climb. */
  function update(dt, up) {
    hanging += dt;
    if (up && hanging > 0.22) climbing = true;
    if (climbing) time = Math.min(time + dt, CLIMB_TIME);
    applyPose();
    return time >= CLIMB_TIME;
  }

  return { begin, update, get climbing() { return climbing; }, get time() { return time; }, get ledge() { return ledge; } };
}
