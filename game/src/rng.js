// Tumbleworks — a small deterministic random source (mulberry32), so a
// scene built from a seed always plays out the same way twice. The whole
// game leans on this: particles, screen shake and the castle layout all
// draw from it, which is what makes the screenshots reproducible.
export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// A value in [min, max) drawn from a rng function.
export function range(rng, min, max) {
  return min + (max - min) * rng();
}

// A whole number in [min, max] drawn from a rng function.
export function intRange(rng, min, max) {
  return min + Math.floor((max - min + 1) * rng());
}
