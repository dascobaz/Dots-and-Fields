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
// Each part can be paused separately (settings.paused): field growth,
// ageing, interactions (reach checks and lines), attraction, movement and
// jitter. A particle being dragged by the user (p.held) doesn't move itself.

const OFFSCREEN_MARGIN = 1; // remove live particles more than 1 screen away

export function classicTick(world, painter) {
  const s = world.settings;
  const paused = s.paused;
  const random = world.random;
  const list = world.particles;
  const growth = paused.fields ? 0 : s.fieldSpeed;
  const pull = s.fieldSpeed * s.attractionStrength;
  const checkReach = !paused.interactions;
  const attract = !paused.attraction;

  painter.beginTick?.();

  for (let i = list.length - 1; i >= 0; --i) {
    const p = list[i];

    if (!p.held) {
      // A particle being dragged isn't painted, so arranging leaves no smear.
      painter.field(p.x, p.y, p.fieldRadius, p.fieldColor);
      painter.core(p.x, p.y, p.coreRadius, p.coreColor);
    }

    p.fieldRadius += growth;

    if (p.alive && checkReach) {
      for (let j = 0; j < i; j++) {
        const q = list[j];
        if (!q.alive) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const r = Math.sqrt(dx * dx + dy * dy);
        if (r <= p.fieldRadius) {
          if (attract) {
            const grav = (p.mass * q.mass) / (r * r);
            moveTowards(p, q, pull / grav);
          }
          painter.line(p.x, p.y, q.x, q.y);
        }
      }
    }

    if (s.randomize) {
      // Same four draws, in the same order, as the original.
      const signX = random() < 0.5 ? -1 : 1;
      const signY = random() < 0.5 ? -1 : 1;
      const jx = random() * s.jitter * signX;
      const jy = random() * s.jitter * signY;
      if (p.alive && !paused.jitter && !p.held) {
        p.x += jx;
        p.y += jy;
      }
    } else if (!paused.movement && !p.held) {
      p.x += p.vx;
      p.y += p.vy;
    }

    if (!paused.ageing) p.lifespan -= s.ageRate;

    if (p.alive && p.lifespan <= 0) {
      // The nucleus vanishes and its field restarts as a spreading void.
      p.alive = false;
      p.coreRadius = 0;
      p.vx = 0;
      p.vy = 0;
      p.fieldRadius = 0;
      p.fieldColor = s.voidColor;
    }

    if (shouldRemove(p, world)) {
      list.splice(i, 1);
    }
  }

  world.tickCount++;
}

// Draw the current state without changing anything (used while paused).
// The original kept drawing every frame while paused, so colours keep
// deepening; this keeps that.
export function classicPaintFrozen(world, painter) {
  const list = world.particles;
  const checkReach = !world.settings.paused.interactions;
  painter.beginTick?.();
  for (let i = list.length - 1; i >= 0; --i) {
    const p = list[i];
    if (!p.held) {
      // A particle being dragged isn't painted, so arranging leaves no smear.
      painter.field(p.x, p.y, p.fieldRadius, p.fieldColor);
      painter.core(p.x, p.y, p.coreRadius, p.coreColor);
    }
    if (!p.alive || !checkReach) continue;
    for (let j = 0; j < i; j++) {
      const q = list[j];
      if (!q.alive) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      if (Math.sqrt(dx * dx + dy * dy) <= p.fieldRadius) {
        painter.line(p.x, p.y, q.x, q.y);
      }
    }
  }
}

// Sets both particles' velocities toward each other (overwriting them).
// Same branches and coefficients as the original moveTowards().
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

function shouldRemove(p, world) {
  const w = world.width;
  const h = world.height;
  if (!p.alive && p.fieldRadius > w / 3) return true;
  const mx = w * OFFSCREEN_MARGIN;
  const my = h * OFFSCREEN_MARGIN;
  return p.x < -mx || p.x > w + mx || p.y < -my || p.y > h + my;
}
