import { DEFAULT_STATS, PHYS, WORLD } from './config';
import { toSegments, type LineType, type MapData } from './map';

// =====================================================================
//  Maße in Spielergrößen und Spielbarkeits-Check.
//  1 H = Höhe einer Figur (Hurtbox 18 px bei Weltmaßstab 1). Alle Regeln unten
//  sind in H angegeben, damit sie für jede Wand-Größe passen.
// =====================================================================

/** Weltpixel pro H bei Weltmaßstab 1 */
export const H_PX = PHYS.hurtboxH;

/** Empfohlene Maße (in H bzw. Anteilen des Bildes) */
export const GUIDE = {
  mainMin: 7,
  mainMax: 12,
  smallMin: 3,
  smallMax: 4.5,
  thickMin: 0.25,
  thickMax: 0.4,
  levelMin: 2.5,
  levelMax: 4,
  zoneW: [0.45, 0.65],
  zoneH: [0.35, 0.55],
  margin: [0.15, 0.25],
} as const;

/** Sicherheitsfaktor auf die rechnerische Sprungweite (Wind, Ungenauigkeit) */
export const REACH_SAFETY = 0.9;

export function unitH(scale: number): number {
  return H_PX * scale;
}

// ---------------------------------------------------------------------
//  Flächen (Oberseiten, auf denen man stehen kann)
// ---------------------------------------------------------------------
export interface Surface {
  id: string;
  label: string;
  x1: number;
  x2: number;
  /** Höhe in Weltpixeln (bei Schrägen der Mittelwert) */
  y: number;
  type: LineType;
  box?: string;
  virtual: boolean;
  /** Breite in H */
  wH: number;
}

export function surfacesOf(map: MapData): Surface[] {
  const H = unitH(map.scale);
  const out: Surface[] = [];
  const segs = toSegments(map);
  let li = 0;
  let bi = 0;
  for (const s of segs) {
    if (s.kind !== 'floor') continue;
    const x1 = Math.min(s.x1, s.x2),
      x2 = Math.max(s.x1, s.x2);
    if (s.box) {
      if (!s.id.endsWith(':t')) continue;
      bi++;
      const b = map.boxes.find((q) => q.id === s.box);
      out.push({
        id: s.box,
        label: b?.virtual ? `Plattform ${bi}` : `Kasten ${bi}`,
        x1,
        x2,
        y: s.y1,
        type: s.type,
        box: s.box,
        virtual: !!b?.virtual,
        wH: (x2 - x1) / H,
      });
    } else {
      li++;
      out.push({ id: s.id, label: `Linie ${li}`, x1, x2, y: (s.y1 + s.y2) / 2, type: s.type, virtual: false, wH: (x2 - x1) / H });
    }
  }
  return out;
}

// ---------------------------------------------------------------------
//  Sprungweite: Sprung + Doppelsprung simulieren (wie in der Spielphysik)
// ---------------------------------------------------------------------
const STEP = 0.25;
const MIN_DY = -14;
const MAX_DY = 7;
let table: (number | null)[] | null = null;

/** Größte Strecke (in Pixeln bei Maßstab 1), die man waagerecht schafft, bis man ein Ziel `dyPx` über dem Start (negativ = tiefer) von oben erreicht. */
function simulate(dyPx: number): number | null {
  const g = PHYS.gravity;
  const st = DEFAULT_STATS;
  const v0 = Math.sqrt(2 * g * st.jumpHeight);
  const v1 = Math.sqrt(2 * g * st.doubleJumpHeight);
  const ty = -dyPx; // Bildschirm-y des Ziels (nach unten positiv), Start bei 0
  let best: number | null = null;
  for (let t2 = 0; t2 <= 90; t2++) {
    let x = 0,
      y = 0,
      vy = -v0,
      vx = st.runSpeed;
    let used = false;
    for (let f = 1; f < 400; f++) {
      if (!used && f === t2) {
        vy = -v1;
        vx = st.airSpeed;
        used = true;
      }
      vy = Math.min(vy + g, PHYS.maxFall);
      const prev = y;
      y += vy;
      x += vx;
      if (vy > 0 && prev < ty && y >= ty) {
        best = Math.max(best ?? 0, x);
        break;
      }
    }
  }
  return best;
}

