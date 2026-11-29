// audio.js — every sound in the game is synthesized with WebAudio: short
// oscillator blips and filtered noise bursts. No audio files are loaded, so
// the game stays fully offline and the sounds cost nothing to ship.

let ctx = null;
let muted = false;

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Unlock audio on the first user gesture; browsers block it before that.
export function unlockAudio() {
  ensureCtx();
}

export function setMuted(value) {
  muted = !!value;
}

export function isMuted() {
  return muted;
}

function blip(freq, dur, type, vol, slideTo) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, vol, cutoff) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t = ac.currentTime;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ac.destination);
  src.start(t);
}

export const sfx = {
  place() { blip(520, 0.07, 'triangle', 0.12, 760); },
  snap() { blip(880, 0.05, 'square', 0.06, 1180); },
  erase() { blip(300, 0.09, 'sawtooth', 0.08, 140); },
  breakBeam() { noiseBurst(0.18, 0.25, 900); blip(180, 0.15, 'sawtooth', 0.1, 60); },
  boom() { noiseBurst(0.5, 0.4, 500); blip(90, 0.4, 'sine', 0.3, 35); },
  bounce() { blip(220, 0.06, 'sine', 0.07, 160); },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => blip(f, 0.22, 'triangle', 0.14), i * 110);
    });
  },
  click() { blip(700, 0.04, 'square', 0.05); },
  thruster() { noiseBurst(0.12, 0.08, 2400); },
};
