import * as THREE from 'three';
import { BODY, SIZE } from './figure.js';
import { groundAt } from './world.js';

const DEG = Math.PI / 180;
const { lerp, smoothstep } = THREE.MathUtils;
const FALL_TIME = 0.85;
// Where the arms end up (flex), so that hands and sword lie on the ground instead of in it or above it
const ON_BACK = { shoulder: -15, elbow: 4, wrist: [20, 0, -60] };
const ON_FACE = { shoulder: -5, elbow: 8, wrist: [0, -5, -90] };
const LENGTH = 2.2 * SIZE; // feet to shoulders, to lie along the slope

/** Dying: the knees go, the body tips over its feet and ends up lying on the ground. */
export function createFall(figure) {
  const { root, joints, pose } = figure;
  let time = 0;
  let direction = -1; // 1 = onto the face, -1 = onto the back
  let ground = 0;
  let angle = 0;

  function begin(forwards) {
    time = 0;
    direction = forwards ? 1 : -1;
    const { x, y, z } = root.position;
    ground = y;
    const hx = x + Math.sin(root.rotation.y) * LENGTH * direction;
    const hz = z + Math.cos(root.rotation.y) * LENGTH * direction;
    const rise = THREE.MathUtils.clamp(groundAt(hx, hz, y + 0.3) - y, -0.8, 0.8);
    angle = Math.PI / 2 - Math.atan2(rise, LENGTH);
  }

  function update(dt) {
    time += dt;
    const t = Math.min(time / FALL_TIME, 1);
    const tip = Math.pow(t, 2.3);
    const settle = Math.sin(Math.PI * smoothstep(time, FALL_TIME, FALL_TIME + 0.22)) * 2.5 * DEG;
    root.rotation.x = direction * (angle * tip - settle);
    root.position.y = ground + 0.15 * SIZE * tip;

    // Equal hip and half knee bend keeps the feet under the hips while they sink.
    const buckle = Math.sin(Math.PI * Math.pow(t, 0.8)) * 38 + 7 * t;
    joints.pelvis.position.set(0, BODY.ankleHeight + (BODY.thigh + BODY.shank) * Math.cos(buckle * DEG), 0);
    joints.pelvis.rotation.set(0, 0, 0);
    const lying = direction > 0 ? ON_FACE : ON_BACK;
    const curl = Math.sin(Math.PI * t) * 14;
    pose('lumbar', curl * 0.5, 0, 3);
    pose('thorax', curl, 2, 5);
    pose('neck', lerp(curl, -4, t), 4, 12 * t);
    pose('head', lerp(curl, 0, t), 0, 18 * t);
    for (const [side, spread] of [['L', 48], ['R', 34]]) {
      pose(`hip${side}`, buckle, lerp(4, spread * 0.25, t), 12 * t);
      pose(`knee${side}`, buckle * 2);
      pose(`ankle${side}`, lerp(buckle, -32, t));
      pose(`toes${side}`, 0);
      pose(`clavicle${side}`, 0, 4);
      pose(`shoulder${side}`, Math.sin(Math.PI * t) * 30 + lying.shoulder * t, spread * t + 8, 0);
      pose(`elbow${side}`, lerp(45, lying.elbow, t));
      pose(`wrist${side}`, ...lying.wrist.map((angle) => angle * t));
    }
  }

  return { begin, update };
}
