// A scene is a seed, a starting size and settings, and a list of events,
// each stamped with the frame it happened before. Replaying the events from
// the seed rebuilds the exact same painting, which is what save, share,
// undo, replay and high-resolution export are built on.
//
// A "frame" is one call of simulateFrame: a tick of time, or a repaint
// while time is paused (the original kept painting while paused, so those
// frames change the picture too).
//
// Event types (t):
//   add   {x, y, sz?}      place a particle with the brush (sz: pen pressure size factor)
//   pos   {id, x, y}       move a particle (Move tool)
//   hold  {id, on}         pick a particle up / put it down
//   vel   {id, vx, vy}     set a velocity (Aim tool, Stop button)
//   prop  {id, k, v}       edit a property of the selected particle
//   del   {id}             delete a particle
//   clear                  remove everything and wipe the painting
//   pause {on}             pause / resume time
//   set   {d}              settings changed: {path: value}
//   tpl   {id}             load a template
//   size  {w, h}           window resized
//   view  {s, x, y}        zoom and pan changed
//   emit  {x, y, vx, vy}   add an emitter
//   unemit {id}            remove an emitter

import { classicTick, paintFrozen } from '../sim/classic.js';
import { fieldTick } from '../sim/forces.js';
import { templateById, applyTemplate } from './templates.js';
import { runSpawners } from './spawners.js';

// ctx: { world, renderer, settings, state }
export function simulateFrame(ctx) {
  const { world, renderer, settings, state } = ctx;
  world.view = renderer.view;
  runSpawners(world, settings, state.paused);
  if (state.paused) paintFrozen(world, renderer);
  else if (settings.force === 'classic') classicTick(world, renderer);
  else fieldTick(world, renderer);
  renderer.present();
}

export function applyEvent(ctx, e) {
  const { world, renderer, settings, state } = ctx;
  const p = e.id === undefined ? null : world.byId(e.id);
  switch (e.t) {
    case 'add': {
      const p = world.addParticle(e.x, e.y);
      if (e.sz !== undefined) p.coreRadius *= e.sz; // pen pressure
      break;
    }
    case 'pos':
      if (p) {
        p.x = e.x;
        p.y = e.y;
      }
      break;
    case 'hold':
      if (p) p.held = e.on;
      break;
    case 'vel':
      if (p) {
        p.vx = e.vx;
        p.vy = e.vy;
      }
      break;
    case 'prop':
      if (p) p[e.k] = e.v;
      break;
    case 'del':
      if (p) world.remove(p);
      break;
    case 'emit':
      world.addEmitter(e.x, e.y, e.vx, e.vy);
      break;
    case 'unemit':
      world.emitters = world.emitters.filter((m) => m.id !== e.id);
      break;
    case 'clear':
      world.clear();
      renderer.clear();
      break;
    case 'pause':
      state.paused = e.on;
      break;
    case 'set':
      for (const [path, v] of Object.entries(e.d)) setPath(settings, path, v);
      break;
    case 'tpl': {
      const tpl = templateById(e.id);
      if (tpl) applyTemplate(tpl, world, settings);
      break;
    }
    case 'size':
      world.resize(e.w, e.h);
      renderer.resize(e.w, e.h);
      break;
    case 'view':
      renderer.setView?.({ s: e.s, x: e.x, y: e.y });
      break;
  }
}

// ---- settings as flat {path: value} maps, for recording changes ----

export function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, path, out);
    else out[path] = v;
  }
  return out;
}

export function diffFlat(before, after) {
  let d = null;
  for (const [k, v] of Object.entries(after)) {
    if (before[k] !== v) (d ||= {})[k] = v;
  }
  return d;
}

export function setPath(obj, path, v) {
  const keys = path.split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (o[keys[i]] == null || typeof o[keys[i]] !== 'object') o[keys[i]] = {};
    o = o[keys[i]];
  }
  o[keys[keys.length - 1]] = v;
}

// Replace the contents of settings with a copy of src (keeps the object,
// which the panel and renderer hold on to).
export function assignSettings(settings, src) {
  for (const k of Object.keys(settings)) if (!(k in src)) delete settings[k];
  for (const [k, v] of Object.entries(structuredClone(src))) settings[k] = v;
}
