// Dots & Fields: boot, main loop and keyboard.

import { freshSettings, classicSettings, isRandomAll, setRandomAll } from './config.js';
import { mulberry32, randomSeed } from './rng.js';
import { World } from './sim/world.js';
import { Canvas2DRenderer } from './render/canvas2d.js';
import { attachPointerInput } from './input.js';
import { Scene, encodeScene, decodeScene } from './scene/scene.js';
import { renderHighRes, startVideo } from './scene/export.js';
import { setupApp } from './app.js';
import { Panel } from './ui/panel.js';

const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : randomSeed();
// ?manual: no automatic loop; ticks are driven from outside (used by the
// comparison test in tools/compare.mjs).
const manual = params.has('manual');
// ?dpr=1 forces a pixel ratio (also for the comparison test).
const pixelRatio = params.has('dpr') ? Number(params.get('dpr')) : window.devicePixelRatio || 1;

// ?classic starts with the exact original settings (used by tools/compare.mjs).
const settings = params.has('classic') ? classicSettings() : freshSettings();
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
  tool: 'place', // 'place' | 'move' | 'aim' | 'pan'
  selected: null, // a particle, or null
  aim: null, // the velocity arrow while aiming
  panelOpen: window.innerWidth >= 700 && !manual,
  busy: null, // while rebuilding or replaying: { label, progress, watch }
};

// Everything that changes the world goes through the scene, which records
// it for undo, save, share, replay and export.
const scene = new Scene({ world, renderer, settings, state }, seed);

// One tick of time: simulate (or just repaint, when paused) and stamp.
function tick() {
  scene.step();
}

// ---- Rebuilding and replaying ----------------------------------------------
//
// A job drives a Runner: 'fast' rebuilds as quickly as possible (undo, load),
// 'watch' replays at normal speed so you can see the picture build.

let job = null;

function runJob(runner, { watch = false, label = 'Rebuilding' } = {}) {
  return new Promise((resolve) => {
    job = { runner, watch, label, resolve };
    state.busy = { label, progress: 0, watch };
    state.selected = null;
    changed();
    if (manual) {
      while (job) advanceJob(Infinity);
    }
  });
}

// Advance the job; for a watched replay, `ticks` is how many ticks are due.
function advanceJob(ticks) {
  const r = job.runner;
  if (job.watch) {
    for (let i = 0; i < ticks && r.frame < r.target; i++) r.step();
  } else {
    r.runTo(r.target, 25);
  }
  state.busy.progress = r.target ? Math.min(1, r.frame / r.target) : 1;
  if (r.frame >= r.target) {
    r.applyDue();
    scene.resumeAfter(r);
    const done = job.resolve;
    job = null;
    state.busy = null;
    changed();
    done();
  }
}

