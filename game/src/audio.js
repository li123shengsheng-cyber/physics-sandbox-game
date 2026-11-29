// Tumbleworks — every sound is made live with the Web Audio API, so the
// game ships no audio files at all. Heavy landings get a thud, the boom
// is real filtered noise rather than a plain sawtooth, and a woody crack
// warns when a beam snaps under strain — an overloaded tower tells you
// by ear as well as by glow.

let ctxSingleton = null;
let cachedNoise = null;

// Get (or wake) the shared audio context. Browsers start audio suspended
// until the player interacts, so the first gesture resumes it.
export function ensureAudio() {
  if (ctxSingleton === null) {
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) ctxSingleton = new AudioCtor();
    } catch {
      ctxSingleton = null;
    }
    return ctxSingleton;
  }
  if (ctxSingleton.state === 'suspended') ctxSingleton.resume();
  return ctxSingleton;
}

// Fade a gain node from `gain` down to near-silence over `dur` seconds.
function shapeGain(actx, amp, gain, dur) {
  amp.gain.setValueAtTime(gain, actx.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
}

// One short oscillator note with a decaying envelope.
function tone(freq, dur, type = 'sine', gain = 0.08) {
  const actx = ensureAudio();
  if (!actx) return;
  const osc = actx.createOscillator();
  const amp = actx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  shapeGain(actx, amp, gain, dur);
  osc.connect(amp).connect(actx.destination);
  osc.start();
  osc.stop(actx.currentTime + dur);
}

// One second of white noise, built once and reused by the boom and the crack.
function noiseSamples(actx) {
  if (cachedNoise) return cachedNoise;
  const buf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
  const data = buf.getChannelData(0);
  let i = 0;
  while (i < data.length) {
    data[i] = Math.random() * 2 - 1;
    i += 1;
  }
  cachedNoise = buf;
  return buf;
}

// A burst of filtered noise: low-passed for a boom, band-passed for a crack.
function noiseHit(dur, filterFreq, type, gain) {
  const actx = ensureAudio();
  if (!actx) return;
  const src = actx.createBufferSource();
  src.buffer = noiseSamples(actx);
  const filter = actx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const amp = actx.createGain();
  shapeGain(actx, amp, gain, dur);
  src.connect(filter).connect(amp).connect(actx.destination);
  src.start();
  src.stop(actx.currentTime + dur);
}

// A soft thud when a heavy part lands or two parts collide hard.
export function playThud(strength = 1) {
  const loud = strength * 0.05;
  const volume = loud > 0.15 ? 0.15 : loud;
  tone(90 + strength * 40, 0.12, 'triangle', volume);
}

// A click when a part is placed.
export function playPlace() { tone(520, 0.07, 'square', 0.05); }

// A low boom for the blast tool: a sub-bass tone under a noise burst.
export function playBoom() {
  const tones = [
    [55, 0.5, 'sawtooth', 0.18],
    [38, 0.7, 'sine', 0.2],
  ];
  for (const [freq, dur, type, gain] of tones) tone(freq, dur, type, gain);
  noiseHit(0.4, 320, 'lowpass', 0.25);
}

// A woody crack when a beam snaps under strain.
export function playSnap() {
  noiseHit(0.09, 1800, 'bandpass', 0.14);
  tone(190, 0.06, 'triangle', 0.06);
}

// A bright rising chime when a goal is completed.
export function playGoal() {
  const chime = [
    [660, 0.12, 0, 0.09],
    [880, 0.16, 110, 0.09],
    [1320, 0.22, 220, 0.08],
  ];
  for (const [freq, dur, delay, gain] of chime) {
    if (delay === 0) tone(freq, dur, 'sine', gain);
    else setTimeout(() => tone(freq, dur, 'sine', gain), delay);
  }
}
