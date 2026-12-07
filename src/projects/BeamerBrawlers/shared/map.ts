import { PHYS, WORLD } from './config';
import { sanitizeFans, sanitizeLava, sanitizeMover, sanitizePortals, sanitizeSaws, type Fan, type Lava, type Mover, type Portal, type Saw } from './hazards';

/** Punkt in normalisierten Koordinaten (0..1, bezogen auf das 16:9-Bild). */
export interface NPoint {
  x: number;
  y: number;
}

export type LineType = 'pass' | 'solid';

export interface MapLine {
  id: string;
  a: NPoint;
  b: NPoint;
  /** pass = durchlässig (von unten durchspringbar), solid = fest */
  type: LineType;
}

/**
 * Kasten (z. B. ein ganzer Bilderrahmen): Oberseite = Plattform, Seiten = Wände (Walljump).
 * Koordinaten normalisiert (0..1): x/y = linke obere Ecke, w/h = Breite/Höhe.
 */
export interface MapBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Oberseite: durchlässig (von unten durchspringbar) oder fest */
  top: LineType;
  /** Seiten sind Wände (blockieren, Wandsprung) */
  walls: boolean;
  /** virtuell = gibt es nicht an der Wand und wird im Spiel immer gezeichnet; echt = unsichtbar (die Wand ist die Plattform) */
  virtual: boolean;
  /** vom Generator erzeugt (wird beim Neu-Erzeugen ersetzt) */
  gen?: boolean;
  /** Bewegte Plattform (nur virtuelle Kästen, ohne Seitenwände) */
  move?: Mover;
}

export interface MapData {
  name: string;
  /** Weltmaßstab: skaliert Figuren, Sprunghöhe, Tempo, Hitboxen (0.25 – 3) */
  scale: number;
  lines: MapLine[];
  /** Kästen (optional, ältere Maps haben keine) */
  boxes: MapBox[];
  spawns: NPoint[];
  /** Gefahren und Dynamik (alle optional) */
  lava?: Lava | null;
  saws?: Saw[];
  fans?: Fan[];
  portals?: Portal[];
}

export const MAX_BOXES = 80;

export const MAX_SPAWNS = 4;
// Bei Schritten von 0,25 bleiben die Pixel ganzzahlig und scharf (Beamer-Faktor 4).
export const SCALE_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

export function emptyMap(name = 'Neue Map'): MapData {
  return { name, scale: 1, lines: [], boxes: [], spawns: [], lava: null, saws: [], fans: [], portals: [] };
}

export function demoMap(): MapData {
  // Kleine Beispiel-Map, damit man ohne Zeichnen testen kann.
  const L = (id: string, ax: number, ay: number, bx: number, by: number, type: LineType = 'pass'): MapLine => ({
    id,
    a: { x: ax, y: ay },
    b: { x: bx, y: by },
    type,
  });
  return {
    name: 'Beispiel',
    scale: 1,
    boxes: [],
    lines: [
      L('l1', 0.25, 0.72, 0.75, 0.72, 'solid'),
      L('l2', 0.1, 0.46, 0.3, 0.46),
      L('l3', 0.7, 0.42, 0.9, 0.42),
      L('l4', 0.43, 0.26, 0.58, 0.26),
    ],
    spawns: [],
  };
}

export function sanitizeMap(raw: unknown): MapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<MapData>;
  if (!Array.isArray(r.lines)) return null;
  const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const pt = (p: unknown): NPoint => {
    const q = (p ?? {}) as Partial<NPoint>;
    return { x: num(q.x), y: num(q.y) };
  };
  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 40) : 'Map',
    scale: Math.min(3, Math.max(0.25, num(r.scale, 1))),
    lines: r.lines.slice(0, 200).map((l, i) => ({
      id: typeof l?.id === 'string' ? l.id : 'l' + i,
      a: pt(l?.a),
      b: pt(l?.b),
      type: l?.type === 'solid' ? 'solid' : 'pass',
    })),
    boxes: Array.isArray(r.boxes)
      ? r.boxes.slice(0, MAX_BOXES).map((b, i) => {
          const bx = clamp01(num(b?.x)),
            by = clamp01(num(b?.y));
          const move = b?.virtual === true ? sanitizeMover(b?.move) : undefined;
          return {
            id: typeof b?.id === 'string' ? b.id : 'b' + i,
            x: bx,
            y: by,
            w: Math.max(0.002, Math.min(1 - bx, num(b?.w, 0.1))),
            h: Math.max(0.002, Math.min(1 - by, num(b?.h, 0.05))),
            top: (b?.top === 'solid' ? 'solid' : 'pass') as LineType,
            walls: move ? false : b?.walls !== false,
            virtual: b?.virtual === true,
            ...(move ? { move } : {}),
            ...(b?.gen ? { gen: true } : {}),
          };
        })
      : [],
    spawns: Array.isArray(r.spawns) ? r.spawns.slice(0, MAX_SPAWNS).map(pt) : [],
    lava: sanitizeLava(r.lava),
    saws: sanitizeSaws(r.saws),
    fans: sanitizeFans(r.fans),
    portals: sanitizePortals(r.portals),
  };
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

// ---------------------------------------------------------------------
//  Welt-Geometrie
// ---------------------------------------------------------------------

export type SegKind = 'floor' | 'wall';

