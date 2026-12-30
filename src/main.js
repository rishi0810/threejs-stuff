import * as THREE from 'three';
import { createWorld, updateWorld, worldRegistry } from './world/index.js';
import { createFigure } from './figure.js';
import { createInput } from './input.js';
import { IMPACT, LEAP, RUN, STRAFE, SWORD } from './moves/attacks.js';
import { createPlayer } from './player.js';
import { loadCrossbow } from './crossbow.js';
import { dress, loadModel } from './model.js';
import { createShake } from './shake.js';
import { createShield } from './shield.js';
import { createSword } from './sword.js';
import { MODES, createViews } from './views.js';
import { createBossBar } from './bossbar.js';
import { createHitboxView } from './hitboxes.js';
import { createFight } from './fight.js';
import { createIntro } from './intro.js';
import { createInventory } from './inventory.js';
import { createLockOn } from './lockon.js';
import { createMouse } from './mouse.js';
import { createPopups } from './popups.js';
import { createMinimap } from './minimap.js';
import { landmarks, placeInWorld } from './world/landmarks.js';
import { forestAmount } from './world/terrain.js';

const SKY = 0x10181d; // and the fog

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const EXPOSURE = 1;
const WOODS_EXPOSURE = 1.9; // under the trees, as eyes get used to the dark
const OVERVIEW_EXPOSURE = 3; // looking at the map, or round it
renderer.toneMappingExposure = EXPOSURE;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // soft; this three.js version has dropped PCFSoftShadowMap
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.FogExp2(SKY, 0.017);
scene.add(createWorld(renderer));

// Intensities are given on the scale three.js used before r155; the same look now needs a factor of pi.
const LIGHT_SCALE = Math.PI;
scene.add(new THREE.HemisphereLight(0x4a6474, 0x222c2e, 0.45 * LIGHT_SCALE));
const sun = new THREE.DirectionalLight(0x8fb0cc, 0.2 * LIGHT_SCALE); // a moon behind clouds
const SUN_DIRECTION = new THREE.Vector3(0.5, 0.75, 0.42).normalize();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun, sun.target);

/** Shadows cover the whole map from above, or a sharper patch around the player up close. */
function aimSun(center, reach) {
  const { camera } = sun.shadow;
  if (camera.right !== reach) {
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 400 });
    camera.updateProjectionMatrix();
    sun.shadow.normalBias = (reach * 2 / sun.shadow.mapSize.x) * 2; // two shadow texels, against striping
  }
  // Move in steps, so shadow edges don't crawl as the player walks.
  const step = 4;
  sun.target.position.set(Math.round(center.x / step) * step, 0, Math.round(center.z / step) * step);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIRECTION, 200);
}

const figure = createFigure();
const [farmer, knight, greatsword] = await Promise.all(['farmer', 'knight', 'greatsword'].map((name) => loadModel(name, renderer).catch((error) => {
  console.error(`The ${name} model did not load; playing on with a stand-in.`, error);
  return null;
})));
const boss = knight && { ...knight, sword: greatsword?.sword };
const crossbow = boss && await loadCrossbow(boss.reflections).catch((error) => {
  console.warn('Could not load the crossbow', error); // the boss then only has the sword
  return null;
});
if (farmer) dress(figure, farmer);
scene.add(figure.root);
figure.hold(createSword(), 'R');
figure.strap(createShield());

const mouse = createMouse(renderer.domElement);
const input = createInput(renderer.domElement, mouse);
const spawn = { x: 3, z: 12, yaw: Math.PI }; // by the crossroads, facing the castle
const bodies = []; // everyone who can be bumped into
const inventory = createInventory();
const player = createPlayer(figure, input, spawn, { bodies, maxStamina: 100, inventory, moveset: { moves: SWORD, running: LEAP, impact: IMPACT, run: RUN, strafe: STRAFE } });
bodies.push(player);
const camp = landmarks.find(({ id }) => id === 'camp');
const lair = { ...placeInWorld(camp, camp.post.x, camp.post.z), yaw: camp.rotation + camp.post.yaw, fire: { ...placeInWorld(camp, 0, 0), radius: 1.55 } };
const shake = createShake();
const fight = createFight({ scene, player, figure, bodies, spawn, inventory, lair, enemyModel: boss, crossbow, shake });
const views = createViews({ scene, domElement: renderer.domElement, figure, player, input, mouse });
const hitboxView = createHitboxView(scene);
const bossBar = createBossBar('Mercor, Banished Knight');
const popups = createPopups(fight);
const lockOn = createLockOn({ scene, player, fight, follow: views.follow, input });
const intro = createIntro({ fight, player, views, input, lockOn });

