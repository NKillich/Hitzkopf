import { analyzeMap, GUIDE, surfacesOf, unitH, type Surface } from './analyze';
import { WORLD } from './config';
import type { MapBox, MapData } from './map';

// =====================================================================
//  Generator: Du zeichnest die echten Objekte (Rahmen, Regale …), der Rest wird
//  ergänzt – eine Hauptplattform (falls keine da ist) und weitere Plattformen,
//  die nach deinen Maßen (in H) platziert werden und von der Hauptplattform
//  aus erreichbar sind. Rein regelbasiert, mit Zufall („Würfeln“) über `seed`.
// =====================================================================

/** Der Generator ist vorerst abgeschaltet (Oberfläche in der Regie ausgeblendet); der Code und die Tests bleiben. */
export const GENERATOR_ENABLED = false;

export type Template = 'auto' | 'etagen' | 'kompakt' | 'final';

export const TEMPLATES: { id: Template; name: string; text: string }[] = [
  { id: 'auto', name: 'Zufall', text: 'Plattformen nach den Maßregeln zufällig verteilen (Würfeln für Varianten).' },
  { id: 'etagen', name: 'Etagen', text: 'Hauptplattform mit zwei Plattformen darüber und einer ganz oben.' },
  { id: 'kompakt', name: 'Kompakt', text: 'Hauptplattform mit zwei kleinen Plattformen links und rechts daneben.' },
  { id: 'final', name: 'Nur Haupt', text: 'Nur die Hauptplattform – pures Duell.' },
];

export interface GenOptions {
  template: Template;
  /** Gesamtzahl Plattformen (echte + erzeugte), 1–8 */
  total: number;
  /** Erzeugte Plattformen spiegeln (um die Hauptplattform) */
  symmetric: boolean;
  seed: number;
}

export const DEFAULT_GEN: GenOptions = { template: 'auto', total: 4, symmetric: true, seed: 1 };

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Spielbereich für erzeugte Plattformen (Anteile des Bildes) */
const ZONE = { x1: 0.14, x2: 0.86, y1: 0.18, y2: 0.84 };

/** Entfernt vom Generator erzeugte Plattformen. */
export function withoutGenerated(map: MapData): MapData {
  return { ...map, boxes: map.boxes.filter((b) => !b.gen) };
}

function rectOfSurface(s: Surface, H: number): Rect {
  return { x: s.x1, y: s.y - 0.3 * H, w: s.x2 - s.x1, h: 0.3 * H };
}

function overlaps(a: Rect, b: Rect, m: number): boolean {
  return a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
}

let idCounter = 0;
const newId = () => `g${Date.now().toString(36)}${(idCounter++).toString(36)}`;

/**
 * Ergänzt die Map um virtuelle Plattformen. Die echten Objekte bleiben unverändert;
 * früher erzeugte Plattformen werden ersetzt.
 */
