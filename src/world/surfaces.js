import * as THREE from 'three';

const loader = new THREE.TextureLoader();

/** Seconds, for whatever moves by itself in the world. A shader uniform. */
export const clock = { value: 0 };

/**
 * Repeating texture from public/textures. `use(texture)` runs once it's there, if it ever is.
 * `model`: it belongs to a .glb, whose pictures start at the top instead of the bottom.
 */
export function loadSurface(name, use, { color = false, model = false } = {}) {
  loader.load(`${import.meta.env.BASE_URL}textures/${name}.webp`, (texture) => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    texture.flipY = !model;
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    use(texture);
  }, undefined, () => console.error(`The texture ${name} did not load; that surface stays plain.`));
}

/**
 * Something built, with the pictures `name`, `name`_normal and `name`_arm. `plain` is its colour until
 * they're there, `tint` goes over them after. `tile`: metres in one copy, for geometry with UVs in
 * metres: see inMetres().
 */
function createMasonry(name, { plain, tint, tile = 1 }) {
  const material = new THREE.MeshStandardMaterial({ color: plain, roughness: 0.92 });
  const put = (slot, file, options) => loadSurface(file, (texture) => {
    texture.repeat.setScalar(1 / tile);
    material[slot] = texture;
    if (slot === 'map') material.color.copy(tint);
    if (slot === 'roughnessMap') material.roughness = 1;
    material.needsUpdate = true;
  }, options);
  put('map', name, { color: true });
  put('normalMap', `${name}_normal`);
  put('roughnessMap', `${name}_arm`);
  return material;
}

export const createBrick = () => createMasonry('red_brick', { plain: 0x7a4030, tint: new THREE.Color(0xd8d0cc), tile: 1.5 });
export const createRoofStone = () => createMasonry('stone_roof', { plain: 0x55524a, tint: new THREE.Color().setScalar(1.5), tile: 1.7 });
/** One picture of a whole door: for a box with its own UVs. */
export const createDoorWood = () => createMasonry('door', { plain: 0x5a3018, tint: new THREE.Color().setScalar(1.5) });

/** Give a box UVs in metres, so a texture has the same size on every side. */
export function inMetres(mesh) {
  const { width, height, depth } = mesh.geometry.parameters;
  const { uv } = mesh.geometry.attributes;
  const sides = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
  for (let i = 0; i < uv.count; i++) {
    const [w, h] = sides[Math.floor(i / 4)];
    uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  }
  return mesh;
}

/** For flat cut-out leaves, in onBeforeCompile. */
export function shadeLeaves(shader) {
  shader.fragmentShader = shader.fragmentShader
    // No flipping for back faces: it would turn half the leaves black.
    .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
    // Thin leaves fade out in the smaller versions of the texture; make up for it.
    .replace('#include <alphatest_fragment>', `
      vec2 texel = vMapUv * vec2(textureSize(map, 0));
      diffuseColor.a *= 1.0 + 0.3 * max(0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))), 0.0);
      #include <alphatest_fragment>`);
}
