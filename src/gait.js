import * as THREE from 'three';
import { BODY, PACE, SIZE } from './figure.js';
import { groundAt } from './world.js';
import { TRUNK, createFrame, lengthOf, sample } from './moves/clips.js';

/**
 * Procedural human gait.
 *
 * Feet drive the legs: a stance foot is locked to a spot in the world and rolls heel -> flat ->
 * ball while the body passes over it; a swing foot flies to where the body is going to be. Hip and
 * knee come from two-bone IK, so feet don't skate and adapt to slopes. The pelvis, spine and arms
 * follow the same clock using curves from gait literature.
 *
 * Leg phase p runs 0..1 per stride: 0 = foot contact, `duty` = toe-off. The right leg is half a
 * stride behind the left.
 */
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const { clamp, lerp, smoothstep, damp } = THREE.MathUtils;
const LEG = BODY.thigh + BODY.shank;
// The foot in world lengths; the leg stays in the figure's own, see SIZE.
const FOOT = { ballZ: BODY.ballZ * SIZE, heelZ: BODY.heelZ * SIZE, ankleHeight: BODY.ankleHeight * SIZE };

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const wave = (phase, peak) => Math.cos(TAU * (phase - peak));

/** drift: direction of travel relative to where the body faces; 0 = forwards, pi = backwards. */
export function gaitParams(worldSpeed, turnRate = 0, drift = 0) {
  const speed = worldSpeed / PACE; // the numbers below are for the size it was modelled at
  // People break into a run near Froude number v^2/(g*leg) = 0.5, about 2.6 m/s at that size.
  const run = smoothstep(speed, 2.5, 3.6);
  const walkCadence = 0.8 * Math.pow(Math.max(speed, 0.5) / 1.8, 0.6);
  const sprint = smoothstep(speed, 4, 7); // faster running: quicker steps, less time on the ground
  const turning = 1 + Math.abs(turnRate) * lerp(0.22, 0, smoothstep(speed, 0.5, 2.5)); // quick steps to turn
  const cadence = (1 / PACE) * lerp(lerp(1.2, walkCadence, smoothstep(speed, 0, 0.9)) * turning, lerp(1.15, 1.5, sprint), run)
    * (1 + Math.abs(Math.sin(drift)) + 0.15 * Math.max(-Math.cos(drift), 0)); // strides/s; shorter steps sideways and back
  const duty = lerp(0.62 - 0.03 * smoothstep(speed, 1.8, 2.5), lerp(0.34, 0.27, sprint), run); // share of the stride spent on the ground
  const lead = lerp(lerp(0.41, 0.37, run), 0.5, Math.abs(Math.sin(drift))); // share of the stance spent with the foot ahead of the hip
  return { run, cadence, duty, lead };
}

// Quick turns take the feet round with the body instead of leaving them planted: a little sliding,
// but the legs never twist or stretch behind.
const CARRY_FROM = 1; // rad/s where that begins
const CARRY_FULL = 3.5; // and where the feet turn entirely with the body

