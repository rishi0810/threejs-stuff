import * as THREE from 'three';
import { SIZE } from './figure.js';
import { TRUNK, createFrame, sample } from './moves/clips.js';
import { DEATH } from './moves/attacks.js';
import { collide, groundAt } from './world.js';

const { clamp, damp, smoothstep } = THREE.MathUtils;
const HALF = 0.8; // m from the hips to either end, once lying down
const DONE = 2.5; // s

/** Dying: the body sinks to its knees, sways there and goes over onto its face. */
export function createFall(figure, gait) {
  const { root, joints } = figure;
  const frame = createFrame();
  let time = 0;
  let travelled = 0;
  let radius = 0;
  let slope = 0;

  /** width: how far the body keeps from walls. */
  function begin(width) {
    time = 0;
    travelled = 0;
    radius = width;
    slope = 0;
  }

  function update(dt) {
    if (time > DONE) return; // lying still; it may be sinking into the ground by now
    time += dt;
    const at = DEATH.clipAt(time);
    sample(DEATH.clip, at, frame);

    const p = root.position;
    const { x, z } = p;
    const { y: yaw } = root.rotation;
    const step = (frame.travel - travelled) * SIZE;
    travelled = frame.travel;
    p.x += Math.sin(yaw) * step;
    p.z += Math.cos(yaw) * step;
    collide(p, { x, z }, radius);
    p.y = damp(p.y, groundAt(p.x, p.z, p.y), 14, dt);

    // Lie along the ground.
    const down = smoothstep(at, 2.7, 3.4);
    const height = (ahead) => groundAt(p.x + Math.sin(yaw) * ahead, p.z + Math.cos(yaw) * ahead, p.y + 0.3);
    slope = -Math.atan2(clamp(height(HALF) - height(-HALF), -0.8, 0.8), 2 * HALF);
    root.rotation.x = slope * down;

    joints.pelvis.position.copy(frame.position);
    TRUNK.forEach((name, i) => joints[name].quaternion.copy(frame.turns[i]));
    root.updateMatrixWorld(true);
    gait.poseLegs(frame);
  }

  return { begin, update };
}
