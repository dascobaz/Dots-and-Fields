// The control panel. Plain DOM, built once; sync() refreshes it from the
// settings and app state after anything changes (keys, clicks, selection).

const TIME_SCALES = [0.1, 0.25, 0.5, 1, 2, 4, 8];

const PAUSES = [
  ['fields', 'Field growth', 'F'],
  ['ageing', 'Ageing', 'A'],
  ['interactions', 'Interactions', 'I'],
  ['attraction', 'Attraction', 'G'],
  ['movement', 'Movement', 'M'],
  ['jitter', 'Random jitter', 'J'],
];

const PAUSE_HELP = {
  fields: 'Field fronts and voids keep spreading',
  ageing: 'Lifespans keep running down',
  interactions: 'Particles check whether fields reach each other (lines and attraction)',
  attraction: 'Particles inside a field are pulled together',
  movement: 'Particles move by their velocity',
  jitter: 'Random-mode particles jump around',
};

const TOOLS = [
  ['place', 'Place', '1', 'Click to place a particle'],
  ['move', 'Move', '2', 'Drag a particle to move it; click to select'],
  ['aim', 'Aim', '3', 'Drag from a particle to set its velocity'],
];

export class Panel {
  constructor(root, { settings, state, world, actions }) {
    this.root = root;
    this.settings = settings;
    this.state = state;
    this.world = world;
    this.actions = actions;
    this.inputs = {};
    this.build();
    this.sync();
  }

