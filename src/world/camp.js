import * as THREE from 'three';
import { add, block, grey, pillar, seeded } from './greybox.js';
import { createSmoke } from './smoke.js';
import { loadSurface } from './surfaces.js';

const TAU = Math.PI * 2;

/** Logs to sit on, drawn by props.js with the fallen trunks. Relative to the fire; see LOGS in scatter.js. */
export const SEATS = [
  { x: -2.5, z: -0.2, spin: 1.45, long: 0.8, thick: 1.6 },
  { x: 2.5, z: 0.2, spin: 1.75, long: 0.75, thick: 1.5 },
  { x: -0.55, z: 2.94, spin: 0.03, long: 0.75, thick: 1.9 }, // the one that's taken
];
/** Where the one who camps here has his feet, sitting on the last of those, across the fire from the way in. */
export const POST = { x: 0.2, z: 2.4, yaw: Math.PI };
export const TENT = { x: -4.6, z: 3.8, width: 2.3, height: 1.75, depth: 2.9 };

/** Origin: the fire. The way in is from -Z. The flames and their light are in landmarks.js. */
export function createCamp() {
  const camp = new THREE.Group();
  camp.name = 'camp';
  const random = seeded(3);
  const bark = grey(0x5a4a3a);
  loadSurface('fir_bark', (texture) => { bark.map = texture; bark.color.set(0xffffff); bark.needsUpdate = true; }, { color: true });
  const charred = grey(0x17130f);
  const stone = grey(0x55534f, { flatShading: true });

  // Fire pit
  const lump = new THREE.DodecahedronGeometry(0.17);
  for (let i = 0; i < 11; i++) {
    const a = ((i + random() * 0.3) / 11) * TAU;
    const rock = add(camp, lump, stone, Math.cos(a) * 0.72, 0.06, Math.sin(a) * 0.72);
    rock.rotation.set(random() * 3, random() * 3, 0);
    rock.scale.set(0.9 + random() * 0.4, 0.7 + random() * 0.3, 0.9 + random() * 0.4);
  }
  const coals = new THREE.MeshStandardMaterial({ color: 0x1a0d08, emissive: 0xff4a10, emissiveIntensity: 0.9, roughness: 1 });
  add(camp, new THREE.CylinderGeometry(0.42, 0.55, 0.08, 12), coals, 0, 0.03, 0).castShadow = false;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const stick = add(camp, new THREE.CylinderGeometry(0.045, 0.06, 0.85, 7), charred, Math.cos(a) * 0.24, 0.3, Math.sin(a) * 0.24);
    stick.rotation.order = 'YXZ';
    stick.rotation.set(0, -a, 0.75); // leaning in to the middle
  }
  const smoke = createSmoke({ rise: 7, density: 0.55 });
  smoke.position.y = 1.1;
  camp.add(smoke);

  // Tent: ridge along Z, open towards the way in
  const { width, height, depth } = TENT;
  const tent = new THREE.Group();
  tent.position.set(TENT.x, 0, TENT.z);
  camp.add(tent);
  const canvas = grey(0x6e6350, { side: THREE.DoubleSide });
  const slope = Math.hypot(width / 2, height);
  for (const s of [-1, 1]) {
    const side = add(tent, new THREE.BoxGeometry(0.03, slope, depth), canvas, (s * width) / 4, height / 2, 0);
    side.rotation.z = s * Math.atan2(width / 2, height);
    for (const z of [-1, 1]) {
      const pole = pillar(tent, bark, [0.035, slope + 0.35], [0, 0, 0], 7);
      pole.position.set((s * width) / 4 - s * 0.06, height / 2 + 0.12, z * (depth / 2 + 0.03));
      pole.rotation.z = s * Math.atan2(width / 2, height);
    }
  }
  const back = new THREE.Shape([[-width / 2, 0], [width / 2, 0], [0, height]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(tent, new THREE.ShapeGeometry(back), canvas, 0, 0, depth / 2 - 0.05);
  block(tent, grey(0x4a2f2a), [0.8, 0.09, 2], [0.1, 0.02, 0.2]);
  const pillow = add(tent, new THREE.CylinderGeometry(0.12, 0.12, 0.7, 10), grey(0x7b7362), 0.1, 0.18, 1.05);
  pillow.rotation.z = Math.PI / 2;

  // Firewood
  const billet = new THREE.CylinderGeometry(0.1, 0.1, 1.1, 8);
  [[-0.21, 0.1], [0, 0.1], [0.21, 0.1], [-0.1, 0.28], [0.11, 0.28], [0, 0.46]].forEach(([z, y]) => {
    const log = add(camp, billet, bark, 4.3 + (random() - 0.5) * 0.12, y, 3.1 + z);
    log.rotation.z = Math.PI / 2;
  });
  return camp;
}
