// Random motion models (everything except 'classic', which lives in
// classic.js because it is part of the original loop).
//
// Each model moves a particle by a small random amount per tick, scaled by
// settings.motion.amount. They are added on top of velocity motion.

export const MOTION_MODELS = [
  ['classic', 'Classic jitter'],
  ['brownian', 'Brownian'],
  ['wander', 'Wandering'],
  ['flow', 'Flow field'],
  ['levy', 'Lévy flight'],
];

export const MOTION_HELP = {
  classic: 'Uniform jumps of up to the amount each tick, replacing velocity (the original random mode)',
  brownian: 'Gaussian kicks every tick: a fuzzy random walk',
  wander: 'Smoothly drifting velocity (Ornstein-Uhlenbeck): lazy, curving paths',
  flow: 'Particles ride invisible swirling currents that slowly change',
  levy: 'Mostly small steps with rare long jumps',
};

export function applyMotion(p, motion, random, tick) {
  const a = motion.amount;
  switch (motion.model) {
    case 'brownian': {
      p.x += gauss(random) * a * 0.35;
      p.y += gauss(random) * a * 0.35;
      break;
    }
    case 'wander': {
      // Ornstein-Uhlenbeck velocity: decays toward zero, nudged randomly.
      p.wx = (p.wx || 0) * 0.96 + gauss(random) * a * 0.04;
      p.wy = (p.wy || 0) * 0.96 + gauss(random) * a * 0.04;
      p.x += p.wx;
      p.y += p.wy;
      break;
    }
    case 'flow': {
      // A smooth, slowly changing angle field built from a few sine waves.
      // No random draws: where you are decides where you drift.
      const t = tick * 0.004;
      const angle =
        Math.PI *
        (Math.sin(p.x * 0.0071 + t) +
          Math.sin(p.y * 0.0093 - t * 0.8) +
          Math.sin((p.x - p.y) * 0.0047 + t * 0.5 + 1.3));
      const step = a * 0.12;
      p.x += Math.cos(angle) * step;
      p.y += Math.sin(angle) * step;
      break;
    }
    case 'levy': {
      // Step length from a heavy-tailed (Pareto) distribution.
      const u = Math.max(random(), 0.0005);
      const len = Math.min(a * 0.06 * Math.pow(u, -1 / 1.5), a * 8);
      const angle = random() * 2 * Math.PI;
      p.x += Math.cos(angle) * len;
      p.y += Math.sin(angle) * len;
      break;
    }
    default:
      break;
  }
}

// Standard normal random number (Box-Muller).
function gauss(random) {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
