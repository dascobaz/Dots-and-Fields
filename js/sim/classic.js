// Classic rules: the original Dots & Fields loop, reproduced step for step.
//
// The quirks below are deliberate. They are what give the original its look:
//
//  - Each particle is drawn, then updated, inside one loop, oldest first.
//    Later particles see positions that earlier ones already moved.
//  - Attraction starts when the OLDER particle's field reaches the newer
//    particle's nucleus (j < i, and older fields are always larger).
//  - Step size is fieldSpeed / (m1*m2/r^2): far pairs jump, near pairs creep.
//  - Direction uses (1 - 1/|dx|) per axis instead of a normalized vector,
//    which gives the diagonal, staggered motion. (Below 1 px it even flips.)
//  - Velocities are OVERWRITTEN by each pair, not summed: the last pair wins.
//
// Bugs fixed compared with the original (none of them change the look):
//  - A particle now dies once when its lifespan runs out, even when the age
//    rate isn't a whole number (the original tested lifespan == 0).
//  - Live particles are no longer deleted when they cross the right or
//    bottom edge. Anything that drifts far off any edge is removed.
//  - The `x2 = x1` / `y2 = y1` assignments that were meant as comparisons.
//
// The painter receives draw calls in exactly the original order, so the
// simulation never touches the canvas itself.
//
// Options beyond the original, all neutral by default:
//  - settings.paused: pause each part separately.
//  - settings.trigger, settings.voids, settings.motion (Phase 2).
//  - Charge: like charges push apart, opposite charges pull harder.
//  - Spin: a sideways push, so pairs swirl around each other.
//  - settings.contact: merge or bounce when nuclei touch.
// The other force models live in forces.js.

import { applyMotion } from './motion.js';
import {
  NONE,
  GHOST_P,
  GHOST_Q,
  pairReach,
  paintParticle,
  growField,
  ageAndMaybeDie,
  shouldRemove,
  resolveContacts,
} from './common.js';

export function classicTick(world, painter) {
  const s = world.settings;
  const paused = s.paused;
  const random = world.random;
  const list = world.particles;
  const growth = paused.fields ? 0 : s.fieldSpeed;
  const pull = s.fieldSpeed * s.attractionStrength;
  const checkReach = !paused.interactions;
  const attract = !paused.attraction;
  const motion = s.motion;
  const classicJitter = motion.on && motion.model === 'classic';
  const chargeK = s.chargeStrength;
  const spinK = s.spinStrength;

  painter.beginTick?.();

  for (let i = list.length - 1; i >= 0; --i) {
    const p = list[i];

    paintParticle(p, s, painter);
    growField(p, growth);

    if ((p.alive || p.ghost) && checkReach) {
      for (let j = 0; j < i; j++) {
        const q = list[j];
        if (!q.alive && !q.ghost) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const r = Math.sqrt(dx * dx + dy * dy);
        const kind = pairReach(p, q, r, s.trigger);
        if (kind === NONE) continue;
        if (attract) {
          const grav = (p.mass * q.mass) / (r * r);
          let step = pull / grav;
          // Charge: 1 for neutral pairs (the original), -1 for like charges
          // at strength 1 (they push apart), 3 for opposite charges.
          const qq = (p.charge || 0) * (q.charge || 0);
          if (qq !== 0) step *= 1 - 2 * chargeK * qq;
          moveTowards(p, q, step);
          if ((p.spin || q.spin) && r > 0 && kind !== GHOST_P && kind !== GHOST_Q) {
            swirl(p, q, dx / r, dy / r, Math.abs(step) * 0.5 * spinK);
          }
          // A ghost has no nucleus left to move: only the living one is pulled.
          if (kind === GHOST_P) p.vx = p.vy = 0;
          else if (kind === GHOST_Q) q.vx = q.vy = 0;
        }
        painter.line(p.x, p.y, q.x, q.y);
      }
    }

    if (classicJitter) {
      // Same four draws, in the same order, as the original.
      const signX = random() < 0.5 ? -1 : 1;
      const signY = random() < 0.5 ? -1 : 1;
      const jx = random() * motion.amount * signX;
      const jy = random() * motion.amount * signY;
      if (p.alive && !paused.jitter && !p.held) {
        p.x += jx;
        p.y += jy;
      }
    } else {
      if (!paused.movement && !p.held) {
        p.x += p.vx;
        p.y += p.vy;
      }
      if (motion.on && p.alive && !paused.jitter && !p.held) {
        applyMotion(p, motion, random, world.tickCount);
      }
    }

    ageAndMaybeDie(p, s);

    if (shouldRemove(p, world)) {
      list.splice(i, 1);
    }
  }

  resolveContacts(world);
  world.tickCount++;
}

// Spin: each particle pushes the other sideways (perpendicular to the line
// between them), in the direction of its own spin.
function swirl(p, q, ux, uy, amount) {
  const px = -uy;
  const py = ux;
  if (p.spin) {
    q.vx += px * p.spin * amount;
    q.vy += py * p.spin * amount;
  }
  if (q.spin) {
    p.vx -= px * q.spin * amount;
    p.vy -= py * q.spin * amount;
  }
}

// Draw the current state without changing anything (used while paused).
// The original kept drawing every frame while paused, so colours keep
// deepening; this keeps that.
export function paintFrozen(world, painter) {
  const s = world.settings;
  const list = world.particles;
  const checkReach = !s.paused.interactions;
  painter.beginTick?.();
  for (let i = list.length - 1; i >= 0; --i) {
    const p = list[i];
    paintParticle(p, s, painter);
    if ((!p.alive && !p.ghost) || !checkReach) continue;
    for (let j = 0; j < i; j++) {
      const q = list[j];
      if (!q.alive && !q.ghost) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      if (pairReach(p, q, Math.sqrt(dx * dx + dy * dy), s.trigger) !== NONE) {
        painter.line(p.x, p.y, q.x, q.y);
      }
    }
  }
}

// Sets both particles' velocities toward each other (overwriting them).
// Same branches and coefficients as the original moveTowards(). A negative
// step moves them apart.
function moveTowards(a, b, step) {
  const adx = Math.abs(b.x - a.x);
  const ady = Math.abs(b.y - a.y);
  const cofX = adx !== 0 ? 1 - 1 / adx : 0;
  const cofY = ady !== 0 ? 1 - 1 / ady : 0;
  const sx = step * cofX;
  const sy = step * cofY;

  if (a.x !== b.x) {
    const dirX = a.x > b.x ? -1 : 1;
    a.vx = dirX * sx;
    b.vx = -dirX * sx;
    setY(a, b, sy);
  } else {
    // Directly above or below: the original used the raw step here.
    a.vx = 0;
    b.vx = 0;
    setY(a, b, step);
  }
}

function setY(a, b, sy) {
  if (b.y > a.y) {
    a.vy = sy;
    b.vy = -sy;
  } else if (b.y < a.y) {
    a.vy = -sy;
    b.vy = sy;
  } else {
    a.vy = 0;
    b.vy = 0;
  }
}
