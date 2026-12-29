import * as THREE from 'three';

let reflections = null; // the same for everything

/** What shiny things reflect. Steel and water are mostly that, and the world has no sky to speak of: give them a clouded night. */
export function createReflections(renderer) {
  if (reflections) return reflections;
  const sky = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 at;
        void main() {
          vec3 d = normalize(at);
          vec3 above = mix(vec3(0.62, 0.68, 0.76), vec3(0.2, 0.24, 0.31), smoothstep(0.0, 0.8, d.y));
          vec3 below = vec3(0.075, 0.08, 0.055);
          vec3 light = mix(below, above, smoothstep(-0.06, 0.05, d.y));
          light += vec3(2.6, 2.7, 2.9) * smoothstep(0.86, 0.97, dot(d, normalize(vec3(0.5, 0.75, 0.42)))); // where the sun is
          gl_FragColor = vec4(light * vec3(0.2, 0.24, 0.27), 1.0); // at night
        }`,
    }),
  );
  sky.add(dome);
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(sky, 0.02);
  generator.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  reflections = texture;
  return texture;
}
