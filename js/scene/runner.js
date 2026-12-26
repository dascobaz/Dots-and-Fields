// Replays a scene's events onto a world and renderer, a chunk at a time, so
// long scenes rebuild without freezing the page.

import { mulberry32 } from '../rng.js';
import { classicSettings } from '../config.js';
import { simulateFrame, applyEvent, assignSettings, flatten, setPath } from './events.js';

// While time is paused, repainting only deepens colours that are already
// saturated after a few hundred frames, so long pauses are shortened.
const FROZEN_CAP = 300;

export class Runner {
  // ctx: { world, renderer, settings, state }; log: { seed, width, height, settings, events }
  constructor(ctx, log) {
    this.ctx = ctx;
    this.log = log;
    this.frame = 0;
    this.next = 0; // index of the next event to apply
  }

  // Back to frame 0: fresh world, starting settings, blank painting.
  reset() {
    const { world, renderer, settings, state } = this.ctx;
    const log = this.log;
    assignSettings(settings, withDefaults(log.settings));
    world.random = mulberry32(log.seed);
    world.particles.length = 0;
    world.emitters = [];
    world.tickCount = 0;
    world.nextId = 0;
    state.paused = false;
    state.selected = null;
    world.resize(log.width, log.height);
    renderer.setView?.({ s: 1, x: 0, y: 0 });
    renderer.resize(log.width, log.height);
    renderer.clear();
    this.frame = 0;
    this.next = 0;
  }

  // Apply the events stamped for the current frame.
  applyDue() {
    const events = this.log.events;
    while (this.next < events.length && events[this.next].f <= this.frame) {
      applyEvent(this.ctx, events[this.next++]);
    }
  }

  // One frame: due events, then simulate.
  step() {
    this.applyDue();
    this.skipLongPause();
    simulateFrame(this.ctx);
    this.frame++;
  }

  skipLongPause() {
    if (!this.ctx.state.paused) return;
    const events = this.log.events;
    const until = this.next < events.length ? events[this.next].f : this.target ?? this.frame;
    if (until - this.frame > FROZEN_CAP) this.frame = until - FROZEN_CAP;
  }

  // Advance towards target for at most budgetMs. Returns true once the
  // target frame is reached (with that frame's events applied).
  runTo(target, budgetMs = 30) {
    this.target = target;
    const start = performance.now();
    let n = 0;
    while (this.frame < target) {
      this.step();
      if (++n % 8 === 0 && performance.now() - start > budgetMs) return false;
    }
    this.applyDue();
    return true;
  }
}

// Settings saved by an older version may lack newer keys: start from the
// defaults and lay the saved values over them.
export function withDefaults(saved) {
  const s = classicSettings();
  for (const [path, v] of Object.entries(flatten(saved))) setPath(s, path, v);
  return s;
}
