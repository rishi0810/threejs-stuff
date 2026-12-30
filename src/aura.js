import * as THREE from 'three';
import {
  Bezier, ColorOverLife, ColorRange, ConstantValue, Gradient, IntervalValue, ParticleSystem, PiecewiseBezier,
  RenderMode, SizeOverLife, Vector3, Vector4,
} from 'three.quarks';
import { glowTexture } from './sparks.js';

/**
 * A faint light around a blade: a sheath of soft glows that goes with it, and a few wisps that come
 * loose and hang in the air behind a swing.
 */
const COLOR = [1, 0.27, 0.22]; // light red, once it's added to what's behind it
// around: how far from the middle of the blade they start, across its thickness and its width.
const SHEATH = { rate: 90, life: [0.5, 0.9], size: [0.26, 0.42], alpha: [0.1, 0.17], around: [0.04, 0.15], rise: [0, 0.03] };
const WISPS = { rate: 26, life: [0.5, 1.1], size: [0.03, 0.075], alpha: [0.35, 0.7], around: [0.07, 0.17], rise: [0.05, 0.2] };

let texture = null; // the same for every aura

/** Anywhere along a blade, and drifting outwards. More of them near its edges, or it would hide them. */
class BladeEmitter {
  type = 'blade';
  constructor(blade, around) { Object.assign(this, { blade, around }); }
  update() {}
  initialize(p) {
    const angle = Math.random() * Math.PI * 2;
    const out = Math.sqrt(Math.random());
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    p.position.set(x * out * this.around[0], y * out * this.around[1], this.blade.start + Math.random() * this.blade.length);
    p.velocity.set(x, y, 0.4).multiplyScalar(p.startSpeed);
  }
  toJSON() { return { type: this.type }; }
  clone() { return new BladeEmitter(this.blade, this.around); }
}

/** batches: the BatchedRenderer that draws it. sword: with userData.blade, in a scene already. It goes when the sword does. */
export function createAura(batches, sword) {
  const { blade } = sword.userData;
  texture ??= glowTexture();
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const systems = [[SHEATH, false], [WISPS, true]].map(([{ rate, life, size, alpha, around, rise }, worldSpace]) => {
    const system = new ParticleSystem({
      looping: true,
      duration: 1,
      worldSpace,
      startLife: new IntervalValue(...life),
      startSpeed: new IntervalValue(...rise),
      startSize: new IntervalValue(...size),
      startColor: new ColorRange(new Vector4(...COLOR, alpha[0]), new Vector4(...COLOR, alpha[1])),
      emissionOverTime: new ConstantValue(rate),
      shape: new BladeEmitter(blade, around),
      material,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.7, 1, 1, 0.8), 0]])),
        new ColorOverLife(new Gradient([[new Vector3(1, 1, 1), 0], [new Vector3(1, 1, 1), 1]], [[0, 0], [1, 0.35], [1, 0.6], [0, 1]])),
      ],
    });
    sword.add(system.emitter);
    batches.addSystem(system);
    return system;
  });

  return {
    /** Let it die away. */
    fade() { for (const system of systems) system.endEmit(); },
    dispose() {
      for (const system of systems) system.dispose();
      material.dispose();
    },
  };
}
