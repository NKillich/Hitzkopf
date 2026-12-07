import { PHYS } from '../../shared/config';
import { floorYAt, wallXAt, type Rect, type Segment } from '../../shared/map';

/** Kinematischer Körper. (x, y) = Mitte zwischen den Füßen. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  ground: Segment | null;
  /** Segment-ID → Frame, bis zu dem diese (durchlässige) Plattform ignoriert wird */
  ignore: Map<string, number>;
}

export interface StepResult {
  landed: boolean;
  leftGround: boolean;
  bonked: boolean;
  hitWall: boolean;
  /** Seite der Wand, an die man gestoßen ist: -1 links, +1 rechts, 0 keine */
  wallSide: -1 | 0 | 1;
  landVy: number;
}

/**
 * Bewegt einen Körper um (dx, dy) und löst Kollisionen mit Linien auf.
 * - Böden (≤ 45°): Landung nur von oben; feste Böden blockieren auch von unten (Kopf).
 * - Durchlässige Böden: von unten durchspringbar, per `ignore` durchfallbar.
 * - Wände (> 45°): immer fest, blockieren seitlich.
 */
export function moveBody(b: Body, dx: number, dy: number, segs: Segment[], frame: number): StepResult {
  const res: StepResult = { landed: false, leftGround: false, bonked: false, hitWall: false, wallSide: 0, landVy: 0 };
  const prevX = b.x,
    prevY = b.y;

  // --- horizontal ---
  b.x += dx;
  const ws = collideWalls(b, prevX, segs);
  if (ws) {
    res.hitWall = true;
    res.wallSide = ws;
  }

  if (b.ground && dy >= 0) {
    // Auf dem Boden: der Oberfläche folgen (Schrägen)
    const y = floorYAt(b.ground, b.x);
    if (y !== null) {
      b.y = y;
      return res;
    }
    // Kante verlassen – nahtlos auf ein angrenzendes Segment wechseln?
    const next = findFloorNear(b, segs, prevY, PHYS.snapDown, frame);
    if (next) {
      b.ground = next.seg;
      b.y = next.y;
      return res;
    }
    b.ground = null;
    res.leftGround = true;
  } else if (b.ground && dy < 0) {
    b.ground = null;
    res.leftGround = true;
  }

  // --- vertikal (in der Luft) ---
  b.y += dy;
  if (dy >= 0) {
    let best: { seg: Segment; y: number } | null = null;
    for (const s of segs) {
      if (s.kind !== 'floor') continue;
      if (s.type === 'pass' && (b.ignore.get(s.id) ?? -1) >= frame) continue;
      const sy = floorYAt(s, b.x);
      if (sy === null) continue;
      const syPrev = floorYAt(s, prevX) ?? sy;
      if (prevY <= syPrev + 0.75 && b.y >= sy) {
        if (!best || sy < best.y) best = { seg: s, y: sy };
      }
    }
    if (best) {
      b.y = best.y;
      res.landVy = b.vy;
      b.ground = best.seg;
      b.vy = 0;
      res.landed = true;
    }
  } else {
    // Kopf an feste Böden
    const head = b.y - b.h,
      prevHead = prevY - b.h;
    for (const s of segs) {
      if (s.kind !== 'floor' || s.type !== 'solid') continue;
      const sy = floorYAt(s, b.x);
      if (sy === null) continue;
      if (prevHead >= sy - 0.5 && head < sy) {
        b.y = sy + b.h;
        b.vy = 0;
        res.bonked = true;
      }
    }
  }
  return res;
}

function findFloorNear(b: Body, segs: Segment[], refY: number, tol: number, frame: number) {
  let best: { seg: Segment; y: number } | null = null;
  for (const s of segs) {
    if (s.kind !== 'floor' || s === b.ground) continue;
    if (s.type === 'pass' && (b.ignore.get(s.id) ?? -1) >= frame) continue;
    const y = floorYAt(s, b.x);
    if (y === null) continue;
    if (y >= refY - tol && y <= refY + tol) {
      if (!best || Math.abs(y - refY) < Math.abs(best.y - refY)) best = { seg: s, y };
    }
  }
  return best;
}

function collideWalls(b: Body, prevX: number, segs: Segment[]): -1 | 0 | 1 {
  let hit: -1 | 0 | 1 = 0;
  const half = b.w / 2;
  for (const s of segs) {
    if (s.kind !== 'wall') continue;
    // vertikale Überlappung
    if (b.y <= s.y1 || b.y - b.h >= s.y2) continue;
    const probeY = Math.min(s.y2, Math.max(s.y1, b.y - b.h / 2));
    const wx = wallXAt(s, probeY);
    if (wx === null) continue;
    if (prevX + half <= wx + 0.01 && b.x + half > wx) {
      b.x = wx - half;
      hit = 1;
    } else if (prevX - half >= wx - 0.01 && b.x - half < wx) {
      b.x = wx + half;
      hit = -1;
    }
  }
  return hit;
}

