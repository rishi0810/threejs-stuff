import * as THREE from 'three';
import { PACE, SIZE } from './figure.js';
import { STEP, collide, findLedge, groundAt } from './world.js';
import { COST, createStamina } from './stamina.js';
import { createGuard } from './guard.js';
import { createDrink } from './drink.js';
import { createRoll } from './roll.js';
import { createFall } from './fall.js';
import { CHARGE } from './attacks.js';
import { RIPOSTE, createFelled, stepFor } from './riposte.js';
import { GUARD_BREAK, SHIELD_BREAK, pickStagger } from './stagger.js';
import { getTerrainHeight } from './world/terrain.js';
import { createGait, wrapAngle } from './gait.js';
import { createCombat } from './combat.js';
import { createBlend } from './blend.js';
import { createClimb, HANG } from './climb.js';
import { poseAirborne } from './airborne.js';
import { createTwoHands } from './twohand.js';
import { createCarry } from './carry.js';
import { createFlinch } from './flinch.js';

const WALK_SPEED = 1.75 * PACE; // the measured walk of someone in armour
const RUN_SPEED = 6 * PACE;
const STRAFE_SPEED = { side: 1.5 * PACE, back: 1.35 * PACE }; // while locked on
const LOCKED_TURN_RATE = 7;
const PARRY_WINDOW = 0.2; // seconds after raising the shield in which a blow is parried
const PARRY_REST = 0.5; // raising it again sooner than this only blocks, so mashing doesn't work
const BLOCK_SPEED = 1.4 * PACE; // behind a raised shield
const DRINK_SPEED = 1.1 * PACE; // you can only stroll while drinking
const DODGE_BUFFER = 0.35; // a dodge or drink asked for this long before it's possible still counts
const WALL_BRAKING = 35;
// How quickly a body answers its controls. turnRate in rad/s; response: how eagerly it gets there.
export const ARMORED = { acceleration: 10, braking: 15, turnRate: 8, response: 9 };
export const HEAVY = { acceleration: 7, braking: 10, turnRate: 4.2, response: 6 };
const ATTACK_TURN_RATE = 4.2; // aiming during a wind-up
const RADIUS = 0.36 * SIZE;
const PUSH_FADE = 9; // how fast being pushed back wears off

// The jump is designed by its shape: how high, and how long to get there. Gravity and take-off
// speed follow from that.
const JUMP_HEIGHT = 1.25 * SIZE;
const TIME_TO_APEX = 0.42 * PACE;
const GRAVITY = (2 * JUMP_HEIGHT) / TIME_TO_APEX ** 2;
const JUMP_SPEED = (2 * JUMP_HEIGHT) / TIME_TO_APEX;
const FALL_GRAVITY = 1.55; // come down faster than you went up
const CUT_GRAVITY = 2.4; // letting go of the button early makes a lower jump
const MAX_FALL_SPEED = 16;
const WINDUP = 0.09; // crouch before leaving the ground (less when running)
const COYOTE_TIME = 0.2; // you can still jump this long after running off an edge
const JUMP_BUFFER = 0.15; // a press this long before landing still counts
const AIR_ACCELERATION = 10;
const AIR_TURN_RATE = 5;
const REGRAB_DELAY = 0.6; // after letting go of a ledge

const SPACING = SIZE; // between the middles of two bodies
const SWORD_ROOM = 1.45 * SIZE; // and while attacking: any closer and the blade swings past behind the enemy
const MAKE_ROOM = 5 * SIZE; // m/s, how fast an attack backs off to get it
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

/**
 * A body that walks, fights, jumps and climbs. `input` can be a person's or a mob's.
 *   attackSpeed   1 = as animated
 *   agility       ARMORED or HEAVY
 *   maxStamina    runs out only if given
 *   inventory     what it can drink from, see inventory.js
 *   moveset       other attacks than the usual: { moves, special, running, impact, run, strafe, guard, carry, grip }. See combat.js, guard.js and carry.js;
 *                 impact: how a light blow from the front looks;
 *                 run, strafe: recorded ones, see RUN and STRAFE in moves/attacks.js;
 *                 grip: the left hand holds the sword too, this far below the right one
 *   bodies        others to bump into, each with a `position` (its own entry is skipped)
 */
