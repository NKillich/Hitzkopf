import { describe, expect, it } from 'vitest';
import { CRACKS, DEFAULT_STATS, WORLD } from '../shared/config';
import { boxTop, emptyMap, toSegments, type MapBox, type MapData } from '../shared/map';
import { subtractRect } from '../shared/boxes';
import { Game } from '../display/game/game';
import type { FighterInfo } from '../display/game/fighter';
import { BTN, type InputPacket } from '../shared/protocol';

// Feste Kästen, Risse (Runter-Angriff, Wand, wachsen) und der CPU-Bot

const char = (id: string) => ({ ...DEFAULT_STATS, id, name: id.toUpperCase() });
const info = (i: number, extra: Partial<FighterInfo> = {}): FighterInfo => ({ id: 'p' + i, name: 'P' + i, slot: i, color: '#fff', char: char('c' + i), ...extra });
const box = (id: string, x: number, y: number, w: number, h: number, extra: Partial<MapBox> = {}): MapBox => ({ id, x, y, w, h, top: 'pass', walls: true, virtual: false, ...extra });
const floor = { id: 'fl', a: { x: 0.05, y: 0.9 }, b: { x: 0.95, y: 0.9 }, type: 'solid' as const };
const mk = (extra: Partial<MapData>): MapData => ({ ...emptyMap('t'), lines: [floor], spawns: [{ x: 0.2, y: 0.85 }, { x: 0.8, y: 0.85 }], ...extra });
const game = (m: MapData, players = [info(0), info(1)]) => new Game(m, players, { lives: 3, timeLimit: 0 });
const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
const hold = (g: Game, id: string, p: InputPacket, n = 1) => {
  g.inputs.get(id)!.apply(p, g.frame);
  run(g, n);
};
const W = WORLD.W,
  H = WORLD.H;
/** Steckt die Figur in einem der Kästen? */
const inside = (g: Game, id: string) => {
  const f = g.fighters.find((q) => q.id === id)!;
  return g.solids.some((r) => f.x + f.w / 2 > r.x1 + 0.1 && f.x - f.w / 2 < r.x2 - 0.1 && f.y > r.y1 + 0.1 && f.y - f.h < r.y2 - 0.1);
};

