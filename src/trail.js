import * as THREE from 'three';

/**
 * The smear a fast blade leaves in the air: a crescent along the arc it cut, broad at the blade and
 * drawn out to a thin line at the tip's end of it.
 */
const SAMPLES = 72;
const PER_SAMPLE = 0.06; // rad of the arc between samples, so it stays round however few frames there are
const { clamp } = THREE.MathUtils;

const material = (color, opacity) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: opacity } },
  vertexShader: /* glsl */`
    attribute vec2 smear; // age 0..1, and 0 at the inside edge to 1 at the tip
    varying vec2 vSmear;
    void main() {
      vSmear = smear;
      gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform float opacity;
    varying vec2 vSmear;
    void main() {
      float fresh = 1.0 - vSmear.x;
      float edge = smoothstep(0.0, 0.75, vSmear.y) * (0.55 + 0.45 * smoothstep(0.8, 1.0, vSmear.y));
      float streaks = 0.93 + 0.07 * sin(vSmear.y * 23.0);
      gl_FragColor = vec4(color, opacity * fresh * fresh * edge * streaks);
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
});

/** life: seconds until it has faded. */
export function createTrail(scene, { color = 0xcfdde8, opacity = 0.5, life = 0.13 } = {}) {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(SAMPLES * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const smear = new THREE.BufferAttribute(new Float32Array(SAMPLES * 4), 2).setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let i = 0; i < SAMPLES - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('smear', smear);
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, material(color, opacity));
  mesh.name = 'trail';
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  let samples = []; // newest first: { base, tip, age }
  let last = null; // the blade a frame ago
  let going = false;
  const inner = new THREE.Vector3();

  /** Call every frame. blade: a Line3 from guard to point, or null while there is nothing to show. */
  function update(dt, blade) {
    for (const sample of samples) sample.age += dt;
    samples = samples.filter(({ age }) => age < life);
    if (blade) {
      if (!going) samples = [];
      if (last) {
        const steps = clamp(Math.ceil(turned(last, blade) / PER_SAMPLE), 1, 40);
        for (let i = going ? 1 : 0; i <= steps; i++) {
          const line = between(last, blade, i / steps, new THREE.Line3());
          samples.unshift({ base: line.start, tip: line.end, age: dt * (1 - i / steps) });
        }
        samples.length = Math.min(samples.length, SAMPLES);
      }
      going = Boolean(last);
      last = (last ?? new THREE.Line3()).copy(blade);
    } else {
      going = false;
      last = null;
    }
    mesh.visible = samples.length > 1;
    if (!mesh.visible) return;
    samples.forEach(({ base, tip, age }, i) => {
      const old = age / life;
      inner.lerpVectors(base, tip, 0.4 + 0.55 * old); // it thins towards the tip's path
      positions.setXYZ(i * 2, inner.x, inner.y, inner.z);
      positions.setXYZ(i * 2 + 1, tip.x, tip.y, tip.z);
      smear.setXY(i * 2, old, 0);
      smear.setXY(i * 2 + 1, old, 1);
    });
    positions.needsUpdate = true;
    smear.needsUpdate = true;
    geometry.setDrawRange(0, (samples.length - 1) * 6);
  }

  function dispose() {
    mesh.removeFromParent();
    geometry.dispose();
    mesh.material.dispose();
  }

  return { update, dispose };
}

const one = new THREE.Vector3();
const two = new THREE.Vector3();
const axis = new THREE.Vector3();

/** The angle between two blades. */
export function turned(a, b) {
  return a.delta(one).angleTo(b.delta(two));
}

/** The blade part of the way from a to b, swung round in an arc rather than cutting the corner. */
export function between(a, b, t, out) {
  const length = THREE.MathUtils.lerp(a.distance(), b.distance(), t);
  a.delta(one).normalize();
  b.delta(two).normalize();
  const angle = one.angleTo(two);
  axis.crossVectors(one, two);
  if (axis.lengthSq() < 1e-10) one.lerp(two, t);
  else one.applyAxisAngle(axis.normalize(), angle * t);
  out.start.lerpVectors(a.start, b.start, t);
  out.end.copy(out.start).addScaledVector(one, length);
  return out;
}
