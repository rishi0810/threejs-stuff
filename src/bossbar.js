const FAREWELL = 1.5; // seconds the empty bar stays up after the last blow

/** The enemy's name, health and poise across the bottom of the screen, while it's fighting. See index.html. */
export function createBossBar(name) {
  const boss = document.querySelector('#boss');
  const bar = boss.querySelector('.health');
  boss.querySelector('.name').textContent = name;
  bar.setAttribute('aria-label', name);
  let shown = null;

  function update(enemy, visible) {
    const up = Boolean(enemy) && visible && (enemy.body.dead ? enemy.deadFor < FAREWELL : enemy.mob.engaged);
    boss.classList.toggle('up', up);
    if (!up) {
      shown = null;
      return;
    }
    const state = [enemy.health, enemy.poise, enemy.body.broken].join();
    if (state === shown) return;
    shown = state;
    boss.style.setProperty('--health', enemy.health / enemy.maxHealth);
    boss.style.setProperty('--poise', enemy.body.broken ? 1 : enemy.poise / enemy.maxPoise);
    boss.classList.toggle('broken', enemy.body.broken);
    bar.setAttribute('aria-valuenow', Math.round((100 * enemy.health) / enemy.maxHealth));
  }

  return { update };
}
