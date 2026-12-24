// Pointer input on the canvas: placing, selecting, moving and aiming.
// Works the same for mouse, pen and touch.

import { AIM_SCALE } from './render/canvas2d.js';

const DRAG_THRESHOLD = 5; // px before a press counts as a drag

export function attachPointerInput(canvas, { world, state, onChange }) {
  let press = null; // { id, x, y, particle, mode, dragging }

  function pos(evt) {
    const rect = canvas.getBoundingClientRect();
    return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (evt) => {
    if (evt.button !== 0 || press) return;
    const { x, y } = pos(evt);
    const tool = state.tool;
    const hit = tool === 'place' ? null : world.particleAt(x, y);
    press = { id: evt.pointerId, x, y, particle: hit, mode: tool, dragging: false, dx: 0, dy: 0 };
    if (tool === 'place' && world.settings.spray) {
      // Spray: one particle now, then one every sprayGap px of drag.
      world.addParticle(x, y);
      press.sprayed = { x, y };
    }
    if (hit) {
      state.selected = hit;
      press.dx = hit.x - x;
      press.dy = hit.y - y;
      if (tool === 'move') hit.held = true;
      onChange();
    }
    canvas.setPointerCapture(evt.pointerId);
  });

  canvas.addEventListener('pointermove', (evt) => {
    if (!press || evt.pointerId !== press.id) return;
    const { x, y } = pos(evt);
    if (!press.dragging && Math.hypot(x - press.x, y - press.y) > DRAG_THRESHOLD) press.dragging = true;
    if (press.sprayed) {
      const gap = Math.max(world.settings.sprayGap, 2);
      let d = Math.hypot(x - press.sprayed.x, y - press.sprayed.y);
      while (d >= gap) {
        const t = gap / d;
        press.sprayed.x += (x - press.sprayed.x) * t;
        press.sprayed.y += (y - press.sprayed.y) * t;
        world.addParticle(press.sprayed.x, press.sprayed.y);
        d -= gap;
      }
      return;
    }
    const p = press.particle;
    if (!press.dragging || !p) return;
    if (press.mode === 'move') {
      p.x = x + press.dx;
      p.y = y + press.dy;
    } else if (press.mode === 'aim') {
      state.aim = { x0: p.x, y0: p.y, x1: x, y1: y, particle: p };
    }
  });

  function finish(evt, cancelled) {
    if (!press || evt.pointerId !== press.id) return;
    const { x, y } = pos(evt);
    const p = press.particle;
    if (press.mode === 'place') {
      if (!cancelled && !press.sprayed) world.addParticle(x, y);
    } else if (p) {
      p.held = false;
      if (press.mode === 'aim' && press.dragging && !cancelled) {
        p.vx = (x - p.x) / AIM_SCALE;
        p.vy = (y - p.y) / AIM_SCALE;
      }
    } else if (!press.dragging) {
      state.selected = null; // clicked empty space
    }
    state.aim = null;
    press = null;
    onChange();
  }

  canvas.addEventListener('pointerup', (evt) => finish(evt, false));
  canvas.addEventListener('pointercancel', (evt) => finish(evt, true));
}