// --- Interface ---
const minimap = createMinimap(document.querySelector('#minimap'));
const help = document.querySelector('#help');
const buttons = Object.entries(MODES).map(([name, { key, label }]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = `${key} ${label}`;
  button.addEventListener('click', () => {
    views.setMode(name);
    button.blur(); // or Space would press it again instead of jumping
  });
  document.querySelector('#modes').append(button);
  return [name, button];
});
const spawnButton = document.createElement('button');
spawnButton.type = 'button';
spawnButton.id = 'spawn';
spawnButton.textContent = 'T Call Mercor';
document.querySelector('#modes').append(spawnButton);
views.onChange((mode) => {
  help.textContent = MODES[mode].help;
  for (const [name, button] of buttons) button.setAttribute('aria-pressed', name === mode);
});
views.setMode('orbit');

const healthBar = document.querySelector('#health');
const died = document.querySelector('#died');
function spawnEnemy() {
  views.setMode('play');
  if (!fight.spawnEnemy()) help.textContent = 'No room for an enemy here. Move somewhere more open.';
  spawnButton.blur();
}
spawnButton.addEventListener('click', spawnEnemy);
// The mouse is busy looking around during play, so there's a key as well.
addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat && !e.metaKey && !e.ctrlKey) hitboxView.toggle();
  if (e.code === 'KeyT' && !intro.playing && !e.repeat && !e.metaKey && !e.ctrlKey && !spawnButton.disabled) spawnEnemy();
});
function showFight() {
  const { health, maxHealth, body } = fight.hero;
  healthBar.style.setProperty('--health', health / maxHealth);
  healthBar.setAttribute('aria-valuenow', Math.round(health));
  died.hidden = !body.dead;
  spawnButton.disabled = body.dead || Boolean(fight.enemy && !fight.enemy.body.dead && fight.enemy.mob.engaged);
}
fight.onChange(showFight);
showFight();

const staminaBar = document.querySelector('#stamina');
let shownStamina = null;
function showStamina() {
  const { value, max } = player.stamina;
  if (value === shownStamina) return;
  shownStamina = value;
  staminaBar.style.setProperty('--stamina', value / max);
  staminaBar.setAttribute('aria-valuenow', Math.round(value));
}
const shieldBar = document.querySelector('#shield');
let shownPoise = null;
function showShield() {
  const { poise, maxPoise, body } = fight.hero;
  shieldBar.classList.toggle('broken', body.broken);
  if (poise === shownPoise) return;
  shownPoise = poise;
  shieldBar.style.setProperty('--poise', poise / maxPoise);
  shieldBar.setAttribute('aria-valuenow', Math.round(poise));
}
player.stamina.onRefused(() => {
  staminaBar.animate([{ borderColor: '#ff8a6a', background: '#7a2f2a' }, {}], { duration: 350, easing: 'ease-out' });
});

const aether = document.querySelector('#aether');
function showInventory() {
  const count = inventory.count('aether');
  aether.querySelector('b').textContent = count;
  aether.classList.toggle('empty', count === 0);
}
inventory.onChange(showInventory);
showInventory();

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  views.resize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

const ORIGIN = new THREE.Vector3();
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1); // cap the jump after a background tab
  last = now;

  const paced = fight.pace(dt); // slower for a moment when a blow lands
  views.update(paced);
  fight.update(paced, views.mode === 'play', dt);
  intro.update(dt);
  if (views.mode === 'play') shake.update(dt, views.camera);
  lockOn.update(views.mode === 'play');
  hitboxView.update(views.mode === 'walk' ? [] : fight.fighters);
  bossBar.update(fight.enemy, views.mode === 'play' && !intro.playing);
  popups.update(views.camera, views.mode === 'play');
  showStamina();
  showShield();
  const pose = views.playerPose;
  const close = views.mode === 'walk' || views.mode === 'play';
  const shade = close ? forestAmount(views.camera.position.x, views.camera.position.z) : 0;
  renderer.toneMappingExposure = THREE.MathUtils.damp(
    renderer.toneMappingExposure, close ? THREE.MathUtils.lerp(EXPOSURE, WOODS_EXPOSURE, shade) : OVERVIEW_EXPOSURE, close ? 1.5 : 6, dt);
  aimSun(close ? pose : ORIGIN, close ? 45 : 135);
  minimap.update(pose);
  updateWorld(dt, views.camera, views.mode === 'play' ? player.position : null);
  renderer.render(scene, views.camera);
});

// Handy in the console: game.worldRegistry.bigCastle, game.views.setMode('map')
if (import.meta.env.DEV) window.game = { intro, popups, figure, player, inventory, fight, lockOn, hitboxView, views, follow: views.follow, scene, renderer, worldRegistry };
