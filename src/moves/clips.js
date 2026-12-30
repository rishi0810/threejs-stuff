import * as THREE from 'three';
import packed from './clips.json';

/**
 * Recorded motion, made from Mixamo's clips by models/moves.py. It's laid out for the figure like
 * everything else here: in its own lengths (see SIZE in figure.js), with a rotation for every joint.
 *
 * The way the hips travel forwards is kept apart, as `travel`: it moves the whole body, not the pelvis.
 * Feet are points and directions rather than joint angles, so the legs can be solved to reach them.
 */
const FPS = 30;
const LENGTHS = 8;
/** The joints with a rotation of their own, relative to their parent. */
export const TRUNK = ['pelvis', 'lumbar', 'thorax', 'neck', 'head',
  'clavicleR', 'shoulderR', 'elbowR', 'wristR', 'clavicleL', 'shoulderL', 'elbowL', 'wristL'];
// A frame: pelvis x and y, travel, both ankles, the way both knees point, then the rotations of
// TRUNK, both feet (in the body's space) and both sets of toes.
const FEET = { L: 3, R: 6 };
const KNEES = { L: 9, R: 12 };
const TURNS = 15;
const VALUES = TURNS + 4 * (TRUNK.length + 4);

function unpack({ frames, data }) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const values = Float32Array.from(new Int16Array(bytes.buffer), (v) => v / 32767);
  for (let i = 0; i < values.length; i++) if (i % VALUES < TURNS) values[i] *= LENGTHS;
  return { frames, values, length: (frames - 1) / FPS };
}

const clips = Object.fromEntries(Object.entries(packed).map(([name, clip]) => [name, unpack(clip)]));
export const lengthOf = (name) => clips[name].length;

/** One moment of a clip; sample() again to move it on. */
export function createFrame() {
  return {
    position: new THREE.Vector3(), // of the pelvis
    travel: 0,
    turns: TRUNK.map(() => new THREE.Quaternion()),
    legs: Object.fromEntries(['L', 'R'].map((side) => [side, {
      ankle: new THREE.Vector3(), knee: new THREE.Vector3(), foot: new THREE.Quaternion(), toes: new THREE.Quaternion(),
    }])),
  };
}

const next = new THREE.Vector3();
const turn = new THREE.Quaternion();

/** The clip at this many seconds. */
export function sample(name, time, out) {
  const { frames, values } = clips[name];
  const at = THREE.MathUtils.clamp(time * FPS, 0, frames - 1);
  const i = Math.min(Math.floor(at), frames - 2);
  const u = at - i;
  const a = i * VALUES;
  const b = a + VALUES;
  const point = (v, offset) => v.fromArray(values, a + offset).lerp(next.fromArray(values, b + offset), u);
  const rotation = (q, index) => q.fromArray(values, a + TURNS + 4 * index).slerp(turn.fromArray(values, b + TURNS + 4 * index), u);
  point(out.position, 0);
  out.travel = out.position.z;
  out.position.z = 0;
  out.turns.forEach(rotation);
  ['L', 'R'].forEach((side, s) => {
    const leg = out.legs[side];
    point(leg.ankle, FEET[side]);
    point(leg.knee, KNEES[side]).normalize();
    rotation(leg.foot, TRUNK.length + s);
    rotation(leg.toes, TRUNK.length + 2 + s);
  });
  return out;
}
