# Dots and Fields

An artistic particle playground. Click to place a particle; its coloured field
spreads outward like the speed of light (or gravity). When an older particle's
field reaches a newer particle, the two are pulled together. The canvas is
never cleared, so overlapping translucent fields and moving particles build up
into a painting.

The original code is rebuilt as small JavaScript modules, with its look
reproduced exactly ("Classic" mode) and its bugs fixed (Phase 0), plus a
control panel, separate pause switches and editing tools (Phase 1), and
particle and field options (Phase 2). With the default settings the picture
is still pixel-identical to the original.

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

The app starts with Spray and Random everything switched on. **Original
settings** at the bottom of the panel (or `?classic` in the URL) switches to
the exact original settings, which paint pixel for pixel like the 2016 file.

Press **P** (or the Controls button) for the panel. Everything in it also has
a keyboard shortcut.

The quick controls in the top-left corner are always on screen: play/pause,
slower and faster time, undo, and Clear (which Undo can bring back). The
panel's title bar and × button stay in view while you scroll.

| Key | Action |
| --- | --- |
| Click | Place a particle (Place tool) |
| 1 – 5 | Tools: Place, Move (drag a particle), Aim (drag from a particle to set its velocity), Pan, Emit (drag to aim an emitter; click one to remove it) |
| U, Ctrl/Cmd+Z | Undo: back to just before your last action |
| R | Replay the scene from the start (Esc skips to the end) |
| Scroll, pinch, + / − / 0 | Zoom; 0 resets the view. Right-drag pans too |
| Shift+A | Ambient mode on/off |
| Space | Pause / resume time (← / → also pause and resume) |
| [ / ] | Slower / faster time (0.1× to 8×) |
| F A I G M J | Pause or resume one part: Field growth, Ageing, Interactions, Attraction (gravity), Movement, random motion (J) |
| L | Show / hide attraction lines |
| ↑ / ↓ | Random everything on/off: random size, mass and lifespan, plus random motion |
| Delete | Delete the selected particle |
| Esc | Deselect |
| S | Save a PNG of the canvas |
| C | Clear |
| P | Show / hide the control panel |
| H | Show / hide the hint |

The panel's sections, most used first (New particles, Attraction lines,
Random motion, Scene, then the deeper physics):

- **Scene**: templates (Classic bloom, binary pair, carbon-like shells,
  lattice, spinning disk, colliding clusters; optionally start paused),
  undo, replay, copy a share link, save/open a scene file, repaint the
  picture at 2× or 4×, record a video of the replay, and zoom controls.
- **Ambient and emitters**: ambient mode places a particle at a random spot
  every few seconds (up to a number alive); emitter rate, spread and a cap.

- **New particles**: size, mass, lifespan, field speed (a multiplier on the
  global speed), charge (−1, 0, +1) and spin, each a fixed value or a random
  range, plus a "Random everything" switch (the original's random mode) and
  Spray: hold and drag with the Place tool to lay a trail of particles.
- **Field colours**: palettes (Classic, Rainbow, Pastel, Warm, Cool, Neon,
  Grayscale, Random RGB, By mass, One colour) and field opacity.
- **Fields and attraction**: field speed, attraction strength, and when
  attraction starts: the older field reaches the newer nucleus (original),
  the fields touch, both fields reach, or instantly.
- **Forces**: the force model (Classic, Newtonian, Yukawa, Lennard-Jones,
  relativistic flavour, quantum flavour), range, drag, charge and spin
  strength, and what happens when nuclei touch: pass through (original),
  merge, bounce, by charge, or by mass. Charged and spinning nuclei get small
  marks on top of the picture (not painted in).
- **Voids**: show/hide, colour, strength, how far they spread, and "gravity
  lingers until the void arrives", where a dead particle keeps pulling until
  its void front reaches you.
- **Random motion**: Classic jitter (original), Brownian, Wandering, Flow
  field or Lévy flight, with an amount slider.
- **Attraction lines**: show/hide, painted in or on top only, opacity, colour.
- **Touch and pen**: Apple Pencil or stylus pressure sets the nucleus size
  (with a range), and once a pen is used, fingers pan and zoom instead of
  drawing, so a resting palm doesn't place particles. With a finger, press
  and hold a particle to pick it up and move it.
- **Attraction lines → Drawing**: exact strokes every line on its own, like
  the original; by default, once a step has more than 400 lines they are
  drawn together, which is much faster with hundreds of particles (tiny
  differences where lines cross; replays still match).
- **Selected particle**: edit mass, nucleus size, remaining life, velocity,
  charge and spin.

A typical setup: pause time, place particles, arrange them with Move, give
some a push with Aim, untick the parts you want held back, then resume time
and tick parts back on one at a time.

URL options: `?seed=123` replays the same random choices for the same clicks.
A share link carries the whole scene after `#scene=`, compressed.

How scenes work: everything you do (clicks, drags, setting changes, pauses,
templates, zoom) is recorded as a list of events, each stamped with the
frame it happened before. Replaying the list from the seed rebuilds the
same picture pixel for pixel, which is what undo, replay, share links and
the high-resolution export use. One shortcut: during long pauses, replay
skips repaints after the first 300 frames, since the colours have long
saturated by then.

## Install as an app

Served over https (GitHub Pages, Netlify and the like), Dots & Fields can
be installed: on iPad or iPhone, Share → Add to Home Screen; in Chrome or
Edge, the Install button in the panel or the address bar. It then opens
full screen and works offline (`sw.js` keeps a copy and always prefers the
network when online). Icons are drawn by `node tools/make-icons.mjs`.

## Layout

```
index.html            page
css/style.css
js/main.js            boot, fixed-time-step loop, keyboard
js/input.js           pointer input: place, move, aim
js/ui/panel.js        the control panel
js/app.js             install as an app: service worker, install prompt
sw.js                 offline copy of the app
manifest.webmanifest  app name, icons, full screen
js/config.js          default settings (the original's values)
js/rng.js             seeded random numbers
js/colors.js          colour palettes, including the original "nice random colours"
js/sim/world.js       particles; no drawing, no DOM
js/sim/classic.js     the Classic rules, step for step as the original, plus options
js/sim/forces.js      the other force models (summed forces with momentum)
js/sim/common.js      shared by both: painting, field reach, death and voids, merge/bounce
js/scene/events.js    the event list a scene is made of, and how each event is applied
js/scene/scene.js     live recording, undo, share-link encoding
js/scene/runner.js    replays a scene's events (undo, load, replay, export)
js/scene/templates.js ready-made scenes
js/scene/spawners.js  ambient mode and emitters
js/scene/export.js    high-resolution repaint and video recording
js/sim/motion.js      random motion models
js/render/canvas2d.js painting, visible and overlay canvases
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

With default settings the two canvases are pixel-identical (0 of 1,024,000
pixels differ).
