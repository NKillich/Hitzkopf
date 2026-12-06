import { describe, expect, it } from 'vitest';
import { DEFAULT_STATS, RULES } from '../shared/config';
import {
  AUTO_LAVA,
  fanAccel,
  fanActive,
  HAZ_LIMITS,
  lavaLevel,
  moverFactor,
  sanitizeFans,
  sanitizeLava,
  sanitizeMover,
  sanitizePortals,
  sanitizeSaws,
  sawPoint,
} from '../shared/hazards';
import { emptyMap, sanitizeMap, toSegments, type MapBox, type MapData } from '../shared/map';
import { Game, type GameOptions } from '../display/game/game';

const char = { ...DEFAULT_STATS, id: 'c', name: 'C' };
const floor = { id: 'fl', a: { x: 0.05, y: 0.9 }, b: { x: 0.95, y: 0.9 }, type: 'solid' as const };
const mapWith = (extra: Partial<MapData>, spawn = { x: 0.5, y: 0.85 }): MapData => ({ ...emptyMap('t'), lines: [floor], spawns: [spawn], ...extra });
const game = (map: MapData, opts: Partial<GameOptions> = {}) =>
  new Game(map, [{ id: 'p', name: 'P', slot: 0, color: '#fff', char }], { lives: 3, timeLimit: 0, ...opts });
const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};

describe('Zeitfunktionen', () => {
  it('bewegte Plattform pendelt zwischen 0 und 1', () => {
    const m = { dx: 0.1, dy: 0, period: 4 };
    expect(moverFactor(m, 0)).toBeCloseTo(0);
    expect(moverFactor(m, 2)).toBeCloseTo(1);
    expect(moverFactor(m, 4)).toBeCloseTo(0);
  });

  it('Säge fährt hin und zurück, steht bei Tempo 0', () => {
    const saw = { id: 's', a: { x: 0.2, y: 0.5 }, b: { x: 0.6, y: 0.5 }, speed: 4, r: 1 };
    const p0 = sawPoint(saw, 0, 18, 480, 270);
    expect(p0.x).toBeCloseTo(0.2 * 480);
    const T = (2 * 0.4 * 480) / (4 * 18);
    expect(sawPoint(saw, T / 2, 18, 480, 270).x).toBeCloseTo(0.6 * 480, 0);
    expect(sawPoint(saw, T, 18, 480, 270).x).toBeCloseTo(0.2 * 480, 0);
    expect(sawPoint({ ...saw, speed: 0 }, 5, 18, 480, 270).x).toBeCloseTo(0.2 * 480);
  });

  it('Turbine: immer an oder im Takt', () => {
    const f = { id: 'f', x: 0, y: 0, w: 0.1, h: 0.1, dir: 'up' as const, power: 2, on: 3, off: 2 };
    expect(fanActive(f, 1)).toBe(true);
    expect(fanActive(f, 3.5)).toBe(false);
    expect(fanActive(f, 5.5)).toBe(true);
    expect(fanActive({ ...f, off: 0 }, 3.5)).toBe(true);
    expect(fanAccel(3)).toBeGreaterThan(fanAccel(1));
    expect(fanAccel(1)).toBeGreaterThan(0.3); // stärker als die Schwerkraft
  });

  it('Lava steigt: langsam immer, plötzlich erst im Sudden Death', () => {
    expect(lavaLevel({ y: 0.9, rise: 'off' }, 100, 10)).toBe(0.9);
    expect(lavaLevel({ y: 0.9, rise: 'slow' }, 50, null)).toBeLessThan(0.9);
    expect(lavaLevel({ y: 0.9, rise: 'sudden' }, 50, null)).toBe(0.9);
    expect(lavaLevel({ y: 0.9, rise: 'sudden' }, 40, 10)).toBeLessThan(0.9);
    expect(lavaLevel({ y: 0.9, rise: 'slow' }, 1e6, null)).toBeGreaterThan(0.1); // nie ganz oben
  });
});

