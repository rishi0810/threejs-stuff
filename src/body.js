import * as THREE from 'three';
import { BODY } from './figure.js';

const H = BODY.height;

/** Swap a figure's bones for a simple low-poly human body on the same joints. */
export function dressAsHuman(figure) {
  const { joints } = figure;
  for (const joint of Object.values(joints)) {
    for (const child of [...joint.children]) {
      if (!child.isMesh) continue;
      child.geometry.dispose();
      joint.remove(child);
    }
  }

  const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
  const skin = material(0xb98d70);
  const cloth = material(0x6e3a34);
  const leather = material(0x3f342c);
  const trousers = material(0x45464d);
  const hair = material(0x2a211c);

  function part(joint, geometry, mat, [x, y, z] = [0, 0, 0], [sx, sy, sz] = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    joints[joint].add(mesh);
    return mesh;
  }
  const taper = (top, bottom, height, sides = 7) => new THREE.CylinderGeometry(top, bottom, height, sides);
  const ball = (r) => new THREE.IcosahedronGeometry(r, 1);

  part('pelvis', taper(0.165, 0.175, 0.22, 8), trousers, [0, 0.03, -0.01], [1, 1, 0.72]);
  part('pelvis', taper(0.175, 0.175, 0.06, 8), leather, [0, 0.13, -0.01], [1, 1, 0.74]);
  part('lumbar', taper(0.175, 0.165, 0.12 * H, 8), cloth, [0, 0.05 * H, 0.01], [1, 1, 0.7]);
  part('thorax', taper(0.24, 0.175, 0.16 * H, 8), cloth, [0, 0.075 * H, 0.03], [1, 1, 0.66]);
  part('thorax', taper(0.09, 0.24, 0.035 * H, 8), cloth, [0, 0.172 * H, 0.02], [1, 1, 0.62]);
  part('neck', taper(0.055, 0.065, 0.08 * H, 7), skin, [0, 0.02 * H, 0.005]);
  part('head', ball(0.14), skin, [0, 0.13, 0.015], [0.82, 1.08, 0.95]);
  part('head', ball(0.15), hair, [0, 0.175, -0.022], [0.84, 0.86, 0.92]);
  part('head', new THREE.ConeGeometry(0.02, 0.055, 4), skin, [0, 0.115, 0.152]).rotation.x = -0.35;
  for (const x of [-0.043, 0.043]) part('head', new THREE.BoxGeometry(0.026, 0.014, 0.02), hair, [x, 0.142, 0.138]);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const limb = (joint, top, bottom, length, mat) => part(joint + side, taper(top, bottom, length), mat, [0, -length / 2, 0]);
    part(`shoulder${side}`, ball(0.088), cloth);
    limb('shoulder', 0.08, 0.058, BODY.upperArm, cloth);
    part(`elbow${side}`, ball(0.056), cloth);
    limb('elbow', 0.056, 0.038, BODY.forearm, skin);
    part(`wrist${side}`, new THREE.BoxGeometry(0.042, BODY.palm + 0.02, 0.092), skin, [0, -BODY.palm / 2, 0]);
    part(`wrist${side}`, new THREE.BoxGeometry(0.03, 0.085, 0.03), skin, [s * -0.02, -0.075, 0.055]);
    part(`fingers${side}`, new THREE.BoxGeometry(0.034, BODY.finger + 0.01, 0.09), skin, [0, -BODY.finger / 2, 0]);
    part(`fingertips${side}`, new THREE.BoxGeometry(0.03, BODY.finger, 0.086), skin, [0, -BODY.finger / 2, 0]);

    limb('hip', 0.108, 0.072, BODY.thigh, trousers);
    part(`knee${side}`, ball(0.074), trousers);
    limb('knee', 0.074, 0.052, BODY.shank, leather);
    const length = BODY.heelZ + BODY.ballZ;
    part(`ankle${side}`, new THREE.BoxGeometry(0.105, BODY.ankleHeight, length), leather, [0, -BODY.ankleHeight / 2, (BODY.ballZ - BODY.heelZ) / 2]);
    part(`toes${side}`, new THREE.BoxGeometry(0.1, 0.05, BODY.toeLength), leather, [0, 0.005, BODY.toeLength / 2]);
  }
  figure.skin = [skin, cloth, leather, trousers, hair];
  return figure;
}
