# Dots and Fields

An artistic particle playground. Click to place a particle; its coloured field
spreads outward like the speed of light (or gravity). When an older particle's
field reaches a newer particle, the two are pulled together. The canvas is
never cleared, so overlapping translucent fields and moving particles build up
into a painting.

This branch is **Phase 0** of the upgrade plan: the original code rebuilt as
small JavaScript modules, with its look reproduced exactly ("Classic" mode)
and its bugs fixed. New features come in later phases.

## Run it

It's a static site: plain HTML, CSS and JavaScript modules, no build step and
no server code. Browsers only load JavaScript modules over http, so serve the
folder with any static server, for example:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

GitHub Pages can host it as is (Settings → Pages → deploy from this branch).

## Controls

| Key | Action |
| --- | --- |
| Click | Place a particle |
| Space | Pause / resume time |
| ← / → | Pause / resume (as in the original) |
| ↑ / ↓ | Random mode on/off: random size, lifespan and mass, plus jitter |
| S | Save a PNG of the canvas |
| C | Clear |
| H | Show / hide help |

URL options: `?seed=123` replays the same random choices for the same clicks.

## Layout

```
index.html            page
css/style.css
js/main.js            boot, fixed-time-step loop, input
js/config.js          default settings (the original's values)
js/rng.js             seeded random numbers
js/colors.js          the "nice random colours" generator
js/sim/world.js       particles; no drawing, no DOM
js/sim/classic.js     the Classic rules, step for step as the original
js/render/canvas2d.js the two-layer canvas painter
legacy/original.html  the original file, kept for comparison
tools/compare.mjs     pixel comparison of original vs new
```

The simulation never touches the canvas: it calls a painter (`field`,
`core`, `line`) in the same order the original drew. Later phases add other
rule sets and renderers (WebGL, then 3D) behind the same interface.

## What changed from the original

Kept exactly (these make the look):

- The canvas is never cleared, and the hidden paint canvas is stamped onto the
  visible one after every step, which saturates the colours.
- Attraction starts when the older particle's field reaches the newer one's
  nucleus; step size is `speed × r² / (m1 × m2)`; the direction uses
  `1 − 1/|dx|` per axis (diagonal, staggered motion); and each pair overwrites
  the velocities rather than adding to them.
- A dead particle's field restarts as a dark spreading void.

Fixed:

- Resizing the window no longer wipes the painting to a white page.
- Live particles are no longer deleted when they cross the right or bottom
  edge (only ones far off any edge are removed).
- Death works with any age rate (the original tested `lifespan == 0`).
- Space pauses on the first press, and pausing no longer resets velocities or
  ignores random mode.
- Arrow keys no longer scroll the page, which used to shift where clicks landed.
- The simulation runs at 60 steps per second on any screen (it ran twice as
  fast on 120 Hz displays), and drawing is sharp on Retina screens.
- `canvasToImage()`, which could not run, is replaced by the S key.

## Checking the Classic look

`tools/compare.mjs` runs `legacy/original.html` and the new page side by side
in a headless browser with the same seed and the same scripted clicks
(including random mode and deaths), then compares every pixel:

```sh
npm i -D playwright   # once
node tools/compare.mjs
```

On the Phase 0 branch the two canvases are pixel-identical (0 of 1,024,000
pixels differ).
