const BINDINGS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run',
  KeyJ: 'attack',
  Space: 'jump',
};

const POINTER = 'Pointer'; // stands in for a key while the mouse button is held still
BINDINGS[POINTER] = 'attack';
const POINTER_HOLD = 160; // ms
const DRAG = 6; // px of movement that makes it a look-around instead of a click

export function createInput(pointerTarget) {
  const down = new Set();
  const listeners = {};
  // Which inputs currently drive the figure; the other camera modes use them for themselves.
  const active = { keys: true, pointer: true };
  const press = (action, hold = false) => listeners[action]?.(hold);
  addEventListener('keydown', (e) => {
    if (!active.keys || !BINDINGS[e.code] || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    down.add(e.code);
    if (!e.repeat) press(BINDINGS[e.code]);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  // Keyup is never delivered if focus leaves mid-press.
  addEventListener('blur', () => down.clear());

  // Dragging looks around, so only a press that stays put attacks: a click slashes, a hold
  // charges. Once charging, dragging looks around again.
  let travelled = 0;
  let timer = 0;
  const release = () => {
    clearTimeout(timer);
    timer = 0;
    down.delete(POINTER);
  };
  pointerTarget?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !active.pointer) return;
    travelled = 0;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = 0;
      down.add(POINTER);
      press('attack', true);
    }, POINTER_HOLD);
  });
  pointerTarget?.addEventListener('pointermove', (e) => {
    travelled += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (travelled >= DRAG) {
      clearTimeout(timer);
      timer = 0;
    }
  });
  pointerTarget?.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    const click = timer !== 0;
    release();
    if (click) press('attack');
  });
  pointerTarget?.addEventListener('pointercancel', release);
  addEventListener('blur', release);

  return {
    setActive(keys, pointer) {
      Object.assign(active, { keys, pointer });
      release();
      down.clear();
    },
    held: (action) => [...down].some((code) => BINDINGS[code] === action),
    onPress: (action, listener) => { listeners[action] = listener; },
  };
}
