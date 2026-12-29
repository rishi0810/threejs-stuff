import * as THREE from 'three';

const DEG = Math.PI / 180;
const H = 2.6; // stature as modelled; every segment is an anthropometric fraction of this

/**
 * Bodies, weapons and poses are laid out for a 2.6 m figure, and the whole of it is scaled down to
 * STATURE. So anything inside the figure (joint positions, key poses) is in modelled lengths, and
 * anything out in the world is that times SIZE.
 */
export const STATURE = 1.8; // m
export const SIZE = STATURE / H;
export const PACE = Math.sqrt(SIZE); // speeds go with the square root, so that strides keep their shape

export const BODY = {
  height: H,
  thigh: 0.245 * H,
  shank: 0.246 * H,
  hipHalfWidth: 0.05 * H,
  ankleHeight: 0.039 * H,
  heelZ: 0.04 * H, // behind the ankle
  ballZ: 0.075 * H, // ahead of the ankle
  toeLength: 0.037 * H,
  shoulderHalfWidth: 0.115 * H,
  upperArm: 0.186 * H,
  forearm: 0.146 * H,
  palm: 0.05 * H,
  finger: 0.026 * H,
};

/**
 * Human range of motion in degrees, as [min, max].
 *   flex:   + = flexion (ankle: dorsiflexion, toes: extension/bending up)
 *   abduct: + = away from the midline (spine/neck: lean to the figure's left)
 *   twist:  + = outward rotation (spine/neck: turn to the figure's left)
 * An axis that isn't listed is locked, so elbows, knees and fingers are pure hinges.
 */
export const LIMITS = {
  lumbar: { flex: [-25, 50], abduct: [-20, 20], twist: [-10, 10] },
  thorax: { flex: [-20, 30], abduct: [-20, 20], twist: [-35, 35] },
  neck: { flex: [-40, 40], abduct: [-30, 30], twist: [-45, 45] },
  head: { flex: [-25, 20], abduct: [-10, 10], twist: [-40, 40] },
  clavicle: { flex: [-15, 15], abduct: [-5, 30] },
  shoulder: { flex: [-55, 175], abduct: [-45, 175], twist: [-90, 90] }, // -45: reaching across the chest
  elbow: { flex: [0, 145] },
  wrist: { flex: [-80, 75], abduct: [-35, 20], twist: [-90, 90] }, // twist: forearm supination (+)
  fingers: { flex: [0, 90] },
  fingertips: { flex: [0, 100] },
  hip: { flex: [-25, 120], abduct: [-25, 45], twist: [-40, 45] },
  knee: { flex: [0, 140] },
  ankle: { flex: [-50, 28], abduct: [-25, 25], twist: [-20, 20] },
  toes: { flex: [-30, 70] },
};

// Limbs hang along -Y, so flexing forward is -X there; the spine points up and the knee folds back.
const FLEX_SIGN = { lumbar: 1, thorax: 1, neck: 1, head: 1, knee: 1 };

const boneMaterial = new THREE.MeshStandardMaterial({ color: 0xe6e1d3, roughness: 0.6 });
const jointMaterial = new THREE.MeshStandardMaterial({ color: 0xd9774a, roughness: 0.5 });
const UP = new THREE.Vector3(0, 1, 0);

function mesh(geometry, material, parent) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/**
 * Tall human skeleton. Origin is on the ground between the feet; it faces +Z, so its left is +X.
 * `joints` holds the pivots (`kneeL`, `thorax`, ...). Use `pose()` to set them in anatomical
 * degrees; it clamps to LIMITS so a joint can't bend in a way a human's couldn't.
 */