describe('Bereinigen', () => {
  it('Werte werden begrenzt, Unsinn ignoriert', () => {
    expect(sanitizeLava(null)).toBe(null);
    expect(sanitizeLava({ y: 5, rise: 'quatsch' })).toEqual({ y: 1.2, rise: 'off' });
    const saws = sanitizeSaws([{ id: 'a b', speed: 99, r: 0 }, 7]);
    expect(saws).toHaveLength(2);
    expect(saws[0].speed).toBe(HAZ_LIMITS.sawSpeed.max);
    expect(saws[0].r).toBe(HAZ_LIMITS.sawR.min);
    expect(saws[0].id).toBe('saw0'); // ungültige ID wird ersetzt
    const fans = sanitizeFans([{ x: 0.9, w: 5, dir: 'schräg', power: 9 }]);
    expect(fans[0].dir).toBe('up');
    expect(fans[0].power).toBe(3);
    expect(fans[0].x + fans[0].w).toBeLessThanOrEqual(1);
    expect(sanitizePortals(new Array(9).fill({}))).toHaveLength(4);
    expect(sanitizeMover({ dx: 0, dy: 0 })).toBeUndefined();
    expect(sanitizeMover({ dx: 3, dy: 0, period: 1 })).toEqual({ dx: 1, dy: 0, period: HAZ_LIMITS.period.min });
  });

  it('nur virtuelle Kästen dürfen sich bewegen, bewegte haben keine Wände', () => {
    const m = sanitizeMap({
      name: 'x',
      lines: [],
      boxes: [
        { id: 'a', x: 0.2, y: 0.5, w: 0.1, h: 0.05, virtual: false, move: { dx: 0.1, dy: 0, period: 5 } },
        { id: 'b', x: 0.4, y: 0.5, w: 0.1, h: 0.05, virtual: true, walls: true, move: { dx: 0.1, dy: 0, period: 5 } },
      ],
    })!;
    expect(m.boxes[0].move).toBeUndefined();
    expect(m.boxes[1].move).toBeDefined();
    expect(m.boxes[1].walls).toBe(false);
    const segs = toSegments(m);
    expect(segs.find((s) => s.id === 'b:t')?.moving).toBe(true);
    expect(segs.some((s) => s.id === 'b:l')).toBe(false);
    expect(sanitizeMap({ name: 'alt', lines: [] })!.saws).toEqual([]);
  });
});

