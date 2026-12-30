import * as THREE from 'three';
import {
  ApplyForce, BatchedRenderer, Bezier, ColorOverLife, ColorRange, ConeEmitter, ConstantValue, Gradient, IntervalValue,
  ParticleSystem, PiecewiseBezier, PointEmitter, RenderMode, SizeOverLife, SpeedOverLife, Vector3, Vector4,
} from 'three.quarks';
import { SIZE } from './figure.js';

/**
 * Sparks where steel meets steel. Every burst is a spray of streaks plus a flash of light.
 * count: streaks. speed: m/s. life: seconds. width: of a streak, m. spread: rad either side.
 * dust: thrown up as well.
 * copies: how many can play at once, if not COPIES.
 * flash: size of the light, in the figure's own lengths. from/to: colours a streak starts with and burns down to.
 */
const KINDS = {
  block: { count: 26, speed: [2, 7], life: [0.18, 0.42], width: [0.009, 0.017], spread: 1.1, flash: 0.55, from: [2.4, 1.15, 0.25], to: [1.5, 0.3, 0.03] },
  parry: { count: 50, speed: [3, 10], life: [0.2, 0.6], width: [0.01, 0.019], spread: 1.25, flash: 1.1, from: [2.6, 1.9, 0.9], to: [1.8, 0.6, 0.08] },
  break: { count: 64, speed: [2, 8], life: [0.25, 0.75], width: [0.01, 0.022], spread: 1.45, flash: 0.9, from: [2.4, 0.85, 0.12], to: [1.4, 0.15, 0.02] },
  scrape: { count: 16, speed: [0.6, 2.9], life: [0.1, 0.36], width: [0.003, 0.006], spread: 0.55, flash: 0.14, from: [2.4, 1.2, 0.3], to: [1.5, 0.3, 0.03], copies: 8 },
  hit: { count: 22, speed: [1.5, 6], life: [0.12, 0.34], width: [0.008, 0.016], spread: 0.8, flash: 0.5, from: [2.3, 0.5, 0.2], to: [0.9, 0.03, 0.01] },
  slam: { count: 40, speed: [2, 8], life: [0.2, 0.5], width: [0.008, 0.017], spread: 1.35, flash: 0.8, from: [2.4, 1.2, 0.3], to: [1.5, 0.3, 0.03], dust: { count: 26, speed: [0.8, 3.4], life: [0.5, 1.3], size: [0.25, 0.7] } },
  critical: { count: 60, speed: [2, 7], life: [0.25, 0.7], width: [0.012, 0.026], spread: 0.9, flash: 1.3, from: [2.2, 0.16, 0.08], to: [0.7, 0.01, 0.01] },
};
const COPIES = 3; // of each burst: replaying one wipes its last sparks, so quick hits take turns
const STREAK = 8; // extra length, in widths
const GRAVITY = 9;
const FORWARD = new THREE.Vector3(0, 0, 1);

export function createSparks(scene) {
  const batches = new BatchedRenderer();
  batches.name = 'sparks';
  scene.add(batches);
  const look = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const streakMaterial = new THREE.MeshBasicMaterial(look);
  const flashMaterial = new THREE.MeshBasicMaterial({ ...look, map: glowTexture() });
  const dustMaterial = new THREE.MeshBasicMaterial({ ...look, blending: THREE.NormalBlending, map: flashMaterial.map });

  function createSystem(settings) {
    const made = new ParticleSystem({
      looping: false,
      duration: 1,
      worldSpace: true,
      emissionOverTime: new ConstantValue(0),
      ...settings,
    });
    made.pause();
    scene.add(made.emitter);
    batches.addSystem(made);
    return made;
  }

  const burstOf = (count) => [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0.01, probability: 1 }];
  const curve = (...points) => new PiecewiseBezier([[new Bezier(...points), 0]]);

  const streaks = ({ count, speed, life, width, spread, from, to }) => createSystem({
    startLife: new IntervalValue(...life),
    startSpeed: new IntervalValue(...speed),
    startSize: new IntervalValue(...width),
    startColor: new ColorRange(new Vector4(1, 1, 1, 1), new Vector4(0.6, 0.6, 0.6, 1)),
    emissionBursts: burstOf(count),
    shape: new ConeEmitter({ radius: 0.02, angle: spread }),
    material: streakMaterial,
    renderMode: RenderMode.StretchedBillBoard,
    rendererEmitterSettings: { speedFactor: 0, lengthFactor: STREAK },
    behaviors: [
      new ApplyForce(new Vector3(0, -1, 0), new ConstantValue(GRAVITY)),
      new SpeedOverLife(curve(1, 0.75, 0.55, 0.45)), // the air slows them
      new SizeOverLife(curve(1, 1, 0.8, 0.2)),
      new ColorOverLife(new Gradient([[new Vector3(...from), 0], [new Vector3(...to), 1]], [[1, 0], [1, 0.6], [0, 1]])),
    ],
  });

  const flash = ({ flash: size, from }) => createSystem({
    startLife: new ConstantValue(0.12),
    startSpeed: new ConstantValue(0),
    startSize: new ConstantValue(size * SIZE),
    startColor: new ColorRange(new Vector4(...from, 1), new Vector4(...from, 1)),
    emissionBursts: burstOf(1),
    shape: new PointEmitter(),
    material: flashMaterial,
    renderMode: RenderMode.BillBoard,
    behaviors: [
      new SizeOverLife(curve(0.5, 1, 1, 1)),
      new ColorOverLife(new Gradient([[new Vector3(1, 1, 1), 0], [new Vector3(1, 1, 1), 1]], [[1, 0], [0, 1]])),
    ],
  });

  const dust = ({ dust: { count, speed, life, size } }) => createSystem({
    startLife: new IntervalValue(...life),
    startSpeed: new IntervalValue(...speed),
    startSize: new IntervalValue(...size),
    startColor: new ColorRange(new Vector4(0.2, 0.15, 0.11, 0.5), new Vector4(0.12, 0.1, 0.08, 0.3)),
    emissionBursts: burstOf(count),
    shape: new ConeEmitter({ radius: 0.15, angle: 1.4 }),
    material: dustMaterial,
    renderMode: RenderMode.BillBoard,
    behaviors: [
      new ApplyForce(new Vector3(0, -1, 0), new ConstantValue(1.2)),
      new SpeedOverLife(curve(1, 0.35, 0.12, 0.05)),
      new SizeOverLife(curve(0.4, 1, 1.4, 1.7)),
      new ColorOverLife(new Gradient([[new Vector3(1, 1, 1), 0], [new Vector3(1, 1, 1), 1]], [[1, 0], [0.6, 0.4], [0, 1]])),
    ],
  });

  const bursts = {};
  for (const [name, kind] of Object.entries(KINDS)) {
    bursts[name] = { next: 0, copies: Array.from({ length: kind.copies ?? COPIES }, () => [streaks(kind), flash(kind), ...(kind.dust ? [dust(kind)] : [])]) };
  }

  /** kind: a name in KINDS. direction: which way the sparks fly, unit length. */
  function burst(kind, point, direction) {
    const pool = bursts[kind];
    for (const system of pool.copies[pool.next]) {
      system.emitter.position.copy(point);
      system.emitter.quaternion.setFromUnitVectors(FORWARD, direction);
      system.emitter.updateMatrixWorld(true);
      system.restart();
    }
    pool.next = (pool.next + 1) % pool.copies.length;
  }

  return { burst, batches, update: (dt) => batches.update(dt) };
}

// A soft round glow, white in the middle.
export function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.2, 'rgba(255, 255, 255, 0.45)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