export function createFigure() {
  const root = new THREE.Group();
  root.scale.setScalar(SIZE);
  const joints = {};

  function joint(name, parent, x, y, z, radius) {
    const j = new THREE.Group();
    j.name = name;
    j.position.set(x, y, z);
    if (radius) mesh(new THREE.SphereGeometry(radius, 16, 12), jointMaterial, j);
    parent.add(j);
    joints[name] = j;
    return j;
  }

  // Shaft that is thinner in the middle and flares at the ends, like a long bone.
  function bone(parent, from, to, radius) {
    const a = new THREE.Vector3(...from);
    const dir = new THREE.Vector3(...to).sub(a);
    const length = dir.length();
    const profile = [[0, 0], [1, 0], [1.05, 0.06], [0.68, 0.22], [0.6, 0.5], [0.66, 0.78], [0.95, 0.94], [0.9, 1], [0, 1]]
      .map(([r, t]) => new THREE.Vector2(r * radius, t * length));
    const b = mesh(new THREE.LatheGeometry(profile, 12), boneMaterial, parent);
    b.position.copy(a);
    b.quaternion.setFromUnitVectors(UP, dir.divideScalar(length));
  }

  // --- Trunk ---
  const pelvis = joint('pelvis', root, 0, BODY.ankleHeight + BODY.thigh + BODY.shank, 0);
  const lumbar = joint('lumbar', pelvis, 0, 0.05 * H, -0.02, 0.045);
  const thorax = joint('thorax', lumbar, 0, 0.09 * H, 0, 0.042);
  const neck = joint('neck', thorax, 0, 0.17 * H, 0, 0.036);
  const head = joint('head', neck, 0, 0.055 * H, 0.015, 0.03);

  bone(pelvis, [0, 0, -0.03], [0, 0.05 * H, -0.02], 0.05);
  bone(lumbar, [0, 0, 0], [0, 0.09 * H, 0], 0.044);
  bone(thorax, [0, 0, 0], [0, 0.17 * H, 0], 0.04);
  bone(neck, [0, 0, 0], [0, 0.055 * H, 0.015], 0.032);

  for (const s of [1, -1]) {
    // Iliac wing
    const wing = mesh(new THREE.SphereGeometry(0.1, 18, 12), boneMaterial, pelvis);
    wing.scale.set(0.95, 0.85, 0.42);
    wing.position.set(s * 0.085, 0.07, -0.015);
    wing.rotation.set(0.15, s * 0.35, s * -0.35);
  }

  // Ribcage: hoops from spine to sternum.
  const ribs = [[0.03, 0.125], [0.1, 0.15], [0.17, 0.162], [0.24, 0.16], [0.31, 0.142], [0.375, 0.11]];
  for (const [y, r] of ribs) {
    const rib = mesh(new THREE.TorusGeometry(r, 0.011, 8, 32), boneMaterial, thorax);
    rib.rotation.x = Math.PI / 2 + 0.16;
    rib.scale.y = 0.68;
    rib.position.set(0, y, r * 0.6);
  }
  bone(thorax, [0, 0.12, 0.19], [0, 0.37, 0.135], 0.022);

  const skull = mesh(new THREE.SphereGeometry(0.125, 24, 18), boneMaterial, head);
  skull.scale.set(0.8, 0.95, 1);
  skull.position.set(0, 0.145, 0);
  const jaw = mesh(new THREE.SphereGeometry(0.07, 18, 12), boneMaterial, head);
  jaw.scale.set(0.85, 0.85, 1);
  jaw.position.set(0, 0.04, 0.055);
  for (const x of [-0.042, 0.042]) {
    const eye = mesh(new THREE.SphereGeometry(0.02, 12, 8), jointMaterial, head);
    eye.position.set(x, 0.14, 0.108);
  }

  // --- Limbs ---
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const clavicle = joint(`clavicle${side}`, thorax, s * 0.03, 0.155 * H, 0.06);
    const reach = [s * (BODY.shoulderHalfWidth - 0.03), 0, -0.06];
    bone(clavicle, [0, 0, 0], reach, 0.022);
    const shoulder = joint(`shoulder${side}`, clavicle, ...reach, 0.046);
    bone(shoulder, [0, 0, 0], [0, -BODY.upperArm, 0], 0.036);
    const elbow = joint(`elbow${side}`, shoulder, 0, -BODY.upperArm, 0, 0.037);
    // Radius and ulna
    bone(elbow, [0.014, 0, 0], [0.016, -BODY.forearm, 0], 0.019);
    bone(elbow, [-0.014, 0, 0], [-0.016, -BODY.forearm, 0], 0.019);
    const wrist = joint(`wrist${side}`, elbow, 0, -BODY.forearm, 0, 0.026);
    const fingers = joint(`fingers${side}`, wrist, 0, -BODY.palm, 0);
    const fingertips = joint(`fingertips${side}`, fingers, 0, -BODY.finger, 0);
    // Palm faces the thigh, so the knuckles run front to back and fingers curl inwards.
    for (let i = 0; i < 4; i++) {
      const z = 0.036 - i * 0.024;
      bone(wrist, [0, 0, z * 0.4], [0, -BODY.palm, z], 0.012);
      bone(fingers, [0, 0, z], [0, -BODY.finger, z], 0.011);
      bone(fingertips, [0, 0, z], [0, -BODY.finger * 0.9, z * 0.95], 0.009);
    }
    bone(wrist, [0, -0.02, 0.02], [s * -0.03, -0.115, 0.065], 0.012);

    const hip = joint(`hip${side}`, pelvis, s * BODY.hipHalfWidth, 0, 0, 0.052);
    bone(hip, [0, 0, 0], [0, -BODY.thigh, 0], 0.05);
    const knee = joint(`knee${side}`, hip, 0, -BODY.thigh, 0, 0.05);
    const patella = mesh(new THREE.SphereGeometry(0.026, 12, 10), boneMaterial, knee);
    patella.position.set(0, 0.005, 0.05);
    // Tibia and fibula
    bone(knee, [0, 0, 0], [0, -BODY.shank, 0], 0.04);
    bone(knee, [s * 0.034, -0.04, -0.015], [s * 0.028, -BODY.shank + 0.01, -0.008], 0.017);
    const ankle = joint(`ankle${side}`, knee, 0, -BODY.shank, 0, 0.036);
    const sole = -BODY.ankleHeight + 0.022;
    bone(ankle, [0, 0, 0], [0, sole + 0.008, -BODY.heelZ + 0.03], 0.034);
    const toes = joint(`toes${side}`, ankle, 0, sole, BODY.ballZ);
    for (let i = 0; i < 5; i++) {
      const x = s * (i - 1.7) * 0.021; // big toe on the inside
      const r = i === 0 ? 0.018 : 0.013;
      const z = -i * 0.008;
      bone(ankle, [x * 0.5, -0.03, 0.03], [x, sole, BODY.ballZ + z], r);
      bone(toes, [x, 0, z], [x, -0.004, BODY.toeLength + z * 2], r);
    }
  }

  const limit = (range, value) => (range ? THREE.MathUtils.clamp(value, range[0], range[1]) * DEG : 0);

  function pose(name, flex = 0, abduct = 0, twist = 0) {
    const side = name.endsWith('L') ? 1 : name.endsWith('R') ? -1 : 0;
    const kind = side ? name.slice(0, -1) : name;
    const limits = LIMITS[kind];
    const f = limit(limits.flex, flex);
    if (kind.startsWith('finger')) {
      joints[name].rotation.z = -side * f; // the palm faces inwards
      return;
    }
    if (kind === 'wrist') {
      // Same reason: flexing goes sideways, and tilting towards the thumb goes forward and up.
      joints[name].rotation.set(
        -limit(limits.abduct, abduct),
        side * limit(limits.twist, twist),
        -side * f,
        'YZX',
      );
      return;
    }
    joints[name].rotation.set(
      (FLEX_SIGN[kind] ?? -1) * f,
      (side || 1) * limit(limits.twist, twist),
      (side || -1) * limit(limits.abduct, abduct),
    );
  }

  // Seat a weapon in a closed fist. Its grip is at its origin and it points along +Z (thumb side),
  // angled across the palm the way a sword is held.
  function hold(weapon, side) {
    const s = side === 'L' ? 1 : -1;
    weapon.position.set(-s * 0.035, -BODY.palm + 0.022, 0);
    weapon.rotation.x = 40 * DEG;
    joints[`wrist${side}`].add(weapon);
    figure.weapon = {
      object: weapon,
      side,
      inHand: true,
      grip: { parent: joints[`wrist${side}`], position: weapon.position.clone(), quaternion: weapon.quaternion.clone() },
      // Slung across the back, handle over the shoulder.
      back: {
        parent: joints.thorax,
        position: new THREE.Vector3(s * 0.17, 0.44, -0.13 + figure.backOffset),
        quaternion: new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1), new THREE.Vector3(-s * 0.4, -1, -0.04).normalize(),
        ),
      },
    };
  }

  // Strap a shield to the left forearm; its face looks along its own +X.
  function strap(shield) {
    shield.position.set(0.07 + figure.padding, -BODY.forearm * 0.55, 0);
    shield.rotation.set(0, 22 * DEG, -20 * DEG); // so that it faces straight ahead in the block pose
    joints.elbowL.add(shield);
    figure.shield = {
      object: shield,
      inHand: true,
      grip: { parent: joints.elbowL, position: shield.position.clone(), quaternion: shield.quaternion.clone() },
      back: {
        parent: joints.thorax,
        position: new THREE.Vector3(0, 0.2, -0.2 + figure.backOffset),
        quaternion: new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2),
      },
    };
  }

  // Move something held between hand and back; it glides there over a moment.
  function move(item, stowed) {
    if (!item || item.inHand === !stowed) return;
    item.inHand = !stowed;
    item.target = stowed ? item.back : item.grip;
    item.target.parent.attach(item.object);
    item.from = { position: item.object.position.clone(), quaternion: item.object.quaternion.clone(), time: 0 };
  }
  const stow = (stowed) => move(figure.weapon, stowed);
  const stowShield = (stowed) => move(figure.shield, stowed);

  function updateHeld(dt) {
    for (const item of [figure.weapon, figure.shield]) {
      if (!item?.from) continue;
      const { object, from, target } = item;
      from.time += dt;
      const t = THREE.MathUtils.smoothstep(from.time, 0, 0.25);
      object.position.lerpVectors(from.position, target.position, t);
      object.quaternion.slerpQuaternions(from.quaternion, target.quaternion, t);
      if (t === 1) item.from = null;
    }
    figure.cape?.update(dt);
  }

  const figure = { root, joints, pose, hold, strap, stow, stowShield, updateHeld, weapon: null, shield: null, cape: null, backOffset: 0, padding: 0, skin: [boneMaterial, jointMaterial] };
  return figure;
}
