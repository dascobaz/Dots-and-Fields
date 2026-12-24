// Seeded random number generator (mulberry32).
// Every random draw in the simulation goes through one of these, so a seed
// plus the same clicks replays the same picture.

export function mulberry32(seed) {
  let a = seed >>> 0;
  function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // The generator's whole state is one number, so undo can rewind it.
  random.getState = () => a;
  random.setState = (v) => {
    a = v >>> 0;
  };
  return random;
}

export function randomSeed() {
  return (Math.random() * 4294967296) >>> 0;
}
