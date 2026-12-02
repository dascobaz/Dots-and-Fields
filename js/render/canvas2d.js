// Canvas 2D renderer for the Classic look.
//
// Two layers, as in the original:
//  - paint: an offscreen canvas that is never cleared. Fields, cores and
//    lines accumulate on it forever.
//  - visible: the on-screen canvas, filled with the background once. After
//    every tick the whole paint layer is stamped onto it again. Stamping
//    translucent paint over itself again and again is what makes the colours
//    saturate so quickly ("double accumulation"), so it is kept on purpose.
//
// Fixes compared with the original:
//  - Resizing the window keeps the painting and the background instead of
//    wiping both to a transparent (white-looking) page.
//  - Draws at the screen's pixel density, so it is sharp on Retina and iPad.

export class Canvas2DRenderer {
  constructor(canvas, { backgroundColor, lineColor, pixelRatio }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.paint = document.createElement('canvas');
    this.pctx = this.paint.getContext('2d');
    this.backgroundColor = backgroundColor;
    this.lineColor = lineColor;
    this.pixelRatio = pixelRatio;
    this.width = 0;
    this.height = 0;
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
    for (const c of [this.canvas, this.paint]) {
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
    }
    this.canvas.style.width = width + 'px';
    this.canvas.style.height = height + 'px';

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.backgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (oldVisible) this.ctx.drawImage(oldVisible, 0, 0);
    if (oldPaint) this.pctx.drawImage(oldPaint, 0, 0);

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pctx.strokeStyle = this.lineColor;
    this.pctx.lineWidth = 1;
  }

  // Wipe everything back to the background.
  clear() {
    this.pctx.save();
    this.pctx.setTransform(1, 0, 0, 1, 0, 0);
    this.pctx.clearRect(0, 0, this.paint.width, this.paint.height);
    this.pctx.restore();
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.backgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  // Painter interface used by the simulation.
  field(x, y, r, color) {
    this.disk(x, y, r, color);
  }

  core(x, y, r, color) {
    this.disk(x, y, r, color);
  }

  line(x1, y1, x2, y2) {
    const c = this.pctx;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  disk(x, y, r, color) {
    const c = this.pctx;
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI, false);
    c.closePath();
    c.fill();
  }

  // Stamp the paint layer onto the visible canvas (once per tick).
  present() {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(this.paint, 0, 0);
    this.ctx.restore();
  }

  snapshotURL() {
    return this.canvas.toDataURL('image/png');
  }
}

function copyCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
