// Every sound is synthesized with the Web Audio API. Nothing is created or played
// until unlock() runs inside the player's first click, tap or key press.

const MUTE_KEY = "zing-field:muted";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? "1" : "0");
  } catch {
    /* storage can be unavailable in private modes */
  }
  if (master && ctx) master.gain.setTargetAtTime(value ? 0 : 0.5, ctx.currentTime, 0.02);
}

/** Call from a user gesture handler. */
export function unlock(): void {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  }
  // Rejects on a machine without an audio device; the game then plays silently.
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}

type Wave = OscillatorType;

function tone(freq: number, dur: number, wave: Wave = "sine", gain = 0.3, delay = 0, slideTo?: number): void {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.25, cutoff = 1200): void {
  if (!ctx || !master || muted) return;
  const length = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  src.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(master);
  src.start();
}

// A pentatonic ladder keeps rising coin and chain sounds pleasant at any combo length.
const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const note = (step: number, base = 660) => base * Math.pow(2, LADDER[Math.min(step, LADDER.length - 1)] / 12);

export const sfx = {
  start() {
    tone(330, 0.12, "triangle", 0.25);
    tone(495, 0.12, "triangle", 0.25, 0.08);
    tone(660, 0.2, "triangle", 0.25, 0.16);
  },
  coin(combo: number) {
    const f = note(combo, 880);
    tone(f, 0.09, "square", 0.08);
    tone(f * 1.5, 0.12, "sine", 0.18, 0.04);
  },
  node(index: number) {
    tone(note(index, 440), 0.16, "triangle", 0.3, 0, note(index, 440) * 1.06);
  },
  wrong() {
    tone(180, 0.12, "sawtooth", 0.08, 0, 150);
  },
  task() {
    [0, 4, 7, 12].forEach((s, i) => tone(523 * Math.pow(2, s / 12), 0.18, "triangle", 0.28, i * 0.06));
    tone(1046, 0.35, "sine", 0.15, 0.24);
  },
  hit() {
    noise(0.25, 0.35, 900);
    tone(220, 0.25, "sawtooth", 0.15, 0, 90);
  },
  timeout() {
    tone(392, 0.18, "square", 0.1);
    tone(262, 0.3, "square", 0.1, 0.15);
  },
  tick() {
    tone(1200, 0.03, "square", 0.04);
  },
  win() {
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(392 * Math.pow(2, s / 12), 0.22, "triangle", 0.25, i * 0.08));
  },
  lose() {
    [7, 4, 0, -5].forEach((s, i) => tone(330 * Math.pow(2, s / 12), 0.28, "triangle", 0.22, i * 0.14));
  },
};
