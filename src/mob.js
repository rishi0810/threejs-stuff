import * as THREE from 'three';
import { CHARGE } from './attacks.js';
import { dressAsHuman } from './body.js';
import { createFigure } from './figure.js';
import { HEAVY, createPlayer } from './player.js';
import { createSword } from './sword.js';
import { wrapAngle } from './gait.js';

/** See HERO in fight.js. */
export const MOB = { health: 180, poise: 60, armor: true, leak: 0.15, delay: 5, regen: 12 };

const SIGHT = 30;
const REACH = 2.1; // starts a swing from here; the swing itself steps in
const RUN_BEYOND = 7;
const WALK = 2.2;
const RUN = 4.6;
const GUARD_RANGE = 5.5; // keeps its guard up when the target is this close
const GUARD_GAP = 0.55; // seconds after a swing before the guard comes back: the time to hit back
const HEAVY_CHANCE = 0.28; // of an attack being a charged thrust, strong enough to beat a shield aside
const HEAVY_REACH = 3;
const HEAVY_POWER = 0.75; // how far it charges, 0..1
const SWING_SPEED = 0.62; // slower than the player, so its wind-up can be read

/** A swordsman that walks up to the target behind its guard and swings. Same body, gait and attacks as the player. */
export function createMob(spawn, bodies) {
  const figure = dressAsHuman(createFigure());
  figure.root.name = 'mob';
  figure.hold(createSword(), 'R');

  // The AI plays through the same controls a person would.
  let pace = 0;
  let attack = () => {};
  let guarding = false;
  let charging = false;
  const input = {
    held: (action) => action === 'forward' || (action === 'guard' && guarding) || (action === 'attack' && charging),
    pace: () => pace,
    onPress: (action, listener) => { if (action === 'attack') attack = listener; },
  };
  const body = createPlayer(figure, input, spawn, { attackSpeed: SWING_SPEED, agility: HEAVY, bodies });
  let wait = 0.6;
  let followUp = false;
  let sinceSwing = Infinity;
  let heavy = false; // the next attack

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
    sinceSwing = action?.committed ? 0 : sinceSwing + dt;
    if (body.broken || body.felled) {
      wait = 0.4; // shaken: no swinging the moment it recovers
      followUp = false;
    }
    if (charging && (body.combat.charge >= HEAVY_POWER || action?.attack !== CHARGE)) charging = false; // let go
    guarding = chasing && distance < GUARD_RANGE && sinceSwing > GUARD_GAP;
    const facing = Math.abs(wrapAngle(heading - body.motion.yaw)) < 0.35;
    const level = Math.abs(target.position.y - body.position.y) < 1.5;
    if (chasing && level && facing && distance < (heavy ? HEAVY_REACH : REACH) && wait <= 0 && !action?.committed) {
      charging = heavy;
      attack(heavy);
      wait = 0.7 + Math.random() * 0.9;
      followUp = !heavy && Math.random() < 0.4;
      heavy = Math.random() < HEAVY_CHANCE;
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
