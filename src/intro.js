import * as THREE from 'three';
import { groundAt } from './world.js';
import { RISE } from './greatsword.js';

/**
 * Meeting the boss, every time: the camera leaves the hero to watch him look up from his fire,
 * stand and come over, and goes back to them as he arrives.
 * What he does is up to mob.js, this only films it.
 */
const { lerp, smootherstep } = THREE.MathUtils;
const RETURN = 1.3; // seconds the camera takes to fly back, with the hero free to move
const EASE = 9; // how closely the camera keeps up with what it films

// from: seconds in. film() sets where the camera is and looks; t: 0..1 through the shot.
const SHOTS = [
  { // over the fire, creeping in
    from: 0, fov: 33,
    film({ at, look, boss, ahead, left }, t) {
      at.copy(boss).addScaledVector(ahead, lerp(5.2, 4.3, t)).addScaledVector(left, 2.5).y += lerp(1.25, 1.1, t);
      look.copy(boss).addScaledVector(ahead, 0.5).addScaledVector(left, 0.25).y += 0.65;
    },
  },
  { // from below, as he gets up
    from: 2.1, fov: 34,
    film({ at, look, boss, ahead, left, head }, t) {
      at.copy(boss).addScaledVector(ahead, 2.05).addScaledVector(left, lerp(1.25, 1.05, t)).y += lerp(0.95, 0.75, t);
      look.copy(head).y -= 0.3;
    },
  },
  { // the point of the sword, dragged along
    from: 6.2, fov: 36,
    film({ at, look, boss, ahead, left, tip }, t) {
      at.copy(tip).addScaledVector(left, -1.35).addScaledVector(ahead, lerp(-0.8, -0.35, t)).y = boss.y + 0.24;
      look.copy(tip).addScaledVector(ahead, 0.35).y = boss.y + 0.3;
    },
  },
  { // over the hero's shoulder
    from: 8, fov: 21,
    film({ at, look, boss, hero, ahead, left, head }, t) {
      at.copy(hero).addScaledVector(ahead, lerp(3.6, 3.2, t)).addScaledVector(left, 0.85).y += 1.45;
      look.copy(head).y -= 0.4;
    },
  },
];
const END = 10.9;

export function createIntro({ fight, player, views, input, lockOn }) {
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 500);
  const scene = { // what the shots are framed by
    at: new THREE.Vector3(), look: new THREE.Vector3(),
    boss: new THREE.Vector3(), hero: player.position, head: new THREE.Vector3(), tip: new THREE.Vector3(),
    ahead: new THREE.Vector3(), left: new THREE.Vector3(), // the boss's
  };
  const at = new THREE.Vector3();
  const look = new THREE.Vector3();
  const from = { position: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: 35 };
  const { follow } = views;
  let mob = null; // while it's playing
  let time = 0;
  let shot = null;
  let returning = -1; // seconds, once the camera is on its way back

  function start(boss) {
    mob = boss;
    time = 0;
    shot = null;
    returning = -1;
    input.setActive(false, false);
    player.focus = boss.body.position; // turn to him
    document.body.classList.add('cinema');
    views.override = camera;
  }

  function handOver() {
    returning = 0;
    from.position.copy(camera.position);
    from.turn.copy(camera.quaternion);
    from.fov = camera.fov;
    const { x, z } = mob.body.position;
    follow.orbit.yaw = Math.atan2(player.position.x - x, player.position.z - z) + 0.3; // so that he's in view
    follow.orbit.pitch = 0.2;
    if (!lockOn.target) player.focus = null;
    document.body.classList.remove('cinema');
    if (views.mode === 'play') input.setActive(true, true);
  }

  function finish() {
    mob = null;
    views.override = null;
  }

  /** Straight to him being on his way. */
  function skip() {
    if (!mob || returning >= 0) return;
    mob.hurry(RISE.end);
    handOver();
    finish();
  }
  addEventListener('keydown', (e) => {
    if (!mob || returning >= 0 || !['Space', 'Enter', 'Escape'].includes(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    skip();
  }, { capture: true });

  function film(dt) {
    const { body, figure } = mob;
    const { yaw } = body.motion;
    scene.boss.copy(body.position);
    // Smoothed, or every shuffle of his feet would shake the picture.
    scene.ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    const next = SHOTS.findLast((s) => s.from <= time);
    const cut = next !== shot;
    shot = next;
    if (shot === SHOTS.at(-1)) scene.ahead.subVectors(player.position, body.position).setY(0).normalize();
    scene.left.set(scene.ahead.z, 0, -scene.ahead.x);
    figure.joints.head.getWorldPosition(scene.head);
    const { start: near, length } = figure.weapon.object.userData.blade;
    figure.weapon.object.localToWorld(scene.tip.set(0, 0, near + length));

    const until = SHOTS[SHOTS.indexOf(shot) + 1]?.from ?? END;
    shot.film(scene, (time - shot.from) / (until - shot.from));
    const keep = cut ? 1 : 1 - Math.exp(-EASE * dt);
    at.lerp(scene.at, keep);
    look.lerp(scene.look, keep);
    camera.position.copy(at);
    camera.position.y = Math.max(at.y, groundAt(at.x, at.z, at.y) + 0.15);
    camera.lookAt(look);
    camera.fov = shot.fov;
  }

  /** Call once everyone has moved, before drawing. */
  function update(dt) {
    const boss = fight.enemy?.mob;
    if (!mob) {
      if (boss?.phase !== 'rising' || views.mode !== 'play') return;
      if (player.mode !== 'ground') boss.hurry(RISE.notices); // no time for it
      else start(boss);
      if (!mob) return;
    }
    if (views.mode !== 'play' || boss !== mob || player.dead) { // switched to the map, say
      if (returning < 0) {
        handOver();
        if (views.mode === 'map') input.setActive(true, false);
      }
      finish();
      return;
    }
    time += dt;
    camera.aspect = follow.camera.aspect;
    if (returning < 0) {
      film(dt);
      if (time > END || mob.phase === 'fighting') handOver();
    } else {
      returning += dt;
      const t = smootherstep(returning / RETURN, 0, 1);
      camera.position.lerpVectors(from.position, follow.camera.position, t);
      camera.quaternion.slerpQuaternions(from.turn, follow.camera.quaternion, t);
      camera.fov = lerp(from.fov, follow.camera.fov, t);
      if (t >= 1) finish();
    }
    camera.updateProjectionMatrix();
  }

  return {
    update, skip,
    /** Filming, with the hero out of the player's hands. */
    get playing() { return mob !== null && returning < 0; },
  };
}