  build() {
    const s = this.settings;
    const el = this.root;
    el.innerHTML = '';

    // Collapsed / open toggle
    this.toggleBtn = h('button', { class: 'panel-toggle', title: 'Show or hide controls (P)' }, 'Controls');
    this.toggleBtn.addEventListener('click', () => this.actions.togglePanel());
    document.body.appendChild(this.toggleBtn);

    const header = h('div', { class: 'panel-header' }, h('strong', {}, 'Dots & Fields'));
    const close = h('button', { class: 'icon', title: 'Hide controls (P)', 'aria-label': 'Hide controls' }, '×');
    close.addEventListener('click', () => this.actions.togglePanel());
    header.appendChild(close);
    el.appendChild(header);

    // ---- Time
    const time = section('Time');
    this.playBtn = h('button', { class: 'play', title: 'Pause or resume time (Space)' });
    this.playBtn.addEventListener('click', () => this.actions.togglePause());
    time.appendChild(this.playBtn);
    const scaleIndex = TIME_SCALES.indexOf(1);
    const timeRange = slider('Time speed', 0, TIME_SCALES.length - 1, 1, scaleIndex, (v) => {
      s.timeScale = TIME_SCALES[v];
    }, (v) => `${TIME_SCALES[v]}×`);
    this.inputs.timeScale = timeRange;
    time.appendChild(timeRange.row);
    el.appendChild(time);

    // ---- Running parts
    const parts = section('Running parts', 'Untick to pause just that part. Place particles, then tick parts back on to see what happens.');
    for (const [key, label, k] of PAUSES) {
      const box = checkbox(`${label}`, !s.paused[key], (on) => {
        s.paused[key] = !on;
      }, k, PAUSE_HELP[key]);
      this.inputs['pause_' + key] = box;
      parts.appendChild(box.row);
    }
    el.appendChild(parts);

    // ---- Speeds
    const speeds = section('Speeds');
    this.inputs.fieldSpeed = slider('Field speed', 0, 5, 0.1, s.fieldSpeed, (v) => (s.fieldSpeed = v), (v) => `${v.toFixed(1)} px`);
    this.inputs.attractionStrength = slider('Attraction', 0, 5, 0.1, s.attractionStrength, (v) => (s.attractionStrength = v), (v) => `${v.toFixed(1)}×`);
    speeds.appendChild(this.inputs.fieldSpeed.row);
    speeds.appendChild(this.inputs.attractionStrength.row);
    el.appendChild(speeds);

    // ---- Lines
    const lines = section('Attraction lines');
    this.inputs.showLines = checkbox('Show lines', s.showLines, (on) => (s.showLines = on), 'L');
    lines.appendChild(this.inputs.showLines.row);
    this.inputs.lineMode = select('Style', [
      ['baked', 'Painted in'],
      ['overlay', 'On top only'],
    ], s.lineMode, (v) => (s.lineMode = v), 'Painted-in lines stay in the picture; on-top lines show only the current pulls');
    lines.appendChild(this.inputs.lineMode.row);
    this.inputs.lineOpacity = slider('Opacity', 0.05, 1, 0.05, s.lineOpacity, (v) => (s.lineOpacity = v), (v) => `${Math.round(v * 100)}%`);
    lines.appendChild(this.inputs.lineOpacity.row);
    this.inputs.lineColor = colorInput('Colour', s.lineColor, (v) => (s.lineColor = v));
    lines.appendChild(this.inputs.lineColor.row);
    el.appendChild(lines);

    // ---- New particles
    const brush = section('New particles');
    this.inputs.randomize = checkbox('Random size, life and mass, plus jitter', s.randomize, (on) => (s.randomize = on), '↑↓');
    brush.appendChild(this.inputs.randomize.row);
    el.appendChild(brush);

    // ---- Tools
    const tools = section('Tool');
    const group = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Tool' });
    this.toolButtons = {};
    for (const [key, label, k, help] of TOOLS) {
      const b = h('button', { title: `${help} (${k})` }, label);
      b.addEventListener('click', () => this.actions.setTool(key));
      this.toolButtons[key] = b;
      group.appendChild(b);
    }
    tools.appendChild(group);
    el.appendChild(tools);

    // ---- Selected particle
    this.selSection = section('Selected particle');
    this.selFields = {};
    const fields = [
      ['mass', 'Mass', 1],
      ['coreRadius', 'Nucleus size', 0.5],
      ['lifespan', 'Life left', 10],
      ['vx', 'Velocity x', 0.1],
      ['vy', 'Velocity y', 0.1],
    ];
    for (const [key, label, step] of fields) {
      const input = h('input', { type: 'number', step: String(step) });
      input.addEventListener('input', () => {
        const p = this.state.selected;
        const v = parseFloat(input.value);
        if (p && Number.isFinite(v)) p[key] = key === 'coreRadius' || key === 'mass' ? Math.max(0, v) : v;
      });
      this.selFields[key] = input;
      this.selSection.appendChild(h('label', { class: 'row' }, h('span', {}, label), input));
    }
    const selButtons = h('div', { class: 'buttons' });
    const stop = h('button', { title: 'Set velocity to zero' }, 'Stop');
    stop.addEventListener('click', () => {
      const p = this.state.selected;
      if (p) {
        p.vx = 0;
        p.vy = 0;
        this.sync();
      }
    });
    const del = h('button', { title: 'Delete (Delete key)' }, 'Delete');
    del.addEventListener('click', () => this.actions.deleteSelected());
    selButtons.append(stop, del);
    this.selSection.appendChild(selButtons);
    el.appendChild(this.selSection);

    // ---- Actions
    const actions = section('Picture');
    const actionButtons = h('div', { class: 'buttons' });
    const save = h('button', { title: 'Save a PNG (S)' }, 'Save image');
    save.addEventListener('click', () => this.actions.save());
    const clear = h('button', { title: 'Remove everything (C)' }, 'Clear');
    clear.addEventListener('click', () => this.actions.clear());
    const reset = h('button', { title: 'Put every control back to the original settings' }, 'Reset controls');
    reset.addEventListener('click', () => this.actions.resetSettings());
    actionButtons.append(save, clear, reset);
    actions.appendChild(actionButtons);
    el.appendChild(actions);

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
          'Space pause time · [ ] time speed · F A I G M J pause parts · L lines · ↑↓ random · 1 2 3 tools · Delete remove selected · Esc deselect · S save · C clear · P panel · H help'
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

    this.playBtn.textContent = st.paused ? '▶ Resume time' : '❚❚ Pause time';
    this.playBtn.classList.toggle('is-paused', st.paused);
    this.inputs.timeScale.set(Math.max(0, TIME_SCALES.indexOf(s.timeScale)));
    for (const [key] of PAUSES) this.inputs['pause_' + key].set(!s.paused[key]);
    this.inputs.fieldSpeed.set(s.fieldSpeed);
    this.inputs.attractionStrength.set(s.attractionStrength);
    this.inputs.showLines.set(s.showLines);
    this.inputs.lineMode.set(s.lineMode);
    this.inputs.lineOpacity.set(s.lineOpacity);
    this.inputs.lineColor.set(s.lineColor);
    this.inputs.randomize.set(s.randomize);
    for (const [key, b] of Object.entries(this.toolButtons)) {
      b.classList.toggle('active', st.tool === key);
      b.setAttribute('aria-pressed', String(st.tool === key));
    }
    this.syncSelection(true);
  }

  // Called often: keeps the selected particle's numbers live without
  // overwriting a field the user is typing in.
  syncSelection(force = false) {
    const p = this.state.selected;
    this.selSection.hidden = !p;
    if (p) {
      for (const [key, input] of Object.entries(this.selFields)) {
        if (!force && document.activeElement === input) continue;
        const v = p[key];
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

// ---- tiny DOM helpers ----

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) el.append(c);
  return el;
}

function section(title, note) {
  const s = h('section', {}, h('h3', {}, title));
  if (note) s.appendChild(h('p', { class: 'note' }, note));
  return s;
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
