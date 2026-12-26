// Side-by-side check: runs the original legacy/original.html and the new
// index.html with the same seed, the same clicks and the same number of
// ticks, then compares the pixels of the two canvases.
//
// Usage (from the repo root):
//   node tools/compare.mjs [outDir]
// The repo's files are served to the browser straight from disk, so no web
// server is needed. Needs Playwright (npm i -D playwright).

import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'http://dots-and-fields.test';
const outDir = process.argv[2] || 'compare-out';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

async function serveFromDisk(context) {
  await context.route(`${base}/**`, (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = path.join(root, rel);
    if (!file.startsWith(root)) return route.fulfill({ status: 403 });
    try {
      const body = readFileSync(file);
      route.fulfill({ status: 200, body, contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    } catch {
      route.fulfill({ status: 404, body: 'not found' });
    }
  });
}
const SEED = 20261202;
const W = 1280;
const H = 800;

// Same generator as js/rng.js, injected into the original page.
const seededRandom = `
  (function () {
    let a = ${SEED} >>> 0;
    Math.random = function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Drive the original's animation loop by hand.
    window.requestAnimationFrame = function (cb) { window.__frame = cb; return 1; };
    // The original page can scroll (its canvas plus the default body margin
    // is bigger than the window), so the arrow keys scroll it, and its click
    // handler then subtracts the scroll twice. Stop the page scrolling so the
    // comparison measures the simulation, not that bug.
    document.addEventListener('DOMContentLoaded', function () {
      document.documentElement.style.overflow = 'hidden';
    });
  })();
`;

// A scripted session: clicks, waiting, random mode, deaths and voids.
const script = [
  { click: [400, 300] },
  { steps: 40 },
  { click: [700, 350] },
  { click: [550, 520] },
  { steps: 120 },
  { click: [300, 600] },
  { click: [900, 200] },
  { click: [980, 560] },
  { steps: 200 },
  { key: 'ArrowDown' }, // random on
  { click: [620, 420] },
  { click: [200, 200] },
  { steps: 60 },
  { key: 'ArrowDown' }, // random off
  { click: [800, 650] },
  { steps: 500 }, // lifespans (shortened to 600) run out: voids spread
];

async function run(page, kind) {
  for (const s of script) {
    if (s.click) {
      const box = await page.locator('canvas').first().boundingBox();
      await page.mouse.click(box.x + s.click[0], box.y + s.click[1]);
    } else if (s.key) {
      await page.keyboard.press(s.key);
    } else if (s.steps) {
      if (kind === 'original') {
        await page.evaluate((n) => {
          for (let i = 0; i < n; i++) window.__frame();
        }, s.steps);
      } else {
        await page.evaluate((n) => window.dotsAndFields.step(n), s.steps);
      }
    }
  }
}

async function pixels(page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return { w: c.width, h: c.height, data: Array.from(d) };
  });
}

const browser = await chromium.launch();
const ctxOpts = { viewport: { width: W, height: H }, deviceScaleFactor: 1 };

const origCtx = await browser.newContext(ctxOpts);
await serveFromDisk(origCtx);
const orig = await origCtx.newPage();
await orig.addInitScript(seededRandom);
await orig.goto(`${base}/legacy/original.html`);
await orig.evaluate(() => {
  maxage = 600; // eslint-disable-line no-undef
});

const neuCtx = await browser.newContext(ctxOpts);
await serveFromDisk(neuCtx);
const neu = await neuCtx.newPage();
await neu.goto(`${base}/index.html?seed=${SEED}&manual&dpr=1&classic`);
await neu.evaluate(() => {
  const life = window.dotsAndFields.settings.brush.life;
  life.value = 600;
  life.max = 600;
  document.getElementById('hint').remove();
});

await run(orig, 'original');
await run(neu, 'new');

const a = await pixels(orig);
const b = await pixels(neu);
mkdirSync(outDir, { recursive: true });
await orig.locator('canvas').first().screenshot({ path: `${outDir}/original.png` });
await neu.locator('canvas').first().screenshot({ path: `${outDir}/new.png` });

const counts = await Promise.all([
  orig.evaluate(() => cores.length), // eslint-disable-line no-undef
  neu.evaluate(() => window.dotsAndFields.world.particles.length),
]);

let differing = 0;
let maxDiff = 0;
if (a.w !== b.w || a.h !== b.h) {
  console.log(`Size mismatch: ${a.w}x${a.h} vs ${b.w}x${b.h}`);
  process.exitCode = 1;
} else {
  for (let i = 0; i < a.data.length; i += 4) {
    let m = 0;
    for (let k = 0; k < 4; k++) m = Math.max(m, Math.abs(a.data[i + k] - b.data[i + k]));
    if (m > 0) differing++;
    if (m > maxDiff) maxDiff = m;
  }
  const total = a.data.length / 4;
  const report = {
    pixels: total,
    differing,
    differingPercent: +((100 * differing) / total).toFixed(4),
    maxChannelDifference: maxDiff,
    particlesLeft: { original: counts[0], new: counts[1] },
  };
  writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 2));
  console.log(report);
  if (differing > 0) process.exitCode = 1;
}

await browser.close();
