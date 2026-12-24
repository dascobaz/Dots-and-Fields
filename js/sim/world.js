// The world: particles and the space they live in. No drawing, no DOM.
//
// Each particle is one record. The original kept two parallel arrays
// (circles and cores) whose positions and velocities were always identical;
// they are merged here.
//
// Particles are stored newest first, like the original (which used unshift),
// because the Classic rules depend on that order.

import { paletteColor } from '../colors.js';

export class World {
  constructor({ width, height, settings, random }) {
    this.width = width;
    this.height = height;
    this.settings = settings;
    this.random = random;
    this.particles = [];
    this.tickCount = 0;
    this.nextId = 0; // every particle gets a lasting id, so scenes can be replayed
    this.emitters = []; // { id, x, y, vx, vy, every, spread, born }
  }

  addEmitter(x, y, vx, vy) {
    const s = this.settings.emitter;
    const e = { id: this.nextId++, x, y, vx, vy, every: Math.max(1, Math.round(s.every)), spread: s.spread, born: this.tickCount };
    this.emitters.push(e);
    return e;
  }

  emitterAt(x, y, reach = 12) {
    let best = null;
    let bestD = reach;
    for (const e of this.emitters) {
      const d = Math.hypot(e.x - x, e.y - y);
      if (d <= bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  byId(id) {
    return this.particles.find((p) => p.id === id) || null;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  // Place a particle using the brush settings.
  //
  // Random draws happen in the same order as the original click handler:
  // the colour first, then size, lifespan and mass. All three are always
  // drawn, even when not used, so the Classic picture stays reproducible.
  addParticle(x, y) {
    const s = this.settings;
    const b = s.brush;
    const random = this.random;
    const colorFirst = s.palette !== 'byMass';
    const early = colorFirst ? paletteColor(s, random, null) : null;
    const u1 = random();
    const u2 = random();
    const u3 = random();
    const pick = (prop, u) => (prop.random ? prop.min + (prop.max - prop.min) * u : prop.value);

    const p = {
      id: this.nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      fieldRadius: s.fieldStartRadius,
      fieldColor: early,
      coreRadius: Math.max(0, pick(b.size, u1)),
      coreColor: s.coreColor,
      lifespan: b.life.random ? Math.floor(pick(b.life, u2)) : b.life.value,
      mass: Math.max(0, pick(b.mass, u3)),
      alive: true,
    };
    // Phase 3 properties: extra random draws only when switched on.
    const extra = (prop) => (prop.random ? prop.min + (prop.max - prop.min) * random() : prop.value);
    const fs = extra(b.fieldSpeed);
    if (fs !== 1) p.fieldSpeedMul = Math.max(0, fs);
    const charge = Math.round(extra(b.charge));
    if (charge) p.charge = Math.max(-1, Math.min(1, charge));
    const spin = extra(b.spin);
    if (spin) p.spin = Math.max(-1, Math.min(1, spin));
    if (!colorFirst) p.fieldColor = paletteColor(s, random, p);
    this.particles.unshift(p);
    return p;
  }

  clear() {
    this.particles.length = 0;
    this.emitters.length = 0;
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
