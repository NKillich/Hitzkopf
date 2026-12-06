import type { NPoint } from './map';

// =====================================================================
//  HUD (Prozent, Leben): Größe und Position pro Spieler-Slot, frei platzierbar,
//  damit nichts von der Wand abgeschnitten wird.
// =====================================================================

export const HUD_SIZES = [0.5, 0.7, 1] as const;
export const HUD_SIZE_NAMES = ['KLEIN', 'MITTEL', 'GROSS'] as const;

/** Karte bei Größe 1 in Beamer-Pixeln (1920 × 1080) */
export const HUD_BASE = { w: 420, h: 146 } as const;

export interface HudSettings {
  size: number;
  /** Position der linken oberen Ecke pro Spieler-Slot (0..1 des Bildes), null = Standard (unten in einer Reihe) */
  pos: (NPoint | null)[];
}

export const DEFAULT_HUD: HudSettings = { size: 0.7, pos: [null, null, null, null] };

export function sanitizeHud(raw: unknown): HudSettings {
  const r = (raw ?? {}) as Partial<HudSettings>;
  const size = typeof r.size === 'number' && Number.isFinite(r.size) ? Math.min(1, Math.max(0.4, r.size)) : DEFAULT_HUD.size;
  const pos: (NPoint | null)[] = [0, 1, 2, 3].map((i) => {
    const p = Array.isArray(r.pos) ? r.pos[i] : null;
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    return { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) };
  });
  return { size, pos };
}

export interface HudRect {
  slot: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Kartenpositionen (Beamer-Pixel) für die angegebenen Slots, in Reihenfolge.
 * Ohne eigene Position stehen die Karten unten in einer zentrierten Reihe.
 */
export function hudRects(hud: HudSettings, slots: number[]): HudRect[] {
  const w = HUD_BASE.w * hud.size,
    h = HUD_BASE.h * hud.size;
  const gap = 28 * hud.size + 8;
  const total = slots.length * w + (slots.length - 1) * gap;
  const startX = (1920 - total) / 2;
  return slots.map((slot, i) => {
    const p = hud.pos[slot];
    if (p) {
      return { slot, x: Math.min(1920 - w, Math.max(0, p.x * 1920)), y: Math.min(1080 - h, Math.max(0, p.y * 1080)), w, h };
    }
    return { slot, x: startX + i * (w + gap), y: 1080 - h - 28, w, h };
  });
}