function buildTable() {
  table = [];
  for (let d = MIN_DY; d <= MAX_DY + 1e-9; d += STEP) table.push(simulate(d * H_PX));
  // Glätten: Wer ein höheres Ziel in einer Entfernung schafft, schafft ein niedrigeres mindestens ebenso weit
  for (let i = table.length - 2; i >= 0; i--) {
    const up = table[i + 1];
    if (up !== null && (table[i] === null || (table[i] as number) < up)) table[i] = up;
  }
}

/** Maximale waagerechte Sprungweite in H zu einem Ziel `dyH` über (positiv) oder unter (negativ) dem Start. `null` = nicht erreichbar. */
export function reachH(dyH: number): number | null {
  if (!table) buildTable();
  if (dyH > MAX_DY) return null;
  const pos = (Math.max(MIN_DY, dyH) - MIN_DY) / STEP;
  // Zwischen zwei Stufen vorsichtig sein: der kleinere der beiden Nachbarwerte zählt
  const lo = table![Math.floor(pos)] ?? null;
  const hi = table![Math.min(table!.length - 1, Math.ceil(pos))] ?? null;
  if (lo === null || hi === null) return null;
  return Math.min(lo, hi) / H_PX;
}

/** Wie hoch kommt man höchstens (in H, mit Sprung + Doppelsprung)? */
export function maxRiseH(): number {
  if (!table) buildTable();
  let best = 0;
  for (let k = 0; k < table!.length; k++) if (table![k] !== null) best = Math.max(best, MIN_DY + k * STEP);
  return best;
}

function intervalGap(a1: number, a2: number, b1: number, b2: number): number {
  if (b1 > a2) return b1 - a2;
  if (a1 > b2) return a1 - b2;
  return 0;
}

/** Kann man von Fläche A auf Fläche B kommen (Sprung, Doppelsprung, Fallen)? */
export function canReach(A: Surface, B: Surface, scale: number): boolean {
  const H = unitH(scale);
  const dyH = (A.y - B.y) / H;
  const reach = reachH(dyH);
  if (reach === null) return false;
  let gap: number;
  if (B.type === 'solid' && dyH > 0.5) {
    // Von unten nicht durchspringbar: Start muss neben B liegen
    const gapL = A.x1 <= B.x1 ? Math.max(0, B.x1 - Math.min(A.x2, B.x1)) : Infinity;
    const gapR = A.x2 >= B.x2 ? Math.max(0, Math.max(A.x1, B.x2) - B.x2) : Infinity;
    gap = Math.min(gapL, gapR);
  } else gap = intervalGap(A.x1, A.x2, B.x1, B.x2);
  if (!Number.isFinite(gap)) return false;
  return gap / H <= reach * REACH_SAFETY;
}

// ---------------------------------------------------------------------
//  Analyse einer ganzen Map
// ---------------------------------------------------------------------
export interface Issue {
  kind: 'noMain' | 'unreachable' | 'narrow' | 'wide' | 'tight' | 'zone' | 'empty';
  severity: 'warn' | 'bad';
  surface?: string;
  text: string;
}

export interface Analysis {
  H: number;
  surfaces: Surface[];
  mainId: string | null;
  reachable: Set<string>;
  issues: Issue[];
  /** Bounding-Box der Plattformen als Anteil des Bildes */
  zone: { w: number; h: number } | null;
}

