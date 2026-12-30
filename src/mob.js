import * as THREE from 'three';
import { CHARGE } from './attacks.js';
import { dressAsHuman } from './body.js';
import { PACE, SIZE, createFigure } from './figure.js';
import { HEAVY, createPlayer } from './player.js';
import { strapCrossbow } from './crossbow.js';
import { COMBOS, GREATSWORD_MOVES } from './moves/attacks.js';
import { GREATSWORD_GUARD, CARRY, RISE, SHOT, SIT, SIT_DOWN, VOLLEY } from './greatsword.js';
import { createModelSword, dress } from './model.js';
import { BLADE, createSword } from './sword.js';
import { wrapAngle } from './gait.js';
import { clearFraction } from './world.js';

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
const HEAVY_CHANCE = 0.2; // of an attack being a charged thrust, strong enough to beat a shield aside
const HEAVY_REACH = 3 * SIZE;
const HEAVY_POWER = 0.75; // how far it charges, 0..1
const LONG_COMBO = 0.45; // of a combo being the long one
const PURSUIT = 1.6 * SIZE; // goes on with a combo while the target is no further than this out of reach
const REST = [1, 0.9]; // seconds between combos: at least, and up to this much more
const SHOOT = { near: 5 * SIZE, far: 13, rest: [3.5, 3.5] }; // m, and seconds between shots
const RAGE = { pause: 0.45, long: 0.65, heavy: 0.35 }; // once badly hurt: shorter rests, more long combos and thrusts, and three bolts at once
const STALK = { pace: 1.05, near: 4.3, time: 7 }; // m/s, and how close or how long before it starts fighting
const ALERT = 0.35; // seconds the guard stays up after the target's swing
const HOME = 0.4; // m; this close to its post, it's there
const STUCK = 0.5; // seconds of getting nowhere before it tries another way round
const SWING_SPEED = 0.62; // slower than the player, so its wind-up can be read

/**
 * The boss. It keeps to its post, `spawn`, until someone comes near; then it walks up to them behind
 * its guard and swings a greatsword at them, in a long combo or a short one, or shoots from further off.
 * seated: it starts out sitting down, and gets up and walks over, dragging its sword, before it fights.
 * spawn.fire: { x, z, radius } to walk round, if there is one.
 * Same body and gait as the player. crossbow: its model, see crossbow.js.
 */
