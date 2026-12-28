import * as THREE from 'three';
import { STEP, collide, findLedge, groundAt } from './world.js';
import { createFall } from './fall.js';
import { pickStagger } from './stagger.js';
import { getTerrainHeight } from './world/terrain.js';
import { createGait, wrapAngle } from './gait.js';
import { createCombat } from './combat.js';
import { createBlend } from './blend.js';
import { createClimb, HANG } from './climb.js';
import { poseAirborne } from './airborne.js';

const WALK_SPEED = 2.4; // a brisk walk at this size, just under where people break into a run
const RUN_SPEED = 6.5;
const ACCELERATION = 7;
const BRAKING = 10;
const WALL_BRAKING = 35;
const MAX_TURN_RATE = 4.2; // rad/s
const RADIUS = 0.36;

// The jump is designed by its shape: how high, and how long to get there. Gravity and take-off
// speed follow from that.
const JUMP_HEIGHT = 1.25;
const TIME_TO_APEX = 0.42;
const GRAVITY = (2 * JUMP_HEIGHT) / TIME_TO_APEX ** 2;
const JUMP_SPEED = (2 * JUMP_HEIGHT) / TIME_TO_APEX;
const FALL_GRAVITY = 1.55; // come down faster than you went up
const CUT_GRAVITY = 2.4; // letting go of the button early makes a lower jump
const MAX_FALL_SPEED = 16;
const WINDUP = 0.09; // crouch before leaving the ground (less when running)
const COYOTE_TIME = 0.12; // you can still jump this long after running off an edge
const JUMP_BUFFER = 0.15; // a press this long before landing still counts
const AIR_ACCELERATION = 4;
const AIR_TURN_RATE = 1.8;
const REGRAB_DELAY = 0.6; // after letting go of a ledge

const SPACING = 0.8; // between the middles of two bodies
const { clamp, damp, smoothstep } = THREE.MathUtils;

/**
 * A body that walks, fights, jumps and climbs. `input` can be a person's or a mob's.
 *   attackSpeed   1 = as animated
 *   bodies        others to bump into, each with a `position` (its own entry is skipped)
 */
