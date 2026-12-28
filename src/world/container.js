import * as THREE from 'three';

// Shipping container: framed box with corrugated sides. Faces are flush with the collision box.
export function createContainer(b) {
  const paint = new THREE.MeshStandardMaterial({ color: 0x9c4a35, roughness: 0.75 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x74321f, roughness: 0.7 });
  const group = new THREE.Group();
  group.position.set(b.x, b.top, b.z);
  group.rotation.y = b.yaw;

  const tall = b.height + 1.2; // runs into the ground so slopes don't leave a gap
  const add = (material, w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };
  const X = b.halfX;
  const Z = b.halfZ;
  const inset = 0.06;
  add(paint, 2 * (X - inset), tall, 2 * (Z - inset), 0, -tall / 2 - 0.02, 0);
  const rail = 0.16;
  for (const s of [-1, 1]) {
    add(frame, 2 * X, rail, rail, 0, -rail / 2, s * (Z - rail / 2));
    add(frame, rail, rail, 2 * (Z - rail), s * (X - rail / 2), -rail / 2, 0);
    for (const t of [-1, 1]) add(frame, rail, tall, rail, s * (X - rail / 2), -tall / 2 - 0.01, t * (Z - rail / 2));
  }
  const ribs = (length, place) => {
    const n = Math.floor((length - 2 * rail) / 0.3);
    for (let i = 0; i < n; i++) place((i - (n - 1) / 2) * 0.3);
  };
  const ribH = tall - rail;
  for (const s of [-1, 1]) {
    ribs(2 * X, (x) => add(paint, 0.15, ribH, 0.05, x, -rail - ribH / 2, s * (Z - 0.035)));
    ribs(2 * Z, (z) => add(paint, 0.05, ribH, 0.15, s * (X - 0.035), -rail - ribH / 2, z));
  }
  return group;
}
