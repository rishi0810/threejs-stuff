import * as THREE from 'three';
import { BODY, PACE, SIZE } from './figure.js';
import { ATTACKS, CHARGE, THRUST } from './attacks.js';
import { RIPOSTE } from './riposte.js';
import { COST } from './stamina.js';
import { STAGGERS } from './stagger.js';
import { makeTrack } from './track.js';
import { TRUNK as JOINTS, createFrame, sample } from './moves/clips.js';

/**
 * Plays the attack string. Press and let go to start; press again during an attack, or just after it, for
 * the next one. Hold instead to charge a thrust, which is let go with the button. Each attack begins from whatever pose the body is in, so any state flows into it.
 */
const DEG = Math.PI / 180;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const RECOVERY = 0.45; // seconds to ease back into the normal stance; also the window to continue
const CARRY_TIME = 0.28; // running momentum bleeds off over this long
const HOLD_TIME = 0.16; // a press longer than this is a hold
const FULL_CHARGE = 1.2; // seconds of holding
const STAND = BODY.ankleHeight + BODY.thigh + BODY.shank;
const SPRINT = 4 * PACE; // m/s, from which an attack comes out of the run

/** Put the figure's upper body in one attack key pose. */
export function applyKey(figure, key) {
  const { joints, pose } = figure;
  const { hips, chest } = key;
  joints.pelvis.position.set(hips.side ?? 0, STAND - hips.drop, hips.forward ?? 0);
  joints.pelvis.quaternion.setFromEuler(new THREE.Euler(hips.lean * DEG, hips.turn * DEG, 0, 'YXZ'));
  pose('lumbar', chest.flex * 0.4, chest.side * 0.4, chest.turn * 0.22);
  pose('thorax', chest.flex * 0.6, chest.side * 0.6, chest.turn * 0.78);
  // Eyes stay on the target while the shoulders turn underneath.
  const gaze = key.gaze ?? 1;
  const turn = -(hips.turn + chest.turn) * 0.9 * gaze;
  const flex = -(hips.lean + chest.flex) * 0.8 * gaze;
  pose('neck', flex * 0.5, -chest.side * 0.5, turn * 0.55);
  pose('head', flex * 0.5, -chest.side * 0.3, turn * 0.45);
  for (const name of ['clavicleR', 'shoulderR', 'elbowR', 'wristR', 'clavicleL', 'shoulderL', 'elbowL', 'wristL']) {
    pose(name, ...(key[name] ?? []));
  }
}

/**
 * moves: the attack string. special: other attacks that can be asked for by name, see press().
 * running: the one that comes out of a run, if any.
 * An attack is either a list of key poses (attacks.js) or a recorded clip (moves/attacks.js).
 */
