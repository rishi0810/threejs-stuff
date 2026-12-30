import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { grey } from './greybox.js';
import { createSmoke } from './smoke.js';
import { createBrick, createDoorWood, createRoofStone, createTimber } from './surfaces.js';

// By the names of the meshes in the model
const MATERIALS = {
  brick: createBrick,
  stone: createRoofStone,
  timber: createTimber,
  door: createDoorWood,
  iron: () => grey(0x24252a, { roughness: 0.55, metalness: 0.6 }),
  glow: () => new THREE.MeshStandardMaterial({ color: 0xffb04a, emissive: 0xff9a2e, emissiveIntensity: 2.2 }),
  flue: () => grey(0x080808),
};

/**
 * 7 x 5 m. Origin: centre of the house at ground level. Front (porch) faces +Z. The model is made by
 * models/cottage.py: one mesh per material, with UVs in metres and soft shadow in its vertex colours.
 */
export function createCottage() {
  const cottage = new THREE.Group();
  cottage.name = 'forestCottage';
  const smoke = createSmoke();
  smoke.position.set(-2.7, 6.1, -1);
  cottage.add(smoke);

  new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/cottage.glb`).then(({ scene }) => {
    for (const [name, createMaterial] of Object.entries(MATERIALS)) {
      const mesh = scene.getObjectByName(name);
      // A model's pictures start at the top, the game's at the bottom.
      const { uv } = mesh.geometry.attributes;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      mesh.material.dispose();
      mesh.material = createMaterial();
      mesh.material.vertexColors = true;
      mesh.castShadow = name !== 'glow';
      mesh.receiveShadow = true;
      cottage.add(mesh);
    }
  }).catch((error) => console.error('The cottage did not load; only its smoke is there.', error));
  return cottage;
}
