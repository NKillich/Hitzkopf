import { describe, expect, it } from 'vitest';
import { DEFAULT_STATS, STAINS, type CharacterStats } from '../shared/config';
import { emptyMap, type MapData } from '../shared/map';
import { Game } from '../display/game/game';
import { normalizeCharacter } from '../common/figure';

const kid: CharacterStats = {
  ...DEFAULT_STATS,
  id: 'ketchupkid',
  name: 'KID',
  projectile: 'hotdog',
  weapon: { kind: 'ketchup', moves: { smash: { damage: 15, hitbox: { w: 22 } } } },
};
const plain: CharacterStats = { ...DEFAULT_STATS, id: 'p', name: 'P' };
const floor = { id: 'fl', a: { x: 0.05, y: 0.9 }, b: { x: 0.95, y: 0.9 }, type: 'solid' as const };
const map = (extra: Partial<MapData> = {}): MapData => ({ ...emptyMap('t'), lines: [floor], spawns: [{ x: 0.3, y: 0.85 }], ...extra });
const mk = (m: MapData) => new Game(m, [{ id: 'k', name: 'K', slot: 0, color: '#fff', char: kid }], { lives: 3, timeLimit: 0 });
const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};

describe('Waffen-Gerüst', () => {
  it('Werte der Waffe überschreiben die Standard-Moves, Rest bleibt', () => {
    const g = mk(map());
    const f = g.fighters[0];
    expect(f.moveDef('smash').damage).toBe(15);
    expect(f.moveDef('smash').hitbox.w).toBe(22);
    expect(f.moveDef('smash').hitbox.h).toBeGreaterThan(0); // Höhe aus dem Standard
    const g2 = new Game(map(), [{ id: 'p', name: 'P', slot: 0, color: '#fff', char: plain }], { lives: 3, timeLimit: 0 });
    expect(g2.fighters[0].moveDef('smash').damage).toBe(14);
  });

  it('character.json: weapon bleibt beim Laden erhalten', () => {
    const c = normalizeCharacter({ id: 'x', name: 'x', weapon: { kind: 'ketchup' } });
    expect(c.weapon?.kind).toBe('ketchup');
  });
});

describe('Hot Dog und Flecken', () => {
  it('zerplatzt am Boden und hinterlässt Ketchup und Gurke', () => {
    const g = mk(map());
    run(g, 20);
    g.fighters[0].facing = 1;
    g.fighters[0].specialCd = 0;
    // Hot Dog direkt abfeuern
    g.projectiles.push({ kind: 'hotdog', owner: g.fighters[0], x: 200, y: 200, vx: 1, vy: 2, dir: 1, t: 0, life: 90, w: 12, h: 6, dead: false });
    run(g, 40);
    expect(g.projectiles.length).toBe(0);
    expect(g.stains.some((s) => s.kind === 'ketchup' && s.surface === 'floor')).toBe(true);
    expect(g.stains.some((s) => s.kind === 'gherkin')).toBe(true);
    expect(g.events.some((e) => e.type === 'splat')).toBe(true);
  });

  it('klebt an einer Wand (Kasten mit Wänden)', () => {
    const box = { id: 'b', x: 0.6, y: 0.4, w: 0.1, h: 0.5, top: 'solid' as const, walls: true, virtual: false };
    const g = mk(map({ boxes: [box] }));
    g.projectiles.push({ kind: 'hotdog', owner: g.fighters[0], x: 250, y: 150, vx: 3, vy: 0, dir: 1, t: 0, life: 90, w: 12, h: 6, dead: false });
    run(g, 40);
    expect(g.stains.some((s) => s.surface === 'wall' && s.side === 1)).toBe(true);
  });

  it('Flecken verschwinden nach 20 s und sind begrenzt', () => {
    const g = mk(map());
    for (let i = 0; i < 6; i++) {
      g.projectiles.push({ kind: 'hotdog', owner: g.fighters[0], x: 150 + i * 5, y: 200, vx: 0.2, vy: 2, dir: 1, t: 0, life: 90, w: 12, h: 6, dead: false });
      run(g, 30);
    }
    expect(g.stains.length).toBeGreaterThan(0);
    expect(g.stains.length).toBeLessThanOrEqual(STAINS.max);
    run(g, STAINS.life + 10);
    expect(g.stains.length).toBe(0);
  });

  it('Feuerball ohne Splat hinterlässt nichts', () => {
    const g = mk(map());
    g.projectiles.push({ kind: 'feuerball', owner: g.fighters[0], x: 200, y: 200, vx: 0, vy: 3, dir: 1, t: 0, life: 90, w: 8, h: 8, dead: false });
    run(g, 40);
    expect(g.stains.length).toBe(0);
  });
});
