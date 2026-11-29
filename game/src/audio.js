// Tumbleworks — all sound is synthesised live with the Web Audio API, so
// the game ships no audio files at all. A thud lands when something heavy
// hits, the boom is real filtered noise rather than a plain sawtooth, and
// a woody crack warns when a beam snaps under strain — an overloaded tower
// tells you by ear as well as by glow.

let audioCtx = null;
let sharedNoise = null;

// Get (or wake) the shared audio context. Browsers start audio suspended
// until the player interacts, so the first gesture resumes it.
export function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    audioCtx = Ctor ? new Ctor() : null;
  } catch {
    audioCtx = null;
  }
  return audioCtx;
}

// One short oscillator note with a decaying envelope.
function tone(freq, dur, type = 'sine', gain = 0.08) {
  const c = ensureAudio();
  if (!c) return;
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain, c.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  osc.connect(amp).connect(c.destination);
  osc.start();
  osc.stop(c.currentTime + dur);
}

// One second of white noise, built once and reused by the boom and the crack.
function noiseSamples(c) {
  if (sharedNoise) return sharedNoise;
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  sharedNoise = buf;
  return buf;
}

// A burst of filtered noise: low-passed for a boom, band-passed for a crack.
function noiseHit(dur, filterFreq, type, gain) {
  const c = ensureAudio();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = noiseSamples(c);
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const amp = c.createGain();
  amp.gain.setValueAtTime(gain, c.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  src.connect(filter).connect(amp).connect(c.destination);
  src.start();
  src.stop(c.currentTime + dur);
}

// A soft thud when a heavy part lands or two parts collide hard.
export function playThud(strength = 1) {
  const pitch = 90 + strength * 40;
  const loud = Math.min(0.15, 0.05 * strength);
  tone(pitch, 0.12, 'triangle', loud);
}

// A click when a part is placed.
export function playPlace() { tone(520, 0.07, 'square', 0.05); }

// A low boom for the blast tool: a sub-bass tone under a noise burst.
export function playBoom() {
  tone(55, 0.5, 'sawtooth', 0.18);
  tone(38, 0.7, 'sine', 0.2);
  noiseHit(0.4, 320, 'lowpass', 0.25);
}

// A woody crack when a beam snaps under strain.
export function playSnap() {
  noiseHit(0.09, 1800, 'bandpass', 0.14);
  tone(190, 0.06, 'triangle', 0.06);
}

// A bright rising chime when a goal is completed.
export function playGoal() {
  tone(660, 0.12, 'sine', 0.09);
  setTimeout(() => tone(880, 0.16, 'sine', 0.09), 110);
  setTimeout(() => tone(1320, 0.22, 'sine', 0.08), 220);
}
