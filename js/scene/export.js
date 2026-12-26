// Exports: a high-resolution picture, rebuilt by replaying the scene on an
// offscreen canvas at a higher pixel density, and a video of a replay.

import { World } from '../sim/world.js';
import { Canvas2DRenderer } from '../render/canvas2d.js';
import { mulberry32 } from '../rng.js';
import { classicSettings } from '../config.js';
import { Runner } from './runner.js';

// Largest canvas side most browsers allow.
const MAX_SIDE = 8192;

// Replays `log` up to `frame` at `scale` times the screen's pixel density.
// Resolves to the finished canvas. onProgress(0..1) is called as it goes.
export function renderHighRes(log, frame, scale, basePixelRatio, onProgress) {
  const longest = Math.max(...sizesOf(log));
  const ratio = Math.min(basePixelRatio * scale, MAX_SIDE / longest);
  const settings = classicSettings();
  const world = new World({ width: log.width, height: log.height, settings, random: mulberry32(log.seed) });
  const canvas = document.createElement('canvas');
  const overlay = document.createElement('canvas');
  const renderer = new Canvas2DRenderer(canvas, overlay, settings, { pixelRatio: ratio });
  const ctx = { world, renderer, settings, state: { paused: false, selected: null } };
  const runner = new Runner(ctx, log);
  runner.reset();
  return new Promise((resolve, reject) => {
    function chunk() {
      try {
        const done = runner.runTo(frame, 40);
        onProgress?.(Math.min(1, runner.frame / Math.max(frame, 1)));
        if (done) resolve(canvas);
        else setTimeout(chunk, 0);
      } catch (err) {
        reject(err);
      }
    }
    chunk();
  });
}

function sizesOf(log) {
  let w = log.width;
  let h = log.height;
  for (const e of log.events) {
    if (e.t === 'size') {
      w = Math.max(w, e.w);
      h = Math.max(h, e.h);
    }
  }
  return [w, h];
}

// Records the visible canvas while `run` (a replay) plays. Resolves to a
// video Blob once stop() is called.
export function startVideo(canvas) {
  if (typeof MediaRecorder !== 'function' || !canvas.captureStream) return null;
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
  const stream = canvas.captureStream(60);
  const rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 12e6 } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: rec.mimeType || mimeType || 'video/webm' }));
    };
  });
  rec.start(500);
  return {
    stop() {
      if (rec.state !== 'inactive') rec.stop();
      return done;
    },
  };
}