export function createPlayer(figure, input, spawn = { x: 0, z: 0, yaw: 0 }, { attackSpeed = 1, bodies = [] } = {}) {
  const { root } = figure;
  root.position.set(spawn.x, getTerrainHeight(spawn.x, spawn.z), spawn.z);
  root.rotation.set(0, spawn.yaw ?? 0, 0, 'YXZ');
  const gait = createGait(figure);
  const combat = createCombat(figure, gait, () => input.held('attack'));
  const climb = createClimb(figure, gait);
  const blend = createBlend(figure);
  const fall = createFall(figure);
  const motion = {
    position: root.position, yaw: root.rotation.y, speed: 0, turnRate: 0, accel: 0, crouch: 0, armsBack: 0,
  };

  let mode = 'ground'; // 'ground' | 'air' | 'climb' | 'dead'
  let doomed = null; // the fatal blow, until the body is on the ground to fall over
  let velocityY = 0;
  let groundY = null; // ground under the body last frame; null = not on it
  let stepUp = 0; // eases the body over steps instead of popping
  let sincePress = Infinity; // jump button
  let sinceGround = 0;
  let sinceLetGo = Infinity;
  let windup = -1; // counts up while crouching to jump; -1 = not jumping
  let jumped = false;
  let landing = { time: Infinity, depth: 0 };
  const air = { stage: 0, running: 0, lead: 'R' };

  input.onPress?.('attack', (hold) => { if (mode === 'ground' && windup < 0) combat.press(hold); });
  input.onPress?.('jump', () => { sincePress = 0; });

  // Input is relative to where the camera is looking.
  function readStick(cameraYaw) {
    const ahead = input.held('forward') - input.held('back');
    const right = input.held('right') - input.held('left');
    if (!ahead && !right) return null;
    return cameraYaw + Math.PI + Math.atan2(-right, ahead);
  }

  function takeOff(speedY) {
    mode = 'air';
    groundY = null;
    velocityY = speedY;
    windup = -1;
    motion.crouch = 0;
    combat.cancel();
    // Push off the foot that's down; the other one leads.
    const swinging = gait.legs.find((leg) => leg.swinging);
    air.lead = swinging?.side ?? 'R';
    air.running = smoothstep(motion.speed, 1.5, 4);
    air.stage = speedY > 0 ? 0 : 0.5;
    blend.capture(speedY > 0 ? 0.13 : 0.25);
  }

  function touchDown() {
    const impact = -velocityY;
    mode = 'ground';
    velocityY = 0;
    jumped = false;
    // Running out of a landing spreads the impact over the next steps, so sink less.
    landing = { time: 0, depth: clamp(impact / 9, 0.15, 1) * (1 - 0.5 * smoothstep(motion.speed, 1.5, 4)) };
    motion.speed *= 1 - 0.3 * smoothstep(impact, 6, 13);
    motion.accel = 0;
    gait.land(motion, air.lead);
    blend.capture(0.1);
  }

  function keepApart(p, limit) {
    let bumped = false;
    for (const { position } of bodies) {
      if (position === p || Math.abs(position.y - p.y) > 2) continue;
      const dx = p.x - position.x;
      const dz = p.z - position.z;
      const distance = Math.hypot(dx, dz) || 1e-6;
      const depth = SPACING - distance;
      if (depth <= 0) continue;
      const push = Math.min(depth, limit) / distance;
      p.x += dx * push;
      p.z += dz * push;
      bumped = true;
    }
    return bumped;
  }

  // The body turns towards the input and always travels the way it faces, so changes of
  // direction become curved paths.
  function steer(dt, heading, action) {
    const grounded = mode === 'ground';
    const turnLimit = grounded ? MAX_TURN_RATE : AIR_TURN_RATE;
    let wantedSpeed = 0;
    let wantedTurn = 0;
    if (heading !== null) {
      const diff = wrapAngle(heading - motion.yaw);
      wantedTurn = clamp(diff * 6, -turnLimit, turnLimit);
      // Slow down for corners; turn on the spot for anything sharper than ~100 degrees.
      wantedSpeed = (input.pace?.() ?? (input.held('run') ? RUN_SPEED : WALK_SPEED)) * clamp(1.15 - Math.abs(diff) / 1.6, 0, 1);
    }
    if (action?.committed) {
      // The attack moves the body; you can still aim during the wind-up, or for a whole charge.
      wantedSpeed = 0;
      motion.speed = 0;
      const { rate, until } = action.attack.aim ?? { rate: MAX_TURN_RATE, until: action.attack.keys[0].at };
      wantedTurn = action.time > until ? 0 : clamp(wantedTurn, -rate, rate);
    }

    const before = motion.speed;
    if (grounded) motion.speed += clamp(wantedSpeed - before, -BRAKING * dt, ACCELERATION * dt);
    else if (heading !== null) motion.speed += clamp(wantedSpeed - before, -AIR_ACCELERATION * dt, AIR_ACCELERATION * dt);
    motion.turnRate = damp(motion.turnRate, wantedTurn, 12, dt);
    motion.yaw += motion.turnRate * dt;

    const p = root.position;
    const { x, z } = p;
    const distance = motion.speed * dt + (action?.committed ? action.advance : 0);
    p.x = x + Math.sin(motion.yaw) * distance;
    p.z = z + Math.cos(motion.yaw) * distance;
    // Dropping off an edge leaves you right against the wall: ease out from it.
    const bumped = keepApart(p, grounded ? Infinity : 4 * dt);
    const hit = collide(p, { x, z }, RADIUS, grounded ? Infinity : 4 * dt) || bumped;
    // Use the distance really covered forwards, so legs don't keep striding against a wall.
    if (hit) {
      const covered = ((p.x - x) * Math.sin(motion.yaw) + (p.z - z) * Math.cos(motion.yaw)) / dt;
      // Not all in one frame, or the leg in mid-stride snaps back.
      motion.speed = clamp(covered, Math.max(before - WALL_BRAKING * dt, 0), motion.speed);
    }
    motion.accel = damp(motion.accel, (motion.speed - before) / dt, 15, dt);
    root.rotation.y = motion.yaw;
  }

  function updateGround(dt, heading) {
    combat.update(dt * attackSpeed, motion.speed);
    const { action } = combat;
    const p = root.position;
    if (groundY === null) {
      groundY = p.y;
      stepUp = 0;
    }
    p.y = groundY; // collide from where the body really stands, not from the eased height
    steer(dt, heading, action);

    const ground = groundAt(p.x, p.z, p.y);
    if (p.y - ground > STEP) {
      takeOff(0); // walked off an edge
      sinceGround = 0;
      poseAirborne(figure, air);
      return;
    }
    // Slopes are followed exactly; only sudden steps are eased.
    if (Math.abs(ground - groundY) > 0.08) stepUp += groundY - ground;
    groundY = ground;
    stepUp = damp(stepUp, 0, 14, dt);
    p.y = ground + stepUp;

    if (windup < 0 && sincePress < JUMP_BUFFER && !action?.committed) {
      windup = 0;
      sincePress = Infinity;
    }
    if (windup >= 0) {
      windup += dt;
      const running = smoothstep(motion.speed, 1.5, 4);
      const length = WINDUP * (1 - 0.45 * running);
      motion.crouch = smoothstep(windup, 0, length) * (0.8 - 0.4 * running);
      motion.armsBack = 1;
      if (windup >= length) {
        jumped = true;
        takeOff(JUMP_SPEED);
        poseAirborne(figure, air);
        return;
      }
    } else {
      // Knees and hips soak up a landing quickly and give it back slowly.
      landing.time += dt;
      const { time, depth } = landing;
      motion.crouch = depth * smoothstep(time, -0.03, 0.09) * (1 - smoothstep(time, 0.1, 0.24 + 0.22 * depth));
      motion.armsBack = 0;
    }
    gait.update(dt, motion, action);
  }

  function updateAir(dt, heading) {
    sinceGround += dt;
    if (!jumped && sinceGround < COYOTE_TIME && sincePress < JUMP_BUFFER) {
      jumped = true;
      sincePress = Infinity;
      takeOff(JUMP_SPEED);
    }

    let gravity = GRAVITY;
    if (velocityY <= 0) gravity *= FALL_GRAVITY;
    else if (!input.held('jump')) gravity *= CUT_GRAVITY;
    const before = velocityY;
    velocityY = Math.max(velocityY - gravity * dt, -MAX_FALL_SPEED);
    root.position.y += ((before + velocityY) / 2) * dt;
    steer(dt, heading, null);

    const p = root.position;
    if (sinceLetGo > REGRAB_DELAY && !doomed) {
      const ledge = findLedge(p, motion.yaw);
      const below = ledge ? ledge.y - p.y : Infinity;
      if (below <= HANG && below > 1.6) {
        mode = 'climb';
        jumped = false;
        motion.speed = 0;
        motion.turnRate = 0;
        climb.begin(ledge, p, motion.yaw);
        figure.stow(true);
        blend.capture(0.16);
        climb.update(dt, false);
        return;
      }
    }

    const ground = groundAt(p.x, p.z, p.y);
    if (velocityY <= 0 && p.y <= ground) {
      p.y = ground;
      touchDown();
      gait.update(dt, motion);
      return;
    }
    const stage = clamp(0.5 - velocityY / (2 * JUMP_SPEED), 0, 1.1);
    air.stage = damp(air.stage, stage, 25, dt);
    poseAirborne(figure, air);
  }

  function updateClimb(dt, heading) {
    // Towards the wall (or jump) climbs, away from it lets go.
    const towards = heading === null ? 0 : Math.cos(heading - climb.ledge.yaw);
    if (!climb.climbing && towards < -0.5) {
      motion.yaw = root.rotation.y;
      sinceLetGo = 0;
      sinceGround = Infinity;
      takeOff(0);
      figure.stow(false);
      poseAirborne(figure, air);
      return;
    }
    const wantsUp = towards > 0.5 || sincePress < JUMP_BUFFER || input.held('jump');
    const done = climb.update(dt, wantsUp);
    motion.yaw = root.rotation.y;
    if (!done) return;
    mode = 'ground';
    sincePress = Infinity;
    root.position.y = climb.ledge.y;
    landing.time = Infinity;
    motion.crouch = 0;
    gait.land(motion, 'R');
    figure.stow(false);
    blend.capture(0.2);
  }

  /** Take a blow. yaw: the way it travels; twist and heavy: see stagger.js. Only shows on the ground. */
  function stagger({ yaw, twist, heavy }) {
    if (mode !== 'ground') return;
    windup = -1;
    sincePress = Infinity;
    landing.time = Infinity;
    motion.speed = 0;
    combat.interrupt(pickStagger(Math.cos(yaw - motion.yaw) < 0, twist, heavy));
  }

  function die(blow) {
    doomed = blow;
    if (mode === 'climb') { // lose the grip
      motion.yaw = root.rotation.y;
      sinceGround = Infinity;
      takeOff(0);
      figure.stow(false);
    }
  }

  function collapse() {
    mode = 'dead';
    combat.cancel();
    Object.assign(motion, { speed: 0, turnRate: 0, accel: 0, crouch: 0 });
    blend.capture(0.3);
    fall.begin(Math.cos(doomed.yaw - motion.yaw) > 0);
  }

  function update(dt, cameraYaw) {
    if (dt <= 0) return;
    if (doomed && mode === 'ground') collapse();
    if (mode === 'dead') {
      fall.update(dt);
      blend.apply(dt);
      figure.updateWeapon(dt);
      figure.weapon?.object.userData.setGlow?.(0);
      return;
    }
    sincePress += dt;
    sinceLetGo += dt;
    const heading = readStick(cameraYaw);
    if (mode === 'ground') updateGround(dt, heading);
    else if (mode === 'air') updateAir(dt, heading);
    else updateClimb(dt, heading);
    blend.apply(dt);
    figure.updateWeapon(dt);
    figure.weapon?.object.userData.setGlow?.(combat.charge);
  }

  /** Put the figure somewhere else, standing still. */
  function teleport(x, z, yaw, y = Infinity) {
    root.position.set(x, groundAt(x, z, y), z);
    root.rotation.set(0, yaw, 0);
    doomed = null;
    Object.assign(motion, { yaw, speed: 0, turnRate: 0, accel: 0, crouch: 0 });
    mode = 'ground';
    groundY = null;
    velocityY = 0;
    windup = -1;
    jumped = false;
    landing.time = Infinity;
    combat.cancel();
    figure.stow(false);
    gait.land(motion, 'R');
  }

  return {
    position: root.position, motion, gait, combat, climb, update, teleport, stagger, die,
    get dead() { return doomed !== null; },
    get mode() { return mode; },
  };
}