export function analyzeMap(map: MapData): Analysis {
  const H = unitH(map.scale);
  const surfaces = surfacesOf(map);
  const issues: Issue[] = [];
  if (!surfaces.length) {
    return { H, surfaces, mainId: null, reachable: new Set(), issues: [{ kind: 'empty', severity: 'bad', text: 'Noch keine Plattformen.' }], zone: null };
  }
  // Hauptplattform = breiteste Fläche
  const main = [...surfaces].sort((a, b) => b.wH - a.wH || b.y - a.y)[0];
  if (main.wH < GUIDE.mainMin) {
    issues.push({ kind: 'noMain', severity: 'bad', surface: main.id, text: `Keine Hauptplattform: die breiteste ist ${fmt(main.wH)} H, empfohlen sind ${GUIDE.mainMin}–${GUIDE.mainMax} H.` });
  }
  // Erreichbarkeit per Breitensuche
  const reachable = new Set<string>([main.id]);
  const queue = [main];
  while (queue.length) {
    const a = queue.shift()!;
    for (const b of surfaces) {
      if (reachable.has(b.id)) continue;
      if (canReach(a, b, map.scale)) {
        reachable.add(b.id);
        queue.push(b);
      }
    }
  }
  for (const s of surfaces) {
    if (!reachable.has(s.id)) {
      // Näheste erreichbare Fläche und die Lücke dorthin
      let best: { gap: number; dy: number } | null = null;
      for (const r of surfaces) {
        if (!reachable.has(r.id)) continue;
        const gap = intervalGap(r.x1, r.x2, s.x1, s.x2) / H;
        const dy = (r.y - s.y) / H;
        if (!best || gap + Math.abs(dy) < best.gap + Math.abs(best.dy)) best = { gap, dy };
      }
      const why =
        best && reachH(best.dy) === null
          ? `liegt zu hoch (${fmt(best.dy)} H über der nächsten Plattform, max. ${fmt(maxRiseH())} H)`
          : best
            ? `Lücke ${fmt(best.gap)} H, max. ${fmt((reachH(best.dy) ?? 0) * REACH_SAFETY)} H`
            : 'nicht erreichbar';
      issues.push({ kind: 'unreachable', severity: 'bad', surface: s.id, text: `${s.label}: ${why}.` });
    }
    if (s.wH < 2) issues.push({ kind: 'narrow', severity: 'warn', surface: s.id, text: `${s.label} ist sehr schmal (${fmt(s.wH)} H).` });
    else if (s.wH > 14) issues.push({ kind: 'wide', severity: 'warn', surface: s.id, text: `${s.label} ist sehr breit (${fmt(s.wH)} H).` });
  }
  // Zu dicht übereinander: man stößt sich den Kopf bzw. kommt nicht durch
  for (let i = 0; i < surfaces.length; i++)
    for (let j = i + 1; j < surfaces.length; j++) {
      const a = surfaces[i],
        b = surfaces[j];
      const overlapH = (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) / H;
      const dy = Math.abs(a.y - b.y) / H;
      if (overlapH > 1 && dy > 0.2 && dy < 1.8) {
        issues.push({ kind: 'tight', severity: 'warn', surface: a.y < b.y ? a.id : b.id, text: `${a.label} und ${b.label} liegen zu dicht übereinander (${fmt(dy)} H).` });
      }
    }
  const minX = Math.min(...surfaces.map((s) => s.x1)),
    maxX = Math.max(...surfaces.map((s) => s.x2));
  const minY = Math.min(...surfaces.map((s) => s.y)),
    maxY = Math.max(...surfaces.map((s) => s.y));
  const zone = { w: (maxX - minX) / WORLD.W, h: (maxY - minY) / WORLD.H };
  if (zone.w > GUIDE.zoneW[1] + 0.1) issues.push({ kind: 'zone', severity: 'warn', text: `Die Plattformen füllen ${pct(zone.w)} der Bildbreite – empfohlen ${pct(GUIDE.zoneW[0])}–${pct(GUIDE.zoneW[1])}, sonst bleibt wenig Platz zum Fliegen.` });
  if (surfaces.length > 1 && zone.w < GUIDE.zoneW[0] - 0.1) issues.push({ kind: 'zone', severity: 'warn', text: `Die Plattformen füllen nur ${pct(zone.w)} der Bildbreite (empfohlen ${pct(GUIDE.zoneW[0])}–${pct(GUIDE.zoneW[1])}).` });
  return { H, surfaces, mainId: main.id, reachable, issues, zone };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('de-DE');
const pct = (n: number) => Math.round(n * 100) + ' %';
