// Dots & Fields: boot, main loop and keyboard.

import { freshSettings, isRandomAll, setRandomAll } from './config.js';
import { mulberry32, randomSeed } from './rng.js';
import { World } from './sim/world.js';
import { classicTick, paintFrozen } from './sim/classic.js';
import { fieldTick } from './sim/forces.js';
import { Canvas2DRenderer } from './render/canvas2d.js';
import { attachPointerInput } from './input.js';
import { Panel } from './ui/panel.js';

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : randomSeed();
// ?manual: no automatic loop; ticks are driven from outside (used by the
// comparison test in tools/compare.mjs).
const manual = params.has('manual');
// ?dpr=1 forces a pixel ratio (also for the comparison test).
const pixelRatio = params.has('dpr') ? Number(params.get('dpr')) : window.devicePixelRatio || 1;

const settings = freshSettings();
const canvas = document.getElementById('canvas');
const overlay = document.getElementById('overlay');
const hint = document.getElementById('hint');

const world = new World({
  width: window.innerWidth,
  height: window.innerHeight,
  settings,
  random: mulberry32(seed),
});

const renderer = new Canvas2DRenderer(canvas, overlay, settings, { pixelRatio });
renderer.resize(window.innerWidth, window.innerHeight);

const state = {
  paused: false, // master pause: time stops
  tool: 'place', // 'place' | 'move' | 'aim'
  selected: null, // a particle, or null
  aim: null, // the velocity arrow while aiming
  panelOpen: window.innerWidth >= 700 && !manual,
};

// One tick of time: simulate (or just repaint, when paused) and stamp.
function tick() {
  if (state.paused) {
    paintFrozen(world, renderer);
  } else if (settings.force === 'classic') {
    classicTick(world, renderer);
  } else {
    fieldTick(world, renderer);
  }
  renderer.present();
}

// Fixed time step: the simulation advances at a steady rate no matter how
// fast the screen refreshes. Time speed changes the number of ticks per second.
const MAX_TICKS_PER_FRAME = 16;
let lastTime = null;
let carry = 0;
let lastPanelSync = 0;

function frame(now) {
  if (lastTime === null) lastTime = now;
  const stepMs = 1000 / (settings.baseTicksPerSecond * settings.timeScale);
  carry += now - lastTime;
  lastTime = now;
  let n = 0;
  while (carry >= stepMs && n < MAX_TICKS_PER_FRAME) {
    tick();
    carry -= stepMs;
    n++;
  }
  if (n === MAX_TICKS_PER_FRAME) carry = 0; // fell behind: don't spiral

  if (state.selected && !world.has(state.selected)) state.selected = null;
  renderer.drawOverlay(state, world);
  if (now - lastPanelSync > 200) {
    panel.syncSelection();
    lastPanelSync = now;
  }
  requestAnimationFrame(frame);
}

// ---- Actions shared by the panel and the keyboard -------------------------

const actions = {
  togglePause() {
    state.paused = !state.paused;
    changed();
  },
  togglePanel() {
    state.panelOpen = !state.panelOpen;
    changed();
  },
  setTool(tool) {
    state.tool = tool;
    canvas.dataset.tool = tool;
    changed();
  },
  deleteSelected() {
    if (state.selected) world.remove(state.selected);
    state.selected = null;
    changed();
  },
  save() {
    const a = document.createElement('a');
    a.href = renderer.snapshotURL();
    a.download = `dots-and-fields-${Date.now()}.png`;
    a.click();
  },
  clear() {
    world.clear();
    renderer.clear();
    state.selected = null;
    changed();
  },
  toggleRandomAll() {
    setRandomAll(settings, !isRandomAll(settings));
    changed();
  },
  resetSettings() {
    const fresh = freshSettings();
    for (const k of Object.keys(fresh)) settings[k] = fresh[k];
    changed();
  },
};

const panel = new Panel(document.getElementById('panel'), { settings, state, world, actions });

function changed() {
  panel.sync();
  hint.classList.add('hidden');
}

attachPointerInput(canvas, { world, state, onChange: changed });
canvas.dataset.tool = state.tool;

window.addEventListener('resize', () => {
  world.resize(window.innerWidth, window.innerHeight);
  renderer.resize(window.innerWidth, window.innerHeight);
});

// ---- Keyboard -------------------------------------------------------------

const PAUSE_KEYS = { f: 'fields', a: 'ageing', i: 'interactions', g: 'attraction', m: 'movement', j: 'jitter' };

document.addEventListener('keydown', (evt) => {
  if (evt.metaKey || evt.ctrlKey || evt.altKey) return;
  const t = evt.target;
  const key = evt.key.length === 1 ? evt.key.toLowerCase() : evt.key;
  if (t instanceof Element && t.closest('input, select, textarea, button')) {
    // Let focused controls handle their own keys (typing, sliders, toggles).
    const typing = (t instanceof HTMLInputElement && (t.type === 'number' || t.type === 'text')) || t instanceof HTMLTextAreaElement;
    if (key === 'Escape') {
      t.blur();
      return;
    }
    if (typing || [' ', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
  }

  if (PAUSE_KEYS[key]) {
    settings.paused[PAUSE_KEYS[key]] = !settings.paused[PAUSE_KEYS[key]];
    changed();
    return;
  }

  switch (key) {
    case ' ':
      actions.togglePause();
      break;
    case 'ArrowLeft':
      state.paused = true;
      changed();
      break;
    case 'ArrowRight':
      state.paused = false;
      changed();
      break;
    case 'ArrowUp':
    case 'ArrowDown':
      actions.toggleRandomAll();
      break;
    case '[':
    case ']': {
      const scales = Panel.timeScales();
      const i = Math.max(0, scales.indexOf(settings.timeScale)) + (key === ']' ? 1 : -1);
      settings.timeScale = scales[Math.min(scales.length - 1, Math.max(0, i))];
      changed();
      break;
    }
    case 'l':
      settings.showLines = !settings.showLines;
      changed();
      break;
    case '1':
      actions.setTool('place');
      break;
    case '2':
      actions.setTool('move');
      break;
    case '3':
      actions.setTool('aim');
      break;
    case 'Delete':
    case 'Backspace':
      actions.deleteSelected();
      break;
    case 'Escape':
      state.selected = null;
      changed();
      break;
    case 's':
      actions.save();
      break;
    case 'c':
      actions.clear();
      break;
    case 'p':
      actions.togglePanel();
      break;
    case 'h':
    case '?':
      hint.classList.toggle('hidden');
      return;
    default:
      return;
  }
  evt.preventDefault();
});

if (!manual) requestAnimationFrame(frame);

// ---- Hooks for testing and tinkering from the console ---------------------

window.dotsAndFields = {
  world,
  renderer,
  settings,
  state,
  seed,
  actions,
  step(n = 1) {
    for (let i = 0; i < n; i++) tick();
  },
};
