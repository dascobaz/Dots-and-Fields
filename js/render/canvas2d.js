// Canvas 2D renderer for the Classic look.
//
// Three layers:
//  - paint: an offscreen canvas that is never cleared. Fields, cores and
//    (in "baked" mode) lines accumulate on it forever.
//  - visible: the on-screen canvas, filled with the background once. After
//    every tick the whole paint layer is stamped onto it again. Stamping
//    translucent paint over itself again and again is what makes the colours
//    saturate so quickly ("double accumulation"), so it is kept on purpose.
//  - overlay: an on-screen canvas above the painting, cleared every frame.
//    It shows lines in "overlay" mode, the selection and the aim arrow,
//    none of which become part of the painting.
//
// Also: resizing keeps the painting, and drawing uses the screen's pixel
// density so it stays sharp on Retina screens and iPads.

export class Canvas2DRenderer {
  constructor(canvas, overlay, settings, { pixelRatio }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.overlay = overlay;
    this.octx = overlay.getContext('2d');
    this.paint = document.createElement('canvas');
    this.pctx = this.paint.getContext('2d');
    this.settings = settings;
    this.pixelRatio = pixelRatio;
    this.width = 0;
    this.height = 0;
    this.overlayLines = []; // flat x1,y1,x2,y2 list from the latest tick
    // Zoom and pan: screen = world * s + (x, y). The painting is kept in
    // screen pixels; when the view changes, what is already painted is
    // scaled and shifted to match, and new paint is drawn at the new scale.
    this.view = { s: 1, x: 0, y: 0 };
    this.lastLineCount = 0;
  }

  getView() {
    return { ...this.view };
  }

  setView(v) {
    const old = this.view;
    if (old.s === v.s && old.x === v.x && old.y === v.y) return;
    this.view = { s: v.s, x: v.x, y: v.y };
    if (!this.width) return;
    const dpr = this.pixelRatio;
    const k = v.s / old.s;
    const tx = dpr * (v.x - old.x * k);
    const ty = dpr * (v.y - old.y * k);
    const oldVisible = copyCanvas(this.canvas);
    const oldPaint = copyCanvas(this.paint);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.settings.backgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.setTransform(k, 0, 0, k, tx, ty);
    this.ctx.drawImage(oldVisible, 0, 0);
    this.pctx.setTransform(1, 0, 0, 1, 0, 0);
    this.pctx.clearRect(0, 0, this.paint.width, this.paint.height);
    this.pctx.setTransform(k, 0, 0, k, tx, ty);
    this.pctx.drawImage(oldPaint, 0, 0);
    this.applyTransforms();
  }

  // World -> canvas transforms for every layer.
  applyTransforms() {
    const dpr = this.pixelRatio;
    const { s, x, y } = this.view;
    const a = dpr * s;
    this.ctx.setTransform(a, 0, 0, a, dpr * x, dpr * y);
    this.pctx.setTransform(a, 0, 0, a, dpr * x, dpr * y);
    this.octx.setTransform(a, 0, 0, a, dpr * x, dpr * y);
    this.pctx.lineWidth = 1;
  }

  // Screen (CSS px) -> world coordinates.
  toWorld(sx, sy) {
    const { s, x, y } = this.view;
    return { x: (sx - x) / s, y: (sy - y) / s };
  }

  // ---- Snapshots for undo ----

  canvasBytes() {
    return this.canvas.width * this.canvas.height * 4;
  }

  copyCanvases() {
    return { visible: copyCanvas(this.canvas), paint: copyCanvas(this.paint), lastLineCount: this.lastLineCount };
  }

