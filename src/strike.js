/**
 * The timing of a slash. The five poses of one (see attacks.js) are where the body goes; this is when.
 * What makes it hit hard is the contrast: the sword goes up, hangs there while the body coils a
 * little further, and then the whole cut is over in a few frames, runs on past its end and settles.
 *
 * beats, in seconds:
 *   up     the sword is up
 *   coil   the body is wound up as far as it goes, and lets go
 *   cut    how long the blade takes to come through, whole
 *   end    when the next attack may start
 */
const FURTHER = 0.16; // how far past the wind-up it coils, as a share of the way from there into the cut
const BEYOND = 0.14; // and how far the blade runs on past the follow-through
const TRUNK = { turn: 1.2, lean: 1.15, flex: 1.15 }; // the whole body goes into it
const THROUGH = 1.1; // times `cut`: from the end of the cut to the furthest point

/** Pose a, moved by `amount` of the way to b; below 0 or above 1 is past them. */
function between(a, b, amount) {
  const mix = (from, to) => {
    if (typeof from === 'number') return from + (to - from) * amount;
    if (Array.isArray(from)) return from.map((value, i) => mix(value, to[i]));
    return Object.fromEntries(Object.entries(from).map(([name, value]) => [name, mix(value, to[name])]));
  };
  return mix(a, b);
}

function driven(key) {
  const more = (part) => Object.fromEntries(Object.entries(part).map(([name, value]) => [name, value * (TRUNK[name] ?? 1)]));
  return { ...key, hips: more(key.hips), chest: more(key.chest) };
}

export function strike(attack) {
  const { up, coil, cut, end } = attack.beats;
  const [raised, start, contact, exit, through] = attack.keys.map(driven);
  const out = coil + cut; // the blade has gone past
  const furthest = out + cut * THROUGH;
  return {
    ...attack,
    end,
    // The foot comes down as the blade arrives.
    step: { ...attack.step, from: up * 0.75, to: coil + cut * 0.6 },
    drive: { from: coil * 0.9, to: furthest, ...attack.drive },
    aim: { rate: 4.2, until: coil * 0.9 },
    hit: { ...attack.hit, from: coil + cut * 0.35, to: out + cut * 0.3 },
    trail: { from: coil + cut * 0.2, to: furthest },
    still: [1, 6],
    keys: [
      { at: up, ...raised },
      { at: coil, ...between(raised, start, -FURTHER) },
      { at: coil + cut * 0.48, ...start }, // it gathers speed on the way
      { at: coil + cut * 0.76, ...contact },
      { at: out, ...exit },
      { at: furthest, ...between(exit, through, 1 + BEYOND) },
      { at: Math.max(end - 0.02, furthest + 0.05), ...between(exit, through, 0.9) },
    ],
  };
}
