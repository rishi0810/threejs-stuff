import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCape } from './cape.js';
import { SIZE } from './figure.js';
import { createReflections } from './reflections.js';

/**
 * Bodies made in Blender: models/<name>.blend, exported to public/models/<name>.glb. They're
 * modelled in the figure's rest pose (arms straight down) with a bone for every joint, under the
 * same names, so the figure's own joints drive the skin and every animation works as it is.
 */
const LOOKS = { // by material: how it differs from the file
  knight_armour: { color: 0.62 }, // worn, not polished
  knight_mail: { color: 0.62 },
  guts_body: { color: 1.9 }, // nearly black in the file, and lost in this light
  guts_sword: { color: 1.5 },
};

/** Load a model for dress(). It can be worn by any number of figures. */
export async function loadModel(name, renderer) {
  const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
  const skins = [];
  scene.traverse((o) => { if (o.isSkinnedMesh) skins.push(o); });
  return { skins, sword: scene.getObjectByName('Sword') ?? null, reflections: createReflections(renderer) };
}

// A figure's own copy, since they flash and glow separately.
function createMaterial(source, model) {
  const material = source.clone();
  material.envMap = model.reflections;
  material.envMapIntensity = 0.85;
  material.color.multiplyScalar(LOOKS[material.name]?.color ?? 1);
  for (const map of [material.map, material.normalMap]) if (map) map.anisotropy = 4;
  return material;
}

/** Swap a figure's bones for a model's skin. Call before anything is put in its hands. */
export function dress(figure, model) {
  const { root, joints } = figure;
  for (const joint of Object.values(joints)) {
    for (const child of [...joint.children]) {
      if (!child.isMesh) continue;
      child.geometry.dispose();
      joint.remove(child);
    }
  }

  const { skins } = model;
  // The cape has bones of its own, which hang from the chest. Rest positions are in metres.
  const restOf = (bone, i) => new THREE.Vector3().setFromMatrixPosition(skins[0].skeleton.boneInverses[i].clone().invert());
  const rest = Object.fromEntries(skins[0].skeleton.bones.map((bone, i) => [bone.name, restOf(bone, i)]));
  const strips = ['l', 'm', 'r'].map((strip) => [0, 1, 2, 3].map((row) => {
    const name = `cape${row}_${strip}`;
    const joint = new THREE.Group();
    joint.name = name;
    const parent = row ? `cape${row - 1}_${strip}` : 'thorax';
    joint.position.copy(rest[name]).sub(rest[parent]).divideScalar(SIZE);
    joints[parent].add(joint);
    joints[name] = joint;
    return joint;
  }));

  // Bind to the figure's joints as they stand in the rest pose, with the figure at the origin.
  const inverses = {};
  for (const name of Object.keys(rest)) {
    inverses[name] = new THREE.Matrix4().makeScale(1 / SIZE, 1 / SIZE, 1 / SIZE)
      .multiply(new THREE.Matrix4().makeTranslation(rest[name].clone().negate()));
  }
  figure.skin = [];
  for (const source of skins) {
    const { geometry, skeleton } = source;
    const material = createMaterial(source.material, model);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = source.name;
    mesh.userData.shared = true; // its geometry belongs to the model
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // it's nearly always in view, and finding its bounds costs more than drawing it
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(
      skeleton.bones.map(({ name }) => joints[name]),
      skeleton.bones.map(({ name }) => inverses[name]),
    ), new THREE.Matrix4());
    figure.skin.push(material);
  }

  figure.cape = createCape(figure, strips);
  for (const mesh of root.children) if (mesh.isSkinnedMesh) figure.cape.fold(mesh);
  figure.backOffset = -0.17; // what's slung on the back goes outside the cape
  figure.padding = 0.055; // the shield sits outside the gauntlet
  return figure;
}

/** The sword that came with a model, to be held like createSword()'s. */
export function createModelSword(model) {
  const sword = new THREE.Group();
  sword.name = 'sword';
  const mesh = new THREE.Mesh(model.sword.geometry, createMaterial(model.sword.material, model));
  mesh.castShadow = true;
  mesh.userData.shared = true;
  sword.add(mesh);
  sword.userData.blade = { start: 0.25, length: 1.5 };
  mesh.material.emissive.set(0xff7a2a);
  sword.userData.setGlow = (amount) => { mesh.material.emissiveIntensity = amount * amount * 0.9; };
  sword.userData.setGlow(0);
  return sword;
}