describe('Spiel: Gefahren', () => {
  it('Lava verbrennt und schleudert nach oben', () => {
    const g = game(mapWith({ lava: { y: 0.6, rise: 'off' } }));
    run(g, 5);
    const f = g.fighters[0];
    expect(f.pct).toBeGreaterThan(0);
    expect(f.hitstun).toBeGreaterThan(0);
    expect(f.lvy).toBeLessThan(0);
    expect(g.lavaY).toBeCloseTo(0.6 * 270);
  });

  it('Lava ist unter invulnerablen Figuren harmlos (Respawn)', () => {
    const g = game(mapWith({ lava: { y: 0.6, rise: 'off' } }));
    g.fighters[0].invuln = 30;
    run(g, 5);
    expect(g.fighters[0].pct).toBe(0);
  });

  it('Säge trifft', () => {
    const sawPos = { x: 0.5, y: 0.85 - 9 / 270 };
    const g = game(mapWith({ saws: [{ id: 's', a: sawPos, b: sawPos, speed: 0, r: 1.5 }] }));
    run(g, 6);
    const f = g.fighters[0];
    expect(f.pct).toBeGreaterThan(0);
    expect(f.hazardCd).toBeGreaterThan(0);
  });

  it('Treffer durch Gefahren wiederholen sich nicht jeden Frame', () => {
    const g = game(mapWith({ lava: { y: 0.6, rise: 'off' } }));
    run(g, 2);
    const first = g.fighters[0].pct;
    run(g, 5);
    expect(g.fighters[0].pct).toBe(first);
  });

  it('Turbine hebt eine stehende Figur hoch', () => {
    const fan = { id: 'f', x: 0.45, y: 0.3, w: 0.1, h: 0.6, dir: 'up' as const, power: 3, on: 1, off: 0 };
    const g = game(mapWith({ fans: [fan] }));
    run(g, 5);
    const f = g.fighters[0];
    expect(f.ground).toBe(null);
    run(g, 40);
    expect(f.y).toBeLessThan(0.85 * 270 - 20);
  });

  it('Turbine im Aus-Takt wirkt nicht', () => {
    const fan = { id: 'f', x: 0.45, y: 0.3, w: 0.1, h: 0.6, dir: 'up' as const, power: 3, on: 1, off: 100 };
    const g = game(mapWith({ fans: [fan] }));
    run(g, 120); // nach 1 s ist die Turbine aus
    const y = g.fighters[0].y;
    run(g, 30);
    expect(g.fighters[0].y).toBeCloseTo(y, 0);
  });

  it('Portal bringt die Figur zum anderen Ende, mit Sperre gegen Zurückspringen', () => {
    const por = { id: 'p', a: { x: 0.5, y: 0.8 }, b: { x: 0.2, y: 0.3 } };
    const g = game(mapWith({ portals: [por] }, { x: 0.5, y: 0.8 }));
    run(g, 2);
    const f = g.fighters[0];
    expect(Math.abs(f.x - 0.2 * 480)).toBeLessThan(10);
    expect(f.portalCd).toBeGreaterThan(0);
    run(g, 10);
    expect(Math.abs(f.x - 0.2 * 480)).toBeLessThan(15); // nicht sofort wieder zurück
  });

  it('bewegte Plattform nimmt die Figur mit', () => {
    const box: MapBox = { id: 'm', x: 0.3, y: 0.7, w: 0.3, h: 0.03, top: 'solid', walls: false, virtual: true, move: { dx: 0.2, dy: 0, period: 4 } };
    const g = game({ ...emptyMap('t'), boxes: [box], spawns: [{ x: 0.45, y: 0.65 }] });
    run(g, 30);
    const f = g.fighters[0];
    expect(f.ground?.id).toBe('m:t');
    const x0 = f.x;
    run(g, 60);
    expect(f.ground?.id).toBe('m:t');
    expect(f.x).toBeGreaterThan(x0 + 5);
    expect(g.moverOffset('m')!.x).toBeGreaterThan(0);
  });
});

describe('Sudden Death', () => {
  const frames = (s: number) => Math.round(s * 60);

  it('startet in der letzten Minute: Prozent hoch, Lava von unten', () => {
    const g = game(mapWith({}), { timeLimit: 120 });
    run(g, frames(59));
    expect(g.suddenDeath).toBe(false);
    run(g, frames(2));
    expect(g.suddenDeath).toBe(true);
    expect(g.fighters[0].pct).toBeGreaterThanOrEqual(RULES.suddenPct);
    run(g, 5);
    expect(g.lavaY).not.toBe(null);
    expect(g.lavaY!).toBeGreaterThan(0.9 * 270); // beginnt unter dem Boden
    expect(AUTO_LAVA.rise).toBe('sudden');
  });

  it('gibt es nicht bei kurzem Limit, ohne Limit oder wenn abgeschaltet', () => {
    const kurz = game(mapWith({}), { timeLimit: 60 });
    run(kurz, frames(30));
    expect(kurz.suddenDeath).toBe(false);
    const ohne = game(mapWith({}), { timeLimit: 0 });
    run(ohne, frames(30));
    expect(ohne.suddenDeath).toBe(false);
    const aus = game(mapWith({}), { timeLimit: 120, sudden: false });
    run(aus, frames(100));
    expect(aus.suddenDeath).toBe(false);
  });

  it('eigene Lava mit „steigt im Sudden Death“ steigt erst dann', () => {
    const g = game(mapWith({ lava: { y: 0.95, rise: 'sudden' } }), { timeLimit: 120 });
    run(g, frames(30));
    expect(g.lavaY).toBeCloseTo(0.95 * 270);
    run(g, frames(80));
    expect(g.lavaY!).toBeLessThan(0.95 * 270);
  });
});
