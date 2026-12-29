import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { seeded } from './greybox.js';
import { instances, scatter } from './scatter.js';
import { clock, shadeLeaves } from './surfaces.js';
import { HALF, forestAmount, getTerrainHeight, hillAmount, noise } from './terrain.js';

const COUNT = 46000;
const CELL = 24; // metres. Drawn cell by cell, so that only what's near and in view costs anything
const REACH = 62; // where the last of it has shrunk away; beyond, there's only the ground's own green

/** Tall grass, thicker in some places than others. Fills in when its model has loaded. */
export function createGrass(skip) {
  const grass = new THREE.Group();
  grass.name = 'grass';
  new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/grass.glb`).then(({ scene }) => {
    const tuft = scene.getObjectByProperty('isMesh', true);
    plant(grass, tuft.geometry, createGrassMaterial(tuft.material.map, REACH), skip);
  }).catch((error) => console.error('The grass did not load; the ground stays barer.', error));

  const middle = new THREE.Vector3();
  grass.userData.update = (camera) => {
    for (const cell of grass.children) {
      middle.copy(cell.boundingSphere.center);
      cell.visible = middle.distanceTo(camera.position) < REACH + cell.boundingSphere.radius;
    }
  };
  return grass;
}

function plant(grass, geometry, material, skip) {
  // Lit like the ground it grows from, whichever way a leaf faces.
  const up = new Float32Array(geometry.attributes.position.count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0));
  geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3));

  const random = seeded(71);
  const bare = (x, z) => skip(x, z) || hillAmount(x, z) > 0.25 || forestAmount(x, z) * 0.45 > random() || noise(x / 9 + 20, z / 9) < 0.12 + random() * 0.45;
  const cells = new Map();
  for (const tuft of scatter(COUNT, random, { path: 2.3, landmark: 0.5, skip: bare }, (x, z) => {
    const s = 0.3 + random() ** 2 * 0.4;
    return {
      x, z, y: getTerrainHeight(x, z), spin: random() * Math.PI * 2, scale: [s * 1.4, s, s * 1.4],
      color: new THREE.Color(0x7a7060).lerp(new THREE.Color(0x9a8668), random()),
    };
  })) {
    const key = Math.floor((tuft.x + HALF) / CELL) * 100 + Math.floor((tuft.z + HALF) / CELL);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(tuft);
  }
  for (const [key, tufts] of cells) {
    const mesh = instances(`grass${key}`, geometry, material, tufts);
    mesh.computeBoundingSphere();
    grass.add(mesh);
  }
}

/** Cut-out grass that sways, and shrinks away towards `reach` metres. `more(shader)` can add to it. */
export function createGrassMaterial(map, reach, more) {
  map.anisotropy = 4;
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float clock;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        transformed *= 1.0 - smoothstep(${(reach * 0.65).toFixed(1)}, ${reach.toFixed(1)}, distance(root, cameraPosition));
        float bend = max(position.y, 0.0);
        transformed.xz += bend * bend * 0.09 * vec2(sin(clock * 1.7 + root.x * 0.35 + root.z * 0.2), sin(clock * 1.3 + root.z * 0.4));`);
    shadeLeaves(shader);
    more?.(shader);
  };
  return material;
}
