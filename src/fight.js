import * as THREE from 'three';
import { BLADE } from './sword.js';
import { createMob } from './mob.js';
import { clearFraction, collide, groundAt } from './world.js';

const BODY_RADIUS = 0.27; // how close the blade must pass to the middle of the body
const HERO_HEALTH = 100;
const MOB_HEALTH = 90;
const HEAVY = 30; // this much damage knocks further back
const RESPAWN_DELAY = 2.6;
const REMAINS = 3; // seconds a body lies there
const FLASH = 0.22;
const { clamp, lerp } = THREE.MathUtils;

/** Health, sword hits and the enemy: everything between the hero and whoever they're fighting. */
export function createFight({ scene, player, figure, bodies, spawn }) {
  const fighter = (body, fig, maxHealth) => ({
    body, figure: fig, maxHealth, health: maxHealth, deadFor: 0, flash: 0, blade: null, swing: 0, landed: true,
  });
  const hero = fighter(player, figure, HERO_HEALTH);
  let enemy = null; // { ...fighter, mob }
  const listeners = [];
  const changed = () => listeners.forEach((listener) => listener());

  // --- Hits: sweep the blade from where it was last frame past the other's hips-to-head line ---
  const line = new THREE.Line3();
  const from = new THREE.Vector3();
  const point = new THREE.Vector3();
  const nearest = new THREE.Vector3();
  function bladeTouches(before, now, target) {
    const { pelvis, head } = target.figure.joints;
    target.figure.root.updateMatrixWorld(true);
    pelvis.getWorldPosition(line.start);
    head.localToWorld(line.end.set(0, 0.12, 0));
    const travelled = Math.max(before[0].distanceTo(now[0]), before[1].distanceTo(now[1]));
    const steps = Math.ceil(travelled / 0.12) || 1;
    for (let i = 1; i <= steps; i++) {
      for (let j = 0; j <= 6; j++) {
        from.lerpVectors(before[0], before[1], j / 6);
        point.lerpVectors(now[0], now[1], j / 6);
        point.lerpVectors(from, point, i / steps);
        line.closestPointToPoint(point, true, nearest);
        if (nearest.distanceTo(point) < BODY_RADIUS) return true;
      }
    }
    return false;
  }

  function swing(attacker, target) {
    const { action } = attacker.body.combat;
    if (!action?.committed || !action.attack.hit) {
      attacker.blade = null;
      return;
    }
    attacker.figure.root.updateMatrixWorld(true);
    const { object } = attacker.figure.weapon;
    const now = [BLADE.start, BLADE.start + BLADE.length].map((z) => object.localToWorld(new THREE.Vector3(0, 0, z)));
    const before = attacker.blade;
    attacker.blade = now;
    if (attacker.swing !== action.id) {
      attacker.swing = action.id;
      attacker.landed = false;
    }
    const { hit } = action.attack;
    if (!before || attacker.landed || !target || target.body.dead) return;
    if (action.time < hit.from || action.time - action.dt > hit.to) return;
    if (!bladeTouches(before, now, target)) return;
    attacker.landed = true; // one hit per swing
    const damage = Array.isArray(hit.damage) ? lerp(...hit.damage, action.power) : hit.damage;
    hurt(target, damage, attacker, hit.twist);
  }

  function hurt(target, damage, attacker, twist) {
    target.health = Math.max(target.health - damage, 0);
    target.flash = FLASH;
    const a = attacker.body.position;
    const b = target.body.position;
    const blow = { yaw: Math.atan2(b.x - a.x, b.z - a.z), twist, heavy: damage >= HEAVY };
    if (target.health > 0) target.body.stagger(blow);
    else target.body.die(blow);
    changed();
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

  /** Bring in an enemy and start the fight on full health. False if there's no room here. */
  function spawnEnemy() {
    if (hero.body.dead || (enemy && !enemy.body.dead)) return false;
    const spot = findSpot();
    if (!spot) return false;
    removeEnemy();
    const mob = createMob(spot, bodies);
    enemy = Object.assign(fighter(mob.body, mob.figure, MOB_HEALTH), { mob });
    bodies.push(mob.body);
    scene.add(mob.figure.root);
    hero.health = hero.maxHealth;
    changed();
    return true;
  }

  function fade(f, dt) {
    f.flash = Math.max(f.flash - dt, 0);
    for (const material of f.figure.skin) material.emissive.setRGB(0.75 * (f.flash / FLASH) ** 2, 0, 0);
  }

  /** Call after the hero has moved. fighting: false freezes the enemy, e.g. in the map view. */
  function update(dt, fighting) {
    fade(hero, dt);
    if (enemy) fade(enemy, dt);

    if (hero.body.dead) {
      hero.deadFor += dt;
      if (hero.deadFor > RESPAWN_DELAY) {
        hero.deadFor = 0;
        hero.health = hero.maxHealth;
        player.teleport(spawn.x, spawn.z, spawn.yaw);
        removeEnemy();
        changed();
      }
    }
    if (!enemy || !fighting) return;

    enemy.mob.update(dt, player);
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
    get enemy() { return enemy; },
  };
}
