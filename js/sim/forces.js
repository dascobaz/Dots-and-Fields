// Force models other than Classic. Artistic interpretations of physics, not
// simulations of it.
//
// Unlike Classic (where each pair overwrites velocities directly), these sum
// the forces from every interacting pair into an acceleration, then update
// velocity and position: particles keep momentum, overshoot and orbit.
// Fields still decide who interacts with whom (settings.trigger).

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

export const FORCE_MODELS = [
  ['classic', 'Classic'],
  ['newton', 'Newtonian'],
  ['yukawa', 'Yukawa (short range)'],
  ['lennard', 'Lennard-Jones (lattice)'],
  ['relativistic', 'Relativistic flavour'],
  ['quantum', 'Quantum flavour'],
];

export const FORCE_HELP = {
  classic: 'Your original rule: far pairs take big steps, near pairs creep, no momentum.',
  newton: 'Inverse-square gravity with momentum: particles fall together, overshoot and orbit.',
  yukawa: 'Gravity that fades quickly beyond the Range: tight local clusters, distant ones ignore each other.',
  lennard: 'Attract at a distance, repel up close: particles settle at a set spacing (about Range \u00f7 4) and form lattices.',
  relativistic: 'Each particle feels where the other was when its pull set out, and nothing moves faster than the field speed.',
  quantum: 'Pulls switch on and off at random, and light particles jitter more than heavy ones.',
};

const SOFTENING = 10; // px: keeps the inverse-square force finite up close
const MAX_ACCEL = 2; // px per tick per tick

