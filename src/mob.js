import * as THREE from 'three';
import { CHARGE } from './attacks.js';
import { dressAsHuman } from './body.js';
import { PACE, SIZE, createFigure } from './figure.js';
import { HEAVY, createPlayer } from './player.js';
import { createModelSword, dress } from './model.js';
import { BLADE, createSword } from './sword.js';
import { wrapAngle } from './gait.js';

/** See HERO in fight.js. */
export const MOB = { health: 420, poise: 70, armor: true, leak: 0.15, delay: 5, regen: 12 };

const WAKE = 13; // m; it takes no notice of anyone further off, until they hit it
const LEASH = 32; // m from its post: it won't chase beyond
const REACH = 2.1 * SIZE; // starts a swing from here; the swing itself steps in
const RUN_BEYOND = 7 * SIZE;
const WALK = 1.8 * PACE;
const RUN = 4.6 * PACE;
const GUARD_RANGE = 5.5 * SIZE; // keeps its guard up when the target is this close
const GUARD_GAP = 0.55; // seconds after a swing before the guard comes back: the time to hit back
const HEAVY_CHANCE = 0.28; // of an attack being a charged thrust, strong enough to beat a shield aside
const HEAVY_REACH = 3 * SIZE;
const HEAVY_POWER = 0.75; // how far it charges, 0..1
const RAGE = { pause: 0.4, followUp: 0.8, heavy: 0.42 }; // once badly hurt: shorter rests, more combos and thrusts
const STUCK = 0.5; // seconds of getting nowhere before it tries another way round
const SWING_SPEED = 0.62; // slower than the player, so its wind-up can be read

/**
 * A swordsman that keeps to its post, `spawn`, until someone comes near; then it walks up to them behind
 * its guard and swings. Same body, gait and attacks as the player.
 */
export function createMob(spawn, bodies, model = null) {
  const figure = model ? dress(createFigure(), model) : dressAsHuman(createFigure());
  figure.root.name = 'mob';
  const sword = model?.sword ? createModelSword(model) : createSword();
  figure.hold(sword, 'R');
  // A longer blade is swung from further off, though not by all of it, so that it still bites.
  const blade = sword.userData.blade ?? BLADE;
  const further = (blade.start + blade.length - BLADE.start - BLADE.length) * SIZE * 0.6;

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
  let engaged = false;
  let raging = false;
  let stuck = 0;
  let detour = 0; // seconds left of walking round something
  let side = 1;

  const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  /** target: who to fight, or null to stand down. */
  function update(dt, target) {
    if (!target || target.dead || apart(target.position, spawn) > LEASH) engaged = false;
    else if (apart(target.position, body.position) < WAKE) engaged = true;
    const chasing = engaged;
    const goal = chasing ? target.position : spawn;
    const distance = apart(goal, body.position);
    const heading = Math.atan2(goal.x - body.position.x, goal.z - body.position.z);
    const { action } = body.combat;

    pace = 0;
    if (distance > (chasing ? (REACH + further) * 0.85 : 0.4)) pace = distance > RUN_BEYOND ? RUN : WALK;
    let course = !chasing && !pace ? spawn.yaw : heading;
    // Up against something: off to one side for a moment, and to the other if that doesn't help.
    stuck = pace && !action?.committed && !detour && body.motion.speed < pace * 0.3 ? stuck + dt : 0;
    if (stuck > STUCK) {
      detour = 0.9;
      side = -side;
    }
    detour = pace ? Math.max(detour - dt, 0) : 0;
    if (detour) course += side * 1.3;
    if (!action?.committed) wait -= dt;
    sinceSwing = action?.committed ? 0 : sinceSwing + dt;
    if (body.broken || body.felled) {
      wait = 0.4; // shaken: no swinging the moment it recovers
      followUp = false;
    }
    if (charging && (body.combat.charge >= HEAVY_POWER || action?.attack !== CHARGE)) charging = false; // let go
    guarding = chasing && distance < GUARD_RANGE && sinceSwing > GUARD_GAP;
    const facing = Math.abs(wrapAngle(heading - body.motion.yaw)) < 0.35;
    const level = chasing && Math.abs(target.position.y - body.position.y) < 1.5;
    if (chasing && level && facing && distance < (heavy ? HEAVY_REACH : REACH) + further && wait <= 0 && !action?.committed) {
      charging = heavy;
      attack(heavy);
      wait = (0.7 + Math.random() * 0.9) * (raging ? RAGE.pause : 1);
      followUp = !heavy && Math.random() < (raging ? RAGE.followUp : 0.4);
      heavy = Math.random() < (raging ? RAGE.heavy : HEAVY_CHANCE);
    } else if (followUp && action?.index === 0 && action.time > 0.45) {
      followUp = false;
      if (chasing && distance < REACH + further + 0.4 * SIZE) attack();
    }
    body.update(dt, course - Math.PI);
  }

  function dispose() {
    figure.root.removeFromParent();
    figure.root.traverse((o) => {
      if (!o.userData.shared) o.geometry?.dispose();
      o.skeleton?.dispose(); // it keeps the bones in a texture
      o.material?.dispose();
    });
  }

  return {
    figure, body, update, dispose,
    /** Fighting someone, rather than at its post or on the way back there. */
    get engaged() { return engaged; },
    wake() { engaged = true; },
    set raging(value) { raging = value; },
  };
}
