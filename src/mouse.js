/** Hands the mouse to the game (pointer lock), so moving it looks around with no button held. */
export function createMouse(domElement) {
  // Browsers may say no, e.g. right after Esc. Then dragging looks around until a click succeeds.
  let refused = false;
  const isCaptured = () => document.pointerLockElement === domElement;
  document.addEventListener('pointerlockchange', () => { if (isCaptured()) refused = false; });
  document.addEventListener('pointerlockerror', () => { refused = true; });

  return {
    capture() {
      if (isCaptured()) return;
      try {
        Promise.resolve(domElement.requestPointerLock()).catch(() => { refused = true; });
      } catch {
        refused = true;
      }
    },
    release() { if (isCaptured()) document.exitPointerLock(); },
    get captured() { return isCaptured(); },
    get refused() { return refused; },
  };
}