export function generate(map: MapData, opt: GenOptions): MapData {
  const base = withoutGenerated(map);
  const H = unitH(base.scale);
  const rnd = rng(opt.seed);
  const thick = 0.3 * H;
  const total = Math.max(1, Math.min(8, Math.round(opt.total)));
  const out: MapData = { ...base, boxes: [...base.boxes] };

  const toBox = (r: Rect, top: 'pass' | 'solid'): MapBox => ({
    id: newId(),
    x: r.x / WORLD.W,
    y: r.y / WORLD.H,
    w: r.w / WORLD.W,
    h: r.h / WORLD.H,
    top,
    walls: false,
    virtual: true,
    gen: true,
  });

  const surfaces = () => surfacesOf(out);
  const rects = (): Rect[] => {
    const list: Rect[] = surfaces().map((s) => rectOfSurface(s, H));
    // Wände und andere Linien als schmale Rechtecke
    for (const l of out.lines) {
      const x1 = Math.min(l.a.x, l.b.x) * WORLD.W,
        x2 = Math.max(l.a.x, l.b.x) * WORLD.W;
      const y1 = Math.min(l.a.y, l.b.y) * WORLD.H,
        y2 = Math.max(l.a.y, l.b.y) * WORLD.H;
      list.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    }
    for (const b of out.boxes) list.push({ x: b.x * WORLD.W, y: b.y * WORLD.H, w: b.w * WORLD.W, h: b.h * WORLD.H });
    return list;
  };

  /** Passt der Kandidat in den Spielbereich, überlappt er nichts und liegt er nicht zu dicht über/unter einer anderen? */
  const fits = (r: Rect): boolean => {
    if (r.x < ZONE.x1 * WORLD.W || r.x + r.w > ZONE.x2 * WORLD.W) return false;
    if (r.y < ZONE.y1 * WORLD.H || r.y + r.h > ZONE.y2 * WORLD.H) return false;
    for (const o of rects()) if (overlaps(r, o, 0.8 * H)) return false;
    for (const s of surfaces()) {
      // waagerecht überlappend (mit 1 H Spielraum) und senkrecht zu dicht → Köpfe stoßen, Sprünge blockieren
      const ov = Math.min(s.x2 + H, r.x + r.w + H) - Math.max(s.x1 - H, r.x - H);
      if (ov > 0 && Math.abs(s.y - r.y) < 2.2 * H) return false;
    }
    return true;
  };

  /** Fügt die Plattform hinzu, wenn sie passt und danach von der Hauptplattform aus erreichbar ist. */
  const tryAdd = (r: Rect, top: 'pass' | 'solid' = 'pass'): boolean => {
    if (!fits(r)) return false;
    const box = toBox(r, top);
    out.boxes.push(box);
    const a = analyzeMap(out);
    if (a.reachable.has(box.id)) return true;
    out.boxes.pop();
    return false;
  };

  // --- 1. Hauptplattform ---
  let main: Surface | undefined = surfacesOf(out).sort((a, b) => b.wH - a.wH)[0];
  if (!main || main.wH < GUIDE.mainMin) {
    let placed = false;
    for (let attempt = 0; attempt < 60 && !placed; attempt++) {
      const wH = 9 + Math.floor(rnd() * 3); // 9–11 H
      const w = wH * H;
      const cx = WORLD.W * (0.5 + (rnd() - 0.5) * 0.12);
      const y = WORLD.H * (0.66 + rnd() * 0.12);
      const r: Rect = { x: cx - w / 2, y, w, h: thick };
      if (fits(r)) {
        const box = toBox(r, 'solid');
        out.boxes.push(box);
        placed = true;
      }
    }
    main = surfacesOf(out).sort((a, b) => b.wH - a.wH)[0];
  }
  if (!main) return out;
  const mainCx = (main.x1 + main.x2) / 2;
  const mainW = main.x2 - main.x1;

  const count = () => surfacesOf(out).length;

  // --- 2. Vorlage ---
  const tpl: { dx: number; dy: number; w: number }[] = [];
  const mH = mainW / H;
  if (opt.template === 'etagen') {
    tpl.push({ dx: -mH * 0.32, dy: 3, w: 4 }, { dx: mH * 0.32, dy: 3, w: 4 }, { dx: 0, dy: 6, w: 4 });
  } else if (opt.template === 'kompakt') {
    tpl.push({ dx: -(mH / 2 + 3.2), dy: 2.5, w: 3.5 }, { dx: mH / 2 + 3.2, dy: 2.5, w: 3.5 }, { dx: 0, dy: 5.5, w: 4 });
  }
  if (opt.template !== 'final') {
    for (const t of tpl) {
      if (count() >= total) break;
      const w = t.w * H;
      const r: Rect = { x: mainCx + t.dx * H - w / 2, y: main.y - t.dy * H, w, h: thick };
      tryAdd(r);
    }
  }

  // --- 3. Brücken zu nicht erreichbaren echten Objekten ---
  if (opt.template !== 'final') {
    for (let round = 0; round < 6; round++) {
      const a = analyzeMap(out);
      const lost = a.surfaces.filter((s) => !a.reachable.has(s.id));
      if (!lost.length) break;
      const u = lost[Math.floor(rnd() * lost.length)];
      let ok = false;
      for (let attempt = 0; attempt < 80 && !ok; attempt++) {
        const wH = 3 + Math.floor(rnd() * 4) * 0.5;
        const w = wH * H;
        const dir = rnd() < 0.5 ? -1 : 1;
        const gap = (0.6 + rnd() * 1.8) * H;
        const dy = (rnd() < 0.7 ? 1 : -1) * (GUIDE.levelMin + rnd() * 1.5) * H * (rnd() < 0.5 ? 1 : 0.7);
        const cx = dir < 0 ? u.x1 - gap - w / 2 : u.x2 + gap + w / 2;
        const r: Rect = { x: cx - w / 2, y: u.y + dy, w, h: thick };
        ok = tryAdd(r);
      }
      if (!ok) break;
    }
  }

  // --- 4. Zufällige weitere Plattformen ---
  if (opt.template !== 'final') {
    let guard = 0;
    while (count() < total && guard++ < 300) {
      const list = surfacesOf(out);
      const anchor = list[Math.floor(rnd() * list.length)];
      const wH = rnd() < 0.8 ? 3 + Math.floor(rnd() * 4) * 0.5 : 5 + Math.floor(rnd() * 3);
      const w = wH * H;
      const up = rnd() < 0.75;
      const dy = (GUIDE.levelMin + rnd() * (GUIDE.levelMax - GUIDE.levelMin)) * H * (up ? 1 : -1);
      const side = rnd() < 0.5 ? -1 : 1;
      const spread = (anchor.x2 - anchor.x1) / 2 + w / 2;
      const off = side * (rnd() * (spread + 1.5 * H));
      const cx = (anchor.x1 + anchor.x2) / 2 + off;
      const r: Rect = { x: cx - w / 2, y: anchor.y - dy, w, h: thick };
      if (!tryAdd(r)) continue;
      if (opt.symmetric && count() < total) {
        const mx = 2 * mainCx - cx;
        if (Math.abs(mx - cx) > 1.5 * H) tryAdd({ x: mx - w / 2, y: r.y, w, h: thick });
      }
    }
  }
  return out;
}

/** Spielbarkeit von Plattformen als Kurztext (für die Anzeige) */
export function summarize(map: MapData): { ok: boolean; text: string } {
  const a = analyzeMap(map);
  const bad = a.issues.filter((i) => i.severity === 'bad');
  if (!a.surfaces.length) return { ok: false, text: 'Noch keine Plattformen.' };
  if (!bad.length) return { ok: true, text: `Alle ${a.surfaces.length} Plattformen sind erreichbar.` };
  return { ok: false, text: `${bad.length} Problem${bad.length === 1 ? '' : 'e'}` };
}

