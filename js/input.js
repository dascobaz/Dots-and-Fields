// Pointer input on the canvas: placing, selecting, moving, aiming, panning
// and zooming. Works the same for mouse, pen and touch.
//
// Every change goes through the scene (scene.do), so it can be undone,
// saved and replayed.

import { AIM_SCALE } from './render/canvas2d.js';

const DRAG_THRESHOLD = 5; // px before a press counts as a drag
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 8;

export function attachPointerInput(canvas, { world, state, scene, renderer, onChange }) {
  let press = null; // the active one-finger / mouse press
  const touches = new Map(); // pointerId -> screen position, for pinch
  let pinch = null;

  function screenPos(evt) {
    const rect = canvas.getBoundingClientRect();
    return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (evt) => {
    if (state.busy) return;
    const sp = screenPos(evt);
    if (evt.pointerType === 'touch') {
      touches.set(evt.pointerId, sp);
      if (touches.size === 2) {
        // Second finger: cancel the press and start pinching.
        if (press) cancelPress();
        startPinch();
        canvas.setPointerCapture(evt.pointerId);
        return;
      }
    }
    // Middle or right button, or the Pan tool: pan.
    const panning = evt.button === 1 || evt.button === 2 || state.tool === 'pan';
    if ((evt.button !== 0 && !panning) || press || pinch) return;
    const { x, y } = renderer.toWorld(sp.x, sp.y);
    const tool = panning ? 'pan' : state.tool;
    const hit = tool === 'move' || tool === 'aim' ? world.particleAt(x, y, 8 / renderer.view.s) : null;
    press = { id: evt.pointerId, sx: sp.x, sy: sp.y, x, y, particle: hit, mode: tool, dragging: false, dx: 0, dy: 0 };
    if (tool === 'pan') {
      press.view = renderer.getView();
    } else if (tool === 'emit') {
      press.emitter = world.emitterAt(x, y, 12 / renderer.view.s);
    } else if (tool === 'place' && world.settings.spray) {
      // Spray: one particle now, then one every sprayGap px of drag.
      scene.markUndo();
      scene.do({ t: 'add', x, y });
      press.sprayed = { x, y };
    }
    if (hit) {
      state.selected = hit;
      press.dx = hit.x - x;
      press.dy = hit.y - y;
      if (tool === 'move') {
        scene.markUndo();
        scene.do({ t: 'hold', id: hit.id, on: true });
      }
      onChange();
    }
    canvas.setPointerCapture(evt.pointerId);
  });

  canvas.addEventListener('pointermove', (evt) => {
    const sp = screenPos(evt);
    if (touches.has(evt.pointerId)) touches.set(evt.pointerId, sp);
    if (pinch) {
      movePinch();
      return;
    }
    if (!press || evt.pointerId !== press.id) return;
    if (!press.dragging && Math.hypot(sp.x - press.sx, sp.y - press.sy) > DRAG_THRESHOLD) press.dragging = true;
    if (press.mode === 'pan') {
      if (press.dragging) {
        const v = press.view;
        setView({ s: v.s, x: v.x + sp.x - press.sx, y: v.y + sp.y - press.sy });
      }
      return;
    }
    const { x, y } = renderer.toWorld(sp.x, sp.y);
    if (press.sprayed) {
      const gap = Math.max(world.settings.sprayGap, 2) / renderer.view.s;
      let d = Math.hypot(x - press.sprayed.x, y - press.sprayed.y);
      while (d >= gap) {
        const t = gap / d;
        press.sprayed.x += (x - press.sprayed.x) * t;
        press.sprayed.y += (y - press.sprayed.y) * t;
        scene.do({ t: 'add', x: press.sprayed.x, y: press.sprayed.y });
        d -= gap;
      }
      return;
    }
    if (press.mode === 'emit') {
      if (press.dragging && !press.emitter) state.aim = { x0: press.x, y0: press.y, x1: x, y1: y };
      return;
    }
    const p = press.particle;
    if (!press.dragging || !p) return;
    if (press.mode === 'move') {
      scene.do({ t: 'pos', id: p.id, x: x + press.dx, y: y + press.dy });
    } else if (press.mode === 'aim') {
      state.aim = { x0: p.x, y0: p.y, x1: x, y1: y, particle: p };
    }
  });

  function finish(evt, cancelled) {
    if (touches.delete(evt.pointerId) && pinch) {
      if (touches.size < 2) pinch = null;
      return;
    }
    if (!press || evt.pointerId !== press.id) return;
    const sp = screenPos(evt);
    const { x, y } = renderer.toWorld(sp.x, sp.y);
    const p = press.particle;
    if (press.mode === 'pan') {
      // nothing more to do
    } else if (press.mode === 'emit') {
      if (cancelled) {
        // nothing
      } else if (press.emitter && !press.dragging) {
        // Click on an emitter: remove it.
        scene.markUndo();
        scene.do({ t: 'unemit', id: press.emitter.id });
      } else if (!press.emitter) {
        // Drag sets direction and speed; a plain click shoots upwards.
        let vx = (x - press.x) / AIM_SCALE;
        let vy = (y - press.y) / AIM_SCALE;
        if (!press.dragging) {
          vx = 0;
          vy = -1;
        }
        scene.markUndo();
        scene.do({ t: 'emit', x: press.x, y: press.y, vx, vy });
      }
    } else if (press.mode === 'place') {
      if (!cancelled && !press.sprayed) {
        scene.markUndo();
        scene.do({ t: 'add', x, y });
      }
    } else if (p) {
      if (p.held) scene.do({ t: 'hold', id: p.id, on: false });
      if (press.mode === 'aim' && press.dragging && !cancelled) {
        scene.markUndo();
        scene.do({ t: 'vel', id: p.id, vx: (x - p.x) / AIM_SCALE, vy: (y - p.y) / AIM_SCALE });
      }
    } else if (!press.dragging) {
      state.selected = null; // clicked empty space
    }
    state.aim = null;
    press = null;
    onChange();
  }

  function cancelPress() {
    const p = press.particle;
    if (p && p.held) scene.do({ t: 'hold', id: p.id, on: false });
    state.aim = null;
    press = null;
  }

  canvas.addEventListener('pointerup', (evt) => finish(evt, false));
  canvas.addEventListener('pointercancel', (evt) => finish(evt, true));
  canvas.addEventListener('contextmenu', (evt) => evt.preventDefault());

  // ---- Zoom ----

  function setView(v) {
    scene.do({ t: 'view', s: v.s, x: v.x, y: v.y });
  }

  // Zoom by `factor` keeping the screen point (sx, sy) still.
  function zoomAt(sx, sy, factor) {
    const v = renderer.getView();
    const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.s * factor));
    const k = s / v.s;
    if (k === 1) return;
    setView({ s, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k });
  }

  canvas.addEventListener(
    'wheel',
    (evt) => {
      evt.preventDefault();
      if (state.busy) return;
      const sp = screenPos(evt);
      const dy = evt.deltaMode === 1 ? evt.deltaY * 16 : evt.deltaY;
      zoomAt(sp.x, sp.y, Math.exp(-dy * 0.0015));
    },
    { passive: false }
  );

  function startPinch() {
    const [a, b] = [...touches.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, view: renderer.getView() };
  }

  function movePinch() {
    if (touches.size < 2) return;
    const [a, b] = [...touches.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const v0 = pinch.view;
    const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v0.s * (d / Math.max(pinch.d, 1))));
    const k = s / v0.s;
    // Keep the world point under the start midpoint under the current midpoint.
    setView({ s, x: mx - (pinch.mx - v0.x) * k, y: my - (pinch.my - v0.y) * k });
  }

  return { zoomAt };
}
