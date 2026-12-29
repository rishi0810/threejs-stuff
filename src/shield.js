import * as THREE from 'three';

export const SHIELD_RADIUS = 0.36;

// Round shield. Origin is where it's strapped to the forearm, its face looks along +X.
export function createShield() {
  const shield = new THREE.Group();
  shield.name = 'shield';
  const wood = new THREE.MeshStandardMaterial({ color: 0x3d4f6b, roughness: 0.75, flatShading: true, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0xa9b4c0, metalness: 0.35, roughness: 0.4, flatShading: true });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb98a3e, metalness: 0.5, roughness: 0.45, flatShading: true });
  const lathe = (profile, material, sides = 20) => {
    const mesh = new THREE.Mesh(
      new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides).rotateZ(-Math.PI / 2),
      material,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    shield.add(mesh);
    return mesh;
  };
  const R = SHIELD_RADIUS;
  lathe([[R, 0], [R * 0.75, 0.035], [R * 0.4, 0.06], [0, 0.07]], wood); // curved face
  lathe([[R * 0.97, -0.014], [R + 0.018, -0.008], [R + 0.018, 0.014], [R * 0.95, 0.022]], steel); // rim
  lathe([[0.095, 0.062], [0.075, 0.095], [0.04, 0.115], [0, 0.12]], steel, 10); // boss
  lathe([[R * 0.62, 0.044], [R * 0.66, 0.058], [R * 0.7, 0.04]], brass); // ring
  return shield;
}
