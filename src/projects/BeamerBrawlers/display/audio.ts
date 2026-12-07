// =====================================================================
//  Soundeffekte – komplett per WebAudio erzeugt, keine Dateien.
// =====================================================================

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.45;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      return null;
    }
  }
  return ctx;
}

export function audioReady(): boolean {
  return !!ctx && ctx.state === 'running';
}

/** Muss nach einer Nutzeraktion (Klick/Taste) aufgerufen werden. */
export function unlockAudio() {
  const c = ac();
  if (c && c.state !== 'running') void c.resume();
}

export function setMuted(m: boolean) {
  muted = m;
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol = 0.3, delay = 0) {
  const c = ac();
  if (!c || !master || c.state !== 'running') return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.3, f0 = 3000, f1 = 300, type: BiquadFilterType = 'lowpass', delay = 0) {
  const c = ac();
  if (!c || !master || !noiseBuf || c.state !== 'running') return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const flt = c.createBiquadFilter();
  flt.type = type;
  flt.frequency.setValueAtTime(f0, t);
  flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(flt).connect(g).connect(master);
  src.start(t, Math.random());
  src.stop(t + dur + 0.02);
}

export const sfx = {
  jump: () => tone('square', 260, 520, 0.09, 0.12),
  doubleJump: () => tone('square', 380, 760, 0.1, 0.12),
  land: () => noise(0.06, 0.12, 900, 200),
  swing: () => noise(0.07, 0.12, 4000, 1500, 'highpass'),
  hit: (dmg: number, strong: boolean) => {
    const v = Math.min(0.5, 0.18 + dmg * 0.02);
    noise(strong ? 0.22 : 0.1, v, 5000, 400);
    tone('sine', strong ? 180 : 240, 50, strong ? 0.25 : 0.12, v);
    if (strong) tone('square', 90, 40, 0.2, 0.15);
  },
  ko: () => {
    noise(0.9, 0.55, 2400, 60);
    tone('sine', 120, 30, 0.8, 0.5);
    tone('square', 70, 30, 0.5, 0.2, 0.05);
  },
  charge: () => tone('sawtooth', 200, 800, 0.9, 0.06),
  smash: (c: number) => {
    noise(0.15 + c * 0.1, 0.2 + c * 0.1, 6000, 800, 'bandpass');
  },
  projectile: () => tone('square', 900, 260, 0.12, 0.1),
  recovery: () => {
    noise(0.3, 0.2, 1200, 4000, 'bandpass');
    tone('triangle', 200, 900, 0.3, 0.12);
  },
  respawn: () => [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.12, 0.12, i * 0.07)),
  countdown: (last: boolean) => tone('square', last ? 880 : 440, last ? 880 : 440, last ? 0.5 : 0.15, 0.18),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('square', f, f, 0.16, 0.12, i * 0.12)),
  blip: () => tone('square', 660, 660, 0.04, 0.06),
  block: () => tone('triangle', 520, 380, 0.08, 0.14),
  shieldBreak: () => {
    noise(0.5, 0.4, 3000, 200);
    tone('sawtooth', 600, 80, 0.6, 0.2);
  },
  dodge: () => noise(0.08, 0.08, 2500, 6000, 'highpass'),
  tech: () => tone('square', 700, 1000, 0.06, 0.1),
  grab: () => tone('square', 300, 220, 0.06, 0.12),
  throwIt: () => noise(0.15, 0.18, 1800, 600),
  trip: () => tone('sine', 500, 150, 0.25, 0.14),
  item: () => [880, 1175].forEach((f, i) => tone('square', f, f, 0.07, 0.1, i * 0.06)),
  heal: () => [523, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.1, 0.12, i * 0.06)),
  finalReady: () => [784, 988, 1175, 1568].forEach((f, i) => tone('square', f, f, 0.08, 0.1, i * 0.05)),
  final: () => {
    noise(1.4, 0.4, 600, 3000, 'bandpass');
    tone('sawtooth', 80, 320, 1.2, 0.25);
  },
  burn: () => {
    noise(0.25, 0.3, 3500, 300);
    tone('sawtooth', 220, 60, 0.3, 0.14);
  },
  splat: () => {
    noise(0.12, 0.22, 1800, 400);
    tone('sine', 260, 90, 0.12, 0.12);
  },
  portal: () => {
    tone('sine', 300, 1200, 0.18, 0.16);
    tone('sine', 1200, 300, 0.18, 0.12, 0.12);
  },
  suddenStart: () => {
    tone('sawtooth', 110, 55, 1.2, 0.3);
    noise(0.8, 0.25, 800, 120);
    [0, 0.25, 0.5].forEach((d) => tone('square', 880, 880, 0.18, 0.15, d));
  },
  tick: (last: boolean) => tone('square', last ? 1200 : 900, last ? 1200 : 900, 0.06, 0.12),
  // --- Invasion ---
  eHit: () => noise(0.04, 0.08, 2200, 900),
  eDie: () => tone('square', 420, 90, 0.1, 0.09),
  eBig: () => {
    noise(0.35, 0.25, 600, 60);
    tone('sawtooth', 220, 40, 0.4, 0.12);
  },
  hurt: () => tone('sawtooth', 300, 120, 0.12, 0.12),
  down: () => [440, 330, 220].forEach((f, i) => tone('square', f, f, 0.12, 0.12, i * 0.1)),
  wave: () => [220, 220, 330].forEach((f, i) => tone('sawtooth', f, f * 1.02, 0.18, 0.12, i * 0.22)),
  cleared: () => [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.1, 0.11, i * 0.08)),
  core: () => tone('triangle', 180, 120, 0.12, 0.14),
  build: () => [392, 523, 659].forEach((f, i) => tone('square', f, f, 0.08, 0.1, i * 0.05)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone('sawtooth', f, f * 0.98, 0.25, 0.12, i * 0.2)),
};

// Sirene für Sudden Death: zwei Töne im Wechsel
let siren = 0;
export function startSiren() {
  if (siren) return;
  let hi = false;
  siren = window.setInterval(() => {
    hi = !hi;
    tone('square', hi ? 740 : 520, hi ? 740 : 520, 0.3, 0.07);
  }, 450);
}
export function stopSiren() {
  if (siren) clearInterval(siren);
  siren = 0;
}

/** Ansage per Sprachausgabe des Browsers (z. B. „Game!“) */
export function announce(text: string) {
  try {
    const ss = window.speechSynthesis;
    if (!ss) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.9;
    u.pitch = 0.6;
    u.volume = 1;
    ss.cancel();
    ss.speak(u);
  } catch {
    /* keine Sprachausgabe */
  }
}