export function fieldTick(world, painter) {
  const s = world.settings;
  const paused = s.paused;
  const random = world.random;
  const list = world.particles;
  const n = list.length;
  const growth = paused.fields ? 0 : s.fieldSpeed;
  const model = s.force;
  const G = 2 * s.attractionStrength;
  const chargeK = G * s.chargeStrength * 10000; // charge 1 pushes like mass 100 pulls
  const spinK = s.spinStrength * 0.8;
  const range = Math.max(s.forceRange, 1);
  const c = s.fieldSpeed;
  const motion = s.motion;

  painter.beginTick?.();

  // 1. Paint and grow, oldest first (same order as Classic).
  for (let i = n - 1; i >= 0; --i) {
    const p = list[i];
    paintParticle(p, s, painter);
    growField(p, growth);
    p.ax = 0;
    p.ay = 0;
  }

  // 2. Forces between every interacting pair.
  if (!paused.interactions) {
    const attract = !paused.attraction;
    for (let i = n - 1; i >= 0; --i) {
      const p = list[i];
      if (!p.alive && !p.ghost) continue;
      for (let j = 0; j < i; j++) {
        const q = list[j];
        if (!q.alive && !q.ghost) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const r = Math.sqrt(dx * dx + dy * dy);
        const kind = pairReach(p, q, r, s.trigger);
        if (kind === NONE) continue;
        painter.line(p.x, p.y, q.x, q.y);
        if (!attract || r === 0) continue;
        if (model === 'quantum' && random() < 0.5) continue; // the pull blinks off

        if (model === 'relativistic' && c > 0) {
          // Retarded positions: each feels where the other was r/c ticks ago.
          const rq = retarded(p, q, r, c);
          const rp = retarded(q, p, r, c);
          applyPair(p, q, rq.dx, rq.dy, rq.r, kind, 'p');
          applyPair(p, q, -rp.dx, -rp.dy, rp.r, kind, 'q');
        } else {
          applyPair(p, q, dx, dy, r, kind, 'both');
        }
      }
    }
  }

  // Force on the pair p (older) and q, along (dx, dy) from p to q.
  // who: 'p', 'q' or 'both' (relativistic computes each side separately).
  function applyPair(p, q, dx, dy, r, kind, who) {
    if (r <= 0) return;
    const ux = dx / r;
    const uy = dy / r;
    const mp = Math.max(p.mass, 1);
    const mq = Math.max(q.mass, 1);
    const d2 = r * r + SOFTENING * SOFTENING;
    let F; // attraction, positive pulls together
    switch (model) {
      case 'yukawa':
        F = ((G * mp * mq) / d2) * Math.exp(-r / range);
        break;
      case 'lennard': {
        const sigma = range / 4;
        const sr6 = Math.pow(sigma / Math.max(r, sigma * 0.5), 6);
        const eps = 0.003 * G * mp * mq;
        // Positive (attractive) far out, negative (repulsive) inside ~1.12 sigma.
        F = ((24 * eps) / Math.max(r, sigma * 0.5)) * (sr6 - 2 * sr6 * sr6);
        break;
      }
      default:
        F = (G * mp * mq) / d2;
    }
    const qq = (p.charge || 0) * (q.charge || 0);
    if (qq !== 0) F -= (chargeK * qq) / d2; // like charges repel

    let fx = F * ux;
    let fy = F * uy;
    const gravMag = Math.abs(F);
    const pGets = who !== 'q' && kind !== GHOST_P;
    const qGets = who !== 'p' && kind !== GHOST_Q;
    if (pGets) {
      p.ax += fx / mp;
      p.ay += fy / mp;
      if (q.spin) {
        p.ax -= -uy * q.spin * spinK * (gravMag / mp);
        p.ay -= ux * q.spin * spinK * (gravMag / mp);
      }
    }
    if (qGets) {
      q.ax -= fx / mq;
      q.ay -= fy / mq;
      if (p.spin) {
        q.ax += -uy * p.spin * spinK * (gravMag / mq);
        q.ay += ux * p.spin * spinK * (gravMag / mq);
      }
    }
  }

  // 3. Move.
  const drag = 1 - s.drag;
  for (let i = n - 1; i >= 0; --i) {
    const p = list[i];
    if (!p.alive || p.held) continue;
    if (!paused.movement) {
      let ax = p.ax;
      let ay = p.ay;
      const a = Math.hypot(ax, ay);
      if (a > MAX_ACCEL) {
        ax *= MAX_ACCEL / a;
        ay *= MAX_ACCEL / a;
      }
      if (model === 'relativistic' && c > 0) {
        // Harder to push the closer you get to the field speed.
        const v2 = (p.vx * p.vx + p.vy * p.vy) / (c * c);
        const gamma = 1 / Math.sqrt(Math.max(1 - v2, 1e-4));
        ax /= gamma * gamma * gamma;
        ay /= gamma * gamma * gamma;
      }
      p.vx = (p.vx + ax) * drag;
      p.vy = (p.vy + ay) * drag;
      if (model === 'relativistic' && c > 0) {
        const v = Math.hypot(p.vx, p.vy);
        const cap = 0.99 * c;
        if (v > cap) {
          p.vx *= cap / v;
          p.vy *= cap / v;
        }
      }
      p.x += p.vx;
      p.y += p.vy;
    }
    if (!paused.jitter) {
      if (motion.on) {
        if (motion.model === 'classic') {
          p.x += (random() * 2 - 1) * motion.amount;
          p.y += (random() * 2 - 1) * motion.amount;
        } else {
          applyMotion(p, motion, random, world.tickCount);
        }
      }
      if (model === 'quantum') {
        // Lighter particles are fuzzier.
        const sd = 0.6 / Math.sqrt(Math.max(p.mass, 1) / 100);
        p.x += gauss(random) * sd;
        p.y += gauss(random) * sd;
      }
    }
  }

  // 4. Age, contacts, remove.
  for (let i = n - 1; i >= 0; --i) ageAndMaybeDie(list[i], s);
  resolveContacts(world);
  for (let i = list.length - 1; i >= 0; --i) {
    if (shouldRemove(list[i], world)) list.splice(i, 1);
  }

  world.tickCount++;
}

// Where `src` was when its pull, now reaching `obs`, set out: its position
// r/c ticks ago, estimated from its current velocity.
function retarded(obs, src, r, c) {
  const t = r / c;
  const x = src.x - src.vx * t;
  const y = src.y - src.vy * t;
  const dx = x - obs.x;
  const dy = y - obs.y;
  return { dx, dy, r: Math.sqrt(dx * dx + dy * dy) };
}

function gauss(random) {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
