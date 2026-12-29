import * as THREE from 'three';
import { SIZE } from './figure.js';
import { groundAt } from './world.js';

/**
 * A cape as three hanging chains, one for each strip of bones. Points are carried by their own
 * momentum, fall, are held at their distance from each other and kept outside the body; the bones
 * are then turned to run through them. All in world space, so it trails, swings and settles.
 *
 * The body stops it twice: the points can't get in front of the back, and whatever folds still dip
 * into the armour between them are pushed out vertex by vertex in the shader, see fold().
 */
const STEP = 1 / 90; // s; longer frames are cut up, so it behaves the same at any frame rate
const GRAVITY = 9.8;
const DRAG = 4; // per second; cloth is slowed by the air much more than a rope
const HOLD = 5; // per second, how strongly it goes back to how it hangs at rest
const SPREAD = 12; // the same sideways, or the strips bunch up into a rope
const ROUNDS = 4;
const TOP_SPEED = 9; // m/s
const JUMP = 1.5; // m in one frame: that was a teleport
const FOLDS = 0.045; // m; how far the folds reach in front of the points
// How far behind the body's axis each row of points has to stay, in metres; the first is fixed.
const BEHIND = [0, 0.185, 0.205, 0.13, 0.1];
// The armour as pills, in metres: [joint, [x, y, z] from it, joint, [x, y, z], radius]
const BODY = [
  ...[0.07, -0.07].flatMap((x) => [
    ['thorax', [x, 0.2, 0], 'thorax', [x, -0.06, 0], 0.155],
    ['pelvis', [x, 0.08, 0], 'pelvis', [x, -0.23, 0], 0.18],
  ]),
  ...['L', 'R'].flatMap((side) => [
    [`hip${side}`, [0, 0, 0], `hip${side}`, [0, -0.24, 0], 0.15], // with the mail skirt over it
    [`hip${side}`, [0, 0, 0], `knee${side}`, [0, 0, 0], 0.11],
    [`knee${side}`, [0, 0, 0], `ankle${side}`, [0, 0, 0], 0.095],
  ]),
];

