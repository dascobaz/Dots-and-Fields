// Ready-made starting scenes.
//
// A template sets the forces it needs, then places particles through the
// normal brush (so palettes and random draws work as usual) and adjusts each
// one. Everything is computed from the screen size and the seeded random
// generator, so a template replays exactly.

import { classicDefaults } from '../config.js';

// Settings a template always resets to the defaults before applying its own,
// so it behaves the same whatever was set before. Colours, lines and voids
// are left as they are.
const FORCE_KEYS = [
  'force',
  'trigger',
  'drag',
  'forceRange',
  'chargeStrength',
  'spinStrength',
  'contact',
  'bounciness',
  'attractionStrength',
  'fieldSpeed',
];

const TAU = Math.PI * 2;

export const TEMPLATES = [
  {
    id: 'bloom',
    name: 'Classic bloom',
    help: 'Your original rules: a ring of eight around a centre. Fields spread, reach each other and the ring pulls in.',
    settings: {},
    build(add, w, h) {
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.28;
      add(cx, cy, {});
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        add(cx + r * Math.cos(a), cy + r * Math.sin(a), {});
      }
    },
  },
  {
    id: 'binary',
    name: 'Binary pair',
    help: 'Two equal heavy particles orbiting each other under Newtonian gravity.',
    settings: { force: 'newton', trigger: 'instant', drag: 0 },
    build(add, w, h, s) {
      const a = Math.min(w, h) * 0.12; // each one's distance from the centre
      const m = 200;
      const G = 2 * s.attractionStrength;
      // Circular orbit with the softened force G m^2 / (r^2 + 10^2), r = 2a.
      const v = Math.sqrt((G * m * a) / (4 * a * a + 100));
      add(w / 2 - a, h / 2, { mass: m, size: 12, life: 6000, vy: v });
      add(w / 2 + a, h / 2, { mass: m, size: 12, life: 6000, vy: -v });
    },
  },
  {
    id: 'carbon',
    name: 'Carbon-like shells',
    help: 'A heavy nucleus of charge +6 with six light negative particles in two shells (2 and 4). Artistic, not chemistry.',
    settings: { force: 'newton', trigger: 'instant', drag: 0, chargeStrength: 0.02 },
    build(add, w, h, s) {
      const cx = w / 2;
      const cy = h / 2;
      const unit = Math.min(w, h) / 800;
      const M = 1500;
      const m = 5;
      const Z = 6;
      add(cx, cy, { mass: M, size: 14, life: 6000, charge: Z });
      const G = 2 * s.attractionStrength;
      const k = G * s.chargeStrength * 10000;
      const shells = [
        [2, 80 * unit],
        [4, 170 * unit],
      ];
      for (const [n, r] of shells) {
        // Speed for a circular orbit around the nucleus alone.
        const F = (G * M * m + k * Z) / (r * r + 100);
        const v = Math.sqrt(Math.min(F / m, 2) * r);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + (n === 4 ? Math.PI / 4 : 0);
          add(cx + r * Math.cos(a), cy + r * Math.sin(a), {
            mass: m,
            size: 3,
            life: 6000,
            charge: -1,
            vx: -Math.sin(a) * v,
            vy: Math.cos(a) * v,
          });
        }
      }
    },
  },
  {
    id: 'lattice',
    name: 'Lattice',
    help: 'A slightly jumbled grid under Lennard-Jones forces, settling into a crystal.',
    settings: { force: 'lennard', trigger: 'instant', forceRange: 160, drag: 0.02 },
    build(add, w, h, s, random) {
      const spacing = 1.12 * (s.forceRange / 4) * 1.15;
      const cols = 9;
      const rows = 7;
      const x0 = w / 2 - ((cols - 1) * spacing) / 2;
      const y0 = h / 2 - ((rows - 1) * spacing * 0.87) / 2;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const jx = (random() - 0.5) * spacing * 0.3;
          const jy = (random() - 0.5) * spacing * 0.3;
          add(x0 + i * spacing + (j % 2 ? spacing / 2 : 0) + jx, y0 + j * spacing * 0.87 + jy, {
            mass: 60,
            size: 5,
            life: 6000,
          });
        }
      }
    },
  },
  {
    id: 'disk',
    name: 'Spinning disk',
    help: 'Forty light particles turning around a heavy centre, like a small galaxy.',
    settings: { force: 'newton', trigger: 'instant', drag: 0.001 },
    build(add, w, h, s, random) {
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.35;
      const M = 600;
      const G = 2 * s.attractionStrength;
      add(cx, cy, { mass: M, size: 10, life: 6000 });
      for (let i = 0; i < 40; i++) {
        const r = R * (0.4 + 0.6 * Math.sqrt(random()));
        const a = random() * TAU;
        const v = Math.sqrt((G * M * r) / (r * r + 100));
        add(cx + r * Math.cos(a), cy + r * Math.sin(a), {
          mass: 2,
          size: 3,
          life: 6000,
          vx: -Math.sin(a) * v,
          vy: Math.cos(a) * v,
        });
      }
    },
  },
  {
    id: 'collision',
    name: 'Colliding clusters',
    help: 'Two clusters flying at each other. Particles that touch merge.',
    settings: { force: 'newton', trigger: 'instant', drag: 0, contact: 'merge' },
    build(add, w, h, s, random) {
      const r = Math.min(w, h) * 0.1;
      const off = Math.min(w * 0.3, 360);
      for (const side of [-1, 1]) {
        const cx = w / 2 + side * off;
        const cy = h / 2 + side * r * 0.6;
        for (let i = 0; i < 12; i++) {
          const rr = r * Math.sqrt(random());
          const a = random() * TAU;
          add(cx + rr * Math.cos(a), cy + rr * Math.sin(a), {
            mass: 40,
            size: 5,
            life: 6000,
            vx: -side * 1.2,
          });
        }
      }
    },
  },
];

export function templateById(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}

// Apply a template to a world: forces first, then particles.
export function applyTemplate(template, world, settings) {
  for (const k of FORCE_KEYS) settings[k] = classicDefaults[k];
  Object.assign(settings, structuredClone(template.settings));
  const w = world.width;
  const h = world.height;
  const add = (x, y, props) => {
    const p = world.addParticle(x, y);
    if (props.mass !== undefined) p.mass = props.mass;
    if (props.size !== undefined) p.coreRadius = props.size;
    if (props.life !== undefined) p.lifespan = props.life;
    if (props.charge) p.charge = props.charge;
    if (props.spin) p.spin = props.spin;
    if (props.vx) p.vx = props.vx;
    if (props.vy) p.vy = props.vy;
    return p;
  };
  template.build(add, w, h, settings, world.random);
}
