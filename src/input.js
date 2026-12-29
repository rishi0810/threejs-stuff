const BINDINGS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run',
  KeyJ: 'attack',
  KeyK: 'guard',
  Space: 'jump', // held; a tap is a dodge
  KeyQ: 'lock',
  KeyR: 'drink',
};

const POINTER = 'Pointer'; // stands in for a key while the mouse button is held still
BINDINGS[POINTER] = 'attack';
const RIGHT = 'PointerRight';
BINDINGS[RIGHT] = 'guard';
const POINTER_HOLD = 160; // ms
const JUMP_HOLD = 170; // ms; letting go of Space sooner dodges
const DRAG = 6; // px of movement that makes it a look-around instead of a click

export function createInput(pointerTarget, mouse) {
  const down = new Set();
  const listeners = {};
  // Which inputs currently drive the figure; the other camera modes use them for themselves.
  const active = { keys: true, pointer: true };
  const press = (action, hold = false) => listeners[action]?.(hold);
  // Space: dodge when it's let go early, jump once it has been down long enough.
  let jumpTimer = 0;
  const stopJumpTimer = () => {
    const waiting = jumpTimer !== 0;
    clearTimeout(jumpTimer);
    jumpTimer = 0;
    return waiting;
  };
  addEventListener('keydown', (e) => {
    if (!active.keys || !BINDINGS[e.code] || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    down.add(e.code);
    if (e.repeat) return;
    if (e.code !== 'Space') {
      press(BINDINGS[e.code]);
      return;
    }
    stopJumpTimer();
    jumpTimer = setTimeout(() => {
      jumpTimer = 0;
      press('jump');
    }, JUMP_HOLD);
  });
  addEventListener('keyup', (e) => {
    down.delete(e.code);
    if (e.code === 'Space' && stopJumpTimer()) press('dodge');
  });
  // Keyup is never delivered if focus leaves mid-press.
  addEventListener('blur', () => {
    down.clear();
    stopJumpTimer();
  });

  // With the mouse captured, its button works like a key. Without, a click captures it; and if the
  // browser refuses, dragging looks around, so only a press that stays put attacks: a click
  // slashes, a hold charges. Once charging, dragging looks around again.
  let travelled = 0;
  let timer = 0;
  let pressed = false; // the left button went down on the game itself
  const release = () => {
    clearTimeout(timer);
    timer = 0;
    down.delete(POINTER);
  };
  // Mouse events rather than pointer events: those don't report a second button while one is held.
  pointerTarget?.addEventListener('mousedown', (e) => {
    if (!active.pointer) return;
    if (e.button === 2) down.add(RIGHT);
    if (e.button !== 0) return;
    pressed = true;
    if (mouse.captured) {
      down.add(POINTER);
      press('attack');
      return;
    }
    travelled = 0;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = 0;
      if (!mouse.refused) return;
      down.add(POINTER);
      press('attack', true);
    }, POINTER_HOLD);
  });
  pointerTarget?.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousemove', (e) => {
    travelled += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (travelled >= DRAG) {
      clearTimeout(timer);
      timer = 0;
    }
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 2) down.delete(RIGHT);
    if (e.button !== 0 || !pressed) return;
    pressed = false;
    const click = timer !== 0;
    release();
    if (!active.pointer || mouse.captured) return;
    if (click && mouse.refused) press('attack');
    mouse.capture();
  });
  addEventListener('blur', release);

  return {
    setActive(keys, pointer) {
      Object.assign(active, { keys, pointer });
      release();
      stopJumpTimer();
      down.clear();
    },
    held: (action) => [...down].some((code) => BINDINGS[code] === action),
    onPress: (action, listener) => { listeners[action] = listener; },
  };
}
