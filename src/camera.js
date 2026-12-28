import * as THREE from 'three';
import { groundAt, clearFraction } from './world.js';

// Third-person camera: drag to orbit, scroll to zoom.
export function createFollowCamera(domElement) {
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
  const orbit = { enabled: true, yaw: Math.PI, pitch: 0.25, distance: 6 };
  const target = new THREE.Vector3();

  domElement.addEventListener('pointerdown', (e) => { if (orbit.enabled) domElement.setPointerCapture(e.pointerId); });
  domElement.addEventListener('pointermove', (e) => {
    if (!orbit.enabled || !domElement.hasPointerCapture(e.pointerId)) return;
    orbit.yaw -= e.movementX * 0.005;
    orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * 0.005, -0.2, 1.3);
  });
  domElement.addEventListener('wheel', (e) => {
    if (!orbit.enabled) return;
    e.preventDefault();
    orbit.distance = THREE.MathUtils.clamp(orbit.distance * Math.exp(e.deltaY * 0.001), 2.5, 20);
  }, { passive: false });

  let height = null;
  let clear = 1;
  function update(playerPosition, dt = 0) {
    // Follow height a little loosely so jumps and climbs don't jerk the view.
    const wanted = playerPosition.y + 1.6;
    height = height === null || dt === 0 ? wanted : THREE.MathUtils.damp(height, wanted, 11, dt);
    target.set(playerPosition.x, height, playerPosition.z);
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
    camera.lookAt(target);
  }

  return { camera, orbit, update };
}