describe('Feste Kästen', () => {
  it('Kasten mit Wänden hat immer eine feste Oberseite, ohne Wände bleibt sie durchlässig', () => {
    expect(boxTop(box('a', 0, 0, 0.1, 0.1))).toBe('solid');
    expect(boxTop(box('a', 0, 0, 0.1, 0.1, { walls: false }))).toBe('pass');
    const segs = toSegments(mk({ boxes: [box('k', 0.4, 0.6, 0.2, 0.3)] }));
    expect(segs.find((s) => s.id === 'k:t')!.type).toBe('solid');
  });

  it('auf dem Kasten nach unten drücken → fällt nicht hinein', () => {
    const g = game(mk({ boxes: [box('k', 0.4, 0.6, 0.2, 0.3)], spawns: [{ x: 0.5, y: 0.5 }, { x: 0.9, y: 0.85 }] }));
    run(g, 60);
    const f = g.fighters[0];
    expect(f.ground?.id).toBe('k:t');
    hold(g, 'p0', [0, 100, 0], 60);
    expect(f.ground?.id).toBe('k:t');
    expect(inside(g, 'p0')).toBe(false);
  });

  it('von unten gegen den Kasten springen → stößt sich den Kopf', () => {
    // Kasten schwebt knapp über dem Boden
    const g = game(mk({ boxes: [box('k', 0.4, 0.55, 0.2, 0.2)], spawns: [{ x: 0.5, y: 0.85 }, { x: 0.9, y: 0.85 }] }));
    run(g, 40);
    for (let i = 0; i < 6; i++) {
      hold(g, 'p0', [0, 0, BTN.JUMP], 1);
      hold(g, 'p0', [0, 0, 0], 12);
      expect(inside(g, 'p0')).toBe(false);
    }
  });

  it('gestapelte Kästen: man läuft nicht in den oberen hinein', () => {
    // unten breiter Kasten, darauf ein hoher schmaler (Foto vom Beamer)
    const g = game(mk({ boxes: [box('u', 0.3, 0.6, 0.5, 0.3), box('o', 0.55, 0.2, 0.2, 0.4)], spawns: [{ x: 0.35, y: 0.5 }, { x: 0.1, y: 0.85 }] }));
    run(g, 40);
    for (let i = 0; i < 120; i++) {
      hold(g, 'p0', [100, 0, 0], 1);
      expect(inside(g, 'p0')).toBe(false);
    }
    expect(g.fighters[0].x).toBeLessThanOrEqual(0.55 * W - g.fighters[0].w / 2 + 0.01);
  });

  it('wer im Kasten steckt (z. B. Spawn), wird hinausgeschoben – nach oben', () => {
    const g = game(mk({ boxes: [box('k', 0.4, 0.6, 0.2, 0.3)], spawns: [{ x: 0.5, y: 0.8 }, { x: 0.9, y: 0.85 }] }));
    run(g, 2);
    expect(inside(g, 'p0')).toBe(false);
    expect(g.fighters[0].y).toBeLessThanOrEqual(0.6 * H + 0.01);
  });

  it('Zufallseingaben auf einer Kasten-Map: niemand landet im Kasten', () => {
    const boxes = [box('u', 0.3, 0.6, 0.5, 0.3), box('o', 0.55, 0.2, 0.2, 0.4), box('s', 0.1, 0.45, 0.1, 0.1)];
    const g = game(mk({ boxes, spawns: [{ x: 0.35, y: 0.5 }, { x: 0.9, y: 0.85 }] }));
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const btns = [0, BTN.JUMP, BTN.ATTACK, BTN.SPECIAL, BTN.SHIELD];
    for (let i = 0; i < 4000; i++) {
      if (i % 6 === 0) {
        for (const id of ['p0', 'p1']) {
          g.inputs.get(id)!.apply([Math.round(rnd() * 200 - 100), Math.round(rnd() * 200 - 100), btns[Math.floor(rnd() * btns.length)]], g.frame);
        }
      }
      g.step();
      for (const f of g.fighters) if (f.alive && !f.grabbedBy) expect(inside(g, f.id)).toBe(false);
    }
  });

  it('Rechtecke abziehen: Teile überlappen sich nicht und ergeben die Restfläche', () => {
    const parts = subtractRect([0, 0, 10, 10], [3, 3, 6, 12]);
    const area = parts.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0);
    expect(area).toBe(100 - 3 * 7);
    expect(subtractRect([0, 0, 2, 2], [5, 5, 6, 6])).toEqual([[0, 0, 2, 2]]);
  });
});

