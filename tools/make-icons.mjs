// Draws the app icons (icons/*.png) with the same look as the app:
// overlapping translucent fields with white nuclei on black.
// Usage: node tools/make-icons.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const draw = `(size, safe) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  const k = size / 512 * safe;
  const o = size / 2;
  const dots = [
    [-70, -40, 'rgba(255,90,30,0.55)', 190],
    [80, -60, 'rgba(40,160,255,0.55)', 170],
    [10, 90, 'rgba(80,230,120,0.55)', 180],
  ];
  for (const [x, y, col, r] of dots) {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = col.replace('0.55', String(0.12 + i * 0.05));
      g.beginPath();
      g.arc(o + x * k, o + y * k, (r - i * 22) * k, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 4 * k;
  g.beginPath();
  g.moveTo(o - 70 * k, o - 40 * k); g.lineTo(o + 80 * k, o - 60 * k); g.lineTo(o + 10 * k, o + 90 * k); g.closePath();
  g.stroke();
  g.fillStyle = '#fff';
  for (const [x, y] of dots) { g.beginPath(); g.arc(o + x * k, o + y * k, 22 * k, 0, Math.PI * 2); g.fill(); }
  return c.toDataURL('image/png');
}`;

const browser = await chromium.launch();
const page = await browser.newPage();
const out = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.72], // content inside the maskable safe zone
  ['apple-touch-icon.png', 180, 0.9],
];
for (const [name, size, safe] of out) {
  const url = await page.evaluate(`(${draw})(${size}, ${safe})`);
  writeFileSync(path.join(root, 'icons', name), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
console.log('icons written');
