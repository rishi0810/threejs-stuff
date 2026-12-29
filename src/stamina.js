/** What each action costs, out of the hero's 100. */
export const COST = {
  roll: 24,
  slash: 18, // also paid to start a charge
  thrust: [8, 20], // on letting go: least to full charge
  run: 13, // per second
};
const REGEN = 40; // per second
const DELAY = 0.45; // seconds after the last effort before it comes back
const EXHAUSTED_DELAY = 1; // the same after running completely dry
const SECOND_WIND = 30; // once out of breath, you can't run again below this

/**
 * Any stamina at all is enough to act, as in other soulslikes: the last action may cost more than
 * is left, and then the wait is longer. With max = Infinity nothing ever runs out.
 */
export function createStamina(max) {
  let value = max;
  let wait = 0;
  let winded = false;
  const listeners = [];

  function spend(cost) {
    value = Math.max(value - cost, 0);
    if (value === 0) winded = true;
    wait = Math.max(wait, value === 0 ? EXHAUSTED_DELAY : DELAY);
  }

  /** Is there enough to act? If not, whoever listens is told that it was refused. */
  function ready() {
    if (value > 0) return true;
    listeners.forEach((listener) => listener());
    return false;
  }

  /** busy: in the middle of an effort, so nothing comes back yet. */
  function update(dt, busy) {
    if (busy) return;
    wait -= dt;
    if (wait <= 0) value = Math.min(value + REGEN * dt, max);
    if (value >= SECOND_WIND) winded = false;
  }

  function refill() {
    value = max;
    wait = 0;
    winded = false;
  }

  return {
    max, spend, ready, update, refill,
    onRefused: (listener) => { listeners.push(listener); },
    get value() { return value; },
    get canRun() { return value > 0 && !winded; },
  };
}