function skipReplay() {
  if (job && job.watch) {
    job.watch = false;
    state.busy.watch = false;
    state.busy.label = 'Finishing';
  }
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
    carry -= stepMs;
    n++;
  }
  if (n === MAX_TICKS_PER_FRAME) carry = 0; // fell behind: don't spiral
  if (job) {
    advanceJob(n);
  } else {
    // Keep the page responsive with very busy scenes: stop after ~40 ms of
    // work, and let time run slower rather than freezing the screen.
    const start = performance.now();
    for (let i = 0; i < n; i++) {
      tick();
      if (performance.now() - start > 40) {
        carry = 0;
        break;
      }
    }
  }
  updateBusy();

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
    if (state.busy) return;
    scene.do({ t: 'pause', on: !state.paused });
    changed();
  },
  setPaused(on) {
    if (state.busy || state.paused === on) return;
    scene.do({ t: 'pause', on });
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
    if (state.selected && !state.busy) {
      scene.markUndo();
      scene.do({ t: 'del', id: state.selected.id });
    }
    state.selected = null;
    changed();
  },
  editSelected(key, value) {
    const p = state.selected;
    if (!p || state.busy) return;
    scene.markUndo(`prop:${p.id}:${key}`);
    scene.do({ t: 'prop', id: p.id, k: key, v: value });
  },
  stopSelected() {
    const p = state.selected;
    if (!p || state.busy) return;
    scene.markUndo();
    scene.do({ t: 'vel', id: p.id, vx: 0, vy: 0 });
    changed();
  },
  save() {
    download(renderer.snapshotURL(), `dots-and-fields-${Date.now()}.png`);
  },
  clear() {
    if (state.busy) return;
    scene.markUndo();
    scene.do({ t: 'clear' });
    state.selected = null;
    changed();
  },

  // ---- Scenes
  canUndo: () => scene.canUndo() && !state.busy,
  undo() {
    if (state.busy || !scene.canUndo()) return;
    const runner = scene.undo();
    if (runner) runJob(runner, { label: 'Undoing' });
    changed();
  },
  loadTemplate(id, { clearFirst = true, startPaused = false } = {}) {
    if (state.busy) return;
    scene.markUndo();
    if (clearFirst) scene.do({ t: 'clear' });
    scene.do({ t: 'tpl', id });
    if (startPaused && !state.paused) scene.do({ t: 'pause', on: true });
    changed();
  },
  replay() {
    if (state.busy || !scene.events.length) return Promise.resolve();
    return runJob(scene.replayRunner(scene.frame), { watch: true, label: 'Replaying' });
  },
  skipReplay,
  async copyLink() {
    const code = await encodeScene(scene.serialise());
    const url = `${location.origin}${location.pathname}#scene=${code}`;
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      /* clipboard refused: the dialog shows the link to copy by hand */
    }
    showDialog(copied ? 'Link copied' : 'Share link', [
      h('p', {}, copied ? 'Anyone who opens this link sees the picture rebuilt and can carry on from there.' : 'Copy this link to share the scene:'),
      linkBox(url),
      h('p', { class: 'note' }, `${Math.round(url.length / 1024)} KB. Very long scenes make long links; Save scene file works for any length.`),
    ]);
  },
  saveScene() {
    const blob = new Blob([JSON.stringify(scene.serialise())], { type: 'application/json' });
    download(URL.createObjectURL(blob), `dots-and-fields-${Date.now()}.dots.json`);
  },
  async openScene(file) {
    if (state.busy) return;
    try {
      const log = JSON.parse(await file.text());
      await loadLog(log);
    } catch (err) {
      showDialog('Could not open that file', [h('p', {}, String(err.message || err))]);
    }
  },
  async exportImage(scale) {
    if (state.busy) return;
    state.busy = { label: `Painting at ${scale}×`, progress: 0 };
    changed();
    try {
      const big = await renderHighRes(scene.serialise(), scene.frame, scale, pixelRatio, (p) => {
        state.busy.progress = p;
        updateBusy();
      });
      const url = big.toDataURL('image/png');
      showDialog(`Picture at ${big.width} × ${big.height}`, [
        h('img', { src: url, class: 'preview', alt: 'High-resolution picture' }),
        downloadLink(url, `dots-and-fields-${big.width}x${big.height}.png`, 'Download PNG'),
      ]);
    } catch (err) {
      showDialog('Export failed', [h('p', {}, String(err.message || err))]);
    }
    state.busy = null;
    changed();
  },
  async recordVideo() {
    if (state.busy || !scene.events.length) return;
    const rec = startVideo(canvas);
    if (!rec) {
      showDialog('Video not available', [h('p', {}, 'This browser cannot record the canvas.')]);
      return;
    }
    await actions.replay();
    const blob = await rec.stop();
    const url = URL.createObjectURL(blob);
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
    showDialog('Video of the replay', [
      h('video', { src: url, class: 'preview', controls: '', loop: '', autoplay: '', muted: '' }),
      downloadLink(url, `dots-and-fields-${Date.now()}.${ext}`, `Download ${ext.toUpperCase()}`),
    ]);
  },

  // ---- App
  appState: () => ({ canPrompt: app.canPrompt(), iosHint: app.iosHint() }),
  installApp() {
    app.install();
  },

  // ---- View
  resetView() {
    if (!state.busy) scene.do({ t: 'view', s: 1, x: 0, y: 0 });
    changed();
  },
  zoom(factor) {
    if (!state.busy) pointer.zoomAt(window.innerWidth / 2, window.innerHeight / 2, factor);
    changed();
  },
  stepTimeScale(dir) {
    const scales = Panel.timeScales();
    const i = Math.max(0, scales.indexOf(settings.timeScale)) + dir;
    settings.timeScale = scales[Math.min(scales.length - 1, Math.max(0, i))];
    changed();
  },
  toggleRandomAll() {
    setRandomAll(settings, !isRandomAll(settings));
    changed();
  },
  originalSettings() {
    const fresh = classicSettings();
    for (const k of Object.keys(fresh)) settings[k] = fresh[k];
    changed();
  },
  resetSettings() {
    const fresh = freshSettings();
    for (const k of Object.keys(fresh)) settings[k] = fresh[k];
    changed();
  },
};

const app = manual ? { canPrompt: () => false, iosHint: () => false, install() {} } : setupApp({ onInstallable: () => changed() });
const panel = new Panel(document.getElementById('panel'), { settings, state, world, actions, renderer });

function changed() {
  panel.sync();
  hint.classList.add('hidden');
}

const pointer = attachPointerInput(canvas, { world, state, scene, renderer, onChange: changed });
canvas.dataset.tool = state.tool;

