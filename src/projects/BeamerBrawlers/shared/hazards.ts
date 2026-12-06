import type { NPoint } from './map';

// =====================================================================
//  Gefahren und Dynamik: Lava, Kreissägen, Turbinen, Portale, bewegte Plattformen.
//  Alle Zeitfunktionen sind rein (nur von der Zeit abhängig) und damit testbar.
// =====================================================================

export type LavaRise = 'off' | 'sudden' | 'slow';

/** Lava: Fläche unterhalb der Linie y (0..1 der Bildhöhe), steigt optional. */
export interface Lava {
  y: number;
  rise: LavaRise;
}

/** Kreissäge, die auf einem Pfad von a nach b und zurück fährt (a = b: steht). */
export interface Saw {
  id: string;
  a: NPoint;
  b: NPoint;
  /** Tempo in H pro Sekunde */
  speed: number;
  /** Radius in H */
  r: number;
}

export type FanDir = 'up' | 'down' | 'left' | 'right';

/** Turbine: Windfeld (Rechteck), schaltet im Takt an/aus (off = 0: immer an). */
export interface Fan {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dir: FanDir;
  /** Stärke 1–3 */
  power: number;
  /** Sekunden an / aus */
  on: number;
  off: number;
}

/** Portalpaar: Wer in A eintritt, kommt in B heraus und umgekehrt. */
export interface Portal {
  id: string;
  a: NPoint;
  b: NPoint;
}

/** Bewegte Plattform: pendelt um (dx, dy) (Anteile des Bildes), `period` Sekunden pro Hin- und Rückweg. */
export interface Mover {
  dx: number;
  dy: number;
  period: number;
}

export const MAX_SAWS = 12;
export const MAX_FANS = 12;
export const MAX_PORTALS = 4;

export const HAZ_LIMITS = {
  sawSpeed: { min: 0, max: 14, step: 1 },
  sawR: { min: 0.5, max: 3, step: 0.5 },
  fanPower: { min: 1, max: 3, step: 1 },
  fanSecs: { min: 0, max: 20, step: 1 },
  period: { min: 2, max: 20, step: 1 },
} as const;

/** Lava steigt in Anteilen der Bildhöhe pro Sekunde */
export const LAVA_RISE = { slow: 0.004, sudden: 0.0075, minY: 0.12 } as const;

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const pt = (p: unknown): NPoint => {
  const q = (p ?? {}) as Partial<NPoint>;
  return { x: clamp(num(q.x, 0.5), 0, 1), y: clamp(num(q.y, 0.5), 0, 1) };
};
const idOf = (v: unknown, fallback: string) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(v) ? v : fallback);

export function sanitizeLava(raw: unknown): Lava | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Lava>;
  return { y: clamp(num(r.y, 0.9), 0.05, 1.2), rise: r.rise === 'sudden' || r.rise === 'slow' ? r.rise : 'off' };
}

export function sanitizeSaws(raw: unknown): Saw[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_SAWS).map((s, i) => ({
    id: idOf(s?.id, 'saw' + i),
    a: pt(s?.a),
    b: pt(s?.b),
    speed: clamp(num(s?.speed, 4), HAZ_LIMITS.sawSpeed.min, HAZ_LIMITS.sawSpeed.max),
    r: clamp(num(s?.r, 1), HAZ_LIMITS.sawR.min, HAZ_LIMITS.sawR.max),
  }));
}

export function sanitizeFans(raw: unknown): Fan[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_FANS).map((f, i) => {
    const x = clamp(num(f?.x, 0.4), 0, 1),
      y = clamp(num(f?.y, 0.4), 0, 1);
    return {
      id: idOf(f?.id, 'fan' + i),
      x,
      y,
      w: clamp(num(f?.w, 0.08), 0.004, 1 - x),
      h: clamp(num(f?.h, 0.3), 0.004, 1 - y),
      dir: (['up', 'down', 'left', 'right'] as const).includes(f?.dir) ? (f.dir as FanDir) : 'up',
      power: clamp(Math.round(num(f?.power, 2)), HAZ_LIMITS.fanPower.min, HAZ_LIMITS.fanPower.max),
      on: clamp(num(f?.on, 3), 1, HAZ_LIMITS.fanSecs.max),
      off: clamp(num(f?.off, 0), 0, HAZ_LIMITS.fanSecs.max),
    };
  });
}

export function sanitizePortals(raw: unknown): Portal[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_PORTALS).map((p, i) => ({ id: idOf(p?.id, 'por' + i), a: pt(p?.a), b: pt(p?.b) }));
}

export function sanitizeMover(raw: unknown): Mover | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<Mover>;
  const dx = clamp(num(r.dx, 0), -1, 1),
    dy = clamp(num(r.dy, 0), -1, 1);
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return undefined;
  return { dx, dy, period: clamp(num(r.period, 6), HAZ_LIMITS.period.min, HAZ_LIMITS.period.max) };
}

// ---------------------------------------------------------------------
//  Zeitfunktionen
// ---------------------------------------------------------------------

/** Position einer bewegten Plattform 0..1 entlang des Weges (weich an den Enden). */
export function moverFactor(m: Mover, t: number): number {
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / Math.max(0.1, m.period));
}

/** Mittelpunkt der Säge in Weltpixeln. `H` = Pixel pro H. */
export function sawPoint(s: Saw, t: number, H: number, W: number, Hh: number): { x: number; y: number } {
  const ax = s.a.x * W,
    ay = s.a.y * Hh,
    bx = s.b.x * W,
    by = s.b.y * Hh;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 0.5 || s.speed <= 0) return { x: ax, y: ay };
  const T = (2 * len) / (s.speed * H);
  const u = (t % T) / T;
  const f = u < 0.5 ? u * 2 : 2 - u * 2;
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f };
}

/** Bläst die Turbine gerade? */
export function fanActive(f: Fan, t: number): boolean {
  if (f.off <= 0) return true;
  return t % (f.on + f.off) < f.on;
}

export const FAN_VEC: Record<FanDir, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** Beschleunigung durch die Turbine (Weltpixel pro Frame²) bei Maßstab 1 */
export function fanAccel(power: number): number {
  return 0.35 * power + 0.2;
}

/**
 * Lavahöhe (0..1 der Bildhöhe) zur Spielzeit `t` Sekunden.
 * `suddenAt` = Sekunde, ab der Sudden Death läuft (oder null).
 */
export function lavaLevel(lava: Lava, t: number, suddenAt: number | null): number {
  let y = lava.y;
  if (lava.rise === 'slow') y -= LAVA_RISE.slow * t;
  else if (lava.rise === 'sudden' && suddenAt !== null && t > suddenAt) y -= LAVA_RISE.sudden * (t - suddenAt);
  return Math.max(LAVA_RISE.minY, y);
}

/** Lava, die im Sudden Death von unten aufsteigt, wenn die Map keine eigene hat */
export const AUTO_LAVA: Lava = { y: 1.02, rise: 'sudden' };
