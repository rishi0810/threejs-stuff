import * as THREE from 'three';
import { BOXES } from '../world.js';
import { createAmbience } from './ambience.js';
import { createFire, flicker } from './fire.js';
import { createContainer } from './container.js';
import { landmarks } from './landmarks.js';
import { createLawn } from './lawn.js';
import { createForest } from './forest.js';
import { createGrass } from './grass.js';
import { createTerrain } from './ground.js';
import { createProps } from './props.js';
import { clock } from './surfaces.js';
import { getTerrainHeight } from './terrain.js';
import { createWater } from './water.js';

/** Everything placed in the world, by name. Landmarks: { group, config }. Filled by createWorld(). */
export const worldRegistry = {};

/** A 1.8 m person-sized capsule, to judge scale by. */
function createScaleMarker() {
  const marker = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 1.8 - 0.56, 6, 16),
    new THREE.MeshStandardMaterial({ color: 0xb9c4d0, transparent: true, opacity: 0.75, roughness: 0.6 }),
  );
  marker.name = 'scaleMarker';
  marker.position.set(0, getTerrainHeight(0, 10) + 0.9, 10);
  marker.castShadow = true;
  return marker;
}

const fires = []; // their lights

/** Point lights belong to the layout, not to the models, so they survive a .glb swap. */
function createLandmarkLights(config) {
  const lights = new THREE.Group();
  lights.name = `${config.id}Lights`;
  for (const { x, y, z, color, intensity, distance, flame, fire, base } of config.lights) {
    const light = new THREE.PointLight(color, intensity, distance);
    light.position.set(x, y, z);
    lights.add(light);
    if (fire) {
      const flames = createFire(fire);
      flames.position.set(x, base, z);
      lights.add(flames);
      fires.push({ light, intensity });
      continue;
    }
    const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(flame, 1), new THREE.MeshBasicMaterial({ color }));
    bulb.position.set(x, y - flame, z);
    bulb.scale.y = 1.3;
    lights.add(bulb);
  }
  return lights;
}

export function createWorld(renderer) {
  const world = new THREE.Group();
  world.name = 'world';
  const register = (name, object) => {
    worldRegistry[name] = object;
    world.add(object);
  };

  register('terrain', createTerrain());
  register('lakeWater', createWater(renderer));
  register('forest', createForest());
  const keepClear = (x, z) => Math.hypot(x - 1.5, z - 11) < 4 // scale marker and starting point
    || BOXES.some((b) => Math.hypot(x - b.x, z - b.z) < Math.hypot(b.halfX, b.halfZ) + 0.6);
  register('props', createProps(keepClear));
  register('grass', createGrass(keepClear));
  register('lawn', createLawn((x, z) => BOXES.some((b) => Math.hypot(x - b.x, z - b.z) < b.halfZ + 0.5)));
  register('ambience', createAmbience());
  register('scaleMarker', createScaleMarker());
  register('container', createContainer(BOXES[0]));

  for (const config of landmarks) {
    const group = config.create();
    const lights = createLandmarkLights(config);
    for (const object of [group, lights]) {
      object.position.copy(config.position);
      object.rotation.y = config.rotation;
      world.add(object);
    }
    worldRegistry[config.id] = { group, lights, config };
  }
  return world;
}

/** Wind, waves and firelight, and what to draw of the plants from here. Trees don't hide `player`, if given. */
export function updateWorld(dt, camera, player = null) {
  clock.value += dt;
  fires.forEach(({ light, intensity }, i) => { light.intensity = intensity * flicker(clock.value, i * 7); });
  for (const name of ['grass', 'lawn', 'props', 'forest']) worldRegistry[name].userData.update(camera, player);
}
