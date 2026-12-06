import { PHYS } from '../../../shared/config';
import { floorYAt, wallXAt, type Segment } from '../../../shared/map';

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
  landVy: number;
}

/**
 * Bewegt einen Körper um (dx, dy) und löst Kollisionen mit Linien auf.
 * - Böden (≤ 45°): Landung nur von oben; feste Böden blockieren auch von unten (Kopf).
 * - Durchlässige Böden: von unten durchspringbar, per `ignore` durchfallbar.
 * - Wände (> 45°): immer fest, blockieren seitlich.
 */
export function moveBody(b: Body, dx: number, dy: number, segs: Segment[], frame: number): StepResult {
  const res: StepResult = { landed: false, leftGround: false, bonked: false, hitWall: false, landVy: 0 };
  const prevX = b.x,
    prevY = b.y;

  // --- horizontal ---
  b.x += dx;
  if (collideWalls(b, prevX, segs)) res.hitWall = true;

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

function collideWalls(b: Body, prevX: number, segs: Segment[]): boolean {
  let hit = false;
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
      hit = true;
    } else if (prevX - half >= wx - 0.01 && b.x - half < wx) {
      b.x = wx + half;
      hit = true;
    }
  }
  return hit;
}
