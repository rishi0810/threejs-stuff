import * as THREE from 'three';

/** Shakes the camera when something heavy lands. */
const FADE = 2.4; // of the shaking, per second
const TURN = 0.034; // rad at full strength
const MOVE = 0.07; // m
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function createShake() {
  let amount = 0; // 0..1
  let time = 0;
  const offset = new THREE.Vector3();
  const wobble = (rate, phase) => Math.sin(time * rate + phase) * 0.6 + Math.sin(time * rate * 1.73 + phase * 2.1) * 0.4;

  return {
    /** strength: 0.2 is a knock, 1 the ground jumping. */
    add(strength) { amount = Math.min(Math.max(amount, strength) + strength * 0.15, 1); },
    /** Call after the camera is placed for this frame, with the real time that passed. */
    update(dt, camera) {
      time += dt;
      amount = Math.max(amount - FADE * dt * (0.35 + amount), 0);
      if (!amount || calm.matches) return;
      const strength = amount ** 1.5;
      camera.position.add(offset.set(wobble(61, 0), wobble(73, 2), wobble(67, 4)).multiplyScalar(MOVE * strength));
      camera.rotateX(wobble(69, 1) * TURN * strength);
      camera.rotateY(wobble(57, 3) * TURN * 0.7 * strength);
      camera.rotateZ(wobble(49, 5) * TURN * 0.8 * strength);
    },
  };
}
