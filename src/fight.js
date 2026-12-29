import * as THREE from 'three';
import { SIZE } from './figure.js';
import { createHitboxes, meetingPoint, sweep } from './hitboxes.js';
import { MOB, createMob } from './mob.js';
import { TIMES } from './riposte.js';
import { wrapAngle } from './gait.js';
import { createSparks } from './sparks.js';
import { clearFraction, collide, groundAt } from './world.js';

// Poise: `armor` has it soak up every hit, so nothing staggers until it's gone. Without, only what's
// blocked wears it down. An attack that takes the last of it breaks the guard. leak: share of the
// damage that gets through a block. delay: seconds without being hit before poise comes back.
const HERO = { health: 100, poise: 50, armor: false, leak: 0, delay: 2.5, regen: 20 };
const LIMB_DAMAGE = 0.7; // share of the damage when only an arm or leg is hit
const GUARD_ARC = 1.2; // rad either side of straight ahead that a guard covers
const BROKEN_BONUS = 1.3; // damage while reeling from a broken guard
const CRITICAL = 90; // damage of a riposte
const RIPOSTE_REACH = 3.2 * SIZE;
const RIPOSTE_ARC = 1.2; // rad either side of straight ahead
const HEAVY = 30; // this much damage knocks further back
const RESPAWN_DELAY = 2.6;
const RETURNS = 14; // seconds after its body has gone before the enemy is back at its post
const ELBOW_ROOM = 7; // m the hero must be from there
const RAGE_BELOW = 0.4; // share of its health
const RECOVERY = 80; // health/s once it has given up the chase
const REMAINS = 3; // seconds a body lies there
const FLASH = 0.22;
const GLOW = 0.9; // after healing
const { clamp, lerp } = THREE.MathUtils;

/**
 * Health, sword hits and the enemy: everything between the hero and whoever they're fighting.
 * lair: { x, z, yaw }, where the enemy waits and comes back to.
 */
