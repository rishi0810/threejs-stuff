import * as THREE from 'three';

const ABOVE = 2.95; // over the feet; the figure is 2.6 tall
const WIDTH = 1.15;
const HEALTH = { y: 0, height: 0.09 };
const POISE = { y: -0.085, height: 0.045 };
const BORDER = 0.014;
const LAG_DELAY = 0.4; // the pale bar shows how much the last hits took
const { clamp, damp } = THREE.MathUtils;

/** Health and poise over the enemy's head, turned to the camera. */
export function createEnemyBar(scene) {
  const group = new THREE.Group();
  group.name = 'enemyBar';
  group.visible = false;
  scene.add(group);

  // Bars shrink towards their left end.
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  let order = 12;
  function strip({ y, height }, color, grow = 0, opacity = 1) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color, opacity, transparent: true, fog: false, toneMapped: false, depthWrite: false,
    }));
    mesh.position.set(-WIDTH / 2 - grow, y, 0);
    mesh.scale.set(WIDTH + grow * 2, height + grow * 2, 1);
    mesh.renderOrder = order++; // drawn in the order they're made
    group.add(mesh);
    return mesh;
  }
  strip(HEALTH, 0x0c0e12, BORDER, 0.8);
  const lagBar = strip(HEALTH, 0xd9b98a);
  const healthBar = strip(HEALTH, 0xb03a32);
  strip(POISE, 0x0c0e12, BORDER, 0.8);
  const poiseBar = strip(POISE, 0xe0b040);

  const fill = (bar, amount) => {
    bar.visible = amount > 0.001;
    bar.scale.x = WIDTH * Math.max(amount, 0.001);
  };

  let shown = null;
  let health = 1;
  let lag = 1;
  let wait = 0;
  let time = 0;

  function update(dt, enemy, camera, visible) {
    group.visible = Boolean(enemy) && visible && enemy.deadFor < 0.8;
    if (!enemy) {
      shown = null;
      return;
    }
    const now = enemy.health / enemy.maxHealth;
    if (shown !== enemy) {
      shown = enemy;
      health = lag = now;
    }
    if (now < health) wait = LAG_DELAY;
    health = now;
    wait -= dt;
    if (wait <= 0) lag = damp(lag, health, 9, dt);
    fill(lagBar, lag);
    fill(healthBar, health);

    // Broken: the whole poise bar blinks for as long as the opening lasts.
    time += dt;
    const { broken } = enemy.body;
    fill(poiseBar, broken ? 1 : enemy.poise / enemy.maxPoise);
    poiseBar.material.color.set(broken ? 0xffffff : 0xe0b040);
    poiseBar.material.opacity = broken ? 0.45 + 0.45 * Math.sin(time * 22) : 1;

    group.position.copy(enemy.body.position).y += ABOVE;
    group.quaternion.copy(camera.quaternion);
    group.scale.setScalar(clamp(group.position.distanceTo(camera.position) / 8, 0.8, 2.5)); // readable from afar
  }

  return { update };
}
