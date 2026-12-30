import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SIZE } from './figure.js';
import { getTerrainHeight } from './world/terrain.js';
import { clearFraction, inSolid } from './world.js';
import { createTimber } from './world/surfaces.js';

/**
 * The crossbow on the boss's left forearm (models/crossbow.py), and the bolts it shoots. In the
 * file it points along +Z, with the arm underneath it.
 */
const SPEED = 21; // m/s
const DROP = 2.5; // m/s2: only just an arc
const RANGE = 2; // seconds of flight
const STUCK = 5; // seconds a bolt stays in whatever it hit
const HALF = 0.13; // of a bolt's length, m
const RELOAD = 0.26; // seconds before the next bolt shows
const PILL = 0.02; // radius
const FORWARD = new THREE.Vector3(0, 0, 1);

export async function loadCrossbow(reflections) {
  const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/crossbow.glb`);
  const timber = createTimber();
  timber.vertexColors = true;
  const plain = (settings) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: reflections, envMapIntensity: 0.85, ...settings });
  const materials = {
    wood: timber,
    iron: plain({ color: 0x6a6d72, roughness: 0.45, metalness: 0.7 }),
    leather: plain({ color: 0x55382a, roughness: 0.75 }),
    string: plain({ color: 0xb5a684, roughness: 0.85 }),
    bolt: plain({ roughness: 0.6 }),
  };
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.material = materials[o.name];
    o.castShadow = true;
  });
  return scene;
}

/** Strap a crossbow to a figure's left forearm. */
export function strapCrossbow(figure, model) {
  const object = model.clone();
  object.name = 'crossbow';
  object.traverse((o) => { if (o.isMesh) o.userData.shared = true; }); // everything belongs to the model
  // On the outside of the arm, pointing at the knuckles.
  object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0),
  ));
  object.position.set(0.055 / SIZE, -0.2, 0);
  object.scale.setScalar(1 / SIZE);
  figure.joints.elbowL.add(object);
  const bolt = object.getObjectByName('bolt');
  let empty = 0;

  return {
    object,
    update(dt) {
      empty -= dt;
      bolt.visible = empty <= 0;
    },
    /** Let the bolt go. Returns where it was. */
    release() {
      empty = RELOAD;
      return bolt.getWorldPosition(new THREE.Vector3());
    },
  };
}

/** Every bolt in the air, or stuck in something. */
export function createBolts(scene, model) {
  const source = model.getObjectByName('bolt');
  const bolts = [];
  const before = new THREE.Line3();
  const step = new THREE.Vector3();

  const place = ({ mesh, velocity, line }) => {
    step.copy(velocity).normalize();
    mesh.quaternion.setFromUnitVectors(FORWARD, step);
    line.start.copy(mesh.position).addScaledVector(step, -HALF);
    line.end.copy(mesh.position).addScaledVector(step, HALF);
  };

  /** Shoot at `target`, which moves at `velocity`. */
  function shoot(from, target, velocity) {
    const mesh = new THREE.Mesh(source.geometry, source.material);
    mesh.name = 'bolt';
    mesh.castShadow = true;
    mesh.position.copy(from);
    const time = from.distanceTo(target) / SPEED;
    // Lead them by half: walking on isn't enough to be missed, changing direction or rolling is.
    const aim = target.clone().addScaledVector(velocity, time * 0.5);
    aim.y += (DROP * time * time) / 2;
    const bolt = { mesh, velocity: aim.sub(from).setLength(SPEED), line: new THREE.Line3(), radius: PILL, time: 0, stuck: false };
    place(bolt);
    scene.add(mesh);
    bolts.push(bolt);
  }

  /** strikes(before, bolt): whether it hit someone on its way from the Line3 `before`. */
  function update(dt, strikes) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      const { mesh, velocity, line } = bolt;
      bolt.time += dt;
      if (!bolt.stuck) {
        before.copy(line);
        velocity.y -= DROP * dt;
        const from = mesh.position.clone();
        const steps = Math.ceil((SPEED * dt) / 0.12);
        for (let s = 0; s < steps && !bolt.stuck; s++) {
          mesh.position.addScaledVector(velocity, dt / steps);
          const p = mesh.position;
          bolt.stuck = p.y < getTerrainHeight(p.x, p.z) || inSolid(p, 0.02) || clearFraction(from, p, 0) < 1;
        }
        place(bolt);
        if (bolt.stuck) bolt.time = 0;
        if (strikes(before, bolt)) bolt.time = Infinity;
      }
      if (bolt.time > (bolt.stuck ? STUCK : RANGE)) {
        mesh.removeFromParent();
        bolts.splice(i, 1);
      }
    }
  }

  function clear() {
    for (const { mesh } of bolts) mesh.removeFromParent();
    bolts.length = 0;
  }

  return { shoot, update, clear, get count() { return bolts.length; } };
}
