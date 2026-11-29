// Tumbleworks — a small deterministic random source (mulberry32), so a
// scene built from a seed always plays out the same way twice. The whole
// game leans on this: particles, screen shake and the castle layout all
// draw from it, which is what makes the screenshots reproducible.
export function makeRng(seed) {
  let seedState = seed >>> 0;
  return function next() {
    seedState |= 0;
    seedState = (seedState + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
    const stir = Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    mixed = (mixed + stir) ^ mixed;
    const out = (mixed ^ (mixed >>> 14)) >>> 0;
    return out / 4294967296;
  };
}

// A value in [min, max) drawn from a rng function.
export function range(rng, min, max) {
  return (max - min) * rng() + min;
}

// A whole number in [min, max] drawn from a rng function.
export function intRange(rng, min, max) {
  return Math.floor((max - min + 1) * rng()) + min;
}
