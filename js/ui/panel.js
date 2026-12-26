// The control panel. Plain DOM, built once; sync() refreshes it from the
// settings and app state after anything changes (keys, clicks, selection).
// Sections fold open and closed; which ones are open is remembered.

import { PALETTES } from '../colors.js';
import { MOTION_MODELS, MOTION_HELP } from '../sim/motion.js';
import { FORCE_MODELS, FORCE_HELP } from '../sim/forces.js';
import { isRandomAll } from '../config.js';
import { TEMPLATES } from '../scene/templates.js';

const TIME_SCALES = [0.1, 0.25, 0.5, 1, 2, 4, 8];

const PAUSES = [
  ['fields', 'Field growth', 'F'],
  ['ageing', 'Ageing', 'A'],
  ['interactions', 'Interactions', 'I'],
  ['attraction', 'Attraction', 'G'],
  ['movement', 'Movement', 'M'],
  ['jitter', 'Random motion', 'J'],
];

const PAUSE_HELP = {
  fields: 'Field fronts and voids keep spreading',
  ageing: 'Lifespans keep running down',
  interactions: 'Particles check whether fields reach each other (lines and attraction)',
  attraction: 'Particles inside a field are pulled together',
  movement: 'Particles move by their velocity',
  jitter: 'Random motion is applied (when it is switched on)',
};

const TRIGGERS = [
  ['nucleus', 'Field reaches nucleus'],
  ['touch', 'Fields touch'],
  ['both', 'Both fields reach'],
  ['instant', 'Instantly'],
];

const TRIGGER_HELP =
  'Field reaches nucleus: the older field reaches the newer particle (original). ' +
  'Fields touch: as soon as the two fields overlap. ' +
  'Both fields reach: each field has reached the other particle. ' +
  'Instantly: everything attracts from the start.';

const TOOLS = [
  ['place', 'Place', '1', 'Click to place a particle'],
  ['move', 'Move', '2', 'Drag a particle to move it; click to select'],
  ['aim', 'Aim', '3', 'Drag from a particle to set its velocity'],
  ['pan', 'Pan', '4', 'Drag to move the view. Scroll or pinch to zoom.'],
  ['emit', 'Emit', '5', 'Drag to place an emitter that shoots particles that way; click an emitter to remove it'],
];

const BRUSH_PROPS = [
  ['size', 'Size', 0, 40, 0.5, (v) => `${+v.toFixed(1)} px`],
  ['mass', 'Mass', 1, 500, 1, (v) => `${Math.round(v)}`],
  // Lifespan is stored in ticks but shown in seconds (60 ticks per second).
  ['life', 'Lifespan', 2, 160, 1, (v) => `${Math.round(v)} s`, 60],
  ['fieldSpeed', 'Field speed', 0.1, 4, 0.1, (v) => `${+v.toFixed(1)}×`],
  ['charge', 'Charge', -1, 1, 1, (v) => (v > 0.5 ? '+1' : v < -0.5 ? '−1' : '0')],
  ['spin', 'Spin', -1, 1, 0.1, (v) => `${v > 0 ? '+' : ''}${+v.toFixed(1)}`],
];

const CONTACTS = [
  ['none', 'Pass through'],
  ['merge', 'Merge'],
  ['bounce', 'Bounce'],
  ['charge', 'By charge'],
  ['mass', 'By mass'],
];

const CONTACT_HELP =
  'What happens when two nuclei touch. Pass through (original). Merge: they join into one, keeping momentum. ' +
  'Bounce: they collide. By charge: opposite or neutral charges merge, like charges bounce. ' +
  'By mass: a particle 3× heavier swallows the lighter one; similar masses bounce.';

const OPEN_KEY = 'dots-and-fields.openSections';
const DEFAULT_OPEN = ['brush', 'scene'];

// Sections in the order they're most often reached for: the brush, lines
// and randomness first, then scenes, then the deeper physics.
const SECTION_ORDER = ['brush', 'lines', 'motion', 'scene', 'colors', 'fields', 'forces', 'auto', 'voids', 'parts', 'touch'];

export class Panel {
  constructor(root, { settings, state, world, actions, renderer }) {
    this.renderer = renderer;
    this.root = root;
    this.settings = settings;
    this.state = state;
    this.world = world;
    this.actions = actions;
    this.inputs = {};
    this.openSections = loadOpen();
    this.build();
    this.sync();
  }

  // A folding section: a card with a header bar. Returns the card's body,
  // which the caller fills.
  section(id, title, note) {
    const d = h('details', { class: 'section' });
    (this.sectionEls ||= {})[id] = d;
    d.open = this.openSections.has(id);
    d.appendChild(h('summary', {}, h('span', {}, title)));
    const body = h('div', { class: 'section-body' });
    d.appendChild(body);
    d.addEventListener('toggle', () => {
      if (d.open) this.openSections.add(id);
      else this.openSections.delete(id);
      saveOpen(this.openSections);
    });
    if (note) body.appendChild(h('p', { class: 'note intro' }, note));
    this.root.appendChild(d);
    return body;
  }