export function createPlayer(figure, input, spawn = { x: 0, z: 0, yaw: 0 }, { attackSpeed = 1, agility = ARMORED, maxStamina = Infinity, inventory = null, moveset = {}, bodies = [] } = {}) {
  const { root } = figure;
  root.position.set(spawn.x, getTerrainHeight(spawn.x, spawn.z), spawn.z);
  root.rotation.set(0, spawn.yaw ?? 0, 0, 'YXZ');
  const gait = createGait(figure, moveset);
  const stamina = createStamina(maxStamina);
  const combat = createCombat(figure, gait, stamina, () => input.held('attack'), moveset);
  const climb = createClimb(figure, gait);
  const blend = createBlend(figure);
  const guard = createGuard(figure, moveset.guard);
  const carry = moveset.carry ? createCarry(figure, moveset.carry) : null;
  const twoHands = moveset.grip ? createTwoHands(figure, moveset.grip) : null;
  const raise = { held: false, time: Infinity, parries: false }; // the last press of the guard button
  const guardBreak = figure.shield ? SHIELD_BREAK : GUARD_BREAK;
  const drink = inventory && createDrink(figure);
  const roll = createRoll(figure);
  const fall = createFall(figure, gait);
  const felled = createFelled(figure);
  const flinching = createFlinch(figure);
  const pushed = new THREE.Vector3(); // m/s, from a blow
  const motion = {
    position: root.position, yaw: root.rotation.y, speed: 0, turnRate: 0, crouch: 0, armsBack: 0,
    drift: 0, // direction of travel relative to yaw; only locked on is it anything but forwards
  };
  let focus = null; // position of the enemy that's locked on to

  let mode = 'ground'; // 'ground' | 'air' | 'roll' | 'climb' | 'felled' | 'dead'
  let opening = () => null; // the enemy a press of attack would riposte, a fighter; set by fight.js
  let victim = null;
  let doomed = null; // the fatal blow, until the body is on the ground to fall over
  let velocityY = 0;
  let groundY = null; // ground under the body last frame; null = not on it
  let stepUp = 0; // eases the body over steps instead of popping
  let sincePress = Infinity; // jump button
  let sinceDodge = Infinity; // dodge button
  let sinceDrink = Infinity; // drink button
  const rolling = { heading: 0, fromYaw: 0, attack: null }; // attack: pressed meanwhile, { hold }
  let sinceGround = 0;
  let sinceLetGo = Infinity;
  let windup = -1; // counts up while crouching to jump; -1 = not jumping
  let jumped = false;
  let landing = { time: Infinity, depth: 0 };
  const air = { stage: 0, running: 0, lead: 'R' };

  input.onPress?.('attack', (hold) => {
    if (drink?.busy) return;
    if (mode === 'ground' && windup < 0) {
      drink?.cancel();
      const target = opening();
      if (target) {
        riposte(target);
        return;
      }
      combat.press(hold);
    } else if (mode === 'roll') rolling.attack = { hold };
  });
  input.onPress?.('jump', () => { sincePress = 0; });
  input.onPress?.('dodge', () => {
    if (mode === 'climb') sincePress = 0; // hanging: any press climbs
    else sinceDodge = 0;
  });
  if (drink) input.onPress?.('drink', () => { sinceDrink = 0; });

  // Input is relative to where the camera is looking, or to the enemy that's locked on to.
  function readStick(cameraYaw) {
    const ahead = input.held('forward') - input.held('back');
    const right = input.held('right') - input.held('left');
    if (!ahead && !right) return null;
    if (focus) cameraYaw = Math.atan2(root.position.x - focus.x, root.position.z - focus.z);
    return cameraYaw + Math.PI + Math.atan2(-right, ahead);
  }

  function takeOff(speedY) {
    mode = 'air';
    groundY = null;
    velocityY = speedY;
    windup = -1;
    motion.crouch = 0;
    combat.cancel();
    drink?.cancel();
    guard.drop();
    // Push off the foot that's down; the other one leads.
    const swinging = gait.legs.find((leg) => leg.swinging);
    air.lead = swinging?.side ?? 'R';
    air.running = smoothstep(motion.speed / PACE, 1.5, 4);
    air.stage = speedY > 0 ? 0 : 0.5;
    blend.capture(speedY > 0 ? 0.13 : 0.25);
  }

  function touchDown() {
    const impact = -velocityY / PACE;
    mode = 'ground';
    velocityY = 0;
    jumped = false;
    // Running out of a landing spreads the impact over the next steps, so sink less.
    landing = { time: 0, depth: clamp(impact / 9, 0.15, 1) * (1 - 0.5 * smoothstep(motion.speed / PACE, 1.5, 4)) };
    motion.speed *= 1 - 0.3 * smoothstep(impact, 6, 13);
    gait.land(motion, air.lead);
    blend.capture(0.1);
  }

  function keepApart(p, limit, spacing = SPACING) {
    let bumped = false;
    for (const { position } of bodies) {
      if (position === p || Math.abs(position.y - p.y) > 2) continue;
      const dx = p.x - position.x;
      const dz = p.z - position.z;
      const distance = Math.hypot(dx, dz) || 1e-6;
      const depth = spacing - distance;
      if (depth <= 0) continue;
      const push = Math.min(depth, limit) / distance;
      p.x += dx * push;
      p.z += dz * push;
      bumped = true;
    }
    return bumped;
  }

  // The body turns towards the input and travels the way it faces, so changes of direction become
  // curved paths. Locked on, it faces the enemy instead and walks in any direction.
  function steer(dt, heading, action) {
    const grounded = mode === 'ground';
    const turnLimit = grounded ? agility.turnRate : AIR_TURN_RATE;
    const blocking = grounded && figure.shield && input.held('guard');
    const running = heading !== null && input.held('run') && stamina.canRun && !drink?.active && !blocking;
    const strafing = grounded && focus && !running;
    let wantedSpeed = 0;
    let wantedTurn = 0;
    if (strafing) {
      const toFocus = Math.atan2(focus.x - root.position.x, focus.z - root.position.z);
      wantedTurn = clamp(wrapAngle(toFocus - motion.yaw) * 9, -LOCKED_TURN_RATE, LOCKED_TURN_RATE);
      if (heading !== null) {
        const onward = Math.cos(heading - motion.yaw);
        wantedSpeed = lerp(STRAFE_SPEED.side, onward > 0 ? WALK_SPEED : STRAFE_SPEED.back, onward ** 2);
      }
    } else if (heading !== null) {
      // In the air the body keeps its drift, so it's the path that turns towards the input.
      const diff = wrapAngle(heading - motion.yaw - (grounded ? 0 : motion.drift));
      wantedTurn = clamp(diff * agility.response, -turnLimit, turnLimit);
      // Keep most of the speed through a corner; only turning right round costs much of it.
      wantedSpeed = (input.pace?.() ?? (running ? RUN_SPEED : WALK_SPEED)) * lerp(1, 0.3, smoothstep(Math.abs(diff), 0.9, 2.8));
    }
    if (blocking) wantedSpeed = Math.min(wantedSpeed, BLOCK_SPEED);
    if (drink?.active) wantedSpeed = Math.min(wantedSpeed, DRINK_SPEED);
    if (action?.committed) {
      // The attack moves the body; you can still aim during the wind-up, or for a whole charge.
      wantedSpeed = 0;
      motion.speed = 0;
      const { rate, until } = action.attack.aim ?? { rate: ATTACK_TURN_RATE, until: action.attack.keys[0].at };
      wantedTurn = action.time > until ? 0 : clamp(wantedTurn, -rate, rate);
    }

    const before = motion.speed;
    if (strafing && !action?.committed) {
      // Travel is free of facing here: steer the velocity itself.
      const course = motion.yaw + motion.drift;
      const vx = Math.sin(course) * before;
      const vz = Math.cos(course) * before;
      const dx = (heading === null ? 0 : Math.sin(heading) * wantedSpeed) - vx;
      const dz = (heading === null ? 0 : Math.cos(heading) * wantedSpeed) - vz;
      const change = Math.min(1, (agility.braking * dt) / (Math.hypot(dx, dz) || 1));
      const nx = vx + dx * change;
      const nz = vz + dz * change;
      motion.speed = Math.hypot(nx, nz);
      if (motion.speed > 0.02) motion.drift = wrapAngle(Math.atan2(nx, nz) - motion.yaw);
    } else if (grounded) motion.speed += clamp(wantedSpeed - before, -agility.braking * dt, agility.acceleration * dt);
    else if (heading !== null) motion.speed += clamp(wantedSpeed - before, -AIR_ACCELERATION * dt, AIR_ACCELERATION * dt);
    motion.turnRate = damp(motion.turnRate, wantedTurn, agility.response * 2, dt);
    motion.yaw += motion.turnRate * dt;
    if (action?.committed) motion.drift = 0; // attacks go where the body faces
    else if (strafing) motion.drift = wrapAngle(motion.drift - motion.turnRate * dt); // turning doesn't bend the path
    else if (grounded) motion.drift = damp(motion.drift, 0, 8, dt);
    const course = motion.yaw + motion.drift;

    const p = root.position;
    const { x, z } = p;
    const distance = motion.speed * dt + (action?.committed ? action.advance : 0);
    p.x = x + Math.sin(course) * distance;
    p.z = z + Math.cos(course) * distance;
    // Dropping off an edge leaves you right against the wall: ease out from it.
    const attacking = action?.committed && (action.attack.hit || action.attack === CHARGE);
    if (attacking) keepApart(p, MAKE_ROOM * dt, SWORD_ROOM);
    const bumped = keepApart(p, grounded ? Infinity : 4 * dt);
    const hit = collide(p, { x, z }, RADIUS, grounded ? Infinity : 4 * dt) || bumped;
    // Use the distance really covered forwards, so legs don't keep striding against a wall.
    if (hit) {
      const covered = ((p.x - x) * Math.sin(course) + (p.z - z) * Math.cos(course)) / dt;
      // Not all in one frame, or the leg in mid-stride snaps back.
      motion.speed = clamp(covered, Math.max(before - WALL_BRAKING * dt, 0), motion.speed);
    }
    if (running && grounded && !action?.committed) stamina.spend(COST.run * dt);
    root.rotation.y = motion.yaw;
  }

  /** Dodge towards the input, or straight back without any. */
  function beginRoll(heading) {
    mode = 'roll';
    stamina.spend(COST.roll);
    sincePress = Infinity;
    combat.cancel();
    drink?.cancel();
    guard.drop();
    rolling.fromYaw = motion.yaw;
    rolling.heading = heading ?? motion.yaw;
    rolling.attack = null;
    Object.assign(motion, { speed: 0, turnRate: 0, crouch: 0, armsBack: 0, drift: 0 });
    roll.begin(heading === null);
    blend.capture(0.1);
  }

  function endRoll() {
    mode = 'ground';
    motion.yaw = rolling.heading;
    root.rotation.y = motion.yaw;
    motion.speed = roll.exitSpeed;
    landing = { time: 0.09, depth: 0.75 }; // come up out of the crouch
    gait.land(motion, 'R');
    blend.capture(0.14);
    if (rolling.attack) combat.press(rolling.attack.hold);
  }

  function updateRoll(dt) {
    const { distance, done } = roll.update(dt);
    motion.yaw = rolling.fromYaw + wrapAngle(rolling.heading - rolling.fromYaw) * roll.turned;
    root.rotation.y = motion.yaw;
    const p = root.position;
    const { x, z } = p;
    p.y = groundY;
    p.x = x + Math.sin(rolling.heading) * distance;
    p.z = z + Math.cos(rolling.heading) * distance;
    keepApart(p, Infinity);
    collide(p, { x, z }, RADIUS);
    if (!followGround(dt)) {
      motion.yaw = rolling.heading;
      motion.speed = Math.max(distance / dt, 0) * 0.6;
      jumped = true; // no jumping out of a tumble
      takeOff(0);
      poseAirborne(figure, air);
      return;
    }
    if (done) endRoll();
  }

  /** Keep the feet on the ground after moving. False if there's none left: walked off an edge. */
  function followGround(dt) {
    const p = root.position;
    const ground = groundAt(p.x, p.z, p.y);
    if (p.y - ground > STEP) return false;
    // Slopes are followed exactly; only sudden steps are eased.
    if (Math.abs(ground - groundY) > 0.08) stepUp += groundY - ground;
    groundY = ground;
    stepUp = damp(stepUp, 0, 14, dt);
    p.y = ground + stepUp;
    return true;
  }

  /** An attack can be dodged out of while charging, or once its blade has gone past. */
  function canDodge(action) {
    if (windup >= 0 || drink?.busy) return false;
    if (!action?.committed) return true;
    const { hit, stance } = action.attack;
    return hit ? action.time > hit.to : Boolean(stance);
  }

  function updateGround(dt, heading) {
    combat.update(dt * attackSpeed, motion.speed * Math.max(Math.cos(motion.drift), 0));
    const { action } = combat;
    const p = root.position;
    if (groundY === null) {
      groundY = p.y;
      stepUp = 0;
    }
    if (sinceDodge < DODGE_BUFFER && canDodge(action)) {
      sinceDodge = Infinity;
      if (stamina.ready()) {
        beginRoll(heading);
        updateRoll(dt);
        return;
      }
    }
    if (action?.attack === RIPOSTE && action.time < RIPOSTE.keys[0].at) {
      const { x, z } = victim.body.position;
      motion.yaw += wrapAngle(Math.atan2(x - p.x, z - p.z) - motion.yaw) * (1 - Math.exp(-16 * dt));
    }
    p.y = groundY; // collide from where the body really stands, not from the eased height
    slideBack(dt);
    steer(dt, heading, action);

    if (!followGround(dt)) {
      takeOff(0);
      sinceGround = 0;
      poseAirborne(figure, air);
      return;
    }

    if (windup < 0 && sincePress < JUMP_BUFFER && !action?.committed && !drink?.busy) {
      drink?.cancel();
      windup = 0;
      sincePress = Infinity;
    }
    if (windup >= 0) {
      windup += dt;
      const running = smoothstep(motion.speed / PACE, 1.5, 4);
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
    if (sinceDrink < DODGE_BUFFER && windup < 0 && !action?.committed && !drink.active) {
      sinceDrink = Infinity;
      if (inventory.count('aether')) drink.begin();
    }
    motion.square = Boolean(drink?.active);
    gait.update(dt, motion, action);
    carry?.update(dt, !action?.committed && !drink?.active);
    guard.update(dt, input.held('guard'), !action?.committed && !drink?.active, gait.sideOn);
    if (drink?.active && drink.update(dt)) inventory.use('aether');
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
      if (below <= HANG && below > 1.6 * SIZE) {
        mode = 'climb';
        jumped = false;
        motion.speed = 0;
        motion.turnRate = 0;
        motion.drift = 0;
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

  /**
   * Take a blow. yaw: the way it travels; twist and heavy: see stagger.js; breaks: it broke the
   * guard, which leaves the body open for much longer. Only shows on the ground.
   */
  function stagger({ yaw, twist, heavy, breaks = false }) {
    if (mode === 'roll') {
      endRoll();
      rolling.attack = null;
    }
    if (mode !== 'ground') return;
    sinceDodge = Infinity;
    windup = -1;
    sincePress = Infinity;
    sinceDrink = Infinity;
    drink?.cancel();
    landing.time = Infinity;
    motion.speed = 0;
    guard.drop();
    const front = Math.cos(yaw - motion.yaw) < 0;
    const reaction = front && !heavy && moveset.impact ? moveset.impact : pickStagger(front, twist, heavy);
    combat.interrupt(breaks ? guardBreak : reaction);
  }

  /** Take a blow without staggering. speed: m/s it's pushed back at; strength: see flinch.js. */
  function flinch({ yaw, twist }, strength, speed) {
    if (mode !== 'ground') return;
    pushed.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(speed);
    if (strength) flinching.hit(Math.cos(yaw - motion.yaw) < 0 ? 1 : -1, twist, strength);
  }

  function slideBack(dt) {
    if (pushed.lengthSq() < 0.001) return;
    const p = root.position;
    const { x, z } = p;
    p.addScaledVector(pushed, dt);
    collide(p, { x, z }, RADIUS);
    pushed.multiplyScalar(Math.exp(-PUSH_FADE * dt));
  }

  /** The blade met something this far (0..1) through its last movement: stop it there. */
  function bite(along) {
    if (mode !== 'ground' || !combat.action?.committed) return;
    combat.rewind(1 - along);
    twoHands?.update(0, true);
    figure.root.updateMatrixWorld(true);
  }

  /** Run a parried enemy through. fight.js does the damage. */
  function riposte(target) {
    victim = target;
    sinceDodge = Infinity;
    sincePress = Infinity;
    sinceDrink = Infinity;
    motion.speed = 0;
    guard.drop();
    combat.interrupt(RIPOSTE, stepFor(root.position.distanceTo(target.body.position)));
  }

  /** Be run through by `attacker`, a fighter. */
  function fell(attacker) {
    mode = 'felled';
    combat.cancel();
    guard.drop();
    Object.assign(motion, { speed: 0, turnRate: 0, crouch: 0, armsBack: 0, drift: 0 });
    felled.begin(attacker);
    blend.capture(0.14);
  }

  function updateFelled(dt) {
    if (!felled.update(dt, motion, doomed !== null)) return;
    mode = 'ground';
    groundY = null;
    landing.time = Infinity;
    root.rotation.set(0, motion.yaw, 0);
    gait.land(motion, 'R');
    blend.capture(0.3);
  }

  function die(blow) {
    doomed = blow;
    if (mode === 'roll') endRoll();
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
    drink?.cancel();
    Object.assign(motion, { speed: 0, turnRate: 0, crouch: 0 });
    blend.capture(0.3);
    fall.begin(RADIUS);
  }

  function update(dt, cameraYaw) {
    if (dt <= 0) return;
    if (doomed && mode === 'ground') collapse();
    if (mode === 'dead') {
      fall.update(dt);
      blend.apply(dt);
      figure.updateHeld(dt);
      figure.weapon?.object.userData.setGlow?.(0);
      return;
    }
    sincePress += dt;
    sinceLetGo += dt;
    sinceDodge += dt;
    sinceDrink += dt;
    raise.time += dt;
    const held = Boolean(figure.shield) && input.held('guard');
    if (held && !raise.held) {
      raise.parries = raise.time > PARRY_REST;
      raise.time = 0;
    }
    raise.held = held;
    stamina.update(dt, mode === 'roll' || Boolean(combat.action?.committed));
    const heading = readStick(cameraYaw);
    if (mode === 'ground') updateGround(dt, heading);
    else if (mode === 'air') updateAir(dt, heading);
    else if (mode === 'roll') updateRoll(dt);
    else if (mode === 'felled') updateFelled(dt);
    else updateClimb(dt, heading);
    blend.apply(dt);
    if (mode === 'ground') flinching.update(dt);
    carry?.settle(dt);
    if (twoHands) {
      const { action } = combat;
      twoHands.update(dt, mode === 'ground' && (action?.committed ? action.index >= 0 : guard.up));
    }
    figure.stowShield(mode === 'climb' || Boolean(drink?.active)); // both take the left hand
    figure.updateHeld(dt);
    figure.weapon?.object.userData.setGlow?.(combat.charge);
  }

  /** Put the figure somewhere else, standing still. */
  function teleport(x, z, yaw, y = Infinity) {
    root.position.set(x, groundAt(x, z, y), z);
    root.rotation.set(0, yaw, 0);
    doomed = null;
    Object.assign(motion, { yaw, speed: 0, turnRate: 0, crouch: 0, drift: 0 });
    mode = 'ground';
    groundY = null;
    velocityY = 0;
    windup = -1;
    jumped = false;
    landing.time = Infinity;
    combat.cancel();
    drink?.cancel();
    figure.stow(false);
    gait.land(motion, 'R');
  }

  return {
    position: root.position, motion, gait, combat, carry, climb, stamina, update, teleport, stagger, flinch, bite, fell, die,
    get dead() { return doomed !== null; },
    /** Nothing can hit it: the middle of a dodge roll, or either side of a riposte. */
    get invulnerable() { return (mode === 'roll' && roll.safe) || mode === 'felled' || this.riposting; },
    get riposting() { return mode === 'ground' && combat.action?.attack === RIPOSTE && combat.action.committed; },
    /** Run through: down until it's back on its feet. */
    get felled() { return mode === 'felled'; },
    set opening(find) { opening = find; },
    /** Holding a guard that can stop a blade from the front. */
    get guarding() { return mode === 'ground' && guard.up && !combat.action?.committed; },
    /** The shield went up only just now: a blow from the front is parried. */
    get parrying() {
      return mode === 'ground' && raise.held && raise.parries && raise.time <= PARRY_WINDOW
        && !combat.action?.committed && !drink?.active;
    },
    /** Sweep the blow aside. */
    parry: guard.parry,
    /** Shake from a blow the guard stopped. */
    block: guard.block,
    /** Reeling from a broken guard. */
    get broken() { return mode === 'ground' && combat.action?.attack === guardBreak && combat.action.committed; },
    /** Position of the enemy to keep facing, or null. */
    get focus() { return focus; },
    set focus(position) { focus = position; },
    get mode() { return mode; },
  };
}
