import * as THREE from 'three';

export const BLADE = { start: 0.1, length: 1.15 };

// Low-poly sword. Origin is the middle of the grip, the blade runs along +Z, edges face +-Y.
export function createSword() {
  const sword = new THREE.Group();
  sword.name = 'sword';
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9d6e2, metalness: 0.15, roughness: 0.4, flatShading: true });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb98a3e, metalness: 0.5, roughness: 0.45, flatShading: true });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3b2a22, roughness: 0.9, flatShading: true });

  function part(geometry, material, z = 0) {
    const m = new THREE.Mesh(geometry, material);
    m.position.z = z;
    m.castShadow = true;
    sword.add(m);
  }

  // Blade: diamond cross-section that narrows slightly, then comes to a point.
  const { start, length } = BLADE;
  const ring = (z, width, thick) => [[0, width, z], [thick, 0, z], [0, -width, z], [-thick, 0, z]];
  const rings = [ring(start, 0.036, 0.011), ring(start + length * 0.86, 0.026, 0.008), ring(start + length, 0, 0)];
  const points = [];
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const [a, b, c, d] = [rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]];
      points.push(...a, ...c, ...b);
      if (r === 0) points.push(...a, ...d, ...c);
    }
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  blade.computeVertexNormals();
  part(blade, steel);

  part(new THREE.BoxGeometry(0.035, 0.22, 0.03), brass, start - 0.01);
  part(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 8).rotateX(Math.PI / 2), leather, -0.01);
  part(new THREE.OctahedronGeometry(0.032), brass, -0.13);
  // Blade heats up with a charging attack (0..1).
  steel.emissive.set(0xff7a2a);
  sword.userData.setGlow = (amount) => { steel.emissiveIntensity = amount * amount * 0.9; };
  sword.userData.setGlow(0);
  return sword;
}
