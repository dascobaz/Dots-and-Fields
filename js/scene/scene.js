// The live scene: records what you do as events, so the picture can be
// undone, saved, shared, replayed and exported at a higher resolution.
//
// Every change to the world goes through Scene.do(event), which applies the
// event and logs it with the current frame. Settings changes are noticed by
// comparing the settings before each frame and each event.
//
// Undo goes back to the moment before your last action. Recent actions keep
// a snapshot of the world and the painting, so undo is instant; older ones
// are rebuilt by replaying the scene from the start.

import { simulateFrame, applyEvent, flatten, diffFlat } from './events.js';
import { Runner } from './runner.js';

const SNAPSHOT_BUDGET = 256e6; // bytes of canvas snapshots kept for undo
const VERSION = 1;

export class Scene {
  // ctx: { world, renderer, settings, state }
  constructor(ctx, seed) {
    this.ctx = ctx;
    this.start(seed);
  }

  // Begin a fresh log from the current (empty) world and settings.
  start(seed) {
    const { world, settings } = this.ctx;
    this.log = {
      v: VERSION,
      seed,
      width: world.width,
      height: world.height,
      settings: structuredClone(settings),
      events: [],
    };
    this.frame = 0;
    this.snap = flatten(settings);
    this.undoStack = []; // { index, frame, key } for each undoable action
    this.snapshots = new Map(); // event index -> snapshot
  }

  get events() {
    return this.log.events;
  }

  // Record any settings changes since the last look.
  syncSettings() {
    const now = flatten(this.ctx.settings);
    const d = diffFlat(this.snap, now);
    if (d) this.events.push({ f: this.frame, t: 'set', d });
    this.snap = now;
  }

  // Apply an event and record it.
  do(e) {
    this.syncSettings();
    e.f = this.frame;
    this.events.push(e);
    applyEvent(this.ctx, e);
    this.keyedLength = this.events.length;
    if (e.t === 'set' || e.t === 'tpl') this.snap = flatten(this.ctx.settings);
  }

  // One frame of live time.
  step() {
    this.syncSettings();
    simulateFrame(this.ctx);
    this.frame++;
  }

  // ---- Undo ----

  // Call at the start of each user action (a click, a drag, a delete...).
  // key: actions with the same key in a row (typing in one field) undo
  // together.
  markUndo(key = null) {
    this.syncSettings();
    // Same field still being edited, with nothing else in between: keep
    // extending the same undo step.
    if (key && key === this.lastKey && this.events.length === this.keyedLength) return;
    const index = this.events.length;
    this.undoStack.push({ index, frame: this.frame });
    this.takeSnapshot(index);
    this.lastKey = key;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  // Returns a Runner to drive when the step has to be rebuilt by replay,
  // or null when it was restored from a snapshot.
  undo() {
    const step = this.undoStack.pop();
    if (!step) return null;
    const snap = this.snapshots.get(step.index);
    for (const k of [...this.snapshots.keys()]) if (k >= step.index) this.snapshots.delete(k);
    this.events.length = step.index;
    this.lastKey = null;
    if (snap) {
      this.restoreSnapshot(snap);
      return null;
    }
    // No snapshot: rebuild from the start up to that frame.
    this.frame = step.frame;
    return this.replayRunner(step.frame);
  }

  takeSnapshot(index) {
    const { world, renderer, settings, state } = this.ctx;
    const shot = {
      frame: this.frame,
      particles: structuredClone(world.particles),
      emitters: structuredClone(world.emitters),
      tickCount: world.tickCount,
      nextId: world.nextId,
      rng: world.random.getState(),
      width: world.width,
      height: world.height,
      settings: structuredClone(settings),
      paused: state.paused,
      view: renderer.getView?.(),
      canvases: renderer.copyCanvases(),
    };
    this.snapshots.set(index, shot);
    // Keep within the memory budget: drop the oldest snapshots.
    const bytes = renderer.canvasBytes() * 2;
    const max = Math.max(2, Math.floor(SNAPSHOT_BUDGET / Math.max(bytes, 1)));
    while (this.snapshots.size > max) this.snapshots.delete(this.snapshots.keys().next().value);
  }

  restoreSnapshot(shot) {
    const { world, renderer, settings, state } = this.ctx;
    world.particles.length = 0;
    world.particles.push(...structuredClone(shot.particles));
    world.emitters = structuredClone(shot.emitters);
    world.tickCount = shot.tickCount;
    world.nextId = shot.nextId;
    world.random.setState(shot.rng);
    world.resize(shot.width, shot.height);
    for (const k of Object.keys(settings)) delete settings[k];
    Object.assign(settings, structuredClone(shot.settings));
    state.paused = shot.paused;
    state.selected = null;
    if (shot.view) renderer.setView?.(shot.view);
    renderer.restoreCanvases(shot.canvases, shot.width, shot.height);
    this.frame = shot.frame;
    this.snap = flatten(settings);
  }

  // ---- Replay ----

  // A runner that rebuilds this scene in place, up to frame `to`.
  replayRunner(to = this.frame) {
    this.syncSettings(); // so the replay ends with the settings as they are now
    const runner = new Runner(this.ctx, this.log);
    runner.reset();
    runner.target = to;
    return runner;
  }

  // After a runner has rebuilt the scene, carry on recording from there.
  resumeAfter(runner) {
    this.frame = runner.frame;
    this.snap = flatten(this.ctx.settings);
    this.ctx.state.selected = null;
  }

  // Replace the current scene with a loaded one. Returns the runner that
  // rebuilds it (to be driven by the caller).
  load(log) {
    this.log = normalise(log);
    this.undoStack = [];
    this.snapshots.clear();
    return this.replayRunner(this.log.frame ?? lastFrame(this.log));
  }

  // The scene as a plain object, ready to save or share.
  serialise() {
    this.syncSettings();
    return { ...this.log, frame: this.frame };
  }
}

function lastFrame(log) {
  const ev = log.events;
  return ev.length ? ev[ev.length - 1].f : 0;
}

function normalise(log) {
  if (!log || typeof log !== 'object' || !Array.isArray(log.events)) throw new Error('Not a Dots & Fields scene');
  return {
    v: log.v || 1,
    seed: log.seed >>> 0,
    width: +log.width || 800,
    height: +log.height || 600,
    settings: log.settings || {},
    events: log.events.filter((e) => e && typeof e.t === 'string' && Number.isFinite(e.f)),
    frame: Number.isFinite(log.frame) ? log.frame : undefined,
  };
}

// ---- Share links: the scene compressed into the URL ----

export async function encodeScene(log) {
  const json = JSON.stringify(log);
  if (typeof CompressionStream === 'function') {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return 'z' + toBase64Url(bytes);
  }
  return 'j' + toBase64Url(new TextEncoder().encode(json));
}

export async function decodeScene(text) {
  const kind = text[0];
  const bytes = fromBase64Url(text.slice(1));
  let json;
  if (kind === 'z') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    json = await new Response(stream).text();
  } else {
    json = new TextDecoder().decode(bytes);
  }
  return JSON.parse(json);
}

function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
