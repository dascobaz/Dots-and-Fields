// Field colour palettes.
//
// 'classic' is the original "nice random colours" generator, from Ollie
// Edwards's answer on
// http://stackoverflow.com/questions/1484506/random-color-generator-in-javascript
// One channel is strong (150-255), one medium (0-189), one dark (0-29), in a
// random order. Its random draws match the original exactly.

const CLASSIC_RANGES = [
  [150, 256],
  [0, 190],
  [0, 30],
];

export const PALETTES = [
  ['classic', 'Classic'],
  ['rainbow', 'Rainbow'],
  ['pastel', 'Pastel'],
  ['warm', 'Warm'],
  ['cool', 'Cool'],
  ['neon', 'Neon'],
  ['gray', 'Grayscale'],
  ['rgb', 'Random RGB'],
  ['byMass', 'By mass'],
  ['fixed', 'One colour'],
];

export function classicColor(random, alpha) {
  const ranges = CLASSIC_RANGES.map((r) => r.slice());
  const channel = () => {
    const range = ranges.splice(Math.floor(random() * ranges.length), 1)[0];
    return Math.floor(random() * (range[1] - range[0])) + range[0];
  };
  const r = channel();
  const g = channel();
  const b = channel();
  return `rgba(${r},${g},${b}, ${alpha})`;
}

// Picks a field colour. Palettes that depend on the particle (byMass) are
// coloured after its properties are chosen; see World.addParticle.
export function paletteColor(settings, random, particle) {
  const a = settings.fieldAlpha;
  const between = (lo, hi) => lo + (hi - lo) * random();
  switch (settings.palette) {
    case 'rainbow':
      return hsla(between(0, 360), between(70, 100), between(45, 60), a);
    case 'pastel':
      return hsla(between(0, 360), between(55, 80), between(72, 85), a);
    case 'warm':
      return hsla(between(-40, 60), between(75, 100), between(45, 60), a);
    case 'cool':
      return hsla(between(160, 290), between(60, 95), between(40, 60), a);
    case 'neon':
      return hsla([300, 180, 90, 50, 330, 200][Math.floor(random() * 6)], 100, 55, a);
    case 'gray': {
      const v = Math.floor(between(40, 256));
      return `rgba(${v},${v},${v},${a})`;
    }
    case 'rgb':
      return `rgba(${Math.floor(random() * 256)},${Math.floor(random() * 256)},${Math.floor(random() * 256)},${a})`;
    case 'byMass': {
      // Light particles blue, heavy ones red, relative to the brush's range.
      const m = settings.brush.mass;
      const hi = m.random ? Math.max(m.max, m.min + 1) : Math.max(m.value * 2, 1);
      const lo = m.random ? m.min : 0;
      const t = Math.min(1, Math.max(0, (particle.mass - lo) / (hi - lo)));
      return hsla(220 - 220 * t, 85, 55, a);
    }
    case 'fixed':
      return hexToRgba(settings.fixedColor, a);
    default:
      return classicColor(random, a);
  }
}

export function hexToRgba(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function hsla(h, s, l, a) {
  return `hsla(${(((h % 360) + 360) % 360).toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%,${a})`;
}
