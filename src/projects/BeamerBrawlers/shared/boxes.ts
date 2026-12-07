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

export type Rect4 = [number, number, number, number];

/** a minus b als bis zu 4 Rechtecke (ohne Überlappung) */
export function subtractRect(a: Rect4, b: Rect4): Rect4[] {
  const [ax1, ay1, ax2, ay2] = a;
  const [bx1, by1, bx2, by2] = b;
  if (bx1 >= ax2 || bx2 <= ax1 || by1 >= ay2 || by2 <= ay1) return [a];
  const out: Rect4[] = [];
  if (by1 > ay1) out.push([ax1, ay1, ax2, by1]);
  if (by2 < ay2) out.push([ax1, by2, ax2, ay2]);
  const y1 = Math.max(ay1, by1),
    y2 = Math.min(ay2, by2);
  if (bx1 > ax1) out.push([ax1, y1, bx1, y2]);
  if (bx2 < ax2) out.push([bx2, y1, ax2, y2]);
  return out;
}
