import * as THREE from 'three';
import { PACE, SIZE } from './figure.js';
import { groundAt, clearFraction } from './world.js';
import { wrapAngle } from './gait.js';

const LOOK = 0.0024; // rad per pixel with the mouse captured
const DRAG_LOOK = 0.005; // and when dragging, if the browser won't let us capture it
const FOV = 55;
const RUN_FOV = 61; // widens a little at full speed

/** Third-person camera: the mouse looks around, scroll zooms. */
export function createFollowCamera(domElement, mouse) {
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 500);
  const orbit = { enabled: true, yaw: Math.PI, pitch: 0.22, distance: 5.5 * SIZE };
  const target = new THREE.Vector3();

  domElement.addEventListener('pointerdown', (e) => { if (orbit.enabled && !mouse.captured) domElement.setPointerCapture(e.pointerId); });
  domElement.addEventListener('pointermove', (e) => {
    if (!orbit.enabled || !(mouse.captured || domElement.hasPointerCapture(e.pointerId))) return;
    const rate = mouse.captured ? LOOK : DRAG_LOOK;
    if (!follow.focus) orbit.yaw -= e.movementX * rate;
    orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * rate, -0.3, 1.3);
  });
  domElement.addEventListener('wheel', (e) => {
    if (!orbit.enabled) return;
    e.preventDefault();
    orbit.distance = THREE.MathUtils.clamp(orbit.distance * Math.exp(e.deltaY * 0.001), 2.5 * SIZE, 20);
  }, { passive: false });

  const LOCKED_HEIGHT = 1.5 * SIZE; // where to look on whoever is locked on to
  const LOCKED_SIDE = 0.38; // rad off to one side, so the player doesn't hide the enemy
  const ahead = new THREE.Vector3();
  const look = new THREE.Vector3();
  let locked = 0; // 0..1, eases the view towards the enemy
  let height = null;
  let clear = 1;
  function update(playerPosition, dt = 0, speed = 0) {
    // Follow height a little loosely so jumps and climbs don't jerk the view.
    const wanted = playerPosition.y + 1.6 * SIZE;
    height = height === null || dt === 0 ? wanted : THREE.MathUtils.damp(height, wanted, 11, dt);
    // Trail slightly behind, so starts, stops and turns are felt; jump straight to a new place.
    const apart = Math.hypot(playerPosition.x - target.x, playerPosition.z - target.z);
    const trail = dt === 0 || apart > 4 ? 1 : 1 - Math.exp(-13 * dt);
    target.x += (playerPosition.x - target.x) * trail;
    target.z += (playerPosition.z - target.z) * trail;
    target.y = height;
    const fov = THREE.MathUtils.lerp(FOV, RUN_FOV, THREE.MathUtils.smoothstep(speed / PACE, 3, 6.5));
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = dt === 0 ? fov : THREE.MathUtils.damp(camera.fov, fov, 5, dt);
      camera.updateProjectionMatrix();
    }
    // Locked on: swing round behind the player, and look a little past them at the enemy.
    const { focus } = follow;
    if (focus) {
      const behind = Math.atan2(playerPosition.x - focus.x, playerPosition.z - focus.z);
      orbit.yaw += wrapAngle(behind + LOCKED_SIDE - orbit.yaw) * (1 - Math.exp(-7 * dt));
      ahead.set(focus.x, focus.y + LOCKED_HEIGHT, focus.z).sub(target);
      ahead.multiplyScalar(Math.min(0.4, (2.5 * SIZE) / (ahead.length() || 1)));
    }
    locked = THREE.MathUtils.damp(locked, focus ? 1 : 0, 6, dt);
    const flat = Math.cos(orbit.pitch) * orbit.distance;
    camera.position.set(
      target.x + Math.sin(orbit.yaw) * flat,
      target.y + Math.sin(orbit.pitch) * orbit.distance,
      target.z + Math.cos(orbit.yaw) * flat,
    );
    // Come in at once when something is in the way, drift back out when it's gone.
    const free = clearFraction(target, camera.position, 0.25);
    clear = free < clear || dt === 0 ? free : THREE.MathUtils.damp(clear, free, 5, dt);
    camera.position.lerpVectors(target, camera.position, clear);
    const floor = groundAt(camera.position.x, camera.position.z, camera.position.y) + 0.3;
    camera.position.y = Math.max(camera.position.y, floor);
    camera.lookAt(look.copy(target).addScaledVector(ahead, locked));
  }

  // focus: position of the enemy that's locked on to, if any
  const follow = { camera, orbit, update, focus: null };
  return follow;
}
