import * as THREE from 'three';
import { loadSurface } from './surfaces.js';
import { createTerrainGeometry } from './terrain.js';

/**
 * The ground: stony grass in the open, earth and needles under the firs and on the paths. The
 * textures give the detail; terrain.js still says what colour each place is.
 */
export function createTerrain() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const maps = { grassMap: { value: null }, grassNormal: { value: null }, earthMap: { value: null }, earthNormal: { value: null } };
  const loaded = () => Object.values(maps).every(({ value }) => value);

  material.onBeforeCompile = (shader) => {
    if (!loaded()) return; // plain colours until then
    Object.assign(shader.uniforms, maps);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cover;\nvarying vec2 vCover;\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover;\nvAt = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D grassMap;
        uniform sampler2D grassNormal;
        uniform sampler2D earthMap;
        uniform sampler2D earthNormal;
        varying vec2 vCover;
        varying vec2 vAt;
        const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
        const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
        // Two sizes of the same picture, turned, so that its repeats don't line up.
        vec3 twice(sampler2D map, float tile) {
          return 0.62 * texture2D(map, vAt / tile).rgb + 0.38 * texture2D(map, TURN * vAt / (tile * 2.7)).rgb;
        }`)
      .replace('#include <color_fragment>', `
        // Average brightness of each picture, so that together they leave the ground as bright as it was.
        vec3 grass = twice(grassMap, 7.0) / 0.0737;
        vec3 earth = twice(earthMap, 2.8) / 0.0654;
        // The earth comes through where the grass is dark, which makes for a ragged edge.
        float bare = smoothstep(0.3, 0.7, vCover.x + 0.22 * (1.0 - dot(grass, LUMA)) * (1.0 - abs(2.0 * vCover.x - 1.0)));
        // From far off or high up, only the average: the repeats would show as a grid.
        float far = smoothstep(35.0, 120.0, length(vViewPosition));
        vec3 detail = mix(mix(grass, vec3(1.107, 1.052, 0.175), far), mix(earth, vec3(1.569, 0.888, 0.433), far), bare);
        diffuseColor.rgb = mix(vColor.rgb * dot(detail, LUMA), detail * dot(vColor.rgb, LUMA), vCover.y);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 bump = mix(texture2D(grassNormal, vAt / 7.0).xy, texture2D(earthNormal, vAt / 2.8).xy, bare) * 2.0 - 1.0;
        normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz * 0.8);`);
  };
  material.customProgramCacheKey = () => `ground${loaded()}`;
  const put = (slot, name, options) => loadSurface(name, (texture) => {
    maps[slot].value = texture;
    if (loaded()) material.needsUpdate = true;
  }, options);
  put('grassMap', 'rocky_grass', { color: true });
  put('grassNormal', 'rocky_grass_normal');
  put('earthMap', 'forest_ground', { color: true });
  put('earthNormal', 'forest_ground_normal');

  const terrain = new THREE.Mesh(createTerrainGeometry(), material);
  terrain.name = 'terrain';
  terrain.receiveShadow = true;
  return terrain;
}
