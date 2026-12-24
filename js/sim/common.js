// Pieces shared by every rule set: painting a particle, deciding whether a
// pair interacts, death and voids, contacts (merge / bounce) and removal.

import { hexToRgba } from '../colors.js';

const OFFSCREEN_MARGIN = 1; // remove live particles more than 1 screen away
const CLASSIC_VOID = 'rgba(0,0,0,.15)';

// What kind of interaction a pair has this tick. p is the older particle.
export const NONE = 0;
export const LIVE = 1;
export const GHOST_P = 2; // p is dead but still pulling from its old field
export const GHOST_Q = 3; // q is dead but still pulling

export function pairReach(p, q, r, trigger) {
  if (p.alive && q.alive) {
    switch (trigger) {
      case 'touch':
        return r <= p.fieldRadius + q.fieldRadius ? LIVE : NONE;
      case 'both':
        return r <= Math.min(p.fieldRadius, q.fieldRadius) ? LIVE : NONE;
      case 'instant':
        return LIVE;
      default:
        // 'nucleus' (original): a field reaches the other particle's nucleus.
        // With equal field speeds the older field is always the larger one,
        // so this is exactly the original's test; with per-particle speeds
        // either field can get there first.
        return r <= Math.max(p.fieldRadius, q.fieldRadius) ? LIVE : NONE;
    }
  }
  // A ghost pulls the living particle while it sits in the shell between
  // the void front and the old field front.
  if (p.ghost && q.alive) return r > p.fieldRadius && r <= p.ghostOuter ? GHOST_P : NONE;
  if (p.alive && q.ghost) return r > q.fieldRadius && r <= q.ghostOuter ? GHOST_Q : NONE;
  return NONE;
}

export function paintParticle(p, s, painter) {
  // A particle being dragged isn't painted, so arranging leaves no smear.
  if (p.held) return;
  if (p.alive || s.voids.show) painter.field(p.x, p.y, p.fieldRadius, p.fieldColor);
  painter.core(p.x, p.y, p.coreRadius, p.coreColor);
}

// Grow a particle's field (and a ghost's old field) by one tick.
export function growField(p, growth) {
  const g = p.fieldSpeedMul === undefined ? growth : growth * p.fieldSpeedMul;
  p.fieldRadius += g;
  if (p.ghost) p.ghostOuter += g;
}

// Age a particle; when its life runs out the nucleus vanishes and its field
// restarts as a spreading void.
export function ageAndMaybeDie(p, s) {
  if (!s.paused.ageing) p.lifespan -= s.ageRate;
  if (!p.alive || p.lifespan > 0) return;
  const voids = s.voids;
  if (voids.delayedPull) {
    p.ghost = true;
    p.ghostOuter = p.fieldRadius; // the old field's front keeps going
  }
  p.alive = false;
  p.coreRadius = 0;
  p.vx = 0;
  p.vy = 0;
  p.fieldRadius = 0;
  p.fieldColor =
    voids.color === '#000000' && voids.strength === 0.15 ? CLASSIC_VOID : hexToRgba(voids.color, voids.strength);
}

export function shouldRemove(p, world) {
  const w = world.width;
  const h = world.height;
  if (p.merged) return true;
  if (!p.alive && p.fieldRadius > w * world.settings.voids.reach) return true;
  const mx = w * OFFSCREEN_MARGIN;
  const my = h * OFFSCREEN_MARGIN;
  return p.x < -mx || p.x > w + mx || p.y < -my || p.y > h + my;
}

// ---- Contacts: what happens when two nuclei touch ------------------------
//
// settings.contact:
//   none    pass through each other (original)
//   merge   always merge
//   bounce  always bounce
//   charge  opposite charges merge, like charges bounce, neutral merge
//   mass    a much heavier particle swallows a light one; similar masses bounce