export interface Segment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  type: LineType;
  kind: SegKind;
  /** gehört zu einem Kasten (id des Kastens) */
  box?: string;
  /** bewegt sich (Plattform fährt) – keine Kante zum Greifen */
  moving?: boolean;
}

/** Wandelt die normalisierte Map in Welt-Segmente um (Böden links→rechts sortiert). */
export function toSegments(map: MapData): Segment[] {
  const out: Segment[] = [];
  for (const l of map.lines) {
    let x1 = l.a.x * WORLD.W,
      y1 = l.a.y * WORLD.H,
      x2 = l.b.x * WORLD.W,
      y2 = l.b.y * WORLD.H;
    const dx = Math.abs(x2 - x1),
      dy = Math.abs(y2 - y1);
    if (dx < 0.01 && dy < 0.01) continue;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const kind: SegKind = angle > PHYS.wallAngleDeg ? 'wall' : 'floor';
    if (kind === 'floor' && x2 < x1) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    if (kind === 'wall' && y2 < y1) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    out.push({ id: l.id, x1, y1, x2, y2, type: kind === 'wall' ? 'solid' : l.type, kind });
  }
  for (const b of map.boxes ?? []) {
    const x1 = b.x * WORLD.W,
      x2 = (b.x + b.w) * WORLD.W,
      y1 = b.y * WORLD.H,
      y2 = (b.y + b.h) * WORLD.H;
    out.push({ id: b.id + ':t', x1, y1, x2, y2: y1, type: boxTop(b), kind: 'floor', box: b.id, ...(b.move ? { moving: true } : {}) });
    if (b.walls && !b.move) {
      out.push({ id: b.id + ':l', x1, y1, x2: x1, y2, type: 'solid', kind: 'wall', box: b.id });
      out.push({ id: b.id + ':r', x1: x2, y1, x2, y2, type: 'solid', kind: 'wall', box: b.id });
    }
  }
  return out;
}

/** Kasten mit Seitenwänden ist rundum fest: Oberseite nie durchlässig (sonst fällt man hinein). */
export function isSolidBox(b: MapBox): boolean {
  return b.walls && !b.move;
}

/** Wirksame Oberseite eines Kastens */
export function boxTop(b: MapBox): LineType {
  return isSolidBox(b) ? 'solid' : b.top;
}

export interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Feste Kästen in Welt-Koordinaten (niemand darf hinein) */
export function solidRects(map: MapData): Rect[] {
  return (map.boxes ?? []).filter(isSolidBox).map((b) => ({ x1: b.x * WORLD.W, y1: b.y * WORLD.H, x2: (b.x + b.w) * WORLD.W, y2: (b.y + b.h) * WORLD.H }));
}

/** y-Wert eines Bodensegments an Position x (oder null, wenn außerhalb). */
export function floorYAt(s: Segment, x: number): number | null {
  if (x < s.x1 || x > s.x2) return null;
  const w = s.x2 - s.x1;
  if (w < 0.0001) return Math.min(s.y1, s.y2);
  return s.y1 + ((x - s.x1) / w) * (s.y2 - s.y1);
}

/** x-Wert einer Wand an Höhe y (oder null). */
export function wallXAt(s: Segment, y: number): number | null {
  if (y < s.y1 || y > s.y2) return null;
  const h = s.y2 - s.y1;
  if (h < 0.0001) return s.x1;
  return s.x1 + ((y - s.y1) / h) * (s.x2 - s.x1);
}

/** Spawnpunkte (Welt-Koordinaten). Ohne gesetzte Punkte: über den längsten Plattformen verteilt. */
export function resolveSpawns(map: MapData, count = MAX_SPAWNS): { x: number; y: number }[] {
  if (map.spawns.length) {
    return map.spawns.map((p) => ({ x: p.x * WORLD.W, y: p.y * WORLD.H }));
  }
  const floors = toSegments(map)
    .filter((s) => s.kind === 'floor')
    .map((s) => ({ s, len: Math.hypot(s.x2 - s.x1, s.y2 - s.y1) }))
    .sort((a, b) => b.len - a.len);
  if (!floors.length) {
    return Array.from({ length: count }, (_, i) => ({ x: (WORLD.W * (i + 1)) / (count + 1), y: WORLD.H * 0.3 }));
  }
  const pts: { x: number; y: number }[] = [];
  // Längste Plattform bekommt bei wenigen Plattformen mehrere Punkte.
  const slots: { s: Segment; t: number }[] = [];
  if (floors.length >= count) {
    for (let i = 0; i < count; i++) slots.push({ s: floors[i].s, t: 0.5 });
  } else {
    const per = Math.ceil(count / floors.length);
    for (const f of floors) for (let k = 0; k < per; k++) slots.push({ s: f.s, t: (k + 1) / (per + 1) });
  }
  for (const { s, t } of slots.slice(0, count)) {
    const x = s.x1 + (s.x2 - s.x1) * t;
    const y = (floorYAt(s, x) ?? s.y1) - 30;
    pts.push({ x, y });
  }
  // Von links nach rechts, dann abwechselnd außen/innen, damit sich P1/P2 nicht auf die Füße treten.
  pts.sort((a, b) => a.x - b.x);
  const order = [0, pts.length - 1, 1, pts.length - 2].filter((v, i, arr) => v >= 0 && v < pts.length && arr.indexOf(v) === i);
  return order.map((i) => pts[i]);
}
