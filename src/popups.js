import * as THREE from 'three';
import { SIZE } from './figure.js';

/**
 * Damage numbers that jump off the enemy, and the words Stagger and Riposte beside it. Plain page
 * elements over the canvas, styled in index.html. Numbers stay with the spot in the world they
 * came from; words follow the enemy.
 */
const SCATTER = { x: 95, y: 45 }; // pixels either side of the hit a number may appear
const NUMBER_TIME = { hit: 850, blocked: 600, critical: 1500 }; // ms
const WORD_TIME = { stagger: 1100, riposte: 1400 };
const WORD_OFFSET = { x: 105, y: -38 }; // pixels from the enemy's shoulders
const SHOULDERS = 2 * SIZE; // m above its feet
const NEAR = 5 * SIZE; // m; numbers get smaller when the camera is further off than this
const { clamp } = THREE.MathUtils;
const between = (a, b) => a + Math.random() * (b - a);

export function createPopups(fight) {
  const layer = document.createElement('div');
  layer.id = 'popups';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const shown = new Set(); // { element, point, x, y }
  let lastSide = 1;
  let view = null; // the camera, as of the last frame

  /** kind: 'hit' | 'blocked' | 'critical' */
  function showNumber({ amount, kind, point }) {
    const element = document.createElement('div');
    element.className = `damage ${kind}`;
    const text = document.createElement('span');
    text.textContent = Math.max(Math.round(amount), 1);
    element.append(text);
    layer.append(element);
    // Random, but on alternate sides, so quick hits don't cover each other.
    lastSide = -lastSide;
    const number = {
      element, text, amount, point: point.clone(),
      x: lastSide * between(0.3, 1) * SCATTER.x, y: between(-1, 1) * SCATTER.y,
    };
    shown.add(number);

    const drift = lastSide * between(8, 34);
    const tilt = lastSide * between(2, 9);
    const big = kind === 'critical' ? 2.3 : 1.7;
    const frames = calm.matches
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
      : [
        { opacity: 0, transform: `translate(0, 12px) scale(${big}) rotate(${tilt}deg)`, easing: 'cubic-bezier(0.2, 0, 0.2, 1)' },
        { opacity: 1, transform: 'translate(0, 0) scale(0.92) rotate(0deg)', offset: 0.13, easing: 'ease-out' },
        { opacity: 1, transform: 'translate(0, -4px) scale(1)', offset: 0.22, easing: 'ease-out' },
        { opacity: 1, transform: `translate(${drift * 0.7}px, -34px) scale(1)`, offset: 0.65, easing: 'ease-in' },
        { opacity: 0, transform: `translate(${drift}px, -58px) scale(0.8)` },
      ];
    text.animate(frames, { duration: NUMBER_TIME[kind], fill: 'both' }).finished.then(() => {
      element.remove();
      shown.delete(number);
    });
    return number;
  }

  // Which side of the enemy is away from the hero on screen: 1 = right, -1 = left.
  const across = new THREE.Vector3();
  function farSide() {
    if (!view) return 1;
    across.subVectors(fight.enemy.body.position, fight.hero.body.position).transformDirection(view.matrixWorldInverse);
    return across.x < 0 ? -1 : 1;
  }

  /** kind: 'stagger' | 'riposte' */
  function showWord(kind) {
    const element = document.createElement('div');
    element.className = `word ${kind}`;
    const text = document.createElement('span');
    text.textContent = kind;
    element.append(text);
    layer.append(element);
    const side = farSide();
    lastSide = side; // the next number goes on the other side
    const word = {
      element, point: new THREE.Vector3(), follow: fight.enemy.body.position,
      x: side * WORD_OFFSET.x, y: WORD_OFFSET.y + between(-12, 12),
    };
    shown.add(word);

    const frames = calm.matches
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
      : [
        { opacity: 0, transform: `translate(${-side * 30}px, 14px) scale(0.3)`, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
        { opacity: 1, transform: 'translate(0, 0) scale(1.3)', offset: 0.1, easing: 'ease-in-out' },
        { opacity: 1, transform: 'translate(0, -2px) scale(1)', offset: 0.2, easing: 'ease-out' },
        { opacity: 1, transform: 'translate(0, -22px) scale(1)', offset: 0.7, easing: 'ease-in' },
        { opacity: 0, transform: 'translate(0, -46px) scale(0.9)' },
      ];
    text.animate(frames, { duration: WORD_TIME[kind], fill: 'both' }).finished.then(() => {
      element.remove();
      shown.delete(word);
    });
  }

  // A cut through a limb into the body lands in two parts; the second counts the first number up.
  let last = null;
  fight.onHit((hit) => {
    if (hit.rest && last && shown.has(last)) {
      last.amount += hit.amount;
      last.text.textContent = Math.round(last.amount);
    } else last = showNumber(hit);
  });
  fight.onCallout(showWord);

  const spot = new THREE.Vector3();
  /** Call once the camera has moved. */
  function update(camera, visible) {
    view = camera;
    layer.hidden = !visible;
    if (!visible) return;
    for (const { element, point, follow, x, y } of shown) {
      if (follow) point.copy(follow).y += SHOULDERS;
      const distance = point.distanceTo(camera.position);
      spot.copy(point).project(camera);
      element.hidden = spot.z > 1; // behind the camera
      const size = clamp(NEAR / distance, 0.55, 1);
      const left = (spot.x * 0.5 + 0.5) * innerWidth + x * size;
      const top = (0.5 - spot.y * 0.5) * innerHeight + y * size;
      element.style.transform = `translate(${left}px, ${top}px) scale(${size})`;
    }
  }

  return { update };
}
