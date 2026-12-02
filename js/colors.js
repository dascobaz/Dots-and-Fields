// "Nice" random field colours.
// From Ollie Edwards's answer on
// http://stackoverflow.com/questions/1484506/random-color-generator-in-javascript
// One channel is strong (150-255), one medium (0-189), one dark (0-29), in a
// random order. The draw order of random numbers matches the original exactly.

const DEFAULT_RANGES = [
  [150, 256],
  [0, 190],
  [0, 30],
];

export function generateColor(random, alpha = 0.1) {
  const ranges = DEFAULT_RANGES.map((r) => r.slice());
  const channel = () => {
    const range = ranges.splice(Math.floor(random() * ranges.length), 1)[0];
    return Math.floor(random() * (range[1] - range[0])) + range[0];
  };
  const r = channel();
  const g = channel();
  const b = channel();
  return `rgba(${r},${g},${b}, ${alpha})`;
}
