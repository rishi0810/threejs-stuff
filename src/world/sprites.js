import * as THREE from 'three';
import { clock } from './surfaces.js';

const list = (declarations, kind) => Object.entries(declarations).map(([name, type]) => `${kind} ${type} ${name};`).join('\n');

/**
 * Soft pictures that turn to the camera and move by themselves on the graphics card, all in one
 * draw call: smoke, flames, fireflies, mist.
 *   homes     where each belongs, [x, y, z][], relative to the object
 *   place     GLSL. Knows `n` (0, 1, 2...), `clock`, `luck(x)` (random 0..1); edits `at` (world), `size`, `angle`
 *   paint     GLSL. Knows `vAt` (-1..1 across the picture), `grain(p)` (smooth noise); sets gl_FragColor
 *   varyings  { name: type } to hand from one to the other
 *   upright   stands on `at` and only turns about the vertical
 *   glow      adds light instead of covering what's behind it
 */
export function createSprites({ name, homes, place, paint, varyings = {}, upright = false, glow = false, reach = 1 }) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  geometry.setAttribute('home', new THREE.InstancedBufferAttribute(new Float32Array(homes.flat()), 3));
  geometry.setAttribute('n', new THREE.InstancedBufferAttribute(Float32Array.from(homes, (_, i) => i), 1));
  geometry.instanceCount = homes.length;
  geometry.boundingSphere = new THREE.Sphere().setFromPoints(homes.map((home) => new THREE.Vector3(...home)));
  geometry.boundingSphere.radius += reach;

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: !glow,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), clock }, // the clock is shared, not copied
    vertexShader: `
      uniform float clock;
      attribute vec3 home;
      attribute float n;
      varying vec2 vAt;
      ${list(varyings, 'varying')}
      #include <fog_pars_vertex>
      float luck(float x) { return fract(sin(x * 12.99 + 4.1) * 437.5); }
      void main() {
        vAt = position.xy;
        vec3 at = (modelMatrix * vec4(home, 1.0)).xyz;
        vec2 size = vec2(1.0);
        float angle = 0.0;
        ${place}
        vec2 corner = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * (position.xy + vec2(0.0, ${upright ? '1.0' : '0.0'})) * size;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = ${upright ? 'vec3(0.0, 1.0, 0.0)' : 'vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1])'};
        vec4 mvPosition = viewMatrix * vec4(at + right * corner.x + up * corner.y, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float clock;
      varying vec2 vAt;
      ${list(varyings, 'varying')}
      #include <common>
      #include <fog_pars_fragment>
      float grain(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(rand(i), rand(i + vec2(1, 0)), f.x), mix(rand(i + vec2(0, 1)), rand(i + 1.0), f.x), f.y);
      }
      void main() {
        ${paint}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const sprites = new THREE.Mesh(geometry, material);
  sprites.name = name;
  return sprites;
}
