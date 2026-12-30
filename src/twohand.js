import * as THREE from 'three';
import { BODY } from './figure.js';

/**
 * Keeps the left hand on the grip of a greatsword, below the right one. The right arm is animated and
 * carries the sword; the left arm is solved to follow it, so the hand can't slip between key poses.
 */
const DEG = Math.PI / 180;
const { clamp, damp } = THREE.MathUtils;
const A = BODY.upperArm;
const B = BODY.forearm;
const POLE = new THREE.Vector3(0.3, -1, 0).normalize(); // where the elbow points, seen from the chest
const FOLLOW = 13; // how quickly the hand goes to the grip and lets go of it

/** below: how far down the grip from the right hand, in the figure's own lengths. */
export function createTwoHands(figure, below) {
  const { shoulderL, elbowL, wristL } = figure.joints;
  // The hand as seen from the grip: the reverse of how figure.hold() seats a weapon in it.
  const seat = new THREE.Matrix4().compose(
    new THREE.Vector3(-0.035, -BODY.palm + 0.022, 0),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 40 * DEG),
    new THREE.Vector3(1, 1, 1),
  ).invert();
  const grip = new THREE.Matrix4();
  const hand = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const wrist = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const along = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const upper = new THREE.Vector3();
  const lower = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const arm = new THREE.Quaternion();
  const fold = new THREE.Quaternion();
  const palm = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0);
  let weight = 0;

  /** Pose the left arm so its hand is on the grip. amount: 0 leaves it as it is. Returns how far short it falls. */
  function solve(amount = 1) {
    const { object } = figure.weapon;
    object.updateWorldMatrix(true, false);
    shoulderL.parent.updateWorldMatrix(true, false);
    // Everything from here on is in the collarbone's space.
    grip.multiplyMatrices(inverse.copy(shoulderL.parent.matrixWorld).invert(), object.matrixWorld)
      .multiply(turn.makeTranslation(0, 0, -below));
    const shoulder = shoulderL.position;
    lower.setFromMatrixPosition(grip).sub(shoulder);
    let distance = 0;
    for (let i = 0; i < 4; i++) {
      // Roll the hand round the grip until it's in line with the forearm.
      inverse.extractRotation(grip).transpose();
      lower.transformDirection(inverse);
      hand.copy(grip).multiply(turn.makeRotationZ(Math.atan2(lower.y, lower.x) + Math.PI / 2)).multiply(seat);
      wrist.setFromMatrixPosition(hand);
      along.subVectors(wrist, shoulder);
      distance = along.length();
      along.divideScalar(distance);
      const reach = clamp(distance, 0.12, A + B - 0.002);
      const cos = clamp((A * A + reach * reach - B * B) / (2 * A * reach), -1, 1);
      bend.copy(POLE).addScaledVector(along, -POLE.dot(along)).normalize();
      upper.copy(along).multiplyScalar(cos).addScaledVector(bend, Math.sqrt(1 - cos * cos));
      elbow.copy(shoulder).addScaledVector(upper, A);
      lower.copy(shoulder).addScaledVector(along, reach).sub(elbow).normalize();
    }
    const flex = Math.acos(clamp(upper.dot(lower), -1, 1));
    bend.copy(lower).addScaledVector(upper, -lower.dot(upper)).normalize();
    upper.negate();
    arm.setFromRotationMatrix(basis.makeBasis(xAxis.crossVectors(upper, bend), upper, bend));
    fold.setFromAxisAngle(X, -flex);
    palm.setFromRotationMatrix(hand).premultiply(arm.clone().multiply(fold).invert());
    shoulderL.quaternion.slerp(arm, amount);
    elbowL.quaternion.slerp(fold, amount);
    wristL.quaternion.slerp(palm, amount);
    return Math.max(distance - (A + B - 0.002), 0);
  }

  /** Call when the rest of the body is posed. held: both hands should be on the sword. */
  function update(dt, held) {
    weight = damp(weight, held ? 1 : 0, FOLLOW, dt);
    if (weight > 0.99) weight = held ? 1 : weight;
    if (weight > 0.01) solve(weight);
  }

  return { update, solve };
}