/** run, strafe: recordings to use instead of what's made here, see moves/attacks.js. */
export function createGait(figure, { run: recordedRun, strafe: recordedStrafe } = {}) {
  const { root, joints, pose } = figure;
  const legs = [['L', 1, 0], ['R', -1, 0.5]].map(([side, sign, offset]) => ({
    side, sign, offset,
    swinging: false,
    liftPhase: 0, liftPitch: 0,
    from: { x: 0, z: 0, yaw: 0 },
    foot: {
      x: root.position.x + Math.cos(root.rotation.y) * sign * 0.15 * SIZE,
      z: root.position.z - Math.sin(root.rotation.y) * sign * 0.15 * SIZE,
      yaw: root.rotation.y + sign * 0.15,
    }, // point under the ankle
    pitch: 0, // + = heel raised, - = toes raised
    lift: 0,
    heelCarry: 0, // heel height left over from an attack, eased out
    plan: null, // where an attack is sending this foot
    groundY: null, // ground under the foot last frame
    stepUp: 0, // eases the foot over steps instead of popping
    toeBend: 1, // toes stay flat while the heel rises, then relax in the air
    ankle: new THREE.Vector3(),
    footQuat: new THREE.Quaternion(),
    knee: null, // where the knee pointed at the end of the last clip, if another follows
    slack: 0, // rad; further than a foot may usually turn out, left over from a clip and eased off
    settle: null, // for a moment after a clip: where it left the foot, and for how long
    laid: [recordedRun, recordedStrafe].map(() => ({ pole: new THREE.Vector3(), toes: new THREE.Quaternion(), ground: null, step: 0 })), // see followCycle()
    clip: null, // while it follows one: where it came from, where the knee points and how the toes lie
  }));

  let phase = 0;
  let amount = 0; // 0 standing .. 1 full gait
  let drop = 0;
  let sideSlope = 0;
  let runStyle = 0; // smoothed `run`, so arms don't snap between gaits
  let time = 0;
  let carry = 0; // 0..1, how much of the body's turning the feet follow
  let lastYaw = root.rotation.y;
  let drift = 0; // see gaitParams()
  let onward = 1; // cosine of drift, smoothed: 1 forwards, 0 sideways, -1 backwards

  // --- Recorded running and strafing: laid over what's made here, which keeps the same time underneath ---
  const cycles = [recordedRun, recordedStrafe].map((recorded) => recorded && createCycle(recorded));
  const [running, strafing] = cycles;

  function createCycle({ clip, contact, back, duty, sideways }) {
    const frame = createFrame();
    const length = lengthOf(clip);
    const covered = (time) => (sideways ? sample(clip, time, frame).position.x : sample(clip, time, frame).travel);
    const from = covered(0);
    const stride = covered(length) - from; // in the figure's own lengths
    const pace = (stride * SIZE) / length; // m/s it was recorded at
    // The hips surge and slow within a stride, while the game moves a body evenly. Leaving that out
    // would make the feet slide, so the whole body is shifted by it.
    const surge = (time) => covered(time) - from - (stride * time) / length;
    let middle = 0;
    for (let i = 0; i < 20; i++) middle += surge((length * i) / 20) / 20;
    return {
      frame, duty,
      weight: 0, // 0..1, how much of it shows
      way: 1, // -1: played backwards
      along: new THREE.Vector3(sideways ? 1 : 0, 0, sideways ? 0 : 1), // where it goes, in the body's space
      time: 0,
      shift: 0,
      reach: 1, // how long the steps are, compared with the recording
      /** Strides a second: slower than it was recorded, the steps get shorter too. */
      cadence: (speed) => Math.pow(Math.max(speed, 0.1) / pace, speed < pace ? 0.4 : 1) / length,
      update(at, speed, cadence) {
        this.time = THREE.MathUtils.euclideanModulo(this.way > 0 ? contact + at * length : back - at * length, length);
        this.shift = surge(this.time) - middle; // samples the frame too
        this.reach = clamp(speed / (cadence * stride * SIZE), 0.3, 1.2);
      },
      /** The phase that it would be at the same moment in, going this way. */
      phaseFor: (way, time) => THREE.MathUtils.euclideanModulo((way > 0 ? time - contact : back - time) / length, 1),
      /** Turn a point of the recording into one of the body's space, for steps of the length and direction wanted. */
      place(out, { x, y, z }) {
        const { along, shift, reach } = this;
        if (!sideways) return out.set(x, y, (z + shift) * reach);
        const far = (x - frame.position.x + shift) * reach;
        return out.set(along.x * far, y, along.z * far + z + frame.travel);
      },
      placeHips(out) {
        const { x, y } = frame.position;
        const far = this.shift * this.reach;
        return sideways ? out.set(this.along.x * far, y, this.along.z * far + frame.travel) : out.set(x, y, far);
      },
    };
  }

  /** How much of each recording to show, given how the body moves. */
  const course = new THREE.Vector3();
  function weighCycles(dt, motion, run, off) {
    if (running) {
      running.weight = off ? 0 : damp(running.weight, run * smoothstep(onward, 0.6, 0.95), 9, dt);
      if (running.weight < 0.005) running.weight = 0;
    }
    if (!strafing) return;
    const across = Math.sin(drift);
    const wanted = motion.square ? 0 : smoothstep(Math.abs(across), 0.35, 0.68) * smoothstep(motion.speed / PACE, 0.05, 0.4) * (1 - run);
    if (wanted > 0) {
      const way = Math.sign(across);
      if (way !== strafing.way) {
        if (strafing.weight > 0.05) phase = strafing.phaseFor(way, strafing.time); // carry on from the same pose
        strafing.way = way;
      }
      course.set(across, 0, Math.cos(drift)).multiplyScalar(way);
      strafing.along.lerp(course, strafing.weight ? 1 - Math.exp(-12 * dt) : 1).normalize();
    }
    strafing.weight = off ? 0 : damp(strafing.weight, wanted, 9, dt);
    if (strafing.weight < 0.005) strafing.weight = 0;
  }

  // Ease a foot from where the gait has put it to where the recording does.
  const runAnkle = new THREE.Vector3();
  const runFoot = new THREE.Quaternion();
  const tip = new THREE.Quaternion();
  function followCycle(leg, cycle, run, dt) {
    const { weight } = cycle;
    const { ankle, knee, foot, toes } = cycle.frame.legs[leg.side];
    root.localToWorld(cycle.place(runAnkle, ankle));
    runFoot.copy(root.quaternion).multiply(foot);
    heading.set(0, 0, 1).applyQuaternion(runFoot).setY(0).normalize();
    const { x: fx, z: fz } = heading;
    const ground = heightAt(runAnkle.x, runAnkle.z);
    if (run.ground !== null && Math.abs(run.ground - ground) > 0.08) run.step += run.ground - ground; // eased, like stepUp
    run.ground = ground;
    run.step = damp(run.step, 0, 16, dt);
    runAnkle.y += ground - bodyY + run.step;
    // On a slope, a foot near the ground lies along it.
    const rise = heightAt(runAnkle.x + fx * FOOT.ballZ, runAnkle.z + fz * FOOT.ballZ)
      - heightAt(runAnkle.x - fx * FOOT.heelZ, runAnkle.z - fz * FOOT.heelZ);
    const slope = Math.abs(rise) > 0.15 ? 0 : Math.atan2(rise, FOOT.ballZ + FOOT.heelZ);
    const near = 1 - smoothstep(ankle.y, BODY.ankleHeight * 1.5, BODY.ankleHeight * 4);
    runFoot.premultiply(tip.setFromAxisAngle(heading.set(fz, 0, -fx), -slope * near));
    leg.ankle.lerp(runAnkle, weight);
    leg.footQuat.slerp(runFoot, weight);
    run.pole.copy(knee).applyQuaternion(root.quaternion);
    run.toes.copy(toes);
  }

  function poseCycle(cycle) {
    const { frame, weight } = cycle;
    joints.pelvis.position.lerp(cycle.placeHips(runAnkle), weight);
    TRUNK.forEach((name, i) => joints[name].quaternion.slerp(frame.turns[i], weight));
  }

  // Where this foot belongs `ahead` seconds from now, given how the body is moving.
  function placement(leg, motion, ahead, forward, out) {
    const { position, yaw, speed } = motion;
    const turnRate = motion.turnRate * (1 - carry); // what's carried needs no planning ahead
    const course = yaw + drift + turnRate * ahead * 0.5;
    const facing = yaw + turnRate * ahead;
    const along = facing + drift;
    // Feet stay further apart going sideways, so they close up instead of crossing.
    const lateral = SIZE * leg.sign * lerp(0.15, lerp(0.085, 0.29, Math.abs(Math.sin(drift))), amount);
    out.x = position.x + Math.sin(course) * speed * ahead + Math.sin(along) * forward + Math.cos(facing) * lateral;
    out.z = position.z + Math.cos(course) * speed * ahead + Math.cos(along) * forward - Math.sin(facing) * lateral;
    out.yaw = facing + leg.sign * lerp(0.15, 0.09, amount);
    return out;
  }

  // Ground under a foot. Past the edge of whatever the body stands on, the foot stays level.
  let bodyY = root.position.y;
  function heightAt(x, z) {
    const h = groundAt(x, z, bodyY);
    return Math.abs(h - bodyY) > 0.6 ? bodyY : h;
  }

  const spot = {};
  // How far a foot is from its standing position; above 1 it's worth taking a step to fix.
  function misplacement(leg, motion) {
    placement(leg, motion, 0, 0, spot);
    return Math.max(
      Math.hypot(leg.foot.x - spot.x, leg.foot.z - spot.z) / (0.08 * SIZE),
      Math.abs(wrapAngle(leg.foot.yaw - spot.yaw)) / 0.35,
    );
  }

  function stancePitch(u, run) {
    const strike = lerp(20, 5, run) * (1 - smoothstep(u, 0, lerp(0.16, 0.25, run)));
    const start = lerp(0.48, 0.42, run);
    const rise = lerp(66, 64, run) * Math.pow(clamp((u - start) / (1 - start), 0, 1), 1.5);
    // Only walking forwards rolls from heel to toe; otherwise feet are set down nearly flat.
    return (rise - strike) * DEG * amount * lerp(0.3, 1, Math.max(onward, 0));
  }

  function stepLeg(leg, motion, gait, moving) {
    const { run, cadence, duty, lead } = gait;
    const p = (phase + leg.offset) % 1;
    const forward = (motion.speed * duty * lead) / cadence;

    if (leg.swinging && p < leg.liftPhase) {
      leg.swinging = false;
      placement(leg, motion, 0, forward, leg.foot);
    } else if (!leg.swinging && moving && p >= duty) {
      leg.swinging = true;
      leg.liftPhase = p;
      leg.liftPitch = leg.pitch;
      Object.assign(leg.from, leg.foot);
    }

    if (leg.swinging) {
      const t = (p - leg.liftPhase) / (1 - leg.liftPhase);
      placement(leg, motion, (1 - p) / cadence, forward, spot);
      const s = t * t * (3 - 2 * t);
      leg.foot.x = lerp(leg.from.x, spot.x, s);
      leg.foot.z = lerp(leg.from.z, spot.z, s);
      leg.foot.yaw = leg.from.yaw + wrapAngle(spot.yaw - leg.from.yaw) * s;

      const stepSize = Math.hypot(spot.x - leg.from.x, spot.z - leg.from.z) / SIZE
        + Math.abs(wrapAngle(spot.yaw - leg.from.yaw)) * 0.4;
      const arc = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 1.3);
      leg.lift = SIZE * arc * lerp(0.085, 0.42, run) * clamp(stepSize / 0.4, 0, 1);

      const toeUp = lerp(20, 5, run) * DEG * amount * onward;
      leg.toeBend = 1 - smoothstep(t, 0, 0.3);
      leg.pitch = leg.liftPitch * (1 - smoothstep(t, 0, 0.7))
        + run * 40 * DEG * Math.sin(Math.PI * clamp(t / 0.75, 0, 1))
        - toeUp * smoothstep(t, 0.55, 1);
    } else {
      leg.lift = 0;
      leg.toeBend = 1;
      leg.pitch = stancePitch(clamp(p / duty, 0, 1), run) + leg.heelCarry;

      // The leg can only twist so far over a planted foot; past that, pivot on the ball.
      const twist = wrapAngle(leg.foot.yaw - motion.yaw);
      const allowed = clamp(twist, -0.55 - leg.slack, 0.55 + leg.slack);
      if (twist !== allowed) pivotOnBall(leg.foot, motion.yaw + allowed);
    }
  }

  function carryRound(spot, center, angle) {
    const dx = spot.x - center.x;
    const dz = spot.z - center.z;
    spot.x = center.x + dx * Math.cos(angle) + dz * Math.sin(angle);
    spot.z = center.z + dz * Math.cos(angle) - dx * Math.sin(angle);
    spot.yaw += angle;
  }

  // Pull a foot in when a sudden change of speed or direction has left it somewhere a leg
  // shouldn't go: across the other one, far out to the side, or a long way off.
  function keepUnderBody(leg, motion, gait, dt) {
    const dx = leg.foot.x - motion.position.x;
    const dz = leg.foot.z - motion.position.z;
    const sin = Math.sin(motion.yaw);
    const cos = Math.cos(motion.yaw);
    const ahead = dx * sin + dz * cos;
    const out = leg.sign * (dx * cos - dz * sin);
    const sideways = Math.abs(Math.sin(drift));
    const stride = clamp((motion.speed * gait.duty * 0.68) / gait.cadence, 0.2 * SIZE, 0.85 * SIZE);
    const ease = 1 - Math.exp(-22 * dt);
    const a = ahead + (clamp(ahead, -stride, stride) - ahead) * ease;
    const o = out + (clamp(out, SIZE * lerp(0.03, -0.1, sideways), SIZE * lerp(0.24, 0.75, sideways)) - out) * ease;
    leg.foot.x = motion.position.x + sin * a + cos * o * leg.sign;
    leg.foot.z = motion.position.z + cos * a - sin * o * leg.sign;
  }

  function pivotOnBall(foot, yaw) {
    foot.x += (Math.sin(foot.yaw) - Math.sin(yaw)) * FOOT.ballZ;
    foot.z += (Math.cos(foot.yaw) - Math.cos(yaw)) * FOOT.ballZ;
    foot.yaw = yaw;
  }

  // --- Attack footwork: one foot steps through, the other drives off its ball ---
  const MAX_TRAIL = 0.72 * SIZE; // how far behind the body a foot can stay before it drags
  function planFoot(leg, motion, action) {
    const { step, stance } = action.attack;
    const airborne = leg.swinging;
    const begin = (from, to, target) => {
      leg.plan = { from, to, target, start: { ...leg.foot }, pitch: leg.pitch, lift: leg.lift };
    };
    leg.plan = null;
    leg.startPitch = leg.pitch;
    leg.landed = -1;
    if (stance) {
      if (airborne) begin(0, 0.16, stance[leg.side]);
      return;
    }
    if (step.foot === leg.side) {
      begin(airborne ? 0 : step.from, step.to, step);
      return;
    }
    // The supporting foot stays put unless it's in the air or somewhere it can't support from.
    const dx = (leg.foot.x - motion.position.x) / SIZE;
    const dz = (leg.foot.z - motion.position.z) / SIZE;
    const forward = dx * Math.sin(motion.yaw) + dz * Math.cos(motion.yaw);
    const outward = leg.sign * (dx * Math.cos(motion.yaw) - dz * Math.sin(motion.yaw));
    if (airborne || forward < -0.3 || forward > 0.55 || outward < 0.05 || outward > 0.35) {
      begin(0, 0.14, { z: 0.05, x: 0.15, yaw: 15 });
    }
  }

  // In a held stance the feet shuffle round, one at a time, to stay under a turning body.
  function keepStance(leg, motion, action) {
    const target = action.attack.stance[leg.side];
    const left = action.travelAt(action.time + 0.18) - action.travelAt(action.time) + target.z * SIZE;
    const side = leg.sign * target.x * SIZE;
    const x = motion.position.x + Math.sin(motion.yaw) * left + Math.cos(motion.yaw) * side;
    const z = motion.position.z + Math.cos(motion.yaw) * left - Math.sin(motion.yaw) * side;
    const turn = wrapAngle(motion.yaw + leg.sign * target.yaw * DEG - leg.foot.yaw);
    return Math.max(Math.hypot(leg.foot.x - x, leg.foot.z - z) / (0.12 * SIZE), Math.abs(turn) / 0.35);
  }

  function stepLegInAttack(leg, motion, action) {
    const { time, attack } = action;
    if (attack.stance && !leg.plan && legs.every((l) => !l.plan)) {
      const other = legs.find((l) => l !== leg);
      const off = keepStance(leg, motion, action);
      if (off > 1 && off >= keepStance(other, motion, action)) {
        leg.plan = {
          from: time, to: time + 0.18, target: attack.stance[leg.side],
          start: { ...leg.foot }, pitch: leg.pitch, lift: 0,
        };
      }
    }
    const { plan } = leg;
    leg.heelCarry = 0;
    if (plan && time >= plan.from) {
      const t = clamp((time - plan.from) / (plan.to - plan.from), 0, 1);
      const s = t * t * (3 - 2 * t);
      const left = action.travelAt(Math.max(plan.to, time)) - action.travelAt(time) + plan.target.z * SIZE;
      const side = leg.sign * plan.target.x * SIZE;
      const sin = Math.sin(motion.yaw);
      const cos = Math.cos(motion.yaw);
      const x = motion.position.x + sin * left + cos * side;
      const z = motion.position.z + cos * left - sin * side;
      const yaw = motion.yaw + leg.sign * plan.target.yaw * DEG;
      leg.foot.x = lerp(plan.start.x, x, s);
      leg.foot.z = lerp(plan.start.z, z, s);
      leg.foot.yaw = plan.start.yaw + wrapAngle(yaw - plan.start.yaw) * s;
      leg.lift = plan.lift * (1 - s) + Math.sin(Math.PI * t) * 0.1 * SIZE;
      // Push off the toes, land on the heel, then roll flat.
      leg.pitch = plan.pitch * (1 - s) + (Math.sin(Math.PI * Math.min(t * 1.5, 1)) * 30 - 10 * smoothstep(t, 0.6, 1)) * DEG;
      leg.toeBend = 1 - s;
      leg.swinging = t < 1;
      if (!leg.swinging) {
        leg.plan = null;
        leg.lift = 0;
        leg.toeBend = 1;
        leg.startPitch = leg.pitch;
        leg.landed = time;
      }
      return;
    }
    leg.swinging = false;
    leg.lift = 0;
    if (attack.stance) {
      leg.pitch = damp(leg.pitch, attack.stance[leg.side].heel * DEG, 12, action.dt);
      return;
    }
    if (attack.step.foot === leg.side) {
      if (!plan) leg.pitch = leg.startPitch * (1 - smoothstep(time, leg.landed, leg.landed + 0.07));
      return;
    }
    const { heel, from = attack.keys[0].at, to = attack.keys.at(-1).at, settle } = attack.drive;
    // If this foot only just came down, let it settle before it pushes.
    const drive = smoothstep(time, from, to) * (leg.landed < 0 ? 1 : smoothstep(time, leg.landed, leg.landed + 0.14));
    const lower = settle ? 1 - 0.8 * smoothstep(time, ...settle) : 1;
    const before = from > 0 ? leg.startPitch * (1 - smoothstep(time, 0, from)) : leg.startPitch;
    leg.pitch = lerp(before, heel * DEG, drive) * lower;
    const yaw = motion.yaw + leg.sign * attack.drive.yaw * DEG;
    const turn = wrapAngle(yaw - leg.foot.yaw);
    pivotOnBall(leg.foot, leg.foot.yaw + turn * (1 - Math.exp(-14 * drive * action.dt)));
    // In a long lunge the back foot is dragged along on its toes.
    const trail = (motion.position.x - leg.foot.x) * Math.sin(motion.yaw)
      + (motion.position.z - leg.foot.z) * Math.cos(motion.yaw);
    if (trail > MAX_TRAIL) {
      leg.foot.x += Math.sin(motion.yaw) * (trail - MAX_TRAIL);
      leg.foot.z += Math.cos(motion.yaw) * (trail - MAX_TRAIL);
    }
  }

  // --- Recorded footwork: both feet go where the clip has them ---
  const soleDown = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const target = new THREE.Vector3();
  const facingFoot = new THREE.Quaternion();
  /**
   * frame: see moves/clips.js. arrived: 0..1, from where the feet were when it began to where the clip
   * has them. level: feet follow the ground; without, they keep to the body's own space.
   */
  function followClip(leg, { legs: recorded }, arrived, level = true) {
    const { ankle, knee, foot, toes } = recorded[leg.side];
    leg.clip ??= { ankle: leg.ankle.clone(), foot: leg.footQuat.clone(), knee: leg.knee, pole: new THREE.Vector3(), toes: new THREE.Quaternion() };
    const { clip } = leg;
    root.updateMatrixWorld();
    root.localToWorld(target.copy(ankle));
    const ground = level ? heightAt(target.x, target.z) : bodyY;
    if (level) target.y += ground - bodyY;
    const far = clip.ankle.distanceTo(target);
    leg.ankle.lerpVectors(clip.ankle, target, arrived);
    if (level) leg.ankle.y += Math.sin(Math.PI * arrived) * Math.min(far * 0.25, 0.07 * SIZE); // picked up, not dragged
    facingFoot.copy(root.quaternion).multiply(foot);
    leg.footQuat.copy(clip.foot).slerp(facingFoot, arrived);
    clip.pole.copy(knee).applyQuaternion(root.quaternion);
    clip.knee ??= heading.set(Math.sin(leg.foot.yaw), 0, Math.cos(leg.foot.yaw)).clone();
    clip.pole.lerp(clip.knee, 1 - arrived).normalize();
    clip.toes.identity().slerp(toes, arrived);

    // Kept up to date for whatever moves the feet next.
    heading.set(0, 0, 1).applyQuaternion(leg.footQuat);
    const { x, y, z } = heading;
    if (Math.hypot(x, z) > 0.2) leg.foot.yaw = Math.atan2(x, z);
    leg.pitch = clamp(-Math.asin(clamp(y, -1, 1)), -30 * DEG, 66 * DEG);
    const pivot = leg.pitch > 0 ? FOOT.ballZ : -FOOT.heelZ;
    const along = pivot + FOOT.ankleHeight * Math.sin(leg.pitch) - pivot * Math.cos(leg.pitch);
    leg.foot.x = leg.ankle.x - Math.sin(leg.foot.yaw) * along;
    leg.foot.z = leg.ankle.z - Math.cos(leg.foot.yaw) * along;
    soleDown.set(0, -FOOT.ankleHeight, pivot).applyQuaternion(leg.footQuat).add(leg.ankle);
    const above = soleDown.y - ground;
    leg.swinging = above > 0.06;
    leg.lift = 0;
    leg.toeBend = 1;
    leg.plan = null;
    leg.groundY = ground;
    leg.stepUp = Math.max(above, 0);
    leg.slack = Math.max(Math.abs(wrapAngle(leg.foot.yaw - root.rotation.y)) - 0.55, 0);
  }

  // The walk has its own idea of where a foot belongs: ease over to it instead of jumping there.
  const SETTLE = 0.3; // s
  function letGo(leg, clip = leg.clip) {
    leg.settle = { time: 0, ankle: leg.ankle.clone(), foot: leg.footQuat.clone(), knee: clip.pole.clone(), toes: clip.toes.clone() };
    leg.clip = null;
    leg.swinging = false;
    leg.stepUp = 0;
  }
  function settleFoot(leg, dt) {
    const { settle } = leg;
    if (!settle) return;
    settle.time += dt;
    const t = smoothstep(settle.time, 0, SETTLE);
    if (t >= 1) {
      leg.settle = null;
      return;
    }
    const far = settle.ankle.distanceTo(leg.ankle);
    leg.ankle.lerpVectors(settle.ankle, leg.ankle, t).y += Math.sin(Math.PI * t) * Math.min(far * 0.25, 0.06 * SIZE);
    facingFoot.copy(leg.footQuat);
    leg.footQuat.copy(settle.foot).slerp(facingFoot, t);
    settle.weight = 1 - t;
  }

  // Ankle position and foot orientation from the ground contact, rolling over heel or ball.
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  function placeFoot(leg, dt) {
    const { x, z, yaw } = leg.foot;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const groundY = heightAt(x, z);
    if (leg.groundY !== null && Math.abs(leg.groundY - groundY) > 0.08) leg.stepUp += leg.groundY - groundY;
    leg.groundY = groundY;
    leg.stepUp = damp(leg.stepUp, 0, 16, dt);
    let ballY = heightAt(x + fx * FOOT.ballZ, z + fz * FOOT.ballZ);
    let heelY = heightAt(x - fx * FOOT.heelZ, z - fz * FOOT.heelZ);
    // Half over the edge of a step: stay level rather than tipping.
    if (Math.abs(ballY - heelY) > 0.15) ballY = heelY = groundY;
    ballY += leg.stepUp;
    heelY += leg.stepUp;
    const slope = Math.atan2(ballY - heelY, FOOT.ballZ + FOOT.heelZ);
    const angle = leg.pitch - slope;
    const onBall = leg.pitch > 0;
    const pivotZ = onBall ? FOOT.ballZ : -FOOT.heelZ;
    const along = pivotZ + FOOT.ankleHeight * Math.sin(angle) - pivotZ * Math.cos(angle);
    const up = FOOT.ankleHeight * Math.cos(angle) + pivotZ * Math.sin(angle);
    leg.ankle.set(x + fx * along, (onBall ? ballY : heelY) + leg.lift + up, z + fz * along);
    leg.footQuat.setFromEuler(euler.set(angle, yaw, 0));
  }

  function poseTrunk(motion) {
    const run = runStyle;
    const w = amount;
    const p = phase;
    const stand = 1 - w;
    const breath = Math.sin(time * 1.6);
    const sway = Math.sin(time * 0.55) * stand;

    // Walking vaults over a straight leg (highest mid-stance); running bounces (lowest mid-stance).
    // A heavy walk: the weight drops onto each foot just after it lands, and is hauled up again.
    const bob = lerp(-0.034 * wave(2 * p, 0.12) - 0.011 * wave(4 * p, 0.24), -0.055 * wave(2 * p, 0.36), run);
    joints.pelvis.position.set(
      lerp(0.045, 0.012, run) * wave(p, 0.31) * w + sway * 0.025,
      BODY.ankleHeight + LEG * 0.999 + (bob - lerp(0.042, 0.08, run)) * w,
      0,
    );

    const list = lerp(5.5, 5, run) * wave(p, 0.16) * w + sideSlope; // swing-side hip dips
    const turn = -lerp(5, 7, run) * wave(p, 0) * w * onward; // leading hip goes forward
    const tilt = lerp(4, 8, run) * w * onward;
    joints.pelvis.rotation.set(tilt * DEG, turn * DEG, list * DEG);

    // The spine undoes the pelvis and carries the shoulders the other way.
    const counter = lerp(9, 15, run) * wave(p, 0) * w * onward;
    const flexL = -2 * w + 1 * stand;
    const nod = 2.2 * wave(2 * p, 0.2) * (1 - run); // the chest gives a little after each step
    const flexT = (lerp(2, 4, run) + nod) * w + breath * 0.8;
    pose('lumbar', flexL, list * 0.6 + sway * 1.5, counter * 0.35);
    pose('thorax', flexT, list * 0.5, counter * 0.65);

    // Head stays level and looks ahead.
    const totalFlex = tilt + flexL + flexT;
    const totalTurn = turn + counter;
    pose('neck', -totalFlex * 0.5, -list * 0.05, -totalTurn * 0.55);
    pose('head', -totalFlex * 0.5, 0, -totalTurn * 0.45);

    for (const leg of legs) {
      // Each arm swings with the opposite leg; the elbow folds as the arm comes forward.
      const swing = -wave(p + leg.offset, 0.03) * onward;
      const lag = -wave(p + leg.offset, 0.1);
      const s = leg.side;
      const armed = figure.weapon?.inHand && figure.weapon.side === s;
      const effort = clamp(motion.speed / (1.8 * PACE), 0, 1.3) * (armed ? 0.6 : 1);
      pose(`clavicle${s}`, swing * lerp(3, 6, run) * w, breath * 0.6 + run * 2);
      pose(
        `shoulder${s}`,
        lerp(2, lerp(-4, -12, run) + swing * lerp(17 * effort, 33, run), w),
        lerp(6, lerp(5, 12, run), w) + breath * 0.4,
        lerp(-6, lerp(-8, -22, run), w),
      );
      pose(`elbow${s}`, lerp(12, lerp(20 + lag * 9, 88 + lag * 14, run), w));
      pose(`wrist${s}`, 4 + lag * 4 * w, 0);
      pose(`fingers${s}`, armed ? 80 : lerp(18, 45, run));
      pose(`fingertips${s}`, armed ? 95 : lerp(25, 60, run));
    }
  }

  // Sink into the hips and knees: loading a jump (arms thrown back) or absorbing a landing.
  function crouch(depth, armsBack) {
    joints.pelvis.position.y -= 0.36 * depth;
    joints.pelvis.position.z -= 0.09 * depth;
    joints.pelvis.rotation.x += 22 * DEG * depth;
    joints.lumbar.rotation.x += 10 * DEG * depth;
    joints.thorax.rotation.x += 8 * DEG * depth;
    joints.neck.rotation.x -= 16 * DEG * depth;
    joints.head.rotation.x -= 10 * DEG * depth;
    for (const { side, sign } of legs) {
      joints[`shoulder${side}`].rotation.x += (55 * armsBack - 22 * (1 - armsBack)) * DEG * depth;
      joints[`shoulder${side}`].rotation.z += sign * 14 * DEG * depth;
      joints[`elbow${side}`].rotation.x -= 14 * DEG * depth;
    }
  }

  const hipPos = new THREE.Vector3();
  function settlePelvis(dt) {
    // Sink just enough for grounded legs to reach their feet (long strides, downhill).
    root.updateMatrixWorld(true);
    let need = 0;
    for (const leg of legs) {
      if (leg.swinging) continue;
      joints[`hip${leg.side}`].getWorldPosition(hipPos);
      const flat = Math.hypot(hipPos.x - leg.ankle.x, hipPos.z - leg.ankle.z) / SIZE;
      const reach = Math.sqrt(Math.max((LEG * 0.997) ** 2 - flat * flat, 0.5));
      need = Math.max(need, (hipPos.y - leg.ankle.y) / SIZE - reach);
    }
    drop = damp(drop, Math.min(need, 0.35), 18, dt);
    joints.pelvis.position.y -= drop;
    root.updateMatrixWorld(true);
  }

  const inv = new THREE.Quaternion();
  const toAnkle = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const bend = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0);
  const ankleEuler = new THREE.Euler();

  function solveLeg(leg, bodyYaw) {
    const hip = joints[`hip${leg.side}`];
    const knee = joints[`knee${leg.side}`];
    hip.getWorldPosition(hipPos);
    joints.pelvis.getWorldQuaternion(inv).invert();
    toAnkle.copy(leg.ankle).sub(hipPos).applyQuaternion(inv).divideScalar(SIZE);

    // Ease into full extension instead of snapping the knee straight.
    let d = toAnkle.length();
    toAnkle.divideScalar(-d); // now points ankle -> hip
    const soft = LEG * 0.988;
    const range = LEG * 0.9998 - soft;
    if (d > soft) d = soft + range * (1 - Math.exp(-(d - soft) / range));

    const cosKnee = (d * d - BODY.thigh ** 2 - BODY.shank ** 2) / (2 * BODY.thigh * BODY.shank);
    const flex = Math.min(Math.acos(clamp(cosKnee, -1, 1)), 140 * DEG);
    const thighOffset = Math.atan2(BODY.shank * Math.sin(flex), BODY.thigh + BODY.shank * Math.cos(flex));

    // The knee points between where the body and the foot are facing.
    const facing = bodyYaw + wrapAngle(leg.foot.yaw - bodyYaw) * 0.5;
    if (leg.clip) pole.copy(leg.clip.pole).applyQuaternion(inv);
    else {
      pole.set(Math.sin(facing), 0, Math.cos(facing));
      if (leg.settle) pole.lerp(leg.settle.knee, leg.settle.weight).normalize();
      cycles.forEach((cycle, i) => { if (cycle?.weight) pole.lerp(leg.laid[i].pole, cycle.weight).normalize(); });
      pole.applyQuaternion(inv);
    }
    xAxis.crossVectors(toAnkle, pole).normalize();
    zAxis.crossVectors(xAxis, toAnkle);
    hip.quaternion.setFromRotationMatrix(basis.makeBasis(xAxis, toAnkle, zAxis))
      .multiply(bend.setFromAxisAngle(X, -thighOffset));
    pose(`knee${leg.side}`, flex / DEG);

    // The ankle takes up whatever is left to put the foot at its ground angle.
    knee.updateWorldMatrix(true, false);
    knee.getWorldQuaternion(inv).invert().multiply(leg.footQuat);
    if (leg.clip) {
      joints[`ankle${leg.side}`].quaternion.copy(inv);
      joints[`toes${leg.side}`].quaternion.copy(leg.clip.toes);
      return;
    }
    ankleEuler.setFromQuaternion(inv);
    pose(`ankle${leg.side}`, -ankleEuler.x / DEG, leg.sign * ankleEuler.z / DEG, leg.sign * ankleEuler.y / DEG);

    pose(`toes${leg.side}`, Math.max(leg.pitch, 0) / DEG * leg.toeBend);
    if (leg.settle) { // past what pose() allows, a clip may have turned them further
      joints[`ankle${leg.side}`].quaternion.slerp(inv, leg.settle.weight);
      joints[`toes${leg.side}`].quaternion.slerp(leg.settle.toes, leg.settle.weight);
    }
    cycles.forEach((cycle, i) => {
      if (!cycle?.weight) return;
      joints[`ankle${leg.side}`].quaternion.slerp(inv, cycle.weight);
      joints[`toes${leg.side}`].quaternion.slerp(leg.laid[i].toes, cycle.weight);
    });
  }

  /**
   * motion: { position, yaw, speed, turnRate } of the body on the ground.
   * Optional: drift, see gaitParams(); crouch (0..1) and armsBack (0..1), see crouch().
   * action: the attack in progress, if any (see combat.js). It directs the feet while it's
   * `committed`, and its pose is laid over the gait's before the legs are solved.
   */
  let attackId = 0;
  function update(dt, motion, action = null) {
    if (dt <= 0) return;
    time += dt;
    bodyY = motion.position.y;
    drift = motion.drift ?? 0;
    onward = damp(onward, Math.cos(drift), 10, dt);
    const gait = gaitParams(motion.speed, clamp(motion.turnRate, -4, 4), drift);
    amount = damp(amount, smoothstep(motion.speed / PACE, 0.05, 1.4), 9, dt);
    runStyle = damp(runStyle, gait.run, 6, dt);
    const shown = cycles.findIndex((cycle) => cycle?.weight > 0.5);
    weighCycles(dt, motion, gait.run, action?.committed);
    for (const cycle of cycles) {
      if (!cycle?.weight) continue;
      gait.cadence = lerp(gait.cadence, cycle.cadence(motion.speed), cycle.weight);
      gait.duty = lerp(gait.duty, cycle.duty, cycle.weight);
    }

    // Hitch the uphill hip when standing or walking across a slope.
    const across = 0.3 * SIZE;
    const cx = Math.cos(motion.yaw) * across;
    const cz = -Math.sin(motion.yaw) * across;
    const { x, z } = motion.position;
    const cross = Math.atan2(heightAt(x + cx, z + cz) - heightAt(x - cx, z - cz), 2 * across);
    sideSlope = damp(sideSlope, clamp((cross / DEG) * 0.6, -8, 8), 6, dt);

    const midStep = legs.some((leg) => leg.swinging);
    const attacking = action?.committed;
    const moving = !attacking && (motion.speed > 0.05 || midStep || legs.some((leg) => misplacement(leg, motion) > 1));
    if (moving) {
      // From a standstill, begin at toe-off so there's no wait before the first step.
      // Lead with whichever foot is further from where it should be.
      if (!midStep && amount < 0.05) {
        phase = misplacement(legs[1], motion) > misplacement(legs[0], motion) ? (gait.duty + 0.5) % 1 : gait.duty;
      } else {
        phase = (phase + gait.cadence * dt) % 1;
      }
    }

    if (attacking && action.id !== attackId) {
      attackId = action.id;
      for (const leg of legs) {
        const wasClip = leg.clip ?? (leg.laid[shown] ?? null);
        leg.knee = wasClip && action.attack.clip ? wasClip.pole.clone() : null;
        leg.clip = null; // from here on, not from where the last one began
        if (action.attack.clip) leg.settle = null;
        else {
          if (wasClip) letGo(leg, wasClip);
          planFoot(leg, motion, action);
        }
      }
    } else if (!attacking && attackId) {
      attackId = 0;
      for (const leg of legs) {
        leg.heelCarry = leg.pitch;
        if (leg.clip) letGo(leg);
      }
    }

    const turned = wrapAngle(motion.yaw - lastYaw);
    lastYaw = motion.yaw;
    carry = attacking ? 0 : smoothstep(Math.abs(turned) / dt, CARRY_FROM, CARRY_FULL);

    const clip = attacking && action.attack.clip;
    if (clip) sample(clip, action.attack.clipAt(action.time), action.frame);
    root.updateMatrixWorld();
    for (const cycle of cycles) if (cycle?.weight) cycle.update(phase, motion.speed, gait.cadence);
    for (const leg of legs) {
      if (clip) {
        followClip(leg, action.frame, action.arrived);
        continue;
      }
      leg.slack = damp(leg.slack, 0, 5, dt);
      if (carry > 0) {
        carryRound(leg.foot, motion.position, turned * carry);
        carryRound(leg.from, motion.position, turned * carry);
      }
      if (attacking) {
        stepLegInAttack(leg, motion, action);
      } else {
        leg.heelCarry = damp(leg.heelCarry, 0, 10, dt);
        stepLeg(leg, motion, gait, moving);
        keepUnderBody(leg, motion, gait, dt);
      }
      placeFoot(leg, dt);
      settleFoot(leg, dt);
      cycles.forEach((cycle, i) => {
        if (cycle?.weight) followCycle(leg, cycle, leg.laid[i], dt);
        else leg.laid[i].ground = null;
      });
    }
    poseTrunk(motion);
    for (const cycle of cycles) if (cycle?.weight) poseCycle(cycle);
    if (motion.crouch) crouch(motion.crouch, motion.armsBack);
    action?.applyPose();
    settlePelvis(dt);
    for (const leg of legs) solveLeg(leg, motion.yaw);
  }

  /** Take over again after a jump or climb, with the feet wherever they are now. */
  function land(motion, leadSide) {
    const ankle = new THREE.Vector3();
    drift = motion.drift ?? 0;
    onward = Math.cos(drift);
    const { duty, run } = gaitParams(motion.speed);
    if (running) running.weight = run * smoothstep(onward, 0.6, 0.95);
    if (strafing) strafing.weight = 0;
    phase = leadSide === 'L' ? 0.02 : 0.52;
    amount = smoothstep(motion.speed / PACE, 0.05, 1.4);
    drop = 0;
    attackId = 0;
    carry = 0;
    lastYaw = motion.yaw;
    root.updateMatrixWorld(true);
    for (const leg of legs) {
      joints[`ankle${leg.side}`].getWorldPosition(ankle);
      const p = (phase + leg.offset) % 1;
      leg.ankle.copy(ankle);
      joints[`ankle${leg.side}`].getWorldQuaternion(leg.footQuat);
      leg.clip = null;
      leg.settle = null;
      for (const laid of leg.laid) Object.assign(laid, { ground: null, step: 0 });
      Object.assign(leg.foot, { x: ankle.x, z: ankle.z, yaw: motion.yaw + leg.sign * 0.12 });
      Object.assign(leg.from, leg.foot);
      leg.swinging = p >= duty;
      leg.liftPhase = p;
      Object.assign(leg, { pitch: 0, liftPitch: 0, lift: 0, heelCarry: 0, plan: null, toeBend: 1, groundY: null, stepUp: 0 });
    }
  }

  /** Pose the legs from a clip alone, with the body lying or kneeling anywhere. For fall.js. */
  function poseLegs(frame) {
    bodyY = root.position.y;
    for (const leg of legs) {
      followClip(leg, frame, 1, false);
      solveLeg(leg, root.rotation.y);
    }
  }

  return {
    update, land, legs, solveLeg, poseLegs,
    /** 0..1: how far a strafe has the hips turned side on. */
    get sideOn() { return strafing?.weight ?? 0; },
    get drop() { return drop; },
  };
}
