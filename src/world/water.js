import * as THREE from 'three';
import { createReflections } from '../reflections.js';
import { clock, loadSurface } from './surfaces.js';
import { LAKE, getTerrainHeight } from './terrain.js';

/**
 * The lake's surface. Waves are two copies of one picture of ripples drifting across each other;
 * it gets clearer towards the shore, where the water is shallow.
 */
export function createWater(renderer) {
  const geometry = new THREE.RingGeometry(0.01, LAKE.radius * 1.3, 72, 28).rotateX(-Math.PI / 2);
  const { position } = geometry.attributes;
  const depth = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    depth[i] = LAKE.waterLevel - getTerrainHeight(position.getX(i) + LAKE.x, position.getZ(i) + LAKE.z);
  }
  geometry.setAttribute('depth', new THREE.BufferAttribute(depth, 1));

  const material = new THREE.MeshStandardMaterial({
    color: 0x2f4a55, transparent: true, opacity: 0.9, roughness: 0.16, depthWrite: false,
    envMap: createReflections(renderer), envMapIntensity: 0.7,
  });
  const maps = { ripples: { value: null }, waves: { value: null }, clock };
  material.onBeforeCompile = (shader) => {
    if (!maps.ripples.value || !maps.waves.value) return; // flat until they've loaded
    Object.assign(shader.uniforms, maps);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float depth;\nvarying float vDepth;\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = depth;\nvAt = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D ripples;
        uniform sampler2D waves;
        uniform float clock;
        varying float vDepth;
        varying vec2 vAt;
        // Turned against each other and of different sizes, so that no pattern repeats in sight.
        vec2 rippleA() { return vAt / vec2(9.0, 4.5) + clock * vec2(0.012, 0.03); }
        vec2 rippleB() { return mat2(0.8, 0.6, -0.6, 0.8) * vAt / vec2(14.0, 7.0) - clock * vec2(0.014, 0.018); }`)
      .replace('#include <map_fragment>', `
        vec3 water = mix(texture2D(waves, rippleA()).rgb, texture2D(waves, rippleB()).rgb, 0.5);
        water = mix(vec3(dot(water, vec3(0.3, 0.5, 0.2))), water, 0.5);
        diffuseColor.rgb = water * vec3(0.34, 0.36, 0.33); // a lake under a dark sky, not a blue sea
        diffuseColor.a *= smoothstep(0.0, 0.9, vDepth);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 slope = texture2D(ripples, rippleA()).xy + (texture2D(ripples, rippleB()).xy - 0.5) * mat2(0.8, -0.6, 0.6, 0.8) - 0.5;
        // Far off the ripples are too small to see, and would only glitter.
        slope *= 0.55 / (1.0 + length(vViewPosition) * 0.03);
        normal = normalize((viewMatrix * vec4(slope.x, 1.0, -slope.y, 0.0)).xyz);`);
  };
  material.customProgramCacheKey = () => `water${Boolean(maps.ripples.value && maps.waves.value)}`;
  loadSurface('water_normal', (texture) => { maps.ripples.value = texture; material.needsUpdate = true; });
  loadSurface('water', (texture) => { maps.waves.value = texture; material.needsUpdate = true; }, { color: true });

  const water = new THREE.Mesh(geometry, material);
  water.name = 'lakeWater';
  water.position.set(LAKE.x, LAKE.waterLevel, LAKE.z);
  water.receiveShadow = true;
  return water;
}
