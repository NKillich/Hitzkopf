import { describe, expect, it } from 'vitest';
import { analyzeMap, GUIDE, maxRiseH, reachH, surfacesOf, unitH } from '../shared/analyze';
import { DEFAULT_STATS } from '../shared/config';
import { moveBox, resizeBox } from '../shared/boxes';
import { DEFAULT_GEN, generate, withoutGenerated } from '../shared/generate';
import { applyHudPreset, DEFAULT_HUD, HUD_BASE, HUD_SCALE, hudRects, sanitizeHud } from '../shared/hud';
import { emptyMap, sanitizeMap, toSegments, type MapBox, type MapData } from '../shared/map';
import { BTN } from '../shared/protocol';
import { Game } from '../display/game/game';

const box = (id: string, x: number, y: number, w: number, h: number, extra: Partial<MapBox> = {}): MapBox => ({
  id,
  x,
  y,
  w,
  h,
  top: 'pass',
  walls: true,
  virtual: false,
  ...extra,
});
const mapWith = (boxes: MapBox[], extra: Partial<MapData> = {}): MapData => ({ ...emptyMap('t'), boxes, ...extra });
const H = unitH(1);
const NX = (px: number) => px / 480;
const NY = (px: number) => px / 270;

describe('Kästen', () => {
  it('ergeben Oberseite und zwei Wände', () => {
    const segs = toSegments(mapWith([box('b1', 0.3, 0.5, 0.2, 0.1)]));
    expect(segs.find((s) => s.id === 'b1:t')?.kind).toBe('floor');
    expect(segs.find((s) => s.id === 'b1:l')?.kind).toBe('wall');
    expect(segs.find((s) => s.id === 'b1:r')?.kind).toBe('wall');
  });

  it('ohne Wände nur die Oberseite', () => {
    const segs = toSegments(mapWith([box('b1', 0.3, 0.5, 0.2, 0.1, { walls: false })]));
    expect(segs).toHaveLength(1);
  });

  it('werden beim Laden bereinigt', () => {
    const m = sanitizeMap({ name: 'x', lines: [], boxes: [{ id: 'a', x: 2, y: -1, w: 9, h: 'x', top: 'solid', virtual: 1 }, null] });
    expect(m!.boxes).toHaveLength(2);
    expect(m!.boxes[0].x).toBe(1);
    expect(m!.boxes[0].top).toBe('solid');
    expect(m!.boxes[0].virtual).toBe(false); // nur echtes true zählt
    expect(sanitizeMap({ name: 'alt', lines: [] })!.boxes).toEqual([]); // ältere Maps ohne Kästen
  });

  it('man steht auf dem Kasten und springt von der Seitenwand ab', () => {
    const map = mapWith([box('f', 0.05, 0.9, 0.9, 0.05, { walls: false }), box('w', 0.5, 0.3, 0.05, 0.55)], { spawns: [{ x: 0.47, y: 0.4 }] });
    const g = new Game(map, [{ id: 'p', name: 'P', slot: 0, color: '#fff', char: { ...DEFAULT_STATS, id: 'c', name: 'C' } }], { lives: 3, timeLimit: 0 });
    const f = g.fighters[0];
    const inp = g.inputs.get('p')!;
    inp.apply([100, 0, 0], g.frame);
    for (let i = 0; i < 30; i++) g.step();
    expect(f.wallSide).toBe(1);
    inp.apply([100, 0, BTN.JUMP], g.frame);
    g.step();
    expect(f.wallJumps).toBe(1);
  });
});

describe('Sprungweite', () => {
  it('nimmt mit der Höhe ab, ganz oben unerreichbar', () => {
    const a = reachH(0)!,
      b = reachH(3)!,
      c = reachH(4.5)!;
    expect(a).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(c);
    expect(reachH(5.5)).toBe(null);
    expect(reachH(9)).toBe(null);
    expect(reachH(-4)!).toBeGreaterThan(a); // nach unten kommt man weiter
  });

  it('maximale Sprunghöhe passt zu Sprung + Doppelsprung', () => {
    const rise = maxRiseH();
    expect(rise).toBeGreaterThan(4.5);
    expect(rise).toBeLessThan(6.5);
  });

  it('Ebenen-Abstände der Empfehlung (2,5–4 H) sind immer erreichbar', () => {
    expect(reachH(GUIDE.levelMax)).not.toBe(null);
    expect(reachH(GUIDE.levelMax)!).toBeGreaterThan(2);
  });
});