/** Berührt der Körper (fast) eine Wand? -1 = Wand links, +1 = Wand rechts, 0 = keine. */
export function wallSideAt(b: Body, segs: Segment[], tol: number = PHYS.wallTouch): -1 | 0 | 1 {
  const half = b.w / 2;
  for (const s of segs) {
    if (s.kind !== 'wall') continue;
    if (b.y <= s.y1 || b.y - b.h >= s.y2) continue;
    const probeY = Math.min(s.y2, Math.max(s.y1, b.y - b.h / 2));
    const wx = wallXAt(s, probeY);
    if (wx === null) continue;
    if (Math.abs(b.x + half - wx) <= tol) return 1;
    if (Math.abs(b.x - half - wx) <= tol) return -1;
  }
  return 0;
}

/** Gibt es in der Nähe von (x, y) einen anderen Boden (z. B. Nachbar-Plattform)? */
export function floorNear(segs: Segment[], x: number, y: number, tol: number, except?: Segment | null): boolean {
  for (const s of segs) {
    if (s.kind !== 'floor' || s === except) continue;
    const fy = floorYAt(s, x);
    if (fy !== null && Math.abs(fy - y) <= tol) return true;
  }
  return false;
}

/** Eine Plattformkante, an der man sich festhalten kann. side: -1 = linkes Ende, +1 = rechtes Ende. */
export interface Ledge {
  x: number;
  y: number;
  side: -1 | 1;
  seg: Segment;
  key: string;
}

const ledgeCache = new WeakMap<Segment[], Ledge[]>();

/** Alle freien Plattformenden (an denen keine andere Plattform nahtlos anschließt). */
export function ledgesOf(segs: Segment[]): Ledge[] {
  const hit = ledgeCache.get(segs);
  if (hit) return hit;
  const out: Ledge[] = [];
  for (const s of segs) {
    if (s.kind !== 'floor' || s.moving) continue;
    for (const side of [-1, 1] as const) {
      const x = side === -1 ? s.x1 : s.x2;
      const y = side === -1 ? s.y1 : s.y2;
      if (floorNear(segs, x + side * 2, y, 5, s)) continue; // Nachbar-Plattform → keine Kante
      out.push({ x, y, side, seg: s, key: `${s.id}:${side}` });
    }
  }
  ledgeCache.set(segs, out);
  return out;
}

/**
 * Sicherheitsnetz: Steckt der Körper in einem festen Kasten (Portal, Kante, Rückstoß, Spawn …),
 * wird er zur nächsten Seite hinausgeschoben – bevorzugt nach oben, bei Kopf von unten nach unten.
 * Gibt die Richtung zurück: 'up' | 'down' | 'left' | 'right' | null.
 */
export function pushOutOfRects(b: Body, rects: Rect[], prevY: number): 'up' | 'down' | 'left' | 'right' | null {
  let out: 'up' | 'down' | 'left' | 'right' | null = null;
  const E = 0.05;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const r of rects) {
      const half = b.w / 2;
      if (b.x + half <= r.x1 + E || b.x - half >= r.x2 - E) continue;
      if (b.y <= r.y1 + E || b.y - b.h >= r.y2 - E) continue;
      // Wie weit müsste man in jede Richtung?
      const up = b.y - r.y1;
      const down = r.y2 - (b.y - b.h);
      const left = b.x + half - r.x1;
      const right = r.x2 - (b.x - half);
      // kam von unten (Kopf stößt an) → nach unten; sonst nach oben bevorzugen
      const fromBelow = prevY - b.h >= r.y2 - 0.75;
      const cand: [number, 'up' | 'down' | 'left' | 'right'][] = [
        [fromBelow ? Infinity : up * 0.7, 'up'],
        [fromBelow ? 0 : down, 'down'],
        [left, 'left'],
        [right, 'right'],
      ];
      cand.sort((a, c) => a[0] - c[0]);
      const dir = cand[0][1];
      if (dir === 'up') {
        b.y = r.y1;
        b.vy = Math.min(0, b.vy);
        b.ground = null;
      } else if (dir === 'down') {
        b.y = r.y2 + b.h;
        b.vy = Math.max(0, b.vy);
        b.ground = null;
      } else if (dir === 'left') {
        b.x = r.x1 - half;
        b.vx = Math.min(0, b.vx);
      } else {
        b.x = r.x2 + half;
        b.vx = Math.max(0, b.vx);
      }
      out = dir;
      moved = true;
    }
    if (!moved) break;
  }
  return out;
}
