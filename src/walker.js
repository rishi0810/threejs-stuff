import * as THREE from 'three';
import { collide, groundAt } from './world.js';

const EYE = 1.7;
const WALK = 4;
const RUN = 11;
const RADIUS = 0.35;
const LOOK = 0.0023; // rad per pixel

// First-person explorer: WASD to move, mouse to look (click to lock it, or just drag).
export function createWalker(domElement) {
  const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 500);
  camera.rotation.order = 'YXZ';
  const position = new THREE.Vector3(); // feet
  const velocity = new THREE.Vector2();
  const keys = new Set();
  let active = false;
  let yaw = 0; // same meaning as the figure's: 0 faces +Z
  let pitch = 0;
  let eye = 0;

  addEventListener('keydown', (e) => {
    if (!active || e.metaKey || e.ctrlKey) return;
    if (/^(Key[WASD]|Arrow|Shift|Space)/.test(e.code)) e.preventDefault();
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  let dragged = 0;
  domElement.addEventListener('pointerdown', () => { dragged = 0; });
  domElement.addEventListener('pointermove', (e) => {
    const locked = document.pointerLockElement === domElement;
    if (!active || !(locked || e.buttons & 1)) return;
    dragged += Math.abs(e.movementX) + Math.abs(e.movementY);
    yaw -= e.movementX * LOOK;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * LOOK, -1.45, 1.45);
  });
  domElement.addEventListener('click', () => {
    if (!active || dragged > 5 || document.pointerLockElement) return;
    // Browsers may refuse (e.g. right after Esc); dragging still works then.
    Promise.resolve(domElement.requestPointerLock()).catch(() => {});
  });

  function start(from, facing) {
    active = true;
    position.copy(from);
    position.y = groundAt(from.x, from.z, from.y);
    yaw = facing;
    pitch = 0;
    eye = position.y;
    velocity.set(0, 0);
  }

  function stop() {
    active = false;
    keys.clear();
    if (document.pointerLockElement === domElement) document.exitPointerLock();
  }

  const from = new THREE.Vector3();
  function update(dt) {
    const any = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
    const ahead = any('KeyW', 'ArrowUp') - any('KeyS', 'ArrowDown');
    const left = any('KeyA', 'ArrowLeft') - any('KeyD', 'ArrowRight');
    const speed = (any('ShiftLeft', 'ShiftRight') ? RUN : WALK) / Math.max(Math.hypot(ahead, left), 1);
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const ease = 1 - Math.exp(-12 * dt);
    velocity.x += ((s * ahead + c * left) * speed - velocity.x) * ease;
    velocity.y += ((c * ahead - s * left) * speed - velocity.y) * ease;

    // Small enough steps that nothing thin is skipped over.
    const steps = Math.ceil((velocity.length() * dt) / 0.25) || 1;
    for (let i = 0; i < steps; i++) {
      from.copy(position);
      position.x += (velocity.x * dt) / steps;
      position.z += (velocity.y * dt) / steps;
      collide(position, from, RADIUS);
      position.y = groundAt(position.x, position.z, position.y);
    }
    eye = THREE.MathUtils.damp(eye, position.y, 18, dt); // smooths steps
    camera.position.set(position.x, eye + EYE, position.z);
    camera.rotation.set(pitch, yaw + Math.PI, 0);
  }

  return { camera, position, start, stop, update, get yaw() { return yaw; } };
}
