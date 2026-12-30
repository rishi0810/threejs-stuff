import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HALF, WORLD_SIZE, getTerrainHeight } from './world/terrain.js';
import { createFollowCamera } from './camera.js';
import { createWalker } from './walker.js';

export const MODES = {
  orbit: { key: 1, label: 'Orbit', help: 'drag: orbit · right-drag: pan · scroll: zoom' },
  walk: { key: 2, label: 'Walk', help: 'WASD: walk · Shift: fast · mouse: look (click to lock, Esc to release)' },
  map: { key: 3, label: 'Map', help: 'WASD: move the figure · north is up' },
  play: {
    key: 4,
    label: 'Play',
    help: 'mouse: look (click to capture, Esc to free) · WASD: walk · Shift: run · tap Space: dodge roll · hold Space: jump, grab a ledge and climb (S: let go) · Q: lock on · R: drink Aether · click / J: attack (keep pressing to combo, hold to charge a thrust) · right click / K: block (just before a hit: parry, then attack to run it through) · T: call Mercor here · H: show hitboxes · scroll: zoom',
  },
};

/**
 * Camera modes. There is one player position: walking in first person moves the figure along, so
 * switching to Play picks up from the same spot.
 */
export function createViews({ scene, domElement, figure, player, input, mouse }) {
  const overview = new THREE.PerspectiveCamera(55, 1, 0.5, 600);
  overview.position.set(0, 18, 48);
  const orbit = new OrbitControls(overview, domElement);
  orbit.target.set(0, 4, -40);
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 4;
  orbit.maxDistance = 230;
  orbit.enableDamping = true;
  orbit.update();

  const walker = createWalker(domElement);
  const follow = createFollowCamera(domElement, mouse);

  const map = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
  map.position.set(0, 200, 0);
  map.up.set(0, 0, -1);
  map.lookAt(0, 0, 0);

  // Arrow over the player, only for the map
  const arrow = new THREE.Shape([[0, 5], [3.4, -4], [0, -2], [-3.4, -4]].map(([x, y]) => new THREE.Vector2(x, y)));
  const marker = new THREE.Mesh(
    new THREE.ShapeGeometry(arrow).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffc46b, side: THREE.DoubleSide, depthTest: false, transparent: true, fog: false }),
  );
  marker.name = 'mapMarker';
  marker.renderOrder = 10;
  marker.visible = false;
  scene.add(marker);

  const cameras = { orbit: overview, walk: walker.camera, map, play: follow.camera };
  const fogDensity = scene.fog.density;
  const listeners = [];
  let mode = null;
  let override = null; // see intro.js

  function setMode(next) {
    if (next === 'play') mouse.capture();
    if (next === mode || !cameras[next]) return;
    if (mode === 'walk') {
      walker.stop();
      player.teleport(walker.position.x, walker.position.z, walker.yaw, walker.position.y);
    }
    if (next !== 'play' && next !== 'walk') mouse.release(); // those two look around with it
    mode = next;
    if (mode === 'walk') walker.start(player.position, player.motion.yaw);
    if (mode === 'play') {
      follow.orbit.yaw = player.motion.yaw + Math.PI; // start behind the figure
      follow.update(player.position);
    }
    orbit.enabled = mode === 'orbit';
    follow.orbit.enabled = mode === 'play';
    input.setActive(mode === 'play' || mode === 'map', mode === 'play');
    figure.root.visible = mode !== 'walk';
    marker.visible = mode === 'map';
    scene.fog.density = { map: 0, orbit: fogDensity * 0.3 }[mode] ?? fogDensity; // from high up it would hide everything
    listeners.forEach((listener) => listener(mode));
  }

  const names = Object.keys(MODES);
  addEventListener('keydown', (e) => {
    const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (digit && !e.metaKey && !e.ctrlKey && !e.altKey) setMode(names[digit[1] - 1]);
  });

  function resize(width, height) {
    const aspect = width / height;
    for (const camera of [overview, walker.camera, follow.camera]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    const half = HALF * 1.04;
    map.top = half * Math.max(1, 1 / aspect);
    map.bottom = -map.top;
    map.right = map.top * aspect;
    map.left = -map.right;
    map.updateProjectionMatrix();
  }

  function update(dt) {
    if (mode === 'walk') walker.update(dt);
    else player.update(dt, mode === 'map' ? 0 : follow.orbit.yaw);

    if (mode === 'orbit') {
      const limit = WORLD_SIZE / 2;
      orbit.target.clamp(new THREE.Vector3(-limit, -2, -limit), new THREE.Vector3(limit, 40, limit));
      orbit.update(dt);
      const { x, y, z } = overview.position;
      overview.position.y = Math.max(y, getTerrainHeight(x, z) + 1);
    } else if (mode === 'play') {
      follow.update(player.position, dt, player.motion.speed);
    } else if (mode === 'map') {
      marker.position.set(player.position.x, 60, player.position.z);
      marker.rotation.y = player.motion.yaw;
    }
  }

  return {
    setMode, resize, update, follow, walker, orbit,
    onChange: (listener) => listeners.push(listener),
    get mode() { return mode; },
    get camera() { return override ?? cameras[mode]; },
    /** Another camera to look through instead, or null. */
    set override(camera) { override = camera; },
    /** Where the player is and which way they face, whatever the mode. */
    get playerPose() {
      return mode === 'walk'
        ? { x: walker.position.x, y: walker.position.y, z: walker.position.z, yaw: walker.yaw }
        : { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.motion.yaw };
    },
  };
}