describe('Risse', () => {
  it('normales (auch hohes) Springen und Landen macht keinen Riss', () => {
    const g = game(mk({ spawns: [{ x: 0.3, y: 0.2 }, { x: 0.8, y: 0.85 }] }));
    run(g, 120);
    for (let i = 0; i < 4; i++) {
      hold(g, 'p0', [0, 0, BTN.JUMP], 1);
      hold(g, 'p0', [0, 100, 0], 50);
    }
    expect(g.cracks.length).toBe(0);
  });

  it('Runter-Angriff am Boden reißt den Boden, mehrmals an die Stelle → Riss wächst', () => {
    const g = game(mk({}));
    run(g, 40);
    hold(g, 'p0', [0, 100, BTN.ATTACK], 1);
    hold(g, 'p0', [0, 0, 0], 40);
    expect(g.cracks.length).toBe(1);
    expect(g.cracks[0].ny).toBe(-1);
    expect(g.cracks[0].level).toBe(1);
    for (let i = 0; i < 5; i++) {
      hold(g, 'p0', [0, 100, BTN.ATTACK], 1);
      hold(g, 'p0', [0, 0, 0], 40);
    }
    expect(g.cracks.length).toBe(1);
    expect(g.cracks[0].level).toBe(CRACKS.maxLevel);
    run(g, CRACKS.life + 5);
    expect(g.cracks.length).toBe(0);
  });

  it('Stampfer aus der Luft reißt den Boden', () => {
    const g = game(mk({}));
    run(g, 40);
    hold(g, 'p0', [0, 0, BTN.JUMP], 1);
    hold(g, 'p0', [0, 0, 0], 6);
    hold(g, 'p0', [0, 100, BTN.ATTACK], 1);
    hold(g, 'p0', [0, 100, 0], 60);
    expect(g.cracks.length).toBe(1);
  });

  it('Schlag gegen eine Wand reißt die Wand (senkrecht)', () => {
    // Kasten rechts neben dem Spieler
    const g = game(mk({ boxes: [box('k', 0.3, 0.5, 0.2, 0.4)], spawns: [{ x: 0.28, y: 0.85 }, { x: 0.9, y: 0.85 }] }));
    run(g, 40);
    hold(g, 'p0', [100, 0, 0], 20);
    hold(g, 'p0', [0, 0, 0], 10);
    g.fighters[0].facing = 1;
    hold(g, 'p0', [0, 0, BTN.ATTACK], 1);
    hold(g, 'p0', [0, 0, 0], 30);
    expect(g.cracks.length).toBe(1);
    expect(g.cracks[0].nx).toBe(-1);
    expect(g.cracks[0].x).toBeCloseTo(0.3 * W, 3);
  });

  it('Schlag in die Luft (ohne Wand/Boden) macht keinen Riss', () => {
    const g = game(mk({}));
    run(g, 40);
    hold(g, 'p0', [0, 0, BTN.ATTACK], 1);
    hold(g, 'p0', [0, 0, 0], 30);
    expect(g.cracks.length).toBe(0);
  });

  it('Riss-Stufe bleibt bei höchstens 4, andere Stelle = neuer Riss', () => {
    const g = game(mk({}));
    for (let i = 0; i < 8; i++) g.addCrack(100, 200, 0, -1, i);
    expect(g.cracks.length).toBe(1);
    expect(g.cracks[0].level).toBe(CRACKS.maxLevel);
    g.addCrack(140, 200, 0, -1, 9);
    g.addCrack(100, 200, -1, 0, 9);
    expect(g.cracks.length).toBe(3);
  });
});

describe('CPU-Bot', () => {
  const near = (g: Game) => {
    const [a, b] = g.fighters;
    return Math.hypot(a.x - b.x, a.y - b.y) < 30;
  };

  it('springt über eine Lücke zum stillstehenden Gegner', () => {
    const lines = [
      { id: 'l', a: { x: 0.05, y: 0.8 }, b: { x: 0.4, y: 0.8 }, type: 'solid' as const },
      { id: 'r', a: { x: 0.55, y: 0.8 }, b: { x: 0.95, y: 0.8 }, type: 'solid' as const },
    ];
    const g = game({ ...emptyMap('t'), lines, spawns: [{ x: 0.2, y: 0.7 }, { x: 0.8, y: 0.7 }] }, [info(0), info(1, { bot: 'cpu' })]);
    let reached = false;
    for (let i = 0; i < 900 && !reached; i++) {
      g.step();
      reached = near(g);
    }
    expect(reached).toBe(true);
  });

  it('kommt auf einen Kasten zum Gegner hoch', () => {
    const g = game(mk({ boxes: [box('k', 0.45, 0.72, 0.2, 0.18)], spawns: [{ x: 0.55, y: 0.6 }, { x: 0.15, y: 0.85 }] }), [info(0), info(1, { bot: 'cpu' })]);
    let reached = false;
    for (let i = 0; i < 900 && !reached; i++) {
      g.step();
      reached = near(g);
    }
    expect(reached).toBe(true);
  });

  it('greift an, wenn man stehen bleibt', () => {
    const g = game(mk({ spawns: [{ x: 0.3, y: 0.85 }, { x: 0.7, y: 0.85 }] }), [info(0), info(1, { bot: 'cpu' })]);
    run(g, 600);
    expect(g.fighters[0].pct).toBeGreaterThan(10);
  });
});
