// Default settings. The Classic values are the ones from the original
// dotsandfields.html; with these the picture is pixel-identical to it. The app
// starts from them with Spray and Random everything on (see freshSettings).

export const classicDefaults = {
  // ---- New particles ("the brush")
  // Each property is either a fixed value, or drawn at random between min
  // and max when the particle is placed. The original's random mode is the
  // range 0..value, which is what min/max default to.
  brush: {
    size: { value: 10, random: false, min: 0, max: 10 }, // nucleus radius, px
    mass: { value: 100, random: false, min: 0, max: 100 },
    life: { value: 2000, random: false, min: 0, max: 2000 }, // lifespan in ticks
    // Phase 3. These only draw random numbers when their option is on, so
    // the Classic picture stays reproducible.
    fieldSpeed: { value: 1, random: false, min: 0.5, max: 2 }, // x the global field speed
    charge: { value: 0, random: false, min: -1, max: 1 }, // rounded to -1, 0 or +1
    spin: { value: 0, random: false, min: -1, max: 1 },
  },
  // Touch and pen (Phase 5)
  touch: {
    pressureSize: true, // pen pressure scales the nucleus size
    pressureMin: 0.4, // size factor at the lightest touch
    pressureMax: 1.6, // ...and at full pressure
    fingersNavigate: true, // once a pen is used, fingers pan and zoom instead of drawing
  },
  // Place tool: hold and drag to spray particles, one every sprayGap px.
  spray: false,
  sprayGap: 24,
  coreColor: '#FFFFFF',
  ageRate: 1, // lifespan used per tick

  // ---- Field colours
  // 'classic' is the original "nice random colours" generator.
  palette: 'classic', // classic | rainbow | pastel | warm | cool | neon | gray | rgb | byMass | fixed
  fixedColor: '#ff7a1a', // used by the 'fixed' palette
  fieldAlpha: 0.1, // opacity of each field disk, painted every tick

  // ---- Fields
  fieldStartRadius: 10, // a new field starts this big
  fieldSpeed: 1, // px per tick the field front grows (the "speed of light")
  // When does an attraction start?
  //  nucleus: the older particle's field reaches the newer one's nucleus (original)
  //  touch:   the two fields touch
  //  both:    each field has reached the other's nucleus
  //  instant: always, regardless of distance
  trigger: 'nucleus',

  // ---- Voids: when a particle dies its field restarts as a spreading void
  voids: {
    show: true,
    color: '#000000',
    strength: 0.15, // opacity of the void disk, painted every tick
    reach: 1 / 3, // the void disappears once its radius passes this fraction of the screen width
    // Off (original): a dead particle stops pulling instantly, everywhere.
    // On: it keeps pulling until its void front reaches you, so the loss of
    // gravity also spreads at field speed.
    delayedPull: false,
  },

  // ---- Attraction. The Classic step is fieldSpeed / (m1*m2/r^2); this
  // scales it, so field speed and pull can be adjusted separately.
  attractionStrength: 1,

  // ---- Forces (Phase 3)
  // classic | newton | yukawa | lennard | relativistic | quantum (see sim/forces.js)
  force: 'classic',
  drag: 0.005, // velocity lost per tick in the momentum models
  forceRange: 120, // px: Yukawa fall-off, Lennard-Jones spacing (about range / 4)
  chargeStrength: 1, // how strongly charges push and pull
  spinStrength: 1, // how strongly spin swirls pairs around each other
  // When two nuclei touch: none (pass through, original) | merge | bounce |
  // charge (opposites merge, likes bounce) | mass (heavy swallows light)
  contact: 'none',
  bounciness: 0.8,
  showMarks: true, // + / - and spin marks on the overlay

  // ---- Random motion
  // 'classic': a uniform jump of up to +/-amount px per axis every tick, which
  // replaces velocity motion (the original's random mode). The other models
  // add to velocity motion instead.
  motion: {
    on: false,
    model: 'classic', // classic | brownian | wander | flow | levy
    amount: 10,
  },

  // ---- Things that place particles by themselves (Phase 4)
  ambient: {
    on: false, // place a particle at a random spot every `every` ticks
    every: 90,
    max: 30, // ...while fewer than this many are alive
  },
  emitter: {
    every: 30, // ticks between particles, for new emitters
    spread: 0.3, // radians of random spread around the emitter's direction
    max: 250, // emitters pause while there are this many particles
  },

  // ---- Time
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
    jitter: false, // random motion stops
  },

  // ---- Lines between attracting particles
  showLines: true,
  lineMode: 'baked', // 'baked' into the painting (original) or 'overlay' (not kept)
  lineColor: '#000000',
  lineOpacity: 1,
  // exact: every line stroked on its own (original). auto: exact until a step
  // has more than 400 lines, then batched for speed. fast: always batched.
  lineDrawing: 'auto',

  // ---- Look
  backgroundColor: '#000000',
};

// The original's settings, exactly (pixel-identical picture).
export function classicSettings() {
  return structuredClone(classicDefaults);
}

// What the app starts with: the original, plus Spray and Random everything
// switched on. "Original settings" in the panel (or ?classic in the URL)
// gives the exact original instead.
export function freshSettings() {
  const s = classicSettings();
  s.spray = true;
  setRandomAll(s, true);
  return s;
}

// "Random mode" as the original's arrow keys toggled it: random size, mass and
// life when placing, plus random motion.
export function isRandomAll(s) {
  const b = s.brush;
  return b.size.random && b.mass.random && b.life.random && s.motion.on;
}

export function setRandomAll(s, on) {
  s.brush.size.random = on;
  s.brush.mass.random = on;
  s.brush.life.random = on;
  s.motion.on = on;
}