  build() {
    const el = this.root;
    const s = () => this.settings; // settings objects can be replaced by Reset
    el.innerHTML = '';

    this.toggleBtn = h('button', { class: 'panel-toggle', title: 'Show or hide controls (P)', 'aria-label': 'Controls' },
      h('span', { class: 'icon-only' }, '☰'), h('span', { class: 'label' }, 'Controls'));
    this.toggleBtn.addEventListener('click', () => this.actions.togglePanel());
    document.body.appendChild(this.toggleBtn);

    // Quick controls, always on screen: play/pause, time speed, undo.
    this.quick = h('div', { class: 'quickbar', role: 'toolbar', 'aria-label': 'Quick controls' });
    this.quickPlay = h('button', { class: 'quick-play', title: 'Pause or resume time (Space)' });
    this.quickPlayIcon = h('span');
    this.quickPlayLabel = h('span', { class: 'label' });
    this.quickPlay.append(this.quickPlayIcon, this.quickPlayLabel);
    this.quickPlay.addEventListener('click', () => this.actions.togglePause());
    const slower = h('button', { title: 'Slower ([)', 'aria-label': 'Slower' }, '«');
    slower.addEventListener('click', () => this.actions.stepTimeScale(-1));
    this.quickSpeed = h('span', { class: 'quick-speed', title: 'Time speed' });
    const faster = h('button', { title: 'Faster (])', 'aria-label': 'Faster' }, '»');
    faster.addEventListener('click', () => this.actions.stepTimeScale(1));
    this.quickUndo = h('button', { title: 'Undo your last action (U)', 'aria-label': 'Undo' }, '↶');
    this.quickUndo.addEventListener('click', () => this.actions.undo());
    const quickClear = h('button', { class: 'quick-clear', title: 'Clear everything and start fresh (C). Undo brings it back.' }, 'Clear');
    quickClear.addEventListener('click', () => this.actions.clear());
    this.quick.append(this.quickPlay, slower, this.quickSpeed, faster, this.quickUndo, quickClear);
    document.body.appendChild(this.quick);

    const header = h('div', { class: 'panel-header' }, h('strong', {}, 'Dots & Fields'));
    const close = h('button', { class: 'icon close-panel', title: 'Hide controls (P)', 'aria-label': 'Hide controls' }, '×');
    close.addEventListener('click', () => this.actions.togglePanel());
    header.appendChild(close);
    el.appendChild(header);

    // ---- Time (always visible)
    this.playBtn = h('button', { class: 'play', title: 'Pause or resume time (Space)' });
    this.playBtn.addEventListener('click', () => this.actions.togglePause());
    el.appendChild(this.playBtn);
    this.inputs.timeScale = slider('Time speed', 0, TIME_SCALES.length - 1, 1, TIME_SCALES.indexOf(1), (v) => {
      s().timeScale = TIME_SCALES[v];
    }, (v) => `${TIME_SCALES[v]}×`);
    el.appendChild(this.inputs.timeScale.row);

    // ---- Tools
    const group = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Tool' });
    this.toolButtons = {};
    for (const [key, label, k, help] of TOOLS) {
      const b = h('button', { title: `${help} (${k})` }, label);
      b.addEventListener('click', () => this.actions.setTool(key));
      this.toolButtons[key] = b;
      group.appendChild(b);
    }
    el.appendChild(group);

    // ---- Selected particle (only while one is selected)
    this.selSection = h('section', { class: 'selected' }, h('h3', {}, 'Selected particle'));
    this.selFields = {};
    const fields = [
      ['mass', 'Mass', 1],
      ['coreRadius', 'Nucleus size', 0.5],
      ['lifespan', 'Life left', 10],
      ['vx', 'Velocity x', 0.1],
      ['vy', 'Velocity y', 0.1],
      ['charge', 'Charge', 1],
      ['spin', 'Spin', 0.1],
    ];
    for (const [key, label, step] of fields) {
      const input = h('input', { type: 'number', step: String(step) });
      input.addEventListener('input', () => {
        const p = this.state.selected;
        const v = parseFloat(input.value);
        if (!p || !Number.isFinite(v)) return;
        let value = v;
        if (key === 'coreRadius' || key === 'mass') value = Math.max(0, v);
        else if (key === 'charge') value = Math.max(-1, Math.min(1, Math.round(v)));
        else if (key === 'spin') value = Math.max(-1, Math.min(1, v));
        this.actions.editSelected(key, value);
      });
      this.selFields[key] = input;
      this.selSection.appendChild(h('label', { class: 'row' }, h('span', {}, label), input));
    }
    const selButtons = h('div', { class: 'buttons' });
    const stop = h('button', { title: 'Set velocity to zero' }, 'Stop');
    stop.addEventListener('click', () => this.actions.stopSelected());
    const del = h('button', { title: 'Delete (Delete key)' }, 'Delete');
    del.addEventListener('click', () => this.actions.deleteSelected());
    selButtons.append(stop, del);
    this.selSection.appendChild(selButtons);
    el.appendChild(this.selSection);

    // ---- Scene: templates, undo, replay, share, export
    const sceneSec = this.section('scene', 'Scene', 'Everything you do is recorded, so a picture can be undone, replayed, shared and exported.');
    const tplNames = TEMPLATES.map((t) => [t.id, t.name]);
    this.tplId = TEMPLATES[0].id;
    this.inputs.template = select('Template', tplNames, this.tplId, (v) => {
      this.tplId = v;
      this.tplNote.textContent = TEMPLATES.find((t) => t.id === v).help;
    });
    this.tplNote = h('p', { class: 'note' }, TEMPLATES[0].help);
    this.tplClear = checkbox('Clear the canvas first', true, () => {});
    this.tplPaused = checkbox('Start paused', false, () => {}, null, 'Load the template with time paused, so you can adjust it first');
    const loadTpl = h('button', { class: 'wide', title: 'Templates set the forces they need; other settings stay as they are' }, 'Load template');
    loadTpl.addEventListener('click', () =>
      this.actions.loadTemplate(this.tplId, {
        clearFirst: this.tplClear.input.checked,
        startPaused: this.tplPaused.input.checked,
      })
    );
    const sceneButtons = h('div', { class: 'buttons' });
    this.undoBtn = h('button', { title: 'Go back to just before your last action (U or Ctrl/Cmd+Z)' }, 'Undo');
    this.undoBtn.addEventListener('click', () => this.actions.undo());
    const replay = h('button', { title: 'Watch the picture build again from the start (R)' }, 'Replay');
    replay.addEventListener('click', () => this.actions.replay());
    const share = h('button', { title: 'Copy a link that rebuilds this picture' }, 'Copy link');
    share.addEventListener('click', () => this.actions.copyLink());
    sceneButtons.append(this.undoBtn, replay, share);
    const fileButtons = h('div', { class: 'buttons' });
    const saveScene = h('button', { title: 'Download the scene as a file you can open later' }, 'Save scene');
    saveScene.addEventListener('click', () => this.actions.saveScene());
    const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: '' });
    fileInput.addEventListener('change', () => {
      if (fileInput.files[0]) this.actions.openScene(fileInput.files[0]);
      fileInput.value = '';
    });
    const openScene = h('button', { title: 'Open a saved scene file' }, 'Open scene');
    openScene.addEventListener('click', () => fileInput.click());
    fileButtons.append(saveScene, openScene, fileInput);
    const exportButtons = h('div', { class: 'buttons' });
    for (const k of [2, 4]) {
      const b = h('button', { title: `Repaint the whole scene at ${k}× resolution` }, `Picture ${k}×`);
      b.addEventListener('click', () => this.actions.exportImage(k));
      exportButtons.appendChild(b);
    }
    const video = h('button', { title: 'Replay the scene and record it as a video' }, 'Video');
    video.addEventListener('click', () => this.actions.recordVideo());
    exportButtons.appendChild(video);
    const viewRow = h('div', { class: 'buttons' });
    this.zoomOut = h('button', { title: 'Zoom out (−)' }, '−');
    this.zoomOut.addEventListener('click', () => this.actions.zoom(0.8));
    this.zoomLabel = h('span', { class: 'zoom-label' });
    this.zoomIn = h('button', { title: 'Zoom in (+)' }, '+');
    this.zoomIn.addEventListener('click', () => this.actions.zoom(1.25));
    const resetView = h('button', { title: 'Back to 100% (0)' }, 'Reset view');
    resetView.addEventListener('click', () => this.actions.resetView());
    viewRow.append(this.zoomOut, this.zoomLabel, this.zoomIn, resetView);
    sceneSec.append(
      this.inputs.template.row,
      this.tplNote,
      this.tplClear.row,
      this.tplPaused.row,
      loadTpl,
      sceneButtons,
      fileButtons,
      h('p', { class: 'note' }, 'Export: repaint at higher resolution, or record a replay.'),
      exportButtons,
      h('p', { class: 'note' }, 'View: scroll or pinch to zoom, drag with the Pan tool or the right mouse button.'),
      viewRow
    );

    // ---- Ambient mode and emitters
    const auto = this.section('auto', 'Ambient and emitters', 'Particles that place themselves.');
    this.inputs.ambientOn = checkbox('Ambient mode', s().ambient.on, (on) => {
      s().ambient.on = on;
      this.sync();
    }, null, 'Places a particle at a random spot every so often, so the picture keeps painting itself');
    this.inputs.ambientEvery = slider('Every', 10, 600, 5, s().ambient.every, (v) => (s().ambient.every = v), (v) => `${(v / 60).toFixed(1)} s`);
    this.inputs.ambientMax = slider('Up to', 2, 120, 1, s().ambient.max, (v) => (s().ambient.max = v), (v) => `${Math.round(v)} alive`);
    this.emitNote = h('p', { class: 'note' }, 'Emitters: pick the Emit tool (5) and drag to aim one. Click an emitter to remove it.');
    this.inputs.emitEvery = slider('Emit every', 2, 240, 1, s().emitter.every, (v) => (s().emitter.every = v), (v) => `${(v / 60).toFixed(2)} s`);
    this.inputs.emitEvery.row.title = 'For new emitters';
    this.inputs.emitSpread = slider('Spread', 0, 3.14, 0.02, s().emitter.spread, (v) => (s().emitter.spread = v), (v) => `${Math.round((v * 180) / Math.PI)}°`);
    this.inputs.emitSpread.row.title = 'Random spread around the direction, for new emitters';
    this.inputs.emitMax = slider('Pause at', 20, 600, 10, s().emitter.max, (v) => (s().emitter.max = v), (v) => `${Math.round(v)} particles`);
    this.inputs.emitMax.row.title = 'Emitters wait while there are this many particles (keeps things smooth)';
    auto.append(this.inputs.ambientOn.row, this.inputs.ambientEvery.row, this.inputs.ambientMax.row, this.emitNote,
      this.inputs.emitEvery.row, this.inputs.emitSpread.row, this.inputs.emitMax.row);

    // ---- Touch and pen
    const touchSec = this.section('touch', 'Touch and pen', 'On a tablet: press and hold a particle to pick it up and move it.');
    this.inputs.pressureSize = checkbox('Pen pressure sets size', s().touch.pressureSize, (on) => {
      s().touch.pressureSize = on;
      this.sync();
    }, null, 'Press harder with Apple Pencil or a stylus for bigger nuclei');
    this.inputs.pressureMin = slider('Lightest', 0.1, 1, 0.05, s().touch.pressureMin, (v) => (s().touch.pressureMin = v), (v) => `${v.toFixed(2)}×`);
    this.inputs.pressureMax = slider('Hardest', 1, 3, 0.05, s().touch.pressureMax, (v) => (s().touch.pressureMax = v), (v) => `${v.toFixed(2)}×`);
    this.inputs.fingersNavigate = checkbox('With a pen, fingers pan and zoom', s().touch.fingersNavigate, (on) => (s().touch.fingersNavigate = on), null,
      'Once you use a pen, a resting palm or finger won\u2019t place particles: one finger pans, two fingers zoom.');
    touchSec.append(this.inputs.pressureSize.row, this.inputs.pressureMin.row, this.inputs.pressureMax.row, this.inputs.fingersNavigate.row);

    // ---- Running parts
    const parts = this.section('parts', 'Running parts', 'Untick to pause just that part. Place particles, then tick parts back on to see what happens.');
    for (const [key, label, k] of PAUSES) {
      const box = checkbox(label, !s().paused[key], (on) => {
        s().paused[key] = !on;
      }, k, PAUSE_HELP[key]);
      this.inputs['pause_' + key] = box;
      parts.appendChild(box.row);
    }

    // ---- New particles (the brush)
    const brush = this.section('brush', 'New particles', 'Set each property, or tick Random to pick it from a range for every new particle.');
    this.randomAllBtn = h('button', { class: 'wide', title: 'Random size, mass and lifespan, plus random motion (↑ / ↓)' });
    this.randomAllBtn.addEventListener('click', () => this.actions.toggleRandomAll());
    brush.appendChild(this.randomAllBtn);
    this.brushRows = {};
    for (const [key, label, min, max, step, fmt, scale = 1] of BRUSH_PROPS) {
      const row = rangeProperty(label, min, max, step, fmt, scale, () => s().brush[key], () => this.sync());
      this.brushRows[key] = row;
      brush.appendChild(row.el);
    }
    this.brushNote = h('p', { class: 'note' }, 'Field speed multiplies the global field speed. Charge and spin act in every force model.');
    brush.appendChild(this.brushNote);
    this.inputs.spray = checkbox('Spray: drag to place many', s().spray, (on) => {
      s().spray = on;
      this.sync();
    }, null, 'With the Place tool, hold and drag to lay down a trail of particles');
    this.inputs.sprayGap = slider('Spacing', 4, 120, 1, s().sprayGap, (v) => (s().sprayGap = v), (v) => `${Math.round(v)} px`);
    brush.append(this.inputs.spray.row, this.inputs.sprayGap.row);

    // ---- Colours
    const colors = this.section('colors', 'Field colours');
    this.inputs.palette = select('Palette', PALETTES, s().palette, (v) => {
      s().palette = v;
      this.sync();
    }, 'Colours for new particles. Existing fields keep theirs.');
    colors.appendChild(this.inputs.palette.row);
    this.inputs.fixedColor = colorInput('Colour', s().fixedColor, (v) => (s().fixedColor = v));
    colors.appendChild(this.inputs.fixedColor.row);
    this.inputs.fieldAlpha = slider('Opacity', 0.01, 0.5, 0.01, s().fieldAlpha, (v) => (s().fieldAlpha = v), (v) => `${Math.round(v * 100)}%`);
    this.inputs.fieldAlpha.row.title = 'How strongly each field paints per step (new particles)';
    colors.appendChild(this.inputs.fieldAlpha.row);

    // ---- Fields and attraction
    const fieldsSec = this.section('fields', 'Fields and attraction');
    this.inputs.fieldSpeed = slider('Field speed', 0, 5, 0.1, s().fieldSpeed, (v) => (s().fieldSpeed = v), (v) => `${v.toFixed(1)} px`);
    this.inputs.attractionStrength = slider('Attraction', 0, 5, 0.1, s().attractionStrength, (v) => (s().attractionStrength = v), (v) => `${v.toFixed(1)}×`);
    this.inputs.trigger = select('Attract when', TRIGGERS, s().trigger, (v) => (s().trigger = v), TRIGGER_HELP);
    fieldsSec.append(this.inputs.fieldSpeed.row, this.inputs.attractionStrength.row, this.inputs.trigger.row);

    // ---- Forces
    const forces = this.section('forces', 'Forces', 'How particles pull on each other once a field reaches them.');
    this.inputs.force = select('Model', FORCE_MODELS, s().force, (v) => {
      s().force = v;
      this.sync();
    });
    this.forceNote = h('p', { class: 'note' });
    this.inputs.forceRange = slider('Range', 20, 600, 5, s().forceRange, (v) => (s().forceRange = v), (v) => `${Math.round(v)} px`);
    this.inputs.forceRange.row.title = 'Yukawa: how far the pull reaches. Lennard-Jones: the spacing particles settle at is about a quarter of this.';
    this.inputs.drag = slider('Drag', 0, 0.1, 0.001, s().drag, (v) => (s().drag = v), (v) => `${(v * 100).toFixed(1)}%`);
    this.inputs.drag.row.title = 'Share of velocity lost every step (not used by Classic)';
    this.inputs.chargeStrength = slider('Charge strength', 0, 3, 0.1, s().chargeStrength, (v) => (s().chargeStrength = v), (v) => `${v.toFixed(1)}×`);
    this.inputs.chargeStrength.row.title = 'Like charges push apart, opposite charges pull harder';
    this.inputs.spinStrength = slider('Spin strength', 0, 3, 0.1, s().spinStrength, (v) => (s().spinStrength = v), (v) => `${v.toFixed(1)}×`);
    this.inputs.spinStrength.row.title = 'Spinning particles push their partners sideways, so pairs swirl';
    this.inputs.contact = select('When nuclei touch', CONTACTS, s().contact, (v) => {
      s().contact = v;
      this.sync();
    }, CONTACT_HELP);
    this.inputs.bounciness = slider('Bounciness', 0, 1, 0.05, s().bounciness, (v) => (s().bounciness = v), (v) => `${Math.round(v * 100)}%`);
    this.inputs.showMarks = checkbox('Show charge and spin marks', s().showMarks, (on) => (s().showMarks = on), null,
      'Red + and blue − on charged nuclei, a small arrow around spinning ones. Not painted into the picture.');
    forces.append(this.inputs.force.row, this.forceNote, this.inputs.forceRange.row, this.inputs.drag.row,
      this.inputs.chargeStrength.row, this.inputs.spinStrength.row, this.inputs.contact.row, this.inputs.bounciness.row, this.inputs.showMarks.row);

    // ---- Voids
    const voids = this.section('voids', 'Voids', 'When a particle dies, its field restarts as a spreading void.');
    this.inputs.voidShow = checkbox('Show voids', s().voids.show, (on) => (s().voids.show = on));
    this.inputs.voidColor = colorInput('Colour', s().voids.color, (v) => (s().voids.color = v));
    this.inputs.voidStrength = slider('Strength', 0.01, 0.6, 0.01, s().voids.strength, (v) => (s().voids.strength = v), (v) => `${Math.round(v * 100)}%`);
    this.inputs.voidReach = slider('Reach', 0.1, 1.5, 0.05, s().voids.reach, (v) => (s().voids.reach = v), (v) => `${Math.round(v * 100)}%`);
    this.inputs.voidReach.row.title = 'How far a void spreads before it fades, as a share of the screen width';
    this.inputs.delayedPull = checkbox('Gravity lingers until the void arrives', s().voids.delayedPull, (on) => (s().voids.delayedPull = on), null,
      'Off: a dead particle stops pulling everywhere at once (original). On: others keep feeling it until its void front reaches them.');
    voids.append(this.inputs.voidShow.row, this.inputs.voidColor.row, this.inputs.voidStrength.row, this.inputs.voidReach.row, this.inputs.delayedPull.row);

    // ---- Random motion
    const motion = this.section('motion', 'Random motion');
    this.inputs.motionOn = checkbox('Random motion on', s().motion.on, (on) => {
      s().motion.on = on;
      this.sync();
    });
    this.inputs.motionModel = select('Kind', MOTION_MODELS, s().motion.model, (v) => {
      s().motion.model = v;
      this.sync();
    });
    this.inputs.motionAmount = slider('Amount', 0, 30, 0.5, s().motion.amount, (v) => (s().motion.amount = v), (v) => `${v.toFixed(1)}`);
    this.motionNote = h('p', { class: 'note' });
    motion.append(this.inputs.motionOn.row, this.inputs.motionModel.row, this.inputs.motionAmount.row, this.motionNote);

    // ---- Lines
    const lines = this.section('lines', 'Attraction lines');
    this.inputs.showLines = checkbox('Show lines', s().showLines, (on) => (s().showLines = on), 'L');
    this.inputs.lineMode = select('Style', [
      ['baked', 'Painted in'],
      ['overlay', 'On top only'],
    ], s().lineMode, (v) => (s().lineMode = v), 'Painted-in lines stay in the picture; on-top lines show only the current pulls');
    this.inputs.lineOpacity = slider('Opacity', 0.05, 1, 0.05, s().lineOpacity, (v) => (s().lineOpacity = v), (v) => `${Math.round(v * 100)}%`);
    this.inputs.lineColor = colorInput('Colour', s().lineColor, (v) => (s().lineColor = v));
    this.inputs.lineDrawing = select('Drawing', [
      ['auto', 'Exact, fast when busy'],
      ['exact', 'Always exact'],
      ['fast', 'Always fast'],
    ], s().lineDrawing, (v) => (s().lineDrawing = v),
    'Exact strokes every line on its own, like the original. With hundreds of particles that gets slow, so by default lines are drawn together once there are more than 400 in a step (tiny differences where lines cross).');
    lines.append(this.inputs.showLines.row, this.inputs.lineMode.row, this.inputs.lineOpacity.row, this.inputs.lineColor.row, this.inputs.lineDrawing.row);

    // ---- Picture
    const actionButtons = h('div', { class: 'buttons picture' });
    const save = h('button', { title: 'Save a PNG (S)' }, 'Save image');
    save.addEventListener('click', () => this.actions.save());
    const clear = h('button', { title: 'Remove everything (C)' }, 'Clear');
    clear.addEventListener('click', () => this.actions.clear());
    const reset = h('button', { title: 'Put every control back to how the app starts (Spray and Random everything on)' }, 'Reset controls');
    reset.addEventListener('click', () => this.actions.resetSettings());
    const original = h('button', { title: 'Your original 2016 settings exactly: fixed size, mass and life, no spray, no random motion' }, 'Original settings');
    original.addEventListener('click', () => this.actions.originalSettings());
    actionButtons.append(save, clear, reset, original);
    el.appendChild(actionButtons);

    // ---- Install as an app
    this.installBtn = h('button', { class: 'wide', title: 'Add Dots & Fields to your home screen or dock; works offline' }, 'Install as an app');
    this.installBtn.addEventListener('click', () => this.actions.installApp());
    this.iosNote = h('p', { class: 'note' }, 'To install on iPad or iPhone: tap Share, then Add to Home Screen. It then opens full screen and works offline.');
    el.append(this.installBtn, this.iosNote);
    for (const id of SECTION_ORDER) el.insertBefore(this.sectionEls[id], actionButtons);

    this.status = h('div', { class: 'status-line' });
    el.appendChild(this.status);

    el.appendChild(
      h(
        'details',
        { class: 'keys' },
        h('summary', {}, 'Keyboard shortcuts'),
        h(
          'p',
          {},
          'Space pause time · [ ] time speed · F A I G M J pause parts · L lines · ↑↓ random everything · 1–5 tools · Shift+A ambient · U or Ctrl/Cmd+Z undo · R replay · + − 0 zoom · Delete remove selected · Esc deselect · S save image · C clear · P panel · H help'
        )
      )
    );
  }

  // Refresh every control from the current settings and state.
  sync() {
    const s = this.settings;
    const st = this.state;
    this.root.classList.toggle('collapsed', !st.panelOpen);
    this.toggleBtn.classList.toggle('hidden-btn', st.panelOpen);

    this.undoBtn.disabled = !this.actions.canUndo();
    this.quickUndo.disabled = this.undoBtn.disabled;
    if (this.renderer) this.zoomLabel.textContent = `${Math.round(this.renderer.view.s * 100)}%`;
    this.playBtn.textContent = st.paused ? '▶ Resume time' : '❚❚ Pause time';
    this.playBtn.classList.toggle('is-paused', st.paused);
    this.quickPlayIcon.textContent = st.paused ? '▶' : '❚❚';
    this.quickPlayLabel.textContent = st.paused ? 'Play' : 'Pause';
    this.quickPlay.classList.toggle('is-paused', st.paused);
    this.quickSpeed.textContent = `${s.timeScale}×`;
    this.inputs.timeScale.set(Math.max(0, TIME_SCALES.indexOf(s.timeScale)));
    for (const [key, b] of Object.entries(this.toolButtons)) {
      b.classList.toggle('active', st.tool === key);
      b.setAttribute('aria-pressed', String(st.tool === key));
    }
    for (const [key] of PAUSES) this.inputs['pause_' + key].set(!s.paused[key]);

    const all = isRandomAll(s);
    this.randomAllBtn.textContent = all ? 'Random everything: on' : 'Random everything: off';
    this.randomAllBtn.classList.toggle('active', all);
    for (const row of Object.values(this.brushRows)) row.sync();
    this.inputs.ambientOn.set(s.ambient.on);
    this.inputs.ambientEvery.set(s.ambient.every);
    this.inputs.ambientMax.set(s.ambient.max);
    this.inputs.ambientEvery.row.hidden = !s.ambient.on;
    this.inputs.ambientMax.row.hidden = !s.ambient.on;
    this.inputs.emitEvery.set(s.emitter.every);
    this.inputs.emitSpread.set(s.emitter.spread);
    this.inputs.emitMax.set(s.emitter.max);
    this.inputs.spray.set(s.spray);
    this.inputs.sprayGap.set(s.sprayGap);
    this.inputs.sprayGap.row.hidden = !s.spray;

    this.inputs.force.set(s.force);
    this.forceNote.textContent = FORCE_HELP[s.force] || '';
    this.inputs.forceRange.set(s.forceRange);
    this.inputs.forceRange.row.hidden = s.force !== 'yukawa' && s.force !== 'lennard';
    this.inputs.drag.set(s.drag);
    this.inputs.drag.row.hidden = s.force === 'classic';
    this.inputs.chargeStrength.set(s.chargeStrength);
    this.inputs.spinStrength.set(s.spinStrength);
    this.inputs.contact.set(s.contact);
    this.inputs.bounciness.set(s.bounciness);
    this.inputs.bounciness.row.hidden = s.contact === 'none' || s.contact === 'merge';
    this.inputs.showMarks.set(s.showMarks);

    this.inputs.palette.set(s.palette);
    this.inputs.fixedColor.set(s.fixedColor);
    this.inputs.fixedColor.row.hidden = s.palette !== 'fixed';
    this.inputs.fieldAlpha.set(s.fieldAlpha);

    this.inputs.fieldSpeed.set(s.fieldSpeed);
    this.inputs.attractionStrength.set(s.attractionStrength);
    this.inputs.trigger.set(s.trigger);

    this.inputs.voidShow.set(s.voids.show);
    this.inputs.voidColor.set(s.voids.color);
    this.inputs.voidStrength.set(s.voids.strength);
    this.inputs.voidReach.set(s.voids.reach);
    this.inputs.delayedPull.set(s.voids.delayedPull);

    this.inputs.motionOn.set(s.motion.on);
    this.inputs.motionModel.set(s.motion.model);
    this.inputs.motionAmount.set(s.motion.amount);
    this.motionNote.textContent = MOTION_HELP[s.motion.model] || '';

    this.inputs.showLines.set(s.showLines);
    this.inputs.lineMode.set(s.lineMode);
    this.inputs.lineOpacity.set(s.lineOpacity);
    this.inputs.lineColor.set(s.lineColor);
    this.inputs.lineDrawing.set(s.lineDrawing);
    this.inputs.pressureSize.set(s.touch.pressureSize);
    this.inputs.pressureMin.set(s.touch.pressureMin);
    this.inputs.pressureMax.set(s.touch.pressureMax);
    this.inputs.pressureMin.row.hidden = !s.touch.pressureSize;
    this.inputs.pressureMax.row.hidden = !s.touch.pressureSize;
    this.inputs.fingersNavigate.set(s.touch.fingersNavigate);
    const app = this.actions.appState();
    this.installBtn.hidden = !app.canPrompt;
    this.iosNote.hidden = !app.iosHint;
    this.syncSelection(true);
  }

  // Called often: keeps the selected particle's numbers live without
  // overwriting a field the user is typing in.
  syncSelection(force = false) {
    this.undoBtn.disabled = !this.actions.canUndo();
    this.quickUndo.disabled = this.undoBtn.disabled;
    if (this.renderer) this.zoomLabel.textContent = `${Math.round(this.renderer.view.s * 100)}%`;
    const p = this.state.selected;
    this.selSection.hidden = !p;
    if (p) {
      for (const [key, input] of Object.entries(this.selFields)) {
        if (!force && document.activeElement === input) continue;
        const v = p[key] ?? 0;
        input.value = Number.isInteger(v) ? String(v) : v.toFixed(2);
      }
    }
    const n = this.world.particles.length;
    const alive = this.world.particles.reduce((c, q) => c + (q.alive ? 1 : 0), 0);
    this.status.textContent = `${alive} alive · ${n - alive} voids · tick ${this.world.tickCount}`;
  }

  static timeScales() {
    return TIME_SCALES;
  }
}

