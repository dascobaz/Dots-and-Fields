// Default settings. These are the values from the original dotsandfields.html.

export const classicDefaults = {
  coreColor: '#FFFFFF',
  coreRadius: 10, // nucleus size
  coreMass: 100,
  fieldStartRadius: 10, // a new field starts this big
  fieldSpeed: 1, // px per tick the field front grows (the "speed of light")
  maxAge: 2000, // lifespan in ticks
  ageRate: 1, // lifespan used per tick
  fieldAlpha: 0.1,
  voidColor: 'rgba(0,0,0,.15)', // what a dead particle's field turns into
  backgroundColor: '#000000',
  lineColor: '#000000',
  randomize: false, // random size/lifespan/mass when placed, and random jitter
  jitter: 10, // max random jump per axis per tick when randomize is on
  ticksPerSecond: 60, // the original ran one step per screen refresh
};
