import { makeTrack } from '../track.js';
import { lengthOf } from './clips.js';

/**
 * Attacks that play a recorded clip instead of key poses. combat.js treats them like the ones in
 * attacks.js. Every time below is in seconds of the clip, except where the clip is paced:
 *   pace     [clip, played]: this moment of the clip comes this long after the start. Slower wind-ups
 *            can be read, faster ones feel sharp; the cut itself stays close to how it was recorded
 *   hit      when the blade can hurt (from, to), and the rest as in attacks.js
 *   aim      how fast it can still turn, rad/s, and until when
 *   end      when the next attack may start. The clip goes on while the body eases back to its stance
 *   impact   when the blade meets the ground
 *   momentum how much of a run is carried into it, 0..1
 *   push     metres it's knocked back
 */
function play({ clip, pace, hit, aim, end, impact, trail = hit, momentum = 1, blend = 0.12, push = 0, slowed = 1, ...rest }) {
  const played = pace.map(([, at]) => at * slowed);
  const track = makeTrack(played, pace.map(([at]) => [at]), new Set([0, pace.length - 1]));
  const out = [0];
  const last = played.at(-1);
  const clipAt = (time) => track(time, out)[0];
  const when = (moment) => {
    let from = 0;
    let to = last;
    for (let i = 0; i < 30; i++) {
      const middle = (from + to) / 2;
      if (clipAt(middle) < moment) from = middle;
      else to = middle;
    }
    return to;
  };
  return {
    ...rest, clip, clipAt, momentum, blend, push,
    end: when(end),
    aim: aim ? { rate: aim.rate, until: when(aim.until) } : { rate: 0, until: 0 },
    ...(hit && { hit: { ...hit, from: when(hit.from), to: when(hit.to) } }),
    ...(trail && { trail: { from: when(trail.from - 0.03), to: when(trail.to + 0.06) } }),
    ...(impact && { impact: when(impact) }),
  };
}

/** Sword and shield: the string a tap of the attack button goes through. */
export const SWORD = [
  {
    name: 'Falling slash',
    clip: 'slash',
    pace: [[0.17, 0], [0.5, 0.22], [0.7, 0.39], [0.95, 0.6], [1.45, 1.1]],
    hit: { from: 0.56, to: 0.7, damage: 18, twist: 1 },
    aim: { rate: 4.2, until: 0.5 },
    end: 0.92,
  },
  {
    name: 'Turning slash',
    clip: 'turningSlash',
    pace: [[0.2, 0], [0.67, 0.32], [0.9, 0.53], [1.2, 0.8], [1.7, 1.25]],
    hit: { from: 0.7, to: 0.87, damage: 20, twist: -1 },
    aim: { rate: 4.2, until: 0.4 },
    end: 1.1,
  },
  {
    name: 'Spinning leap',
    clip: 'spinningLeap',
    pace: [[0.2, 0], [0.55, 0.22], [1.3, 0.72], [1.45, 0.85], [1.7, 1.08], [2.4, 1.65]],
    hit: { from: 1.32, to: 1.45, damage: 32, twist: 1 },
    aim: { rate: 4.2, until: 0.6 },
    end: 1.75,
  },
].map(play);

/** Out of a run. */
export const LEAP = play({
  name: 'Leaping slash',
  clip: 'leap',
  pace: [[0.2, 0], [0.5, 0.2], [1.05, 0.62], [1.25, 0.8], [1.6, 1.1], [2.25, 1.6]],
  hit: { from: 1.07, to: 1.24, damage: 32, twist: 1 },
  aim: { rate: 2.5, until: 0.5 },
  end: 1.65,
  momentum: 0.2,
});

/** A light blow from the front. */
export const IMPACT = play({
  name: 'Impact',
  clip: 'impact',
  pace: [[0, 0], [0.32, 0.24], [0.7, 0.62]],
  end: 0.6,
  blend: 0.06,
  push: 0.35,
});

// His time passes more slowly, see SWING_SPEED in mob.js; these are written in real seconds.
const slowed = 0.62;

/** The boss's greatsword. */
export const GREATSWORD_MOVES = [
  {
    name: 'Falling cut',
    clip: 'greatCombo',
    pace: [[0.1, 0], [0.7, 0.66], [0.95, 0.9], [1.6, 1.6]],
    hit: { from: 0.77, to: 0.93, damage: 18, twist: 1 },
    aim: { rate: 5, until: 0.68 },
    end: 1.05,
  },
  {
    name: 'Turning sweep',
    clip: 'greatCombo',
    pace: [[1.05, 0], [1.57, 0.55], [1.87, 0.83], [2.05, 1.05]], // no further: from there he turns right round
    hit: { from: 1.63, to: 1.83, damage: 18, twist: -1 },
    aim: { rate: 5, until: 1.5 },
    end: 2.02,
  },
  {
    name: 'Rising sweep',
    clip: 'greatCombo',
    pace: [[2.02, 0], [2.5, 0.52], [2.78, 0.79], [3.45, 1.45]],
    hit: { from: 2.55, to: 2.73, damage: 20, twist: -1 },
    aim: { rate: 5, until: 2.42 },
    end: 3,
  },
  {
    name: 'High spin',
    clip: 'greatSpin',
    pace: [[0.05, 0], [0.36, 0.55], [0.5, 0.7], [1.03, 1.22], [1.22, 1.4], [1.85, 2.1]],
    hit: { from: 0.4, to: 1.22, damage: 26, twist: 1 },
    aim: { rate: 5, until: 0.36 },
    end: 1.5,
  },
  {
    name: 'Rising cut',
    clip: 'greatSlash',
    pace: [[0.1, 0], [0.7, 0.72], [1.03, 1.05], [1.75, 1.8]],
    hit: { from: 0.76, to: 1, damage: 22, twist: -1 },
    aim: { rate: 5, until: 0.66 },
    end: 1.22,
  },
  {
    name: 'Leaping cut',
    clip: 'greatLeap',
    pace: [[0.05, 0], [0.4, 0.42], [1, 1.12], [1.25, 1.37], [2.1, 2.3]],
    hit: { from: 1.05, to: 1.23, damage: 34, twist: 1 },
    aim: { rate: 5, until: 0.9 },
    impact: 1.2,
    end: 1.75,
  },
].map((move) => play({ ...move, slowed }));

/** first: where in GREATSWORD_MOVES it starts. length: how many follow. */
export const COMBOS = {
  long: { first: 0, length: 4 },
  short: { first: 4, length: 2 },
};

/**
 * A run, for gait.js, which keeps it in step with the ground.
 * contact: when the left foot comes down, in seconds. duty: how much of the stride each foot is down for.
 */
export const RUN = { clip: 'run', contact: 0.2, duty: 0.31 };

/**
 * Walking sideways, the shield side towards the enemy. It was recorded going left; going right it's played
 * backwards. contact: when the left foot comes down, for each way.
 */
export const STRAFE = { clip: 'strafe', sideways: true, contact: 0.05, back: 0.667, duty: 0.53 };

/** Down on the knees, then onto the face. Not an attack: fall.js plays it. */
export const DEATH = play({
  name: 'Death',
  clip: 'death',
  pace: [[0, 0], [1.7, 0.95], [2.6, 1.25], [3.3, 1.85], [lengthOf('death'), 2.4]],
  end: lengthOf('death'),
});
