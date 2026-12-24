// Things that place particles by themselves: ambient mode and emitters.
//
// Both run inside the simulation step and draw only from the seeded random
// generator, so scenes that use them still replay exactly. With ambient mode
// off and no emitters they do nothing at all (no random draws), which keeps
// the Classic picture identical to the original.

export function runSpawners(world, settings, paused) {
  if (paused) return;
  const t = world.tickCount;
  const random = world.random;

  // Ambient mode: a particle somewhere on screen every few seconds.
  const amb = settings.ambient;
  if (amb.on && t % Math.max(1, Math.round(amb.every)) === 0) {
    let alive = 0;
    for (const p of world.particles) if (p.alive) alive++;
    if (alive < amb.max) {
      // Stay away from the edges; draws happen only when placing.
      const view = world.view || { s: 1, x: 0, y: 0 };
      const sx = world.width * (0.1 + 0.8 * random());
      const sy = world.height * (0.1 + 0.8 * random());
      world.addParticle((sx - view.x) / view.s, (sy - view.y) / view.s);
    }
  }

  // Emitters: each one places a particle every `every` ticks, moving in its
  // direction, with a little random spread.
  const em = world.emitters;
  if (!em.length) return;
  const max = settings.emitter.max;
  for (const e of em) {
    if ((t - e.born) % e.every !== 0) continue;
    if (world.particles.length >= max) break;
    const p = world.addParticle(e.x, e.y);
    let vx = e.vx;
    let vy = e.vy;
    if (e.spread > 0) {
      const a = (random() - 0.5) * 2 * e.spread;
      const c = Math.cos(a);
      const s = Math.sin(a);
      [vx, vy] = [vx * c - vy * s, vx * s + vy * c];
    }
    p.vx = vx;
    p.vy = vy;
  }
}
