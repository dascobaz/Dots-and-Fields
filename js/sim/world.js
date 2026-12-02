// The world: particles and the space they live in. No drawing, no DOM.
//
// Each particle is one record. The original kept two parallel arrays
// (circles and cores) whose positions and velocities were always identical;
// they are merged here.
//
// Particles are stored newest first, like the original (which used unshift),
// because the Classic rules depend on that order.

import { generateColor } from '../colors.js';

export class World {
  constructor({ width, height, settings, random }) {
    this.width = width;
    this.height = height;
    this.settings = settings;
    this.random = random;
    this.particles = [];
    this.tickCount = 0;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  // Place a particle. Random draws happen in the same order as the original
  // click handler: colour first, then size, lifespan and mass (always drawn,
  // even when not used).
  addParticle(x, y) {
    const s = this.settings;
    const random = this.random;
    const fieldColor = generateColor(random, s.fieldAlpha);
    const randRadius = s.coreRadius * random();
    const randLifespan = Math.floor(s.maxAge * random());
    const randMass = s.coreMass * random();

    const p = {
      x,
      y,
      vx: 0,
      vy: 0,
      fieldRadius: s.fieldStartRadius,
      fieldColor,
      coreRadius: s.randomize ? randRadius : s.coreRadius,
      coreColor: s.coreColor,
      lifespan: s.randomize ? randLifespan : s.maxAge,
      mass: s.randomize ? randMass : s.coreMass,
      alive: true,
    };
    this.particles.unshift(p);
    return p;
  }

  clear() {
    this.particles.length = 0;
  }

  remove(p) {
    const i = this.particles.indexOf(p);
    if (i >= 0) this.particles.splice(i, 1);
  }

  has(p) {
    return p != null && this.particles.includes(p);
  }

  // The particle whose nucleus is nearest to (x, y), within reach px of its
  // edge. Live particles win over dead ones.
  particleAt(x, y, reach = 8) {
    let best = null;
    let bestScore = Infinity;
    for (const p of this.particles) {
      const d = Math.hypot(p.x - x, p.y - y);
      const limit = Math.max(p.coreRadius, 4) + reach;
      if (d > limit) continue;
      const score = d + (p.alive ? 0 : 1000);
      if (score < bestScore) {
        best = p;
        bestScore = score;
      }
    }
    return best;
  }
}