function loadOpen() {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_KEY));
    if (Array.isArray(v)) return new Set(v);
  } catch {
    // storage unavailable: use the defaults
  }
  return new Set(DEFAULT_OPEN);
}

function saveOpen(set) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...set]));
  } catch {
    // ignore
  }
}

// ---- tiny DOM helpers ----

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) el.append(c);
  return el;
}

// A brush property: a value slider, or (when Random is ticked) a min-max range.
// scale: stored value = shown value * scale (lifespan: seconds -> ticks).
function rangeProperty(label, min, max, step, fmt, scale, getProp, onChange) {
  const el = h('div', { class: 'prop' });
  const value = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
  const out = h('output');
  const rand = h('input', { type: 'checkbox', title: 'Pick at random from a range' });
  const lo = h('input', { type: 'number', step: String(step), 'aria-label': `${label} minimum` });
  const hi = h('input', { type: 'number', step: String(step), 'aria-label': `${label} maximum` });
  const head = h('div', { class: 'row' }, h('span', {}, label), value, out);
  const randRow = h('label', { class: 'check small' }, rand, h('span', {}, 'Random'));
  const rangeRow = h('div', { class: 'range-row' }, h('span', {}, 'from'), lo, h('span', {}, 'to'), hi);
  el.append(head, randRow, rangeRow);

  value.addEventListener('input', () => {
    getProp().value = Number(value.value) * scale;
    out.textContent = fmt(Number(value.value));
  });
  rand.addEventListener('change', () => {
    getProp().random = rand.checked;
    onChange();
  });
  const setRange = () => {
    const a = parseFloat(lo.value);
    const b = parseFloat(hi.value);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    const prop = getProp();
    const floor = Math.min(min, 0); // sizes and masses can't go below 0; charge and spin can
    prop.min = Math.max(floor, Math.min(a, b)) * scale;
    prop.max = Math.max(floor, Math.max(a, b)) * scale;
    out.textContent = `${fmt(prop.min / scale)}–${fmt(prop.max / scale)}`;
  };
  lo.addEventListener('change', setRange);
  hi.addEventListener('change', setRange);

  return {
    el,
    sync() {
      const prop = getProp();
      const show = (v) => String(+(v / scale).toFixed(2));
      value.value = String(prop.value / scale);
      rand.checked = prop.random;
      value.disabled = prop.random;
      rangeRow.hidden = !prop.random;
      if (document.activeElement !== lo) lo.value = show(prop.min);
      if (document.activeElement !== hi) hi.value = show(prop.max);
      out.textContent = prop.random ? `${fmt(prop.min / scale)}–${fmt(prop.max / scale)}` : fmt(prop.value / scale);
    },
  };
}

