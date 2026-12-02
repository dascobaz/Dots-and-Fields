// Dots & Fields: boot, main loop and input.

import { classicDefaults } from './config.js';
import { mulberry32, randomSeed } from './rng.js';
import { World } from './sim/world.js';
import { classicTick, classicPaintFrozen } from './sim/classic.js';
import { Canvas2DRenderer } from './render/canvas2d.js';

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : randomSeed();
// ?manual: no automatic loop; ticks are driven from outside (used by the
// comparison test in tools/compare.mjs).
const manual = params.has('manual');
// ?dpr=1 forces a pixel ratio (also for the comparison test).
const pixelRatio = params.has('dpr') ? Number(params.get('dpr')) : window.devicePixelRatio || 1;

const settings = { ...classicDefaults };
const canvas = document.getElementById('canvas');
const hint = document.getElementById('hint');

const world = new World({
  width: window.innerWidth,
  height: window.innerHeight,
  settings,
  random: mulberry32(seed),
});

const renderer = new Canvas2DRenderer(canvas, {
  backgroundColor: settings.backgroundColor,
  lineColor: settings.lineColor,
  pixelRatio,
});
renderer.resize(window.innerWidth, window.innerHeight);

const state = { paused: false };

// One tick of time: simulate (or just repaint, when paused) and stamp.
function tick() {
  if (state.paused) {
    classicPaintFrozen(world, renderer);
  } else {
    classicTick(world, renderer);
  }
  renderer.present();
}

// Fixed time step: the simulation advances at settings.ticksPerSecond no
// matter how fast the screen refreshes (the original ran twice as fast on a
// 120 Hz display).
const MAX_TICKS_PER_FRAME = 4;
let lastTime = null;
let carry = 0;

function frame(now) {
  if (lastTime === null) lastTime = now;
  const stepMs = 1000 / settings.ticksPerSecond;
  carry += now - lastTime;
  lastTime = now;
  let n = 0;
  while (carry >= stepMs && n < MAX_TICKS_PER_FRAME) {
    tick();
    carry -= stepMs;
    n++;
  }
  if (n === MAX_TICKS_PER_FRAME) carry = 0; // fell behind: don't spiral
  requestAnimationFrame(frame);
}

if (!manual) requestAnimationFrame(frame);

// ---- Input ----------------------------------------------------------------

canvas.addEventListener('click', (evt) => {
  const rect = canvas.getBoundingClientRect();
  world.addParticle(evt.clientX - rect.left, evt.clientY - rect.top);
  hideHint();
});

window.addEventListener('resize', () => {
  world.resize(window.innerWidth, window.innerHeight);
  renderer.resize(window.innerWidth, window.innerHeight);
});

document.addEventListener('keydown', (evt) => {
  switch (evt.key) {
    case ' ':
      state.paused = !state.paused;
      evt.preventDefault();
      break;
    case 'ArrowLeft':
      state.paused = true;
      break;
    case 'ArrowRight':
      state.paused = false;
      break;
    case 'ArrowUp':
    case 'ArrowDown':
      settings.randomize = !settings.randomize;
      evt.preventDefault();
      break;
    case 's':
    case 'S':
      saveSnapshot();
      break;
    case 'c':
    case 'C':
      world.clear();
      renderer.clear();
      break;
    case 'h':
    case 'H':
    case '?':
      hint.classList.toggle('hidden');
      return;
    default:
      return;
  }
  showStatus();
});

function saveSnapshot() {
  const a = document.createElement('a');
  a.href = renderer.snapshotURL();
  a.download = `dots-and-fields-${Date.now()}.png`;
  a.click();
}

// ---- Hint and status ------------------------------------------------------

const status = document.getElementById('status');
let statusTimer = 0;

function showStatus() {
  status.textContent =
    (state.paused ? 'Paused' : 'Running') +
    ' · Random ' +
    (settings.randomize ? 'on' : 'off');
  status.classList.remove('hidden');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => status.classList.add('hidden'), 1500);
}

function hideHint() {
  hint.classList.add('hidden');
}

// ---- Hooks for testing and tinkering from the console ---------------------

window.dotsAndFields = {
  world,
  renderer,
  settings,
  state,
  seed,
  step(n = 1) {
    for (let i = 0; i < n; i++) tick();
  },
};
