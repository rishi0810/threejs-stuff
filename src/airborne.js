import * as THREE from 'three';
import { BODY } from './figure.js';

/**
 * Body pose in the air, driven by vertical speed rather than by time, so it fits short hops,
 * full jumps and long falls alike. Stage 0 = take-off, 0.5 = top of the arc, 1 = about to land.
 *
 * Standing jump: legs drive straight, tuck at the top, then reach for the ground.
 * Running jump: a leap, with the lead knee driving up and the opposite arm swinging forward.
 */
const DEG = Math.PI / 180;
const { clamp, lerp } = THREE.MathUtils;
const STAND = BODY.ankleHeight + BODY.thigh + BODY.shank;
const STAGES = [0, 0.25, 0.5, 0.8, 1.1];

// Degrees at each stage. "near" is the lead-leg side, "far" the other.
const STANDING = {
  lean: [4, 6, 10, 9, 12],
  nearHip: [4, 30, 54, 44, 30], nearKnee: [6, 40, 78, 56, 33], nearAnkle: [-45, -32, -15, -8, 2],
  farHip: [0, 20, 42, 36, 24], farKnee: [6, 36, 70, 52, 31], farAnkle: [-45, -34, -20, -10, 0],
  nearArm: [75, 112, 74, 45, 35], nearOut: [14, 20, 34, 48, 42], nearElbow: [22, 28, 40, 42, 45],
  farArm: [75, 112, 74, 45, 35], farOut: [14, 20, 34, 48, 42], farElbow: [22, 28, 40, 42, 45],
};
const RUNNING = {
  lean: [6, 6, 8, 10, 12],
  nearHip: [68, 76, 62, 42, 32], nearKnee: [85, 88, 60, 30, 24], nearAnkle: [0, -5, -5, 6, 8],
  farHip: [-20, -17, -5, 14, 6], farKnee: [16, 42, 70, 62, 52], farAnkle: [-45, -36, -25, -12, -6],
  nearArm: [-42, -36, -18, 0, 4], nearOut: [18, 28, 44, 52, 40], nearElbow: [75, 72, 62, 55, 58],
  farArm: [85, 76, 56, 40, 30], farOut: [14, 22, 34, 44, 34], farElbow: [80, 75, 65, 55, 58],
};

function sample(values, stage) {
  let i = 0;
  while (i < STAGES.length - 2 && stage > STAGES[i + 1]) i++;
  const t = clamp((stage - STAGES[i]) / (STAGES[i + 1] - STAGES[i]), 0, 1);
  return lerp(values[i], values[i + 1], t * t * (3 - 2 * t));
}

/** air: { stage, running 0..1, lead: 'L' | 'R' } */
export function poseAirborne(figure, { stage, running, lead }) {
  const { joints, pose } = figure;
  const at = (name) => lerp(sample(STANDING[name], stage), sample(RUNNING[name], stage), running);

  const lean = at('lean');
  joints.pelvis.position.set(0, STAND, 0);
  joints.pelvis.rotation.set(lean * DEG, 0, 0);
  const twist = (lead === 'L' ? 1 : -1) * running * 14 * (1 - clamp(stage, 0, 1)); // chest turns towards the lead leg
  pose('lumbar', lean * 0.4, 0, twist * 0.3);
  pose('thorax', lean * 0.4, 0, twist * 0.7);
  pose('neck', -lean * 0.7, 0, -twist * 0.5);
  pose('head', -lean * 0.6 + stage * 8, 0, -twist * 0.5); // eyes go to the landing spot

  for (const side of ['L', 'R']) {
    const part = side === lead ? 'near' : 'far';
    pose(`hip${side}`, at(`${part}Hip`) + lean, 5, 4);
    pose(`knee${side}`, at(`${part}Knee`));
    pose(`ankle${side}`, at(`${part}Ankle`));
    pose(`toes${side}`, 0);
    const armed = figure.weapon?.inHand && figure.weapon.side === side;
    pose(`clavicle${side}`, 0, 8);
    pose(`shoulder${side}`, at(`${part}Arm`) * (armed ? 0.6 : 1), at(`${part}Out`), -10);
    pose(`elbow${side}`, at(`${part}Elbow`));
    pose(`wrist${side}`, 5);
  }
}
