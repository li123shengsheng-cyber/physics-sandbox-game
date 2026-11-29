// Tumbleworks — tiny synthesised sounds, revised: no audio files,
// everything is generated with the Web Audio API when the player does
// something. New in this revision: the boom is real filtered noise instead
// of a plain sawtooth, and there is a woody crack for beams snapping under
// strain, so an overloaded tower warns you by ear as well as by glow.

let ctx = null;
let noiseBuf = null;

export function ensureAudio() {
  if (ctx) {
    // Browsers start audio suspended until a gesture; resume on first use.
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = AC ? new AC() : null;
  } catch { ctx = null; }
  return ctx;
}

function blip(freq, dur, type = 'sine', gain = 0.08) {
  const c = ensureAudio();
  if (!c) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  osc.connect(g).connect(c.destination);
  osc.start();
  osc.stop(c.currentTime + dur);
}

/** One second of white noise, reused by the boom and the snap. */
function noiseBuffer(c) {
  if (noiseBuf) return noiseBuf;
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

/** A burst of filtered noise: low-passed for a boom, band-passed for a crack. */
function noiseBurst(dur, filterFreq, type, gain) {
  const c = ensureAudio();
  if (!c) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  src.connect(filter).connect(g).connect(c.destination);
  src.start();
  src.stop(c.currentTime + dur);
}

/** A soft thud when a heavy part lands or two parts collide hard. */
export function playThud(strength = 1) {
  blip(90 + strength * 40, 0.12, 'triangle', Math.min(0.15, 0.05 * strength));
}

/** A click when a part is placed. */
export function playPlace() { blip(520, 0.07, 'square', 0.05); }

/** A low boom for the blast tool: sub-bass tone under a noise burst. */
export function playBoom() {
  blip(55, 0.5, 'sawtooth', 0.18);
  blip(38, 0.7, 'sine', 0.2);
  noiseBurst(0.4, 320, 'lowpass', 0.25);
}

/** A woody crack when a beam snaps under strain. */
export function playSnap() {
  noiseBurst(0.09, 1800, 'bandpass', 0.14);
  blip(190, 0.06, 'triangle', 0.06);
}

/** A bright chime when a goal is completed. */
export function playGoal() {
  blip(660, 0.12, 'sine', 0.09);
  setTimeout(() => blip(880, 0.16, 'sine', 0.09), 110);
  setTimeout(() => blip(1320, 0.22, 'sine', 0.08), 220);
}
