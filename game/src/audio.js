// Tiny WebAudio synth: every sound is generated, no audio files, no network.
// All calls are guarded so a browser without audio (or without a user gesture
// yet) simply stays silent instead of throwing.
let ctx = null;
let muted = false;

function ac() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  const c = ac();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

function tone(freq, dur, type, vol, slideTo) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  try {
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol || 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch { /* silent */ }
}

export const sfx = {
  scan() { tone(880, 0.5, 'sine', 0.06, 220); tone(1320, 0.35, 'sine', 0.04, 660); },
  discover() { tone(523, 0.18, 'triangle', 0.07); setTimeout(() => tone(784, 0.22, 'triangle', 0.07), 120); },
  surveyDone() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.07), i * 110)); },
  thud() { tone(120, 0.25, 'sawtooth', 0.12, 50); },
  dock() { tone(392, 0.2, 'sine', 0.06); setTimeout(() => tone(587, 0.3, 'sine', 0.06), 150); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.08), i * 150)); },
  lose() { [330, 262, 196, 131].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'sawtooth', 0.06), i * 180)); },
  click() { tone(700, 0.06, 'square', 0.03); },
  toggleMute() { muted = !muted; return muted; },
};