export function resolveContacts(world) {
  const s = world.settings;
  if (s.contact === 'none') return;
  const list = world.particles;
  let merged = false;
  for (let i = list.length - 1; i >= 0; --i) {
    const a = list[i]; // older
    if (!a.alive || a.merged || a.held) continue;
    for (let j = i - 1; j >= 0; --j) {
      const b = list[j]; // newer
      if (!b.alive || b.merged || b.held) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const r = Math.sqrt(dx * dx + dy * dy);
      const touch = Math.max(a.coreRadius + b.coreRadius, 2);
      if (r > touch) continue;
      if (decideMerge(a, b, s)) {
        mergeInto(a, b);
        merged = true;
      } else {
        bounce(a, b, dx, dy, r, touch, s.bounciness);
      }
    }
  }
  if (merged) {
    for (let i = list.length - 1; i >= 0; --i) if (list[i].merged) list.splice(i, 1);
  }
}

function decideMerge(a, b, s) {
  switch (s.contact) {
    case 'merge':
      return true;
    case 'bounce':
      return false;
    case 'charge':
      return (a.charge || 0) * (b.charge || 0) <= 0;
    case 'mass': {
      const big = Math.max(a.mass, b.mass);
      const small = Math.max(Math.min(a.mass, b.mass), 1e-6);
      return big / small >= 3;
    }
    default:
      return false;
  }
}

// The older particle survives and takes on the combined particle: masses and
// charges add, momentum is kept, and colours blend by mass.
function mergeInto(a, b) {
  const ma = Math.max(a.mass, 1e-6);
  const mb = Math.max(b.mass, 1e-6);
  const m = ma + mb;
  a.x = (a.x * ma + b.x * mb) / m;
  a.y = (a.y * ma + b.y * mb) / m;
  a.vx = (a.vx * ma + b.vx * mb) / m;
  a.vy = (a.vy * ma + b.vy * mb) / m;
  a.mass = a.mass + b.mass;
  a.charge = (a.charge || 0) + (b.charge || 0);
  a.spin = ((a.spin || 0) * ma + (b.spin || 0) * mb) / m;
  a.coreRadius = Math.sqrt(a.coreRadius * a.coreRadius + b.coreRadius * b.coreRadius);
  a.fieldRadius = Math.max(a.fieldRadius, b.fieldRadius);
  a.lifespan = Math.max(a.lifespan, b.lifespan);
  a.fieldColor = blendColors(a.fieldColor, b.fieldColor, ma / m);
  b.merged = true;
}

function bounce(a, b, dx, dy, r, touch, restitution) {
  const ma = Math.max(a.mass, 1e-6);
  const mb = Math.max(b.mass, 1e-6);
  let nx;
  let ny;
  if (r > 1e-9) {
    nx = dx / r;
    ny = dy / r;
  } else {
    nx = 1;
    ny = 0;
  }
  const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vrel < 0) {
    const j = (-(1 + restitution) * vrel) / (1 / ma + 1 / mb);
    a.vx -= (j / ma) * nx;
    a.vy -= (j / ma) * ny;
    b.vx += (j / mb) * nx;
    b.vy += (j / mb) * ny;
  }
  // Push them apart so they no longer overlap, the lighter one further.
  const overlap = touch - r;
  a.x -= nx * overlap * (mb / (ma + mb));
  a.y -= ny * overlap * (mb / (ma + mb));
  b.x += nx * overlap * (ma / (ma + mb));
  b.y += ny * overlap * (ma / (ma + mb));
}

// ---- colour helpers ----

export function parseColor(str) {
  let m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(str);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  m = /^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(str);
  if (m) {
    const [r, g, b] = hslToRgb(+m[1], +m[2] / 100, +m[3] / 100);
    return [r, g, b, m[4] === undefined ? 1 : +m[4]];
  }
  return [255, 255, 255, 0.1];
}

function blendColors(c1, c2, w1) {
  const a = parseColor(c1);
  const b = parseColor(c2);
  const mix = (i) => a[i] * w1 + b[i] * (1 - w1);
  return `rgba(${Math.round(mix(0))},${Math.round(mix(1))},${Math.round(mix(2))},${+mix(3).toFixed(3)})`;
}

function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
