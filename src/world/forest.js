import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TREES } from './scatter.js';
import { loadSurface, shadeLeaves } from './surfaces.js';
import { getTerrainHeight } from './terrain.js';

// How far each version of a tree is used, in metres. Beyond the second it's a flat picture that turns to face you.
const NEAR = 20;
const MIDDLE = 52;
const SHADOWS = 62; // trees further off than this throw none
const OVERVIEW = 40; // from this high up, show them all in the middle version: pictures only work from the side
// The three firs in models/fir.glb: how many of each, their size here, and the height of their pictures.
const KINDS = [
  { name: 'a', share: 0.55, size: 0.72, height: 19 },
  { name: 'b', share: 0.33, size: 0.92, height: 14.2 },
  { name: 'c', share: 0.12, size: 0.92, height: 14.7 },
];

function kindOf(tree) {
  let at = (tree.spin * 7.3) % 1; // as good as random, and the same every time
  return KINDS.findIndex(({ share }) => (at -= share) < 0);
}

/** The woods. They fill in when the model has loaded. */
export function createForest() {
  const forest = new THREE.Group();
  forest.name = 'forest';
  const stands = []; // the trees of one kind
  const inView = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const hidden = { value: new THREE.Vector4() }; // the player's middle, and 1 if trees should make way for them
  forest.userData.update = (camera, player) => {
    camera.updateMatrixWorld();
    inView.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (player) hidden.value.set(player.x, player.y + 1, player.z, 1);
    else hidden.value.w = 0;
    for (const stand of stands) stand(camera, inView);
  };

  new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/fir.glb`).then(({ scene }) => {
    const materials = { leaves: createLeaves(hidden), wood: createWood(hidden) };
    const pictures = createPictures();
    KINDS.forEach((kind, k) => {
      const part = (detail, stuff) => [scene.getObjectByName(`${kind.name}_${detail}_${stuff}`).geometry, materials[stuff]];
      stands.push(createStand(forest, TREES.filter((tree) => kindOf(tree) === k), kind, {
        near: [part('near', 'leaves'), part('near', 'wood')],
        middle: [part('far', 'leaves'), part('far', 'wood')],
        far: [[createCard(k, kind.height), pictures]],
      }));
    });
  }).catch((error) => console.error('The firs did not load; there is no forest to see.', error));
  return forest;
}

/**
 * All trees of one kind. Every frame the ones in view are sorted by distance into three sets of
 * meshes. Shadows always come from the middle version: those meshes also hold, after the trees
 * they show, every other one near enough to throw a shadow into view.
 */
function createStand(forest, trees, { size, height }, parts) {
  const up = new THREE.Vector3(0, 1, 0);
  const placed = trees.map((tree) => {
    const at = new THREE.Vector3(tree.x, getTerrainHeight(tree.x, tree.z) - 0.05, tree.z);
    const s = tree.scale * size;
    const scale = new THREE.Vector3(s, s, s);
    return {
      at,
      turned: new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(up, tree.spin), scale),
      upright: new THREE.Matrix4().compose(at, new THREE.Quaternion(), scale), // for the pictures, which turn by themselves
      color: new THREE.Color(0xc4c8b4).lerp(new THREE.Color(0xf2ecd0), tree.tint),
      bounds: new THREE.Sphere(new THREE.Vector3(at.x, at.y + (height * s) / 2, at.z), height * s * 0.56),
      level: 2,
    };
  });
  const build = ([geometry, material]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, placed.length);
    mesh.setColorAt(0, placed[0].color); // makes room for the colours
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // done here, tree by tree
    mesh.receiveShadow = true;
    mesh.count = 0;
    forest.add(mesh);
    return mesh;
  };
  const levels = [parts.near.map(build), parts.middle.map(build), parts.far.map(build)];
  for (const mesh of levels[2]) mesh.receiveShadow = false;
  let shown = 0;
  let shading = 0;
  for (const mesh of levels[1]) {
    mesh.castShadow = true;
    mesh.onBeforeShadow = () => { mesh.count = shading; };
    mesh.onAfterShadow = () => { mesh.count = shown; };
  }

  function fill(meshes, list, pose) {
    if (!list.length) return;
    for (const { instanceMatrix, instanceColor } of meshes) {
      list.forEach((tree, i) => {
        tree[pose].toArray(instanceMatrix.array, i * 16);
        tree.color.toArray(instanceColor.array, i * 3);
      });
      for (const attribute of [instanceMatrix, instanceColor]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, list.length * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  return (camera, inView) => {
    const overview = camera.position.y > OVERVIEW;
    const lists = [[], [], []];
    const unseen = []; // but their shadows may be
    for (const tree of placed) {
      const distance = tree.at.distanceTo(camera.position);
      // A few metres of slack, so a tree on the line doesn't flicker between two versions.
      if (overview) tree.level = 1;
      else if (distance < NEAR + (tree.level === 0 ? 2 : 0)) tree.level = 0;
      else tree.level = distance < MIDDLE + (tree.level === 1 ? 3 : 0) ? 1 : 2;
      const visible = inView.intersectsSphere(tree.bounds);
      if (visible) lists[tree.level].push(tree);
      if ((overview || distance < SHADOWS) && !(visible && tree.level === 1)) unseen.push(tree);
    }
    shown = lists[1].length;
    shading = shown + unseen.length;
    fill(levels[0], lists[0], 'turned');
    fill(levels[1], [...lists[1], ...unseen], 'turned');
    fill(levels[2], lists[2], 'upright');
    levels.forEach((meshes, i) => { for (const mesh of meshes) mesh.count = lists[i].length; });
  };
}

/** Upright rectangle showing one kind of tree. There are six pictures side by side, two of each. */
function createCard(kind, height) {
  const card = new THREE.PlaneGeometry(height / 2, height).translate(0, height / 2 - 0.1, 0);
  const { uv } = card.attributes;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (kind * 2 + uv.getX(i)) / 6);
  return card;
}

function createPictures() {
  const pictures = new THREE.MeshLambertMaterial({ color: 0xffffff, alphaTest: 0.4, visible: false });
  pictures.color.setScalar(1.9);
  pictures.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x += step(0.5, fract(instanceMatrix[3].x * 3.7)) / 6.0;')
      // Turned about its own trunk to face the camera, and lit as if it were round.
      .replace('#include <beginnormal_vertex>', `
        vec2 facing = normalize(cameraPosition.xz - instanceMatrix[3].xz);
        vec3 across = vec3(facing.y, 0.0, -facing.x);
        vec3 objectNormal = normalize(across * (uv.x * 6.0 - floor(uv.x * 6.0 - 0.001) - 0.5) * 1.6 + vec3(facing.x, 0.0, facing.y) * 0.5 + vec3(0.0, 0.75, 0.0));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = across * position.x + vec3(0.0, position.y, 0.0);');
    shadeLeaves(shader);
  };
  loadSurface('fir_far', (texture) => { pictures.map = texture; pictures.visible = true; pictures.needsUpdate = true; }, { color: true });
  return pictures;
}