  restoreCanvases({ visible, paint, lastLineCount = 0 }, width, height) {
    this.lastLineCount = lastLineCount;
    if (width !== this.width || height !== this.height) {
      this.width = 0; // resize without carrying the current picture over
      this.resize(width, height);
    }
    for (const [ctx, src] of [
      [this.ctx, visible],
      [this.pctx, paint],
    ]) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    }
  }

  // Size in CSS pixels. Keeps whatever has been painted so far.
  resize(width, height) {
    const dpr = this.pixelRatio;
    const hadContent = this.width > 0 && this.height > 0;
    let oldVisible = null;
    let oldPaint = null;
    if (hadContent) {
      oldVisible = copyCanvas(this.canvas);
      oldPaint = copyCanvas(this.paint);
    }

    this.width = width;
    this.height = height;
    for (const c of [this.canvas, this.paint, this.overlay]) {
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
    }
    for (const c of [this.canvas, this.overlay]) {
      c.style.width = width + 'px';
      c.style.height = height + 'px';
    }

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.settings.backgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (oldVisible) this.ctx.drawImage(oldVisible, 0, 0);
    if (oldPaint) this.pctx.drawImage(oldPaint, 0, 0);

    this.applyTransforms();
  }

  // Wipe everything back to the background.
  clear() {
    this.pctx.save();
    this.pctx.setTransform(1, 0, 0, 1, 0, 0);
    this.pctx.clearRect(0, 0, this.paint.width, this.paint.height);
    this.pctx.restore();
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.settings.backgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
    this.overlayLines.length = 0;
    this.lastLineCount = 0;
  }

  // ---- Painter interface used by the simulation ----

  beginTick() {
    this.overlayLines.length = 0;
    const s = this.settings;
    this.pctx.strokeStyle = s.lineOpacity >= 1 ? s.lineColor : withAlpha(s.lineColor, s.lineOpacity);
    // Stroking every line on its own is exact but slow when there are
    // thousands. In 'auto', a step that follows a busy step (more than
    // LINE_BATCH_THRESHOLD lines) strokes runs of lines together: much faster,
    // with tiny differences where lines cross. The choice depends only on the
    // previous step, so replays still match.
    const mode = s.lineDrawing;
    this.batchLines = mode === 'fast' || (mode === 'auto' && this.lastLineCount > LINE_BATCH_THRESHOLD);
    this.lineCount = 0;
    this.linesPending = false;
  }

  flushLines() {
    if (this.linesPending) {
      this.pctx.stroke();
      this.linesPending = false;
    }
  }

  field(x, y, r, color) {
    this.disk(x, y, r, color);
  }

  core(x, y, r, color) {
    this.disk(x, y, r, color);
  }

  line(x1, y1, x2, y2) {
    const s = this.settings;
    if (!s.showLines) return;
    if (s.lineMode === 'overlay') {
      this.overlayLines.push(x1, y1, x2, y2);
      return;
    }
    const c = this.pctx;
    this.lineCount++;
    if (this.batchLines) {
      if (!this.linesPending) {
        c.beginPath();
        this.linesPending = true;
      }
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      return;
    }
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  disk(x, y, r, color) {
    if (this.linesPending) this.flushLines();
    const c = this.pctx;
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI, false);
    c.closePath();
    c.fill();
  }

  // Stamp the paint layer onto the visible canvas (once per tick).
  present() {
    this.flushLines();
    this.lastLineCount = this.lineCount || 0;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(this.paint, 0, 0);
    this.ctx.restore();
  }

  // ---- Overlay (redrawn every animation frame) ----

  // Emitters: a small diamond with an arrow for their direction.
  drawEmitters(c, list) {
    for (const e of list) {
      c.strokeStyle = 'rgba(255,220,120,0.9)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(e.x, e.y - 7);
      c.lineTo(e.x + 7, e.y);
      c.lineTo(e.x, e.y + 7);
      c.lineTo(e.x - 7, e.y);
      c.closePath();
      c.stroke();
      arrow(c, e.x, e.y, e.x + e.vx * AIM_SCALE * 0.6, e.y + e.vy * AIM_SCALE * 0.6, 'rgba(255,220,120,0.6)');
    }
  }

  // Charge (+ / -) and spin (a small arc with an arrowhead) on each nucleus.
  drawMarks(c, list) {
    c.lineWidth = 1.5;
    for (const p of list) {
      if (!p.alive || (!p.charge && !p.spin)) continue;
      const r = Math.max(p.coreRadius, 3);
      if (p.charge) {
        const k = Math.max(2, r * 0.55);
        c.strokeStyle = p.charge > 0 ? 'rgba(255,90,70,0.95)' : 'rgba(90,170,255,0.95)';
        c.beginPath();
        c.moveTo(p.x - k, p.y);
        c.lineTo(p.x + k, p.y);
        if (p.charge > 0) {
          c.moveTo(p.x, p.y - k);
          c.lineTo(p.x, p.y + k);
        }
        c.stroke();
      }
      if (p.spin) {
        const rr = r + 4;
        const span = Math.PI * 1.2 * Math.min(1, Math.abs(p.spin));
        const ccw = p.spin < 0;
        const a0 = -Math.PI / 2;
        const a1 = ccw ? a0 - span : a0 + span;
        c.strokeStyle = 'rgba(255,255,255,0.7)';
        c.beginPath();
        c.arc(p.x, p.y, rr, a0, a1, ccw);
        c.stroke();
        // arrowhead at the end of the arc, pointing along the spin
        const ex = p.x + rr * Math.cos(a1);
        const ey = p.y + rr * Math.sin(a1);
        const dir = a1 + (ccw ? -Math.PI / 2 : Math.PI / 2);
        c.beginPath();
        c.moveTo(ex, ey);
        c.lineTo(ex - 4 * Math.cos(dir - 0.5), ey - 4 * Math.sin(dir - 0.5));
        c.moveTo(ex, ey);
        c.lineTo(ex - 4 * Math.cos(dir + 0.5), ey - 4 * Math.sin(dir + 0.5));
        c.stroke();
      }
    }
  }

  drawOverlay({ selected, aim }, world) {
    const c = this.octx;
    const s = this.settings;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.overlay.width, this.overlay.height);
    c.restore();

    if (s.showMarks && world) this.drawMarks(c, world.particles);
    if (world && world.emitters.length) this.drawEmitters(c, world.emitters);

    const lines = this.overlayLines;
    if (s.showLines && s.lineMode === 'overlay' && lines.length) {
      c.strokeStyle = withAlpha(s.lineColor, s.lineOpacity);
      c.lineWidth = 1;
      c.beginPath();
      for (let i = 0; i < lines.length; i += 4) {
        c.moveTo(lines[i], lines[i + 1]);
        c.lineTo(lines[i + 2], lines[i + 3]);
      }
      c.stroke();
    }

    if (selected && selected.held) {
      // Being dragged: shown here instead of in the painting.
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(selected.x, selected.y, selected.fieldRadius, 0, 2 * Math.PI);
      c.stroke();
      c.fillStyle = selected.coreColor;
      c.beginPath();
      c.arc(selected.x, selected.y, selected.coreRadius, 0, 2 * Math.PI);
      c.fill();
    }

    if (selected) {
      const r = Math.max(selected.coreRadius, 4) + 6;
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 1.5;
      c.setLineDash([4, 4]);
      c.beginPath();
      c.arc(selected.x, selected.y, r, 0, 2 * Math.PI);
      c.stroke();
      c.setLineDash([]);
      if (!aim && (selected.vx || selected.vy)) {
        arrow(c, selected.x, selected.y, selected.x + selected.vx * AIM_SCALE, selected.y + selected.vy * AIM_SCALE, 'rgba(255,255,255,0.6)');
      }
    }

    if (aim) {
      arrow(c, aim.x0, aim.y0, aim.x1, aim.y1, 'rgba(255,220,120,0.95)');
    }
  }

  snapshotURL() {
    return this.canvas.toDataURL('image/png');
  }
}

// Pixels of arrow per px-per-tick of velocity (shared with input.js).
export const AIM_SCALE = 40;

// Lines per step above which 'auto' line drawing batches strokes.
export const LINE_BATCH_THRESHOLD = 400;

function arrow(c, x0, y0, x1, y1, color) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ux = dx / len;
  const uy = dy / len;
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1 - ux * 8, y1 - uy * 8);
  c.stroke();
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x1 - ux * 10 - uy * 5, y1 - uy * 10 + ux * 5);
  c.lineTo(x1 - ux * 10 + uy * 5, y1 - uy * 10 - ux * 5);
  c.closePath();
  c.fill();
}

function withAlpha(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function copyCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
