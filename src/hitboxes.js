import * as THREE from 'three';
import { BODY, SIZE } from './figure.js';
import { SHIELD_RADIUS } from './shield.js';
import { BLADE } from './sword.js';
import { between } from './trail.js';

/**
 * What a blade can hit. Every part is a pill: a line between two points on the skeleton, with a
 * radius (in the figure's own lengths, see SIZE). They follow the joints, so they fit whatever pose the body is in.
 */
const LIMBS = (side) => [
  { name: `upperArm${side}`, from: [`shoulder${side}`], to: [`elbow${side}`], radius: 0.085 },
  { name: `forearm${side}`, from: [`elbow${side}`], to: [`wrist${side}`, 0, -BODY.palm, 0], radius: 0.065 }, // to the knuckles
  { name: `thigh${side}`, from: [`hip${side}`], to: [`knee${side}`], radius: 0.11 },
  { name: `shin${side}`, from: [`knee${side}`], to: [`ankle${side}`], radius: 0.08 },
];
const PARTS = [
  { name: 'body', from: ['pelvis'], to: ['head', 0, 0.12, 0], radius: 0.24 },
  ...LIMBS('L'),
  ...LIMBS('R'),
];
const WEAPON_RADIUS = 0.035 * SIZE;
const SHIELD = { from: [0, 0.1, 0], to: [0, -0.1, 0], radius: 0.24 }; // in the shield's own space
const STEP = 0.06 * SIZE; // how finely a swing is swept, so it can't jump past a limb between frames

/** The pills of one figure: its parts, `weapon`, and `blocker`: what stops blades in a guard. Call update() after it's posed. */
export function createHitboxes(figure) {
  const pill = ({ name, from, to, radius }) => {
    const end = ([joint, x = 0, y = 0, z = 0]) => ({ joint: figure.joints[joint], offset: new THREE.Vector3(x, y, z) });
    return { name, radius: radius * SIZE, line: new THREE.Line3(), ends: [end(from), end(to)] };
  };
  const parts = PARTS.map(pill);
  const weapon = { name: 'weapon', radius: WEAPON_RADIUS, line: new THREE.Line3() };

  const shield = figure.shield && { name: 'shield', radius: SHIELD.radius * SIZE, line: new THREE.Line3() };

  function update() {
    figure.root.updateMatrixWorld(true);
    for (const { line, ends: [a, b] } of parts) {
      a.joint.localToWorld(line.start.copy(a.offset));
      b.joint.localToWorld(line.end.copy(b.offset));
    }
    const { object } = figure.weapon;
    const { start, length } = object.userData.blade ?? BLADE;
    object.localToWorld(weapon.line.start.set(0, 0, start));
    object.localToWorld(weapon.line.end.set(0, 0, start + length));
    if (shield) {
      figure.shield.object.localToWorld(shield.line.start.set(...SHIELD.from));
      figure.shield.object.localToWorld(shield.line.end.set(...SHIELD.to));
    }
  }

  /** The spot on the shield's rim nearest to `point`, in place. */
  function ontoRim(point) {
    const { object } = figure.shield;
    object.worldToLocal(point);
    const angle = Math.atan2(point.y, point.z);
    object.localToWorld(point.set(0.03, Math.sin(angle) * SHIELD_RADIUS, Math.cos(angle) * SHIELD_RADIUS));
  }

  return { parts, weapon, shield, blocker: shield ?? weapon, ontoRim, update };
}

/**
 * Sweep a blade from where it was (`before`, a Line3) to where it is now, and find the first pill
 * it meets; the deepest one if it meets several at once. Returns { part, point, along } or null;
 * along: how much of the way it had come, 0..1.
 */
const blade = new THREE.Line3();
const onBlade = new THREE.Vector3();
const onPill = new THREE.Vector3();
export function sweep(before, weapon, pills) {
  const now = weapon.line;
  const travelled = Math.max(before.start.distanceTo(now.start), before.end.distanceTo(now.end));
  const steps = Math.ceil(travelled / STEP) || 1;
  for (let i = 1; i <= steps; i++) {
    between(before, now, i / steps, blade);
    let hit = null;
    let deepest = 0;
    for (const { name, line, radius } of pills) {
      const depth = radius + weapon.radius - Math.sqrt(blade.distanceSqToLine3(line, onBlade, onPill));
      if (depth <= deepest) continue;
      deepest = depth;
      hit = { part: name, point: onBlade.clone(), along: i / steps };
    }
    if (hit) return hit;
  }
  return null;
}

/**
 * Where an attacker's blade meets what the target guards with: on the guarding sword, or on the
 * shield's rim, since its face is hidden from whoever holds it. A guard also covers the body behind
 * it, so the two needn't quite touch.
 */
export function meetingPoint(attacker, target) {
  attacker.weapon.line.distanceSqToLine3(target.blocker.line, onBlade, onPill);
  if (!target.shield) return onPill.clone();
  const point = onBlade.clone();
  target.ontoRim(point);
  return point;
}

/** Draws everyone's pills over the scene, to see what can be hit. */
export function createHitboxView(scene) {
  const group = new THREE.Group();
  group.name = 'hitboxes';
  group.visible = false;
  scene.add(group);
  const material = (color) => new THREE.MeshBasicMaterial({
    color, wireframe: true, transparent: true, opacity: 0.55, depthTest: false, fog: false,
  });
  const colors = {
    body: material(0x5ad1ff), // can be hit
    safe: material(0x7dff8a), // can't be hit right now
    weapon: material(0x8a93a0),
    live: material(0xff4a3a), // a weapon that hurts
    guard: material(0xffc940), // a weapon or shield that blocks
  };
  const drawn = new Map(); // fighter -> meshes
  const UP = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();

  function draw(mesh, { line }) {
    line.getCenter(mesh.position);
    mesh.quaternion.setFromUnitVectors(UP, line.delta(direction).normalize());
  }

  /** fighters: see fight.js */
  function update(fighters) {
    if (!group.visible) return;
    for (const [fighter, meshes] of drawn) {
      if (fighters.includes(fighter)) continue;
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      drawn.delete(fighter);
    }
    for (const fighter of fighters) {
      const { hitboxes, body, live } = fighter;
      hitboxes.update();
      const pills = [...hitboxes.parts, hitboxes.weapon, hitboxes.shield].filter(Boolean);
      if (!drawn.has(fighter)) {
        drawn.set(fighter, pills.map(({ line, radius }) => {
          const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, line.distance(), 4, 10), colors.body);
          mesh.renderOrder = 20;
          group.add(mesh);
          return mesh;
        }));
      }
      drawn.get(fighter).forEach((mesh, i) => {
        draw(mesh, pills[i]);
        if (pills[i] === hitboxes.blocker && body.guarding) mesh.material = colors.guard;
        else if (pills[i] === hitboxes.weapon) mesh.material = live ? colors.live : colors.weapon;
        else if (pills[i] === hitboxes.shield) mesh.material = colors.weapon;
        else mesh.material = body.invulnerable || body.dead ? colors.safe : colors.body;
      });
    }
  }

  return {
    update,
    toggle() { group.visible = !group.visible; },
    get visible() { return group.visible; },
  };
}