function slider(label, min, max, step, value, onInput, format) {
  const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
  input.value = String(value);
  const out = h('output', {}, format(Number(value)));
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = format(v);
    onInput(v);
  });
  const row = h('label', { class: 'row' }, h('span', {}, label), input, out);
  return {
    row,
    set(v) {
      input.value = String(v);
      out.textContent = format(Number(v));
    },
  };
}

function checkbox(label, checked, onChange, key, help) {
  const input = h('input', { type: 'checkbox' });
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  const row = h('label', { class: 'check' }, input, h('span', {}, label));
  if (key) row.appendChild(h('kbd', {}, key));
  if (help) row.title = help;
  return {
    row,
    input,
    set(v) {
      input.checked = v;
    },
  };
}

function select(label, options, value, onChange, help) {
  const sel = h('select');
  for (const [v, text] of options) sel.appendChild(h('option', { value: v }, text));
  sel.value = value;
  sel.addEventListener('change', () => onChange(sel.value));
  const row = h('label', { class: 'row' }, h('span', {}, label), sel);
  if (help) row.title = help;
  return {
    row,
    set(v) {
      sel.value = v;
    },
  };
}

function colorInput(label, value, onChange) {
  const input = h('input', { type: 'color' });
  input.value = value;
  input.addEventListener('input', () => onChange(input.value));
  const row = h('label', { class: 'row' }, h('span', {}, label), input);
  return {
    row,
    set(v) {
      input.value = v;
    },
  };
}