describe('Analyse', () => {
  const main = box('m', NX(144), NY(190), NX(9 * H), NY(0.3 * H), { walls: false });

  it('Plattform in Reichweite ist erreichbar, zu weit entfernte nicht', () => {
    const near = box('n', NX(144 + 9 * H + 2 * H), NY(190 - 3 * H), NX(4 * H), NY(0.3 * H), { walls: false });
    const far = box('f', NX(144 + 9 * H + 24 * H), NY(190), NX(4 * H), NY(0.3 * H), { walls: false });
    const a = analyzeMap(mapWith([main, near, far]));
    expect(a.mainId).toBe('m');
    expect(a.reachable.has('n')).toBe(true);
    expect(a.reachable.has('f')).toBe(false);
    expect(a.issues.some((i) => i.kind === 'unreachable' && i.surface === 'f')).toBe(true);
  });

  it('meldet fehlende Hauptplattform und zu hohe Plattformen', () => {
    const small = box('s', 0.4, 0.7, NX(4 * H), NY(0.3 * H), { walls: false });
    const high = box('h', 0.4, NY(190 - 12 * H), NX(4 * H), NY(0.3 * H), { walls: false });
    const a = analyzeMap(mapWith([small, high]));
    expect(a.issues.some((i) => i.kind === 'noMain')).toBe(true);
    expect(a.issues.some((i) => i.kind === 'unreachable' && i.text.includes('zu hoch'))).toBe(true);
  });

  it('leere Map', () => {
    expect(analyzeMap(emptyMap()).issues[0].kind).toBe('empty');
  });

  it('Breiten werden in H angegeben', () => {
    const s = surfacesOf(mapWith([box('m', 0.2, 0.7, NX(10 * H), NY(5))]));
    expect(s[0].wH).toBeCloseTo(10, 5);
  });

  it('Weltmaßstab verschiebt die Maße (H wächst mit dem Maßstab)', () => {
    expect(unitH(0.5)).toBe(unitH(1) / 2);
  });
});

describe('Generator', () => {
  const pos = (m: MapData) => m.boxes.map((b) => [b.x, b.y, b.w].map((v) => Math.round(v * 1000)).join(',')).sort();

  it('erzeugt aus einer leeren Map eine spielbare Map', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = generate(emptyMap(), { ...DEFAULT_GEN, total: 4, seed });
      const a = analyzeMap(m);
      expect(a.surfaces.length).toBe(4);
      expect(a.surfaces.some((s) => s.wH >= GUIDE.mainMin)).toBe(true);
      expect(a.issues.filter((i) => i.severity === 'bad')).toEqual([]);
      for (const b of m.boxes) {
        expect(b.virtual).toBe(true);
        expect(b.gen).toBe(true);
        expect(b.x).toBeGreaterThanOrEqual(0.13);
        expect(b.x + b.w).toBeLessThanOrEqual(0.87);
      }
    }
  });

  it('gleicher Seed = gleiche Map, anderer Seed = andere', () => {
    const a = generate(emptyMap(), { ...DEFAULT_GEN, seed: 7 });
    const b = generate(emptyMap(), { ...DEFAULT_GEN, seed: 7 });
    const c = generate(emptyMap(), { ...DEFAULT_GEN, seed: 8 });
    expect(pos(a)).toEqual(pos(b));
    expect(pos(a)).not.toEqual(pos(c));
  });

  it('echte Objekte bleiben, frühere Erzeugte werden ersetzt', () => {
    const real = box('r', 0.35, 0.7, NX(9 * H), NY(10));
    const once = generate(mapWith([real]), { ...DEFAULT_GEN, total: 4, seed: 3 });
    const twice = generate(once, { ...DEFAULT_GEN, total: 4, seed: 9 });
    expect(twice.boxes.filter((b) => !b.gen)).toEqual([real]);
    expect(twice.boxes.length).toBe(once.boxes.length);
    expect(withoutGenerated(twice).boxes).toEqual([real]);
  });

  it('verbindet ein nicht erreichbares echtes Objekt mit einem Trittstein', () => {
    const main = box('m', 0.22, 0.7, 0.28, NY(10), { walls: false });
    const far = box('f', 0.88, 0.7, 0.06, NY(10), { walls: false });
    expect(analyzeMap(mapWith([main, far])).reachable.has('f')).toBe(false);
    let ok = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const m = generate(mapWith([main, far]), { ...DEFAULT_GEN, total: 3, seed });
      if (analyzeMap(m).reachable.has('f')) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(4);
  });

  it('Vorlage „Nur Haupt“ erzeugt nur die Hauptplattform', () => {
    const m = generate(emptyMap(), { ...DEFAULT_GEN, template: 'final', total: 6 });
    expect(m.boxes).toHaveLength(1);
    expect(m.boxes[0].top).toBe('solid');
  });

  it('Vorlage „Etagen“ erzeugt Hauptplattform plus drei', () => {
    const m = generate(emptyMap(), { ...DEFAULT_GEN, template: 'etagen', total: 4, seed: 2 });
    expect(m.boxes).toHaveLength(4);
    expect(analyzeMap(m).issues.filter((i) => i.severity === 'bad')).toEqual([]);
  });
});

