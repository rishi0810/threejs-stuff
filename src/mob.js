import * as THREE from 'three';
import { dressAsHuman } from './body.js';
import { createFigure } from './figure.js';
import { createPlayer } from './player.js';
import { createSword } from './sword.js';
import { wrapAngle } from './gait.js';

const SIGHT = 30;
const REACH = 2.1; // starts a swing from here; the swing itself steps in
const RUN_BEYOND = 7;
const WALK = 2.2;
const RUN = 4.6;
const SWING_SPEED = 0.62; // slower than the player, so its wind-up can be read

/** A swordsman that walks up to the target and swings. Same body, gait and attacks as the player. */
export function createMob(spawn, bodies) {
  const figure = dressAsHuman(createFigure());
  figure.root.name = 'mob';
  figure.hold(createSword(), 'R');

  // The AI plays through the same controls a person would.
  let pace = 0;
  let attack = () => {};
  const input = {
    held: (action) => action === 'forward',
    pace: () => pace,
    onPress: (action, listener) => { if (action === 'attack') attack = listener; },
  };
  const body = createPlayer(figure, input, spawn, { attackSpeed: SWING_SPEED, bodies });
  let wait = 0.6;
  let followUp = false;

  function update(dt, target) {
    const dx = target.position.x - body.position.x;
    const dz = target.position.z - body.position.z;
    const distance = Math.hypot(dx, dz);
    const heading = Math.atan2(dx, dz);
    const chasing = !target.dead && distance < SIGHT;
    const { action } = body.combat;

    pace = 0;
    if (chasing && distance > REACH * 0.85) pace = distance > RUN_BEYOND ? RUN : WALK;
    if (!action?.committed) wait -= dt;
    const facing = Math.abs(wrapAngle(heading - body.motion.yaw)) < 0.35;
    const level = Math.abs(target.position.y - body.position.y) < 1.5;
    if (chasing && level && facing && distance < REACH && wait <= 0 && !action?.committed) {
      attack();
      wait = 0.7 + Math.random() * 0.9;
      followUp = Math.random() < 0.4;
    } else if (followUp && action?.index === 0 && action.time > 0.45) {
      followUp = false;
      if (chasing && distance < REACH + 0.4) attack();
    }
    body.update(dt, (chasing ? heading : body.motion.yaw) - Math.PI);
  }

  function dispose() {
    figure.root.removeFromParent();
    figure.root.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }

  return { figure, body, update, dispose };
}