/** Let the player be seen through whatever stands between them and the camera. */
function makeWay(shader, hidden, wholeHeight = false) {
  shader.uniforms.hidden = hidden;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec4 hidden;')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (hidden.w > 0.5) {
        vec3 player = (viewMatrix * vec4(hidden.xyz, 1.0)).xyz;
        vec3 here = -vViewPosition;
        ${wholeHeight ? `vec3 up = viewMatrix[1].xyz; // seen from above: a trunk goes from top to bottom, not just in the middle
        player -= up * dot(player, up);
        here -= up * dot(here, up);` : ''}
        float along = dot(here, player) / dot(player, player);
        if (along < 0.93) {
          float aside = length(here - player * along);
          // A fine pattern of holes, closing up towards the edge.
          float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
          if (smoothstep(0.4, 0.75, aside) < grain) discard;
        }
      }`);
}

function createLeaves(hidden) {
  const leaves = new THREE.MeshLambertMaterial({ // no shine: against the light it would turn them silver
    color: 0x2c3a24, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4, visible: false,
  });
  leaves.onBeforeCompile = (shader) => { shadeLeaves(shader); makeWay(shader, hidden); };
  loadSurface('fir_sprays', (texture) => {
    leaves.map = texture;
    leaves.color.set(0xffffff);
    leaves.visible = true; // without the cut-outs they'd be plain rectangles
    leaves.needsUpdate = true;
  }, { color: true, model: true });
  return leaves;
}

function createWood(hidden) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x43372b, roughness: 0.95 });
  wood.onBeforeCompile = (shader) => makeWay(shader, hidden, true);
  loadSurface('fir_bark', (texture) => { wood.map = texture; wood.color.setScalar(1.7); wood.needsUpdate = true; }, { color: true });
  loadSurface('fir_bark_normal', (texture) => { wood.normalMap = texture; wood.needsUpdate = true; });
  return wood;
}