describe('Kasten bearbeiten', () => {
  it('Verschieben bleibt im Bild', () => {
    const b = box('b', 0.8, 0.8, 0.15, 0.1);
    moveBox(b, 0.5, 0.5);
    expect(b.x + b.w).toBeLessThanOrEqual(1);
    expect(b.y + b.h).toBeLessThanOrEqual(1);
    moveBox(b, -5, -5);
    expect(b.x).toBe(0);
    expect(b.y).toBe(0);
  });

  it('Größe ändern: gegenüberliegende Seite bleibt, Mindestgröße', () => {
    const b = box('b', 0.2, 0.3, 0.2, 0.1);
    resizeBox(b, 'r', 0.1, 0);
    expect(b.x).toBeCloseTo(0.2);
    expect(b.w).toBeCloseTo(0.3);
    resizeBox(b, 'tl', 0.05, 0.02);
    expect(b.x + b.w).toBeCloseTo(0.5);
    expect(b.y + b.h).toBeCloseTo(0.4);
    resizeBox(b, 'l', 5, 0); // über die rechte Kante hinaus ziehen
    expect(b.w).toBeGreaterThan(0);
    expect(b.x + b.w).toBeCloseTo(0.5);
  });
});

describe('HUD', () => {
  it('Standard: Reihe unten, zentriert', () => {
    const r = hudRects(DEFAULT_HUD, [0, 1, 2, 3]);
    expect(r).toHaveLength(4);
    expect(r[0].y).toBeGreaterThan(1080 - HUD_BASE.h - 40);
    expect(r[0].x).toBeGreaterThan(0);
    expect(r[3].x + r[3].w).toBeLessThan(1920);
    expect(Math.abs(r[0].x + (1920 - (r[3].x + r[3].w)) - r[0].x * 2)).toBeLessThan(1);
  });

  it('eigene Position wird übernommen und im Bild gehalten', () => {
    const hud = sanitizeHud({ size: 0.5, pos: [{ x: 0.5, y: 0.1 }, { x: 5, y: 5 }, null, null] });
    const r = hudRects(hud, [0, 1]);
    expect(r[0].x).toBeCloseTo(960);
    expect(r[0].y).toBeCloseTo(108);
    expect(r[1].x + r[1].w).toBeLessThanOrEqual(1920);
    expect(r[1].y + r[1].h).toBeLessThanOrEqual(1080);
  });

  it('sanitizeHud begrenzt Größe und ignoriert Unsinn', () => {
    expect(sanitizeHud({ size: 9 }).size).toBe(HUD_SCALE.max);
    expect(sanitizeHud({ size: 0.01 }).size).toBe(HUD_SCALE.min);
    expect(sanitizeHud({ size: 'x' }).size).toBe(DEFAULT_HUD.size);
    expect(sanitizeHud({ pos: ['a', { x: 'q' }] }).pos).toEqual([null, null, null, null]);
  });
});

describe('HUD feste Positionen', () => {
  it('Ecken: vier feste Positionen innerhalb des Bildes', () => {
    const hud = applyHudPreset({ ...DEFAULT_HUD, size: 0.5 }, 'ecken');
    const r = hudRects(hud, [0, 1, 2, 3]);
    for (const c of r) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(1920);
      expect(c.y + c.h).toBeLessThanOrEqual(1080);
    }
    expect(r[0].x).toBeLessThan(100);
    expect(r[1].x).toBeGreaterThan(1500);
    expect(r[2].y).toBeGreaterThan(800);
  });

  it('Oben: Reihe am oberen Rand; Unten setzt zurück', () => {
    const top = applyHudPreset({ ...DEFAULT_HUD, size: 0.7 }, 'oben');
    expect(hudRects(top, [0, 1, 2, 3])[0].y).toBeLessThan(60);
    expect(applyHudPreset(top, 'unten').pos).toEqual([null, null, null, null]);
  });

  it('Größe ist stufenlos', () => {
    expect(sanitizeHud({ size: 0.63 }).size).toBeCloseTo(0.63);
  });
});