export function createMob(spawn, bodies, model = null, crossbowModel = null, { seated = false } = {}) {
  const figure = model ? dress(createFigure(), model) : dressAsHuman(createFigure());
  figure.root.name = 'mob';
  const sword = model?.sword ? createModelSword(model) : createSword();
  figure.hold(sword, 'R');
  const crossbow = crossbowModel && strapCrossbow(figure, crossbowModel);
  // A longer blade is swung from further off, though not by all of it, so that it still bites.
  const blade = sword.userData.blade ?? BLADE;
  const further = (blade.start + blade.length - BLADE.start - BLADE.length) * SIZE * 0.6;

  const moveset = { moves: GREATSWORD_MOVES, special: [SHOT, VOLLEY, SIT, SIT_DOWN, RISE], carry: CARRY, guard: GREATSWORD_GUARD, grip: model?.sword ? 0.2 : 0.12 };

  // The AI plays through the same controls a person would, but for picking its attacks.
  let pace = 0;
  let thrust = () => {};
  let guarding = false;
  let charging = false;
  const input = {
    held: (action) => action === 'forward' || (action === 'guard' && guarding) || (action === 'attack' && charging),
    pace: () => pace,
    onPress: (action, listener) => { if (action === 'attack') thrust = () => listener(true); },
  };
  const body = createPlayer(figure, input, spawn, { attackSpeed: SWING_SPEED, agility: HEAVY, bodies, moveset });
  let phase = 'fighting'; // 'sitting' | 'rising' | 'stalking' | 'fighting'
  let stalked = 0; // seconds
  let alert = Infinity; // seconds since the target last swung
  let wait = 0.6;
  let left = 0; // attacks to come in this combo
  let asked = 0; // id of the attack that the next one was asked for in
  let shotWait = 2;
  let sinceSwing = Infinity;
  let heavy = false; // the next attack
  let engaged = false;
  let raging = false;
  let stuck = 0;
  let detour = 0; // seconds left of walking round something
  let side = 1;

  const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  const eye = new THREE.Vector3();
  const chest = new THREE.Vector3();
  function canSee(target) {
    eye.copy(body.position).y += 1.3;
    chest.copy(target.position).y += 1.1;
    return clearFraction(eye, chest, 0.05) === 1;
  }

  function setPhase(next) {
    phase = next;
    body.carry.way = { rising: 'drag', stalking: 'drag', fighting: 'side' }[phase] ?? null;
    body.carry.trailing = phase !== 'fighting';
  }
  setPhase(seated ? 'sitting' : 'fighting');
  if (seated) body.combat.interrupt(SIT);

  // Round the fire rather than through it.
  function goRound(heading, distance) {
    const { fire } = spawn;
    if (!fire) return heading;
    const dx = fire.x - body.position.x;
    const dz = fire.z - body.position.z;
    const away = Math.hypot(dx, dz);
    if (away > distance) return heading;
    const bearing = Math.atan2(dx, dz);
    const off = wrapAngle(heading - bearing);
    const clear = Math.asin(Math.min(fire.radius / away, 1));
    return Math.abs(off) < clear ? bearing + (off < 0 ? -clear : clear) : heading;
  }

  /** The way it comes to a fight: up from its seat, then over to them. True while that lasts. */
  function approach(dt, heading, distance) {
    const { action: sitting } = body.combat;
    if (phase === 'sitting' && engaged && (sitting?.attack !== SIT_DOWN || sitting.time > SIT_DOWN.keys.at(-1).at)) {
      setPhase('rising');
      body.combat.interrupt(RISE);
    }
    const { action } = body.combat;
    if (phase === 'rising' && !(action?.attack === RISE && action.committed)) setPhase('stalking');
    if (phase === 'stalking') {
      stalked += dt;
      if (stalked > STALK.time || distance < STALK.near || !engaged || action?.committed) {
        setPhase('fighting');
        shotWait = 3;
        wait = 0.3;
      }
    }
    if (phase === 'fighting') return false;
    pace = phase === 'stalking' ? STALK.pace : 0;
    guarding = false;
    crossbow?.update(dt);
    body.update(dt, goRound(heading, distance) - Math.PI);
    return true;
  }

  /** target: who to fight, or null to stand down. */
  function update(dt, target) {
    if (!target || target.dead || apart(target.position, spawn) > LEASH) engaged = false;
    else if (apart(target.position, body.position) < WAKE) engaged = true;
    const chasing = engaged;
    const goal = chasing ? target.position : spawn;
    const distance = apart(goal, body.position);
    const heading = Math.atan2(goal.x - body.position.x, goal.z - body.position.z);
    if (phase !== 'fighting' && approach(dt, heading, distance)) return;
    const { action } = body.combat;
    if (seated && !engaged && !action && distance < HOME && Math.abs(wrapAngle(spawn.yaw - body.motion.yaw)) < 0.1) {
      // Back at the log: shuffle onto the very spot, or he'd sit down beside it.
      const near = Math.min(1, (0.5 * dt) / (distance || 1));
      body.position.x += (spawn.x - body.position.x) * near;
      body.position.z += (spawn.z - body.position.z) * near;
      if (distance < 0.02) {
        setPhase('sitting');
        stalked = 0;
        body.combat.interrupt(SIT_DOWN);
        return;
      }
    }

    pace = 0;
    if (distance > (chasing ? (REACH + further) * 0.85 : HOME)) pace = distance > RUN_BEYOND ? RUN : WALK;
    let course = !chasing && !pace ? spawn.yaw : goRound(heading, distance);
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
      left = 0;
    }
    if (charging && (body.combat.charge >= HEAVY_POWER || action?.attack !== CHARGE)) charging = false; // let go
    // It carries the sword at its side, and only brings it up against a swing.
    const { action: threat } = target?.combat ?? {};
    alert = threat?.committed && (threat.attack.hit || threat.attack === CHARGE) ? 0 : alert + dt;
    guarding = chasing && distance < GUARD_RANGE && sinceSwing > GUARD_GAP && alert < ALERT;
    const facing = Math.abs(wrapAngle(heading - body.motion.yaw)) < 0.35;
    const level = chasing && Math.abs(target.position.y - body.position.y) < 1.5;
    if (chasing && level && facing && distance < (heavy ? HEAVY_REACH : REACH) + further && wait <= 0 && !action?.committed) {
      charging = heavy;
      left = 0;
      if (heavy) thrust();
      else {
        const { first, length } = COMBOS[Math.random() < (raging ? RAGE.long : LONG_COMBO) ? 'long' : 'short'];
        body.combat.press(false, GREATSWORD_MOVES[first]);
        left = length - 1;
      }
      wait = (REST[0] + Math.random() * REST[1]) * (raging ? RAGE.pause : 1);
      heavy = Math.random() < (raging ? RAGE.heavy : HEAVY_CHANCE);
    } else if (left && action?.index >= 0 && action.id !== asked && action.time > action.attack.hit.to) {
      asked = action.id;
      left--;
      if (chasing && distance < REACH + further + PURSUIT) body.combat.press();
      else left = 0;
    } else if (crossbow && level && facing && shotWait <= 0 && !action?.committed && body.mode === 'ground'
      && distance > SHOOT.near && distance < SHOOT.far && canSee(target)) {
      body.combat.press(false, raging ? VOLLEY : SHOT);
      shotWait = SHOOT.rest[0] + Math.random() * SHOOT.rest[1];
      wait = Math.max(wait, 0.3);
    }
    if (!action?.committed) shotWait -= dt;
    crossbow?.update(dt);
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
    figure, body, update, dispose, crossbow,
    /** Fighting someone, rather than at its post or on the way back there. */
    get engaged() { return engaged; },
    wake() { engaged = true; },
    get phase() { return phase; },
    /** Skip ahead to this many seconds into getting up. */
    hurry(time) {
      const { action } = body.combat;
      if (phase === 'rising' && action) action.time = Math.max(action.time, time);
    },
    set raging(value) { raging = value; },
  };
}
