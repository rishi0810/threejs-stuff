import * as THREE from 'three';
import { SIZE } from './figure.js';
import { groundAt } from './world.js';

/**
 * How a heavy sword is carried when it isn't being swung: a pose for the arms, laid over the walk.
 * It can also be left to trail, which keeps the point on the ground whatever the body does.
 */
const { damp } = THREE.MathUtils;
const QUICK = 7; // how fast it settles into the pose
const LET_GO = 16;
const DEEP = 0.012; // m the point goes into the ground
const TOUCH = 0.05; // m; closer than this, it scrapes
const UP = new THREE.Vector3(0, 1, 0);

/** poses: see CARRY in greatsword.js. */
export function createCarry(figure, poses) {
  const { joints, pose } = figure;
  const under = new THREE.Quaternion();
  const layers = Object.fromEntries(Object.entries(poses).map(([name, { arms, trunk }]) => {
    const solve = (angles) => Object.entries(angles).map(([joint, value]) => {
      under.copy(joints[joint].quaternion);
      pose(joint, ...value);
      const target = joints[joint].quaternion.clone();
      joints[joint].quaternion.copy(under);
      return { joint: joints[joint], target };
    });
    return [name, { arms: solve(arms), trunk: solve(trunk), weight: 0 }];
  }));
  let way = null;
  let trailing = false;
  let trail = 0; // 0..1

  /** Call after the body is posed. free: the arms aren't busy with something else. */
  function update(dt, free) {
    for (const [name, layer] of Object.entries(layers)) {
      const wanted = free && name === way;
      layer.weight = damp(layer.weight, wanted ? 1 : 0, wanted ? QUICK : LET_GO, dt);
      if (layer.weight < 0.005) continue;
      for (const { joint, target } of layer.arms) joint.quaternion.slerp(target, layer.weight);
      for (const { joint, target } of layer.trunk) joint.quaternion.multiply(under.identity().slerp(target, layer.weight));
    }
  }

  const tip = new THREE.Vector3();
  const grip = new THREE.Vector3();
  const now = new THREE.Vector3();
  const flat = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const parent = new THREE.Quaternion();
  let above = Infinity; // of the point over the ground

  /** Lay the point on the ground. Call last, before anything takes hold of the sword. */
  function settle(dt) {
    trail = damp(trail, trailing ? 1 : 0, 8, dt);
    if (trail < 0.01) {
      above = Infinity;
      return;
    }
    const { object, side } = figure.weapon;
    const wrist = joints[`wrist${side}`];
    const { start, length } = object.userData.blade;
    const reach = (start + length) * SIZE;
    // The hand turns about the wrist, which moves the grip a little: a second round puts that right.
    for (let i = 0; i < 2; i++) {
      object.updateWorldMatrix(true, false);
      object.getWorldPosition(grip);
      object.localToWorld(tip.set(0, 0, start + length));
      now.subVectors(tip, grip).normalize();
      const down = grip.y - groundAt(tip.x, tip.z, grip.y) + DEEP;
      const sin = THREE.MathUtils.clamp(down / reach, -0.9, 0.9);
      flat.copy(now).setY(0).normalize().multiplyScalar(Math.sqrt(1 - sin * sin)).addScaledVector(UP, -sin);
      turn.setFromUnitVectors(now, flat);
      if (trail < 1) turn.slerp(under.identity(), 1 - trail);
      wrist.parent.getWorldQuaternion(parent);
      wrist.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.invert());
    }
    object.updateWorldMatrix(true, false);
    object.localToWorld(tip.set(0, 0, start + length));
    above = tip.y - groundAt(tip.x, tip.z, grip.y);
  }

  return {
    update, settle,
    /** Which of the poses, or null to let the arms swing. */
    get way() { return way; },
    set way(value) { way = value; },
    set trailing(value) { trailing = value; },
    /** Where the point scrapes the ground, or null. */
    get contact() { return above < TOUCH ? tip : null; },
  };
}