window.addEventListener('resize', () => {
  if (state.busy) return;
  scene.do({ t: 'size', w: window.innerWidth, h: window.innerHeight });
});

// Rebuild a saved or shared scene, then fit it to this window.
async function loadLog(log) {
  const runner = scene.load(log);
  await runJob(runner, { label: 'Rebuilding scene' });
  if (world.width !== window.innerWidth || world.height !== window.innerHeight) {
    scene.do({ t: 'size', w: window.innerWidth, h: window.innerHeight });
  }
  changed();
}

// ---- Busy indicator and dialogs -------------------------------------------

const busyEl = document.getElementById('busy');
const busyLabel = busyEl.querySelector('.label');
const busyBar = busyEl.querySelector('.bar span');
busyEl.querySelector('button').addEventListener('click', () => skipReplay());

function updateBusy() {
  const b = state.busy;
  busyEl.hidden = !b;
  if (!b) return;
  busyLabel.textContent = b.label;
  busyBar.style.width = `${Math.round(b.progress * 100)}%`;
  busyEl.querySelector('button').hidden = !b.watch;
}

const dialogEl = document.getElementById('dialog');
dialogEl.querySelector('.close').addEventListener('click', () => (dialogEl.hidden = true));
dialogEl.addEventListener('click', (evt) => {
  if (evt.target === dialogEl) dialogEl.hidden = true;
});

function showDialog(title, children) {
  dialogEl.querySelector('h2').textContent = title;
  const body = dialogEl.querySelector('.body');
  body.replaceChildren(...children);
  dialogEl.hidden = false;
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (tag === 'video' && 'muted' in attrs) el.muted = true;
  for (const c of children) el.append(c);
  return el;
}

function linkBox(url) {
  const input = h('input', { type: 'text', readonly: '', class: 'link' });
  input.value = url;
  input.addEventListener('focus', () => input.select());
  return input;
}

function downloadLink(url, name, label) {
  return h('p', {}, h('a', { href: url, download: name, class: 'button' }, label));
}

function download(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

// ---- Keyboard -------------------------------------------------------------

const PAUSE_KEYS = { f: 'fields', a: 'ageing', i: 'interactions', g: 'attraction', m: 'movement', j: 'jitter' };

document.addEventListener('keydown', (evt) => {
  const t = evt.target;
  const inField = t instanceof Element && t.closest('input, select, textarea');
  if ((evt.metaKey || evt.ctrlKey) && evt.key.toLowerCase() === 'z' && !evt.shiftKey && !inField) {
    actions.undo();
    evt.preventDefault();
    return;
  }
  if (evt.metaKey || evt.ctrlKey || evt.altKey) return;
  if (state.busy) {
    if (evt.key === 'Escape') skipReplay();
    return;
  }
  if (!dialogEl.hidden && evt.key === 'Escape') {
    dialogEl.hidden = true;
    return;
  }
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

  if (key === 'a' && evt.shiftKey) {
    settings.ambient.on = !settings.ambient.on;
    changed();
    evt.preventDefault();
    return;
  }
  if (PAUSE_KEYS[key] && !evt.shiftKey) {
    settings.paused[PAUSE_KEYS[key]] = !settings.paused[PAUSE_KEYS[key]];
    changed();
    return;
  }

  switch (key) {
    case ' ':
      actions.togglePause();
      break;
    case 'ArrowLeft':
      actions.setPaused(true);
      break;
    case 'ArrowRight':
      actions.setPaused(false);
      break;
    case 'ArrowUp':
    case 'ArrowDown':
      actions.toggleRandomAll();
      break;
    case '[':
    case ']':
      actions.stepTimeScale(key === ']' ? 1 : -1);
      break;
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
    case '4':
      actions.setTool('pan');
      break;
    case '5':
      actions.setTool('emit');
      break;
    case '0':
      actions.resetView();
      break;
    case '+':
    case '=':
      actions.zoom(1.25);
      break;
    case '-':
    case '_':
      actions.zoom(0.8);
      break;
    case 'u':
      actions.undo();
      break;
    case 'r':
      actions.replay();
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

// A shared link: #scene=... rebuilds that scene.
if (location.hash.startsWith('#scene=')) {
  const code = location.hash.slice(7);
  history.replaceState(null, '', location.pathname + location.search);
  decodeScene(code)
    .then(loadLog)
    .catch((err) => showDialog('Could not open that link', [h('p', {}, String(err.message || err))]));
}

// ---- Hooks for testing and tinkering from the console ---------------------

window.dotsAndFields = {
  world,
  renderer,
  settings,
  state,
  seed,
  actions,
  scene,
  loadLog,
  step(n = 1) {
    for (let i = 0; i < n; i++) tick();
  },
};
