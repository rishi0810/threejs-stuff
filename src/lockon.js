import * as THREE from 'three';
import { SIZE } from './figure.js';
import { clearFraction } from './world.js';

const REACH = 22; // how close an enemy must be to lock on
const LOSE = 30; // and how far it can get before the lock breaks
const CHEST = 1.7 * SIZE; // above its feet
const EYE = 2.2 * SIZE;

/** Q keeps the player and the camera facing the enemy, until Q again or the fight is over. */
export function createLockOn({ scene, player, fight, follow, input }) {
  let target = null; // a fighter, see fight.js

  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 1, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.9, depthTest: false, fog: false }),
  );
  marker.name = 'lockOnMarker';
  marker.renderOrder = 11;
  marker.visible = false;
  scene.add(marker);

  function set(next) {
    target = next;
    player.focus = follow.focus = target?.body.position ?? null;
    marker.visible = Boolean(target);
  }

  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  function canLock(enemy) {
    if (!enemy || enemy.body.dead || player.dead) return false;
    from.copy(player.position).y += EYE;
    to.copy(enemy.body.position).y += EYE;
    return from.distanceTo(to) < REACH && clearFraction(from, to, 0) === 1;
  }

  input.onPress('lock', () => {
    if (target) set(null);
    else if (canLock(fight.enemy)) set(fight.enemy);
  });

  /** Call last in the frame, once everyone and the camera have moved. */
  function update(playing) {
    if (!target) return;
    const { body } = target;
    if (!playing || player.dead || body.dead || fight.enemy !== target
      || body.position.distanceTo(player.position) > LOSE) {
      set(null);
      return;
    }
    const { camera } = follow;
    marker.position.copy(body.position).y += CHEST;
    marker.quaternion.copy(camera.quaternion);
    marker.scale.setScalar(0.009 * marker.position.distanceTo(camera.position)); // same size on screen at any range
  }

  return { update, get target() { return target; } };
}
