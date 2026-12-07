import { describe, expect, it } from 'vitest';
import { CRACKS, DEFAULT_STATS, STAINS, type SplatterMode } from '../shared/config';
import { emptyMap, type MapData } from '../shared/map';
import { Game } from '../display/game/game';
import { PlayerInput } from '../display/game/input';
import { BTN } from '../shared/protocol';

const char = { ...DEFAULT_STATS, id: 'c', name: 'C' };
const floor = { id: 'fl', a: { x: 0.05, y: 0.9 }, b: { x: 0.95, y: 0.9 }, type: 'solid' as const };
const map = (extra: Partial<MapData> = {}): MapData => ({ ...emptyMap('t'), lines: [floor], spawns: [{ x: 0.485, y: 0.85 }, { x: 0.515, y: 0.85 }], ...extra });
const two = (m: MapData, splatter?: SplatterMode) =>
  new Game(
    m,
    [
      { id: 'a', name: 'A', slot: 0, color: '#fff', char },
      { id: 'b', name: 'B', slot: 1, color: '#f0f', char },
    ],
    { lives: 3, timeLimit: 0, splatter },
  );
const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
/** A schlägt B (Jab) */
function hit(g: Game) {
  run(g, 30);
  const [a] = g.fighters;
  a.facing = 1;
  const inp = g.inputs.get('a') as PlayerInput;
  inp.apply([0, 0, BTN.ATTACK], g.frame);
  run(g, 1);
  inp.apply([0, 0, 0], g.frame);
  run(g, 20);
}

describe('Spritzer', () => {
  it('Treffer hinterlassen Blut am Boden (Standard)', () => {
    const g = two(map());
    hit(g);
    expect(g.fighters[1].pct).toBeGreaterThan(0);
    expect(g.stains.some((s) => s.kind === 'blood' && s.surface === 'floor')).toBe(true);
  });

  it('Ketchup-Modus färbt die Flecken um, Aus lässt sie weg', () => {
    const k = two(map(), 'ketchup');
    hit(k);
    expect(k.stains.some((s) => s.kind === 'ketchup')).toBe(true);
    expect(k.stains.some((s) => s.kind === 'blood')).toBe(false);
    const off = two(map(), 'off');
    hit(off);
    expect(off.fighters[1].pct).toBeGreaterThan(0);
    expect(off.stains.length).toBe(0);
  });

  it('Hot Dog macht auch bei „Aus“ Ketchup-Flecken', () => {
    const g = two(map(), 'off');
    run(g, 120);
    const a = g.fighters[0];
    g.projectiles.push({ kind: 'hotdog', owner: a, x: 200, y: 200, vx: 0, vy: 3, dir: 1, t: 0, life: 90, w: 12, h: 6, dead: false });
    run(g, 40);
    expect(g.stains.some((s) => s.kind === 'ketchup')).toBe(true);
  });

  it('Flecken bleiben begrenzt', () => {
    expect(STAINS.max).toBeGreaterThanOrEqual(36);
  });
});

describe('Risse', () => {
  it('harte Landung reißt die Plattform an, Risse verschwinden wieder', () => {
    const g = two(map());
    run(g, 120);
    const f = g.fighters[0];
    f.y = 100;
    f.vy = 6;
    f.ground = null;
    run(g, 60);
    expect(g.cracks.length).toBeGreaterThan(0);
    expect(g.cracks.length).toBeLessThanOrEqual(CRACKS.max);
    run(g, CRACKS.life + 5);
    expect(g.cracks.length).toBe(0);
  });
});