export function createCape(figure, strips) {
  const { root, joints } = figure;
  const { thorax } = joints;
  const last = strips[0].length;

  // Each point where it rests, from the chest; the tip is one more link further on.
  const chains = strips.map((bones) => {
    const at = [];
    let sum = new THREE.Vector3();
    for (const bone of bones) at.push(sum = sum.clone().add(bone.position));
    at.push(sum.clone().add(bones[last - 1].position));
    return {
      bones,
      points: at.map((rest, i) => ({
        rest,
        now: new THREE.Vector3(),
        before: new THREE.Vector3(),
        length: i ? rest.distanceTo(at[i - 1]) * SIZE : 0,
      })),
      directions: bones.map((_, i) => at[i + 1].clone().sub(at[i]).normalize()),
    };
  });
  const gaps = chains.slice(1).map((chain, c) => chain.points.map((p, i) => p.rest.distanceTo(chains[c].points[i].rest) * SIZE));

  const pills = BODY.map(([from, a, to, b, radius]) => ({
    from: joints[from], a: new THREE.Vector3(...a).divideScalar(SIZE),
    to: joints[to], b: new THREE.Vector3(...b).divideScalar(SIZE),
    radius, line: new THREE.Line3(),
    back: new THREE.Vector3(), // which way is out: always behind, never through to the front
    upper: from === 'thorax',
  }));
  const uniforms = {
    pillFrom: { value: pills.map(() => new THREE.Vector4()) }, // w: radius
    pillTo: { value: pills.map(({ line }) => line.end) },
    pillBack: { value: pills.map(({ back }) => back) },
  };
  const chest = new THREE.Vector3();
  const lastChest = new THREE.Vector3(Infinity, 0, 0);
  const turn = new THREE.Quaternion();
  const swing = new THREE.Quaternion();
  const parent = new THREE.Quaternion();
  const mine = new THREE.Quaternion();
  const chestBack = new THREE.Vector3();
  const hipsBack = new THREE.Vector3();
  const legsBack = new THREE.Vector3(); // square to the legs, however far the hips lean
  const side = new THREE.Vector3();
  const hips = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let ground = 0;

  const restAt = (point, out) => thorax.localToWorld(out.copy(point.rest));

  function settle() {
    for (const { points } of chains) {
      for (const point of points) {
        restAt(point, point.now);
        point.before.copy(point.now);
      }
    }
  }

  // The push is taken out of the point's momentum as well, or the body would bat the cape away.
  const start = new THREE.Vector3();
  function keepOutside({ now: p, before }, row) {
    start.copy(p);
    // Behind the back first, so that it's never closer to the front of a pill.
    const [origin, back] = row === 1 ? [chest, chestBack] : [hips, row === 2 ? hipsBack : legsBack];
    const short = BEHIND[row] - a.subVectors(p, origin).dot(back);
    if (short > 0) p.addScaledVector(back, short);
    for (const { line, radius, back: out } of pills) {
      line.closestPointToPoint(p, true, a);
      b.subVectors(p, a);
      const reach = radius + FOLDS;
      const over = reach * reach - b.lengthSq();
      if (over <= 0) continue;
      const along = b.dot(out);
      p.addScaledVector(out, Math.sqrt(along * along + over) - along);
    }
    p.y = Math.max(p.y, ground + 0.02);
    before.add(start.subVectors(p, start));
  }

  function step(dt) {
    const keep = Math.exp(-DRAG * dt);
    const hold = 1 - Math.exp(-HOLD * dt);
    const spread = 1 - Math.exp(-SPREAD * dt);
    for (const { points } of chains) {
      for (let i = 1; i < points.length; i++) {
        const { now, before } = points[i];
        a.subVectors(now, before).multiplyScalar(keep).clampLength(0, TOP_SPEED * dt);
        before.copy(now);
        now.add(a);
        now.y -= GRAVITY * dt * dt;
        restAt(points[i], a);
        now.lerp(a, hold * 0.12 * (1 - i / (last + 2)));
        const aside = a.sub(now).dot(side) * spread;
        now.addScaledVector(side, aside);
        before.addScaledVector(side, aside); // no momentum from it, or a fast turn of the chest throws the cape
      }
    }
    for (let round = 0; round < ROUNDS; round++) {
      chains.forEach(({ points }, c) => {
        for (let i = 1; i < points.length; i++) {
          if (c) { // strips stay side by side
            const p = points[i].now;
            const q = chains[c - 1].points[i].now;
            a.subVectors(p, q);
            const off = (a.length() - gaps[c - 1][i]) * 0.35;
            a.normalize().multiplyScalar(off);
            p.sub(a);
            q.add(a);
          }
        }
      });
      for (const { points } of chains) {
        for (let i = 1; i < points.length; i++) {
          keepOutside(points[i], i);
          const { now, length } = points[i];
          a.subVectors(now, points[i - 1].now).setLength(length);
          now.copy(points[i - 1].now).add(a);
        }
      }
    }
  }

  /** Call once the body is posed. */
  function update(dt) {
    if (!root.visible) return;
    root.updateMatrixWorld(true);
    thorax.getWorldPosition(chest);
    thorax.getWorldQuaternion(turn);
    chestBack.set(0, 0, -1).applyQuaternion(turn);
    side.set(1, 0, 0).applyQuaternion(turn);
    joints.pelvis.getWorldPosition(hips);
    joints.pelvis.getWorldQuaternion(mine);
    hipsBack.set(0, 0, -1).applyQuaternion(mine);
    joints.ankleL.getWorldPosition(a).add(joints.ankleR.getWorldPosition(b)).multiplyScalar(0.5).sub(hips).normalize();
    legsBack.copy(hipsBack).addScaledVector(a, -hipsBack.dot(a)).normalize();
    if (chest.distanceTo(lastChest) > JUMP) settle();
    pills.forEach((pill, i) => {
      pill.from.localToWorld(pill.line.start.copy(pill.a));
      pill.to.localToWorld(pill.line.end.copy(pill.b));
      // Square to the pill: along it, a leg stretched out behind would shove the cape off its end.
      pill.line.delta(a).normalize();
      pill.back.copy(pill.upper ? chestBack : hipsBack);
      pill.back.addScaledVector(a, -pill.back.dot(a)).normalize();
      uniforms.pillFrom.value[i].set(...pill.line.start, pill.radius);
    });
    ground = groundAt(root.position.x, root.position.z, root.position.y + 0.1);
    const moved = lastChest.x === Infinity ? 0 : 1;
    const steps = Math.max(1, Math.ceil(dt / STEP));
    // The shoulders move there evenly over the steps rather than all at once.
    const starts = chains.map(({ points }) => points[0].now.clone());
    const ends = chains.map(({ points }) => restAt(points[0], new THREE.Vector3()));
    for (let s = 1; s <= steps; s++) {
      chains.forEach(({ points }, c) => points[0].now.lerpVectors(starts[c], ends[c], moved ? s / steps : 1));
      step(dt / steps);
    }
    lastChest.copy(chest);

    for (const { bones, points, directions } of chains) {
      parent.copy(turn);
      bones.forEach((bone, i) => {
        a.copy(directions[i]).applyQuaternion(turn);
        b.subVectors(points[i + 1].now, points[i].now).normalize();
        mine.copy(swing.setFromUnitVectors(a, b)).multiply(turn);
        bone.quaternion.copy(parent.invert()).multiply(mine);
        parent.copy(mine);
      });
    }
  }

  /**
   * Have a skin's shader push the cape out of the armour. Only what hangs from the cape's bones is
   * moved; the same mesh may hold other things.
   */
  function fold(mesh) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const loose = new Float32Array(skinIndex.count);
    let any = false;
    for (let v = 0; v < loose.length; v++) {
      for (let k = 0; k < 4; k++) {
        if (mesh.skeleton.bones[skinIndex.getComponent(v, k)].name.startsWith('cape')) loose[v] += skinWeight.getComponent(v, k);
      }
      any ||= loose[v] > 0;
    }
    if (!any) return;
    mesh.geometry.setAttribute('loose', new THREE.BufferAttribute(loose, 1));
    mesh.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float loose;
          uniform vec4 pillFrom[${pills.length}];
          uniform vec3 pillTo[${pills.length}];
          uniform vec3 pillBack[${pills.length}];`)
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          if (loose > 0.01) {
            vec3 at = (modelMatrix * vec4(transformed, 1.0)).xyz;
            for (int i = 0; i < ${pills.length}; i++) {
              vec3 axis = pillTo[i] - pillFrom[i].xyz;
              vec3 off = at - pillFrom[i].xyz;
              off -= axis * clamp(dot(off, axis) / dot(axis, axis), 0.0, 1.0);
              float over = pillFrom[i].w * pillFrom[i].w - dot(off, off);
              if (over <= 0.0) continue;
              float along = dot(off, pillBack[i]);
              at += pillBack[i] * (sqrt(along * along + over) - along) * loose;
            }
            transformed = (inverse(modelMatrix) * vec4(at, 1.0)).xyz;
          }`);
    };
  }

  return { update, fold };
}