export function createFight({ scene, player, figure, bodies, spawn, inventory, lair, enemyModel = null }) {
  const fighter = (body, fig, stats) => ({
    body, figure: fig, stats, maxHealth: stats.health, health: stats.health, deadFor: 0, flash: 0, glow: 0,
    hitboxes: createHitboxes(fig), blade: null, swing: 0, landed: true, live: false, owed: null,
    maxPoise: stats.poise, poise: stats.poise, sinceHit: Infinity, parried: false, lastHit: null, // lastHit: name of the pill
  });
  const hero = fighter(player, figure, HERO);
  let enemy = null; // { ...fighter, mob, called }; called: brought in by spawnEnemy()
  let gone = 0; // seconds without one
  const sparks = createSparks(scene);
  const listeners = [];
  // For the numbers and callouts on screen; only what happens to the enemy is reported.
  let onHit = () => {};
  let onCallout = () => {};
  const changed = () => listeners.forEach((listener) => listener());

  function inFront(attacker, target) {
    const a = attacker.body.position;
    const { position: b, motion } = target.body;
    return Math.abs(wrapAngle(Math.atan2(a.x - b.x, a.z - b.z) - motion.yaw)) < GUARD_ARC;
  }

  // --- Hits: see hitboxes.js ---
  function swing(attacker, target) {
    const { action } = attacker.body.combat;
    attacker.live = false;
    if (!action?.committed || !action.attack.hit) {
      attacker.blade = null;
      return;
    }
    const { weapon } = attacker.hitboxes;
    attacker.hitboxes.update();
    const before = attacker.blade;
    attacker.blade = weapon.line.clone();
    if (attacker.swing !== action.id) {
      attacker.swing = action.id;
      attacker.landed = false;
      attacker.owed = null;
    }
    const { hit } = action.attack;
    if (action.time < hit.from || action.time - action.dt > hit.to) return;
    attacker.live = !attacker.landed;
    if (!before || (attacker.landed && !attacker.owed) || !target || target.body.dead || target.body.invulnerable) return;
    target.hitboxes.update();
    const { parts, blocker } = target.hitboxes;
    const reachesBody = () => sweep(before, weapon, parts.filter(({ name }) => name === 'body')) !== null;
    if (attacker.landed) {
      // Went through a limb earlier in this swing. If it gets to the body as well, that's the rest.
      if (reachesBody()) payOwed(attacker, target);
      return;
    }
    // A shield only stops what comes from the front, or swings from behind would reach it through the body.
    const blocks = (target.body.guarding || target.body.parrying) && (blocker.name !== 'shield' || inFront(attacker, target));
    const contact = sweep(before, weapon, blocks ? [...parts, blocker] : parts);
    if (!contact) return;
    if (contact.part !== blocker.name && reachesBody()) contact.part = 'body';
    contact.travel = weapon.line.end.clone().sub(before.end);
    attacker.landed = true; // one hit per swing
    const charged = (value) => (Array.isArray(value) ? lerp(...value, action.power) : value);
    const damage = charged(hit.damage);
    hurt(target, damage, charged(hit.poise) ?? damage, attacker, hit.twist, contact);
  }

  function payOwed(attacker, target) {
    const { damage, blow } = attacker.owed;
    attacker.owed = null;
    target.health = Math.max(target.health - damage, 0);
    target.lastHit = 'body';
    if (target === enemy) onHit({ amount: damage, rest: true, kind: 'hit', point: target.figure.joints.thorax.getWorldPosition(new THREE.Vector3()) });
    if (target.health <= 0) target.body.die(blow);
    changed();
  }

  // Sparks fly back at the attacker, dragged along by the blade; off a shield, also out past its rim.
  const direction = new THREE.Vector3();
  const outward = new THREE.Vector3();
  function strikeSpark(kind, attacker, target, { point, travel }) {
    direction.subVectors(attacker.body.position, target.body.position).setY(0).normalize();
    direction.addScaledVector(travel.normalize(), 0.7);
    direction.y += 0.5;
    const { shield } = target.hitboxes;
    if (shield) direction.add(shield.line.getCenter(outward).sub(point).normalize().multiplyScalar(-1.6));
    sparks.burst(kind, point, direction.normalize());
  }

  /**
   * A guard stops blows from the front, at the cost of poise; when that's gone, the guard breaks.
   * A shield raised just before the blow lands parries it instead.
   * See HERO for how poise differs between fighters.
   */
  function hurt(target, amount, poiseDamage, attacker, twist, contact) {
    const { part } = contact;
    const a = attacker.body.position;
    const b = target.body.position;
    const { broken, guarding, parrying } = target.body;
    const covered = part === target.hitboxes.blocker.name || inFront(attacker, target);
    if (parrying && covered) {
      // Costs nothing, and leaves the attacker as open as a broken guard would.
      target.lastHit = part;
      target.body.parry();
      attacker.poise = 0;
      attacker.parried = true;
      attacker.body.stagger({ yaw: Math.atan2(a.x - b.x, a.z - b.z), twist: -twist, heavy: true, breaks: true });
      contact.point = meetingPoint(attacker.hitboxes, target.hitboxes);
      strikeSpark('parry', attacker, target, contact);
      if (attacker === enemy) onCallout('stagger');
      changed();
      return;
    }
    const guarded = guarding && covered;
    if (guarded) contact.point = meetingPoint(attacker.hitboxes, target.hitboxes);
    const full = amount * (broken ? BROKEN_BONUS : guarded ? target.stats.leak : 1);
    const damage = guarded || part === 'body' ? full : full * LIMB_DAMAGE; // a blocked hit is small enough already
    target.health = Math.max(target.health - damage, 0);
    if (!guarded) target.flash = FLASH;
    if (target === enemy) onHit({ amount: damage, kind: guarded ? 'blocked' : 'hit', point: contact.point });
    target.sinceHit = 0;
    target.lastHit = part;
    if (target === enemy) enemy.mob.wake();
    const blow = { yaw: Math.atan2(b.x - a.x, b.z - a.z), twist, heavy: amount >= HEAVY };
    attacker.owed = damage < full ? { damage: full - damage, blow } : null;
    if (target.health <= 0) target.body.die(blow);
    else if (!guarded && !target.stats.armor) target.body.stagger(blow);
    else if (!broken) {
      target.poise = Math.max(target.poise - poiseDamage, 0);
      if (target.poise === 0) {
        target.body.stagger({ ...blow, breaks: true });
        strikeSpark('break', attacker, target, contact);
        if (target === enemy) onCallout('stagger');
      } else if (guarded) {
        target.body.block();
        strikeSpark('block', attacker, target, contact);
      }
    }
    changed();
  }

  // --- Riposte: attacking an enemy that's still reeling from a parry. See riposte.js ---
  let run = null; // the action in progress, once the blade has gone in
  player.opening = () => {
    if (!enemy?.parried || !enemy.body.broken || enemy.body.dead) return null;
    const { action } = enemy.body.combat;
    // It has to go on reeling until the point arrives.
    if (action.time + TIMES.in > action.attack.end) return null;
    const a = player.position;
    const b = enemy.body.position;
    if (a.distanceTo(b) > RIPOSTE_REACH || Math.abs(a.y - b.y) > 0.6) return null;
    if (Math.abs(wrapAngle(Math.atan2(b.x - a.x, b.z - a.z) - player.motion.yaw)) > RIPOSTE_ARC) return null;
    return enemy;
  };

  function runThrough() {
    const { action } = player.combat;
    if (!player.riposting || action.time < TIMES.in || action === run || !enemy || enemy.body.dead) return;
    run = action;
    enemy.parried = false;
    enemy.body.fell(hero);
    enemy.health = Math.max(enemy.health - CRITICAL, 0);
    enemy.sinceHit = 0;
    enemy.flash = FLASH;
    enemy.lastHit = 'body';
    const { yaw } = player.motion;
    if (enemy.health <= 0) enemy.body.die({ yaw, twist: 1, heavy: true });
    const point = enemy.figure.joints.thorax.getWorldPosition(new THREE.Vector3());
    onHit({ amount: CRITICAL, kind: 'critical', point });
    onCallout('riposte');
    sparks.burst('critical', point, new THREE.Vector3(-Math.sin(yaw), 0.5, -Math.cos(yaw)).normalize());
    changed();
  }

  inventory.onUse(({ heal }) => {
    if (!heal || hero.body.dead) return;
    hero.health = Math.min(hero.health + heal, hero.maxHealth);
    hero.glow = GLOW;
    changed();
  });

  function recoverPoise(target, dt) {
    target.sinceHit += dt;
    if (target.body.broken || target.body.felled) return;
    target.parried = false;
    if (target.poise === 0) target.poise = target.maxPoise; // back on its feet
    else if (target.sinceHit > target.stats.delay) target.poise = Math.min(target.poise + target.stats.regen * dt, target.maxPoise);
  }

  // --- The enemy ---
  function removeEnemy() {
    if (!enemy) return;
    bodies.splice(bodies.indexOf(enemy.body), 1);
    enemy.mob.dispose();
    enemy = null;
  }

  // Open ground a few metres off, ahead but to one side so the hero doesn't hide it.
  function findSpot() {
    const { position, motion } = player;
    const eye = new THREE.Vector3(position.x, position.y + 1.2, position.z);
    for (const distance of [6, 4, 2.5]) {
      for (const turn of [0.45, -0.45, 0, 1, -1, 1.7, -1.7, 2.4, -2.4, Math.PI]) {
        const yaw = motion.yaw + turn;
        const x = position.x + Math.sin(yaw) * distance;
        const z = position.z + Math.cos(yaw) * distance;
        const p = new THREE.Vector3(x, groundAt(x, z, position.y), z);
        if (Math.abs(p.y - position.y) > 1.2 || p.y < -0.6) continue;
        if (collide(p, position, 0.5)) continue;
        if (clearFraction(eye, new THREE.Vector3(x, p.y + 1.2, z), 0.2) < 1) continue;
        return { x, z, yaw: yaw + Math.PI };
      }
    }
    return null;
  }

  function placeEnemy(spot, called = false) {
    removeEnemy();
    gone = 0;
    const mob = createMob(spot, bodies, enemyModel);
    enemy = Object.assign(fighter(mob.body, mob.figure, MOB), { mob, called });
    bodies.push(mob.body);
    scene.add(mob.figure.root);
    mob.update(1 / 60, null); // into its stance
  }
  placeEnemy(lair);

  /** Call the enemy here and start the fight on full health. False if there's no room, or it's fighting already. */
  function spawnEnemy() {
    if (hero.body.dead || (enemy && !enemy.body.dead && enemy.mob.engaged)) return false;
    const spot = findSpot();
    if (!spot) return false;
    placeEnemy(spot, true);
    enemy.mob.wake();
    hero.health = hero.maxHealth;
    hero.poise = hero.maxPoise;
    player.stamina.refill();
    changed();
    return true;
  }

  function fade(f, dt) {
    f.flash = Math.max(f.flash - dt, 0);
    f.glow = Math.max(f.glow - dt, 0);
    const hurting = 0.75 * (f.flash / FLASH) ** 2;
    const healing = Math.sin(Math.PI * (f.glow / GLOW)) ** 2;
    for (const material of f.figure.skin) material.emissive.setRGB(hurting, 0.07 * healing, 0.1 * healing);
  }

  /** Call after the hero has moved. fighting: false freezes the enemy, e.g. in the map view. */
  function update(dt, fighting) {
    fade(hero, dt);
    sparks.update(dt);
    if (enemy) fade(enemy, dt);

    if (hero.body.dead) {
      hero.deadFor += dt;
      if (hero.deadFor > RESPAWN_DELAY) {
        hero.deadFor = 0;
        hero.health = hero.maxHealth;
        hero.poise = hero.maxPoise;
        player.stamina.refill();
        inventory.refill();
        player.teleport(spawn.x, spawn.z, spawn.yaw);
        placeEnemy(lair);
        changed();
      }
    }
    recoverPoise(hero, dt);
    if (!fighting) {
      if (enemy && !enemy.body.dead && !enemy.mob.engaged) enemy.mob.update(dt, null);
      return;
    }
    if (!enemy) {
      gone += dt;
      if (gone < RETURNS || Math.hypot(player.position.x - lair.x, player.position.z - lair.z) < ELBOW_ROOM) return;
      placeEnemy(lair);
      changed();
    }

    runThrough();
    const wasEngaged = enemy.mob.engaged;
    enemy.mob.raging = enemy.health < enemy.maxHealth * RAGE_BELOW;
    enemy.mob.update(dt, player);
    if (!enemy.mob.engaged && !enemy.body.dead) {
      enemy.health = Math.min(enemy.health + RECOVERY * dt, enemy.maxHealth);
      if (enemy.called && !hero.body.dead) placeEnemy(lair); // left behind: back to its post
    }
    if (enemy.mob.engaged !== wasEngaged) changed();
    recoverPoise(enemy, dt);
    swing(hero, enemy);
    swing(enemy, hero);
    if (enemy.body.dead) {
      enemy.deadFor += dt;
      enemy.figure.root.position.y -= clamp(enemy.deadFor - REMAINS, 0, 1) * dt * 0.9;
      if (enemy.deadFor > REMAINS + 1.2) {
        removeEnemy();
        changed();
      }
    }
  }

  return {
    hero, spawnEnemy, update,
    onChange: (listener) => { listeners.push(listener); },
    /** Damage to the enemy: { amount, kind, point }, and rest: it's the second part of the last hit. */
    onHit: (listener) => { onHit = listener; },
    /** 'stagger' when the enemy's guard breaks or it's parried, 'riposte' when it's run through. */
    onCallout: (listener) => { onCallout = listener; },
    get enemy() { return enemy; },
    get fighters() { return enemy ? [hero, enemy] : [hero]; },
  };
}
