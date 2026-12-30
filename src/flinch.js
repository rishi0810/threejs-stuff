/**
 * A blow running through a body that doesn't stagger from it: the chest and head are knocked along
 * with it and spring back. Laid over whatever the body is doing.
 */
const STIFFNESS = 260;
const DAMPING = 17;
const SPINE = { lumbar: 0.35, thorax: 0.65, neck: -0.25, head: 0.6 }; // share each takes; the neck holds against it, the head is thrown

export function createFlinch(figure) {
  const { joints } = figure;
  const bend = { x: 0, vx: 0, y: 0, vy: 0 }; // rad and rad/s: backwards, and round

  /** along: which way it goes, 1 from the front, -1 from behind. twist: as for a stagger. strength: about 1. */
  function hit(along, twist, strength) {
    bend.vx -= along * 3.6 * strength;
    bend.vy += twist * 4.2 * strength;
  }

  function update(dt) {
    if (!bend.x && !bend.vx && !bend.y && !bend.vy) return;
    // In small steps: the spring is stiff, and a slow frame would make it blow up.
    const steps = Math.ceil(dt / 0.01);
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      for (const [at, v] of [['x', 'vx'], ['y', 'vy']]) {
        bend[v] += (-STIFFNESS * bend[at] - DAMPING * bend[v]) * h;
        bend[at] += bend[v] * h;
      }
    }
    if (Math.abs(bend.x) + Math.abs(bend.y) < 1e-4 && Math.abs(bend.vx) + Math.abs(bend.vy) < 1e-3) {
      Object.assign(bend, { x: 0, vx: 0, y: 0, vy: 0 });
      return;
    }
    for (const [name, share] of Object.entries(SPINE)) {
      joints[name].rotateX(bend.x * share);
      joints[name].rotateY(bend.y * share);
    }
  }

  return { hit, update };
}
