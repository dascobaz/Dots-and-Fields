// Default settings. The Classic values are the ones from the original
// dotsandfields.html; with these defaults the picture is pixel-identical to it.

export const classicDefaults = {
  // Particles
  coreColor: '#FFFFFF',
  coreRadius: 10, // nucleus size
  coreMass: 100,
  maxAge: 2000, // lifespan in ticks
  ageRate: 1, // lifespan used per tick
  randomize: false, // random size/lifespan/mass when placed, and random jitter
  jitter: 10, // max random jump per axis per tick when randomize is on

  // Fields
  fieldStartRadius: 10, // a new field starts this big
  fieldSpeed: 1, // px per tick the field front grows (the "speed of light")
  fieldAlpha: 0.1,
  voidColor: 'rgba(0,0,0,.15)', // what a dead particle's field turns into

  // Attraction. The Classic step is fieldSpeed / (m1*m2/r^2); this scales it,
  // so field speed and pull can be adjusted separately.
  attractionStrength: 1,

  // Time
  timeScale: 1, // 1 = 60 ticks per second, like the original at 60 Hz
  baseTicksPerSecond: 60,

  // Each part of the simulation can be paused on its own. The master pause
  // (state.paused in main.js) stops time altogether.
  paused: {
    fields: false, // field fronts and voids stop spreading
    ageing: false, // lifespans stop running down
    interactions: false, // no field-reach checks: no lines, no attraction
    attraction: false, // lines still show, but nothing is pulled
    movement: false, // velocities aren't applied
    jitter: false, // random-mode jitter stops
  },

  // Lines between attracting particles
  showLines: true,
  lineMode: 'baked', // 'baked' into the painting (original) or 'overlay' (not kept)
  lineColor: '#000000',
  lineOpacity: 1,

  // Look
  backgroundColor: '#000000',
};

// Deep-enough copy of the defaults (the pause flags are nested).
export function freshSettings() {
  return { ...classicDefaults, paused: { ...classicDefaults.paused } };
}