export function createCombat(figure, gait, stamina, isHeld = () => false, { moves = ATTACKS, special = [], running = null } = {}) {
  const { joints } = figure;
  let action = null;
  let queued = false;
  let queuedHold = false;
  let queuedMove = null;
  let heldFor = 0;
  let count = 0;

  const read = () => ({
    position: joints.pelvis.position.toArray(),
    rotations: JOINTS.map((name) => joints[name].quaternion.toArray()),
  });
  function write({ position, rotations }) {
    joints.pelvis.position.fromArray(position);
    JOINTS.forEach((name, i) => joints[name].quaternion.fromArray(rotations[i]));
  }

  // Key poses become joint rotations once, up front.
  const rest = read();
  const library = new Map([...moves, ...special, CHARGE, THRUST, RIPOSTE, ...STAGGERS].filter((attack) => !attack.clip).map((attack) => [attack, attack.keys.map((key) => {
    applyKey(figure, key);
    return read();
  })]));
  write(rest);

  // index: place in the string, or -1 for charge and thrust. power: 0..1, how far it was charged.
  function begin(attack, speed, power = 0) {
    if (attack.clip) {
      beginClip(attack, speed, power);
      return;
    }
    const index = moves.indexOf(attack);
    const start = read();
    start.position[1] += gait.drop; // the gait takes this off again after the pose is applied
    const frames = [start, ...library.get(attack)];
    const times = [0, ...attack.keys.map((key) => key.at)];
    // Pause at the top of the wind-up and at the end, unless the attack says otherwise.
    const still = new Set([0, ...(attack.still ?? [0, attack.keys.length - 1]).map((key) => key + 1)]);

    const positionTrack = makeTrack(times, frames.map((f) => f.position), still);
    const tracks = JOINTS.map((_, j) => {
      let previous = null;
      const values = frames.map((f) => {
        let q = f.rotations[j];
        // q and -q are the same rotation; keep neighbours on the same side.
        if (previous && q.reduce((sum, v, c) => sum + v * previous[c], 0) < 0) q = q.map((v) => -v);
        previous = q;
        return q;
      });
      return makeTrack(times, values, still);
    });

    const carry = (speed * CARRY_TIME) / 2;
    const { step } = attack;
    const advance = SIZE * (Array.isArray(step?.advance) ? lerp(...step.advance, power) : step?.advance ?? 0);
    const lunge = Math.max(advance - carry * 0.6, Math.min(advance, 0.2 * SIZE));
    const travelAt = (t) => {
      const c = Math.min(t, CARRY_TIME);
      return (step ? lunge * smoothstep(t, step.from, step.to + 0.08) : 0)
        + speed * (c - (c * c) / (2 * CARRY_TIME));
    };

    const position = [0, 0, 0];
    const rotation = [0, 0, 0, 1];
    const blend = new THREE.Quaternion();
    const target = new THREE.Vector3();
    queued = false;
    queuedHold = false;
    queuedMove = null;
    action = {
      id: ++count, index, attack, travelAt, power,
      time: 0, dt: 0, advance: 0, weight: 1, committed: true,
      applyArms() {
        tracks.forEach((track, j) => {
          blend.fromArray(track(action.time, rotation)).normalize();
          joints[JOINTS[j]].quaternion.slerp(blend, action.weight);
        });
      },
      applyPose() {
        target.fromArray(positionTrack(action.time, position));
        joints.pelvis.position.lerp(target, action.weight);
        action.applyArms();
        if (attack === CHARGE) {
          // Strain shows as a fine tremble that grows with the charge.
          const shake = action.power * 0.5 * DEG;
          joints.thorax.rotation.y += Math.sin(action.time * 47) * shake;
          joints.shoulderR.rotation.x += Math.sin(action.time * 61) * shake;
          joints.shoulderL.rotation.x += Math.sin(action.time * 53) * shake;
        }
      },
    };
  }

  // The same for a recorded clip. Its feet are recorded too: see followClip() in gait.js.
  function beginClip(attack, speed, power) {
    const from = read();
    const start = new THREE.Vector3().fromArray(from.position);
    start.y += gait.drop; // as in begin()
    const turns = from.rotations.map((rotation) => new THREE.Quaternion().fromArray(rotation));
    const frame = createFrame();
    const moving = createFrame();
    const origin = sample(attack.clip, attack.clipAt(0), moving).travel;
    const position = new THREE.Vector3();
    const turned = new THREE.Quaternion();
    const travelAt = (t) => {
      const c = Math.min(t, CARRY_TIME);
      return (sample(attack.clip, attack.clipAt(t), moving).travel - origin) * SIZE
        + speed * attack.momentum * (c - (c * c) / (2 * CARRY_TIME))
        - attack.push * (1 - (1 - Math.min(t / 0.3, 1)) ** 2);
    };
    queued = false;
    queuedHold = false;
    queuedMove = null;
    action = {
      id: ++count, index: moves.indexOf(attack), attack, travelAt, power, frame,
      time: 0, dt: 0, advance: 0, weight: 1, committed: true,
      /** 0..1, how far it has got from the pose the body was in to the clip's. */
      get arrived() { return smoothstep(action.time, 0, attack.blend); },
      applyArms() {
        sample(attack.clip, attack.clipAt(action.time), frame);
        const { arrived } = action;
        JOINTS.forEach((name, i) => {
          turned.copy(turns[i]).slerp(frame.turns[i], arrived);
          joints[name].quaternion.slerp(turned, action.weight);
        });
      },
      applyPose() {
        action.applyArms();
        position.lerpVectors(start, frame.position, action.arrived);
        joints.pelvis.position.lerp(position, action.weight);
      },
    };
  }

  /**
   * hold: the caller already knows this press is a hold, so go straight to charging.
   * move: this attack, rather than the next in the string.
   */
  function press(hold = false, move = null) {
    queued = true;
    queuedHold = hold;
    queuedMove = move;
  }

  /** The button is down, but not for long enough to tell a slash from a charge. Letting go settles it. */
  const undecided = () => !queuedHold && !queuedMove && heldFor > 0 && heldFor < HOLD_TIME;

  /** Start the attack that was asked for. False if there's no stamina for it. */
  function next(speed) {
    queued = false;
    if (!stamina.ready()) return false;
    stamina.spend(COST.slash);
    const charge = queuedHold || heldFor >= HOLD_TIME;
    const follow = action ? (action.index + 1) % moves.length : 0;
    const string = running && !action && speed > SPRINT ? running : moves[follow];
    begin(charge ? CHARGE : queuedMove ?? string, speed);
    return true;
  }

  function update(dt, speed) {
    heldFor = isHeld() ? heldFor + dt : 0;
    if (!action) {
      if (queued && !undecided()) next(speed);
      return;
    }
    const before = action.travelAt(action.time);
    action.time += dt;
    action.dt = dt;
    action.advance = action.travelAt(action.time) - before;

    if (action.attack === CHARGE) {
      const drawn = CHARGE.keys[0].at;
      action.power = clamp((action.time - drawn) / (FULL_CHARGE - drawn), 0, 1);
      queued = false;
      if (!isHeld() && action.time >= drawn) {
        stamina.spend(lerp(...COST.thrust, action.power));
        begin(THRUST, 0, action.power);
      }
      return;
    }
    const { end } = action.attack;
    if (action.time < end) return;
    if (queued && !undecided() && next(action.committed ? 0 : speed)) return;
    action.committed = false;
    action.weight = 1 - smoothstep(action.time, end, end + RECOVERY);
    if (action.weight <= 0) action = null;
  }

  /** Drop whatever is going on and play this instead (a stagger, a riposte). */
  function interrupt(reaction, power) {
    begin(reaction, 0, power);
  }

  /** Take back part of the last frame of the attack, for a blade that met something on the way. */
  function rewind(share) {
    action.time -= action.dt * share;
    action.dt *= 1 - share;
    action.applyArms();
  }

  function cancel() {
    action = null;
    queued = false;
  }

  return {
    press, update, interrupt, rewind, cancel,
    get action() { return action; },
    /** 0..1 while charging, and through the thrust until the blade is pulled out. */
    get charge() {
      if (action?.attack === CHARGE) return action.power;
      return action?.attack === THRUST ? action.power * (1 - smoothstep(action.time, 0.15, 0.5)) : 0;
    },
  };
}
