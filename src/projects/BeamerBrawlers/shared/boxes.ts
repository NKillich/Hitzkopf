import type { MapBox } from './map';

/** Anfasser eines Kastens: Ecken (tl, tr, bl, br) und Kanten (t, b, l, r) */
export const HANDLES = ['tl', 't', 'tr', 'l', 'r', 'bl', 'b', 'br'] as const;
export type Handle = (typeof HANDLES)[number];

/** Position eines Anfassers an einem Rechteck (beliebige Einheit) */
export function handlePos(h: Handle, x: number, y: number, w: number, hh: number): { x: number; y: number } {
  const px = h.includes('l') ? x : h.includes('r') ? x + w : x + w / 2;
  const py = h.startsWith('t') ? y : h.startsWith('b') ? y + hh : y + hh / 2;
  return { x: px, y: py };
}

const MIN = 0.004; // kleinste Kastengröße (normalisiert)

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

/** Kasten verschieben (bleibt komplett im Bild). */
export function moveBox(b: MapBox, dx: number, dy: number) {
  b.x = Math.max(0, Math.min(1 - b.w, b.x + dx));
  b.y = Math.max(0, Math.min(1 - b.h, b.y + dy));
}

/** Eine Kante bzw. Ecke um (dx, dy) ziehen; die gegenüberliegende Seite bleibt stehen. */
export function resizeBox(b: MapBox, handle: Handle, dx: number, dy: number) {
  let x1 = b.x,
    y1 = b.y,
    x2 = b.x + b.w,
    y2 = b.y + b.h;
  if (handle.includes('l')) x1 = clamp01(Math.min(x2 - MIN, x1 + dx));
  if (handle.includes('r')) x2 = clamp01(Math.max(x1 + MIN, x2 + dx));
  if (handle.startsWith('t')) y1 = clamp01(Math.min(y2 - MIN, y1 + dy));
  if (handle.startsWith('b')) y2 = clamp01(Math.max(y1 + MIN, y2 + dy));
  b.x = x1;
  b.y = y1;
  b.w = x2 - x1;
  b.h = y2 - y1;
}
