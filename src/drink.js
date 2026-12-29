import * as THREE from 'three';
import { BODY } from './figure.js';
import { makeTrack } from './track.js';

/**
 * Drinking a bottle of Aether with the left hand, laid over the upper body so the legs can keep
 * walking: down to the belt, up to the lips, head back for a few gulps, and away again.
 */
const DEG = Math.PI / 180;
const { clamp, smoothstep } = THREE.MathUtils;
const DURATION = 1.6;
const GRAB = 0.24; // the bottle comes off the belt
const GULPS = { from: 0.72, to: 1.14 };
const EFFECT = 1; // when it heals; interrupted before this, the bottle isn't used up
const FREE = 1.18; // from here another action may cut it short
const STOWED = 1.46;

// Degrees. The two poses at the mouth were solved so that the bottle's rim meets the lips.
const COLUMNS = ['at', 'clavicle', '', 'shoulder', '', '', 'elbow', 'wrist', '', '', 'neck', 'head', 'chest'];
const KEYS = [
  [0.00, 0, 4, -10, 12, -10, 40, 0, 0, 0, 0, 0, 0],
  [0.24, -4, 2, -26, 14, -14, 48, 10, 0, 10, 10, 8, 4], // hand on the belt, a glance down
  [0.44, -2, 14, 30, 22, -16, 104, 12, 0, 4, 2, 2, 2],
  [0.62, -4, 24, 63, 8, -17, 134, 18, 5, -4, -4, -6, -2], // rim to the lips
  [0.82, -4, 25, 90, 5, -5, 133, 15, 17, -22, -22, -20, -9], // head back
  [1.10, -4, 25, 90, 5, -5, 133, 15, 17, -22, -22, -20, -9],
  [1.26, -3, 16, 42, 22, -14, 112, 14, 4, 0, 2, 0, 0],
  [1.46, -4, 2, -24, 14, -14, 48, 10, 0, 10, 4, 4, 3], // back on the belt
  [1.60, 0, 4, -10, 12, -10, 40, 0, 0, 0, 0, 0, 0],
];
const curve = makeTrack(KEYS.map((k) => k[0]), KEYS.map((k) => k.slice(1)), new Set([0, 1, 3, 4, 5, 7, 8]));
const JOINTS = ['clavicleL', 'shoulderL', 'elbowL', 'wristL', 'neck', 'head'];

// Origin where it's gripped, neck along +Z like a sword's blade, so it sits in a fist the same way.
function createBottle() {
  const bottle = new THREE.Group();
  bottle.name = 'aetherBottle';
  const lathe = (profile, material) => {
    const mesh = new THREE.Mesh(
      new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 10).rotateX(Math.PI / 2),
      material,
    );
    bottle.add(mesh);
    return mesh;
  };
  const glass = new THREE.MeshStandardMaterial({
    color: 0xbfe6ea, roughness: 0.15, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false,
  });
  const liquid = new THREE.MeshStandardMaterial({ color: 0x3fd0e0, emissive: 0x25b8d8, emissiveIntensity: 0.6, roughness: 0.4 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb98a3e, metalness: 0.5, roughness: 0.45 });
  lathe([[0, -0.11], [0.05, -0.11], [0.058, -0.09], [0.058, 0.03], [0.045, 0.065], [0.021, 0.1], [0.021, 0.18]], glass);
  const fill = lathe([[0, 0], [0.043, 0], [0.05, 0.02], [0.05, 0.125], [0.038, 0.155], [0, 0.16]], liquid);
  fill.position.z = -0.103;
  lathe([[0.02, 0.172], [0.028, 0.172], [0.028, 0.19], [0.02, 0.19]], brass);
  bottle.children[0].castShadow = true;
  bottle.userData.setLevel = (level) => {
    fill.visible = level > 0.02;
    fill.scale.z = Math.max(level, 0.02);
  };
  return bottle;
}

export function createDrink(figure) {
  const { joints, pose } = figure;
  const bottle = createBottle();
  bottle.position.set(-0.05, -BODY.palm + 0.022, 0);
  bottle.rotation.x = 40 * DEG;
  bottle.visible = false;
  joints.wristL.add(bottle);

  const values = new Array(COLUMNS.length - 1).fill(0);
  const under = JOINTS.map(() => new THREE.Quaternion());
  const over = new THREE.Quaternion();
  let time = 0;
  let active = false;

  function begin() {
    active = true;
    time = 0;
    bottle.userData.setLevel(1);
  }

  function cancel() {
    active = false;
    bottle.visible = false;
  }

  /** Call after the rest of the body is posed. True on the one frame when the drink takes effect. */
  function update(dt) {
    const before = time;
    time += dt;
    if (time >= DURATION) {
      cancel();
      return false;
    }
    curve(time, values);
    const [c1, c2, s1, s2, s3, elbow, w1, w2, w3, neck, head, chest] = values;
    const weight = smoothstep(time, 0, 0.18) * (1 - smoothstep(time, STOWED - 0.04, DURATION));
    const gulp = clamp((time - GULPS.from) / (GULPS.to - GULPS.from), 0, 1);
    const swallow = Math.sin(gulp * Math.PI * 3) ** 2; // three of them

    JOINTS.forEach((name, i) => under[i].copy(joints[name].quaternion));
    pose('clavicleL', c1, c2);
    pose('shoulderL', s1, s2, s3);
    pose('elbowL', elbow);
    pose('wristL', w1, w2, w3);
    // The arm hangs off the chest, so the bottle only stays at the lips if neck and hand agree:
    // the swallowing shows in the chest, which carries both.
    pose('neck', neck);
    pose('head', head);
    JOINTS.forEach((name, i) => {
      over.copy(joints[name].quaternion);
      joints[name].quaternion.copy(under[i]).slerp(over, weight);
    });
    joints.thorax.rotation.x += (chest + swallow * 2.5) * DEG * weight;

    bottle.visible = time > GRAB && time < STOWED;
    if (bottle.visible) {
      pose('fingersL', 58);
      pose('fingertipsL', 62);
    }
    bottle.userData.setLevel(1 - gulp);
    return before < EFFECT && time >= EFFECT;
  }

  return {
    begin, update, cancel,
    get active() { return active; },
    /** Still busy: nothing else can be started yet. */
    get busy() { return active && time < FREE; },
  };
}
