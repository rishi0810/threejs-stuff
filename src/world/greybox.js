import * as THREE from 'three';

// Shared bits for the blockout buildings.

export const grey = (color, options = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...options });

export function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Box standing on `y`. */
export function block(parent, material, [w, h, d], [x, y, z]) {
  return add(parent, new THREE.BoxGeometry(w, h, d), material, x, y + h / 2, z);
}

/** Upright cylinder standing on `y`. */
export function pillar(parent, material, [radius, h], [x, y, z], segments = 20) {
  return add(parent, new THREE.CylinderGeometry(radius, radius, h, segments), material, x, y + h / 2, z);
}

/** Triangular prism roof: ridge runs along Z, eaves at `y`. */
export function gable(parent, material, [w, h, length], [x, y, z]) {
  const shape = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geometry.translate(0, 0, -length / 2);
  return add(parent, geometry, material, x, y, z);
}

/** Outline of a round-topped opening standing on y = 0. */
export function archPath(width, height, Type = THREE.Path) {
  const r = width / 2;
  const path = new Type();
  path.moveTo(-r, 0);
  path.lineTo(-r, height - r);
  path.absarc(0, height - r, r, Math.PI, 0, true);
  path.lineTo(r, 0);
  path.closePath();
  return path;
}

/** Same boxes many times over in one draw call. places: [x, y (base), z][] */
export function blocks(parent, material, [w, h, d], places) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), material, places.length);
  const m = new THREE.Matrix4();
  places.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y + h / 2, z)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Repeatable random numbers, so the world is the same on every load. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
