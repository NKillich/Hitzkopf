import { describe, expect, it } from 'vitest';
import { DEFAULT_STATS, PHYS } from '../shared/config';
import { resolveSpawns, toSegments, type MapData } from '../shared/map';
import { BTN } from '../shared/protocol';
import { Game } from '../display/game/game';

const char = (id: string) => ({ ...DEFAULT_STATS, id, name: id.toUpperCase() });
const L = (id: string, ax: number, ay: number, bx: number, by: number, type: 'pass' | 'solid' = 'pass') => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  type,
});

function game(map: MapData, n = 1, lives = 3) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, slot: i, color: '#fff', char: char('c' + i) }));
  return new Game(map, players, { lives, timeLimit: 0 });
}

function run(g: Game, frames: number) {
  for (let i = 0; i < frames; i++) g.step();
}

describe('Map-Geometrie', () => {
  it('erkennt Böden und Wände am Winkel', () => {
    const segs = toSegments({
      name: 't',
      scale: 1, boxes: [],
      spawns: [],
      lines: [L('f', 0.1, 0.5, 0.4, 0.55), L('w', 0.5, 0.2, 0.52, 0.8)],
    });
    expect(segs.find((s) => s.id === 'f')!.kind).toBe('floor');
    expect(segs.find((s) => s.id === 'w')!.kind).toBe('wall');
  });

  it('verteilt Spawnpunkte automatisch über den längsten Plattformen', () => {
    const sp = resolveSpawns({ name: 't', scale: 1, boxes: [], spawns: [], lines: [L('a', 0.2, 0.7, 0.8, 0.7), L('b', 0.1, 0.4, 0.2, 0.4)] });
    expect(sp).toHaveLength(4);
    for (const p of sp) expect(p.y).toBeLessThan(0.7 * 270);
  });
});

describe('Bewegung & Plattformen', () => {
  const map: MapData = { name: 't', scale: 1, boxes: [], spawns: [{ x: 0.5, y: 0.3 }], lines: [L('floor', 0.2, 0.7, 0.8, 0.7, 'pass'), L('top', 0.4, 0.55, 0.6, 0.55, 'pass')] };

  it('landet auf einer Plattform', () => {
    const g = game(map);
    run(g, 120);
    const f = g.fighters[0];
    expect(f.ground?.id).toBe('top');
    expect(f.y).toBeCloseTo(0.55 * 270, 3);
  });

  it('springt von unten durch durchlässige Plattformen', () => {
    const g = game({ ...map, spawns: [{ x: 0.5, y: 0.65 }] });
    run(g, 60);
    const f = g.fighters[0];
    expect(f.ground?.id).toBe('floor');
    const inp = g.inputs.get(f.id)!;
    inp.apply([0, 0, BTN.JUMP], g.frame);
    run(g, 2);
    inp.apply([0, 0, 0], g.frame);
    run(g, 80);
    expect(f.ground?.id).toBe('top');
  });

  it('feste Plattform blockiert den Kopf', () => {
    const solid: MapData = { ...map, spawns: [{ x: 0.5, y: 0.65 }], lines: [map.lines[0], { ...map.lines[1], type: 'solid' }] };
    const g = game(solid);
    run(g, 60);
    const f = g.fighters[0];
    g.inputs.get(f.id)!.apply([0, 0, BTN.JUMP], g.frame);
    run(g, 2);
    g.inputs.get(f.id)!.apply([0, 0, 0], g.frame);
    run(g, 80);
    expect(f.ground?.id).toBe('floor');
  });

  it('fällt mit Joystick runter durch durchlässige Plattformen', () => {
    const g = game(map);
    run(g, 120);
    const f = g.fighters[0];
    expect(f.ground?.id).toBe('top');
    g.inputs.get(f.id)!.apply([0, 100, 0], g.frame);
    run(g, PHYS.dropHoldFrames + 2);
    g.inputs.get(f.id)!.apply([0, 0, 0], g.frame);
    run(g, 40);
    expect(f.ground?.id).toBe('floor');
  });

  it('Wand stoppt seitliche Bewegung', () => {
    const walled: MapData = { ...map, lines: [map.lines[0], L('wall', 0.6, 0.4, 0.6, 0.75)], spawns: [{ x: 0.5, y: 0.6 }] };
    const g = game(walled);
    run(g, 40);
    const f = g.fighters[0];
    g.inputs.get(f.id)!.apply([100, 0, 0], g.frame);
    run(g, 120);
    expect(f.x + f.w / 2).toBeLessThanOrEqual(0.6 * 480 + 0.01);
  });

  it('Input-Puffer: Sprung kurz vor Ende eines Angriffs zählt', () => {
    const g = game(map);
    run(g, 120);
    const f = g.fighters[0];
    const inp = g.inputs.get(f.id)!;
    inp.apply([0, 0, BTN.ATTACK], g.frame);
    g.step();
    inp.apply([0, 0, 0], g.frame);
    // Schlag dauert ~16 Frames; Sprung 4 Frames vor Ende drücken
    run(g, 11);
    expect(f.action).not.toBe(null);
    inp.apply([0, 0, BTN.JUMP], g.frame);
    inp.apply([0, 0, 0], g.frame);
    run(g, 6);
    expect(f.vy).toBeLessThan(0);
  });
});

describe('Kampf', () => {
  const map: MapData = { name: 't', scale: 1, boxes: [], spawns: [{ x: 0.485, y: 0.6 }, { x: 0.515, y: 0.6 }], lines: [L('floor', 0.1, 0.7, 0.9, 0.7, 'solid')] };

  it('Schlag macht Schaden, Knockback wächst mit Prozent', () => {
    const g = game(map, 2);
    run(g, 30);
    const [a, d] = g.fighters;
    a.facing = 1;
    const hit = () => {
      g.inputs.get(a.id)!.apply([0, 0, BTN.ATTACK], g.frame);
      g.step();
      g.inputs.get(a.id)!.apply([0, 0, 0], g.frame);
      run(g, 25);
    };
    hit();
    expect(d.pct).toBeGreaterThan(0);
    const firstKb = Math.hypot(d.lvx, d.lvy);
    void firstKb;
    // Zwei identische Treffer bei unterschiedlichem Prozent vergleichen
    const kbAt = (pct: number) => {
      const g2 = game(map, 2);
      run(g2, 30);
      const [x, y] = g2.fighters;
      y.pct = pct;
      const r = y.takeHit(x, 10, 45, 2, 1, 1, 1, g2.frame);
      return r.kb;
    };
    expect(kbAt(120)).toBeGreaterThan(kbAt(10));
  });

  it('KO an der Blast-Zone kostet ein Leben, Respawn mit Unverwundbarkeit', () => {
    const g = game(map, 2, 2);
    run(g, 10);
    const f = g.fighters[1];
    f.x = 600;
    g.step();
    expect(f.stocks).toBe(1);
    expect(f.koTimer).toBeGreaterThan(0);
    run(g, 80);
    expect(f.alive).toBe(true);
    expect(f.invuln).toBeGreaterThan(0);
  });

  it('Letzter mit Leben gewinnt', () => {
    const g = game(map, 2, 1);
    run(g, 10);
    g.fighters[1].y = 400;
    g.step();
    expect(g.over).toBe(true);
    const r = g.results();
    expect(r[0].id).toBe('p0');
    expect(r[0].place).toBe(1);
  });

  it('Recovery nur einmal pro Luftaufenthalt, danach hilflos', () => {
    const g = game({ ...map, spawns: [{ x: 0.5, y: 0.55 }] }, 1);
    const f = g.fighters[0];
    g.step();
    const inp = g.inputs.get(f.id)!;
    inp.apply([0, -100, BTN.SPECIAL], g.frame);
    g.step();
    inp.apply([0, -100, 0], g.frame);
    run(g, 40);
    expect(f.helpless).toBe(true);
    inp.apply([0, -100, BTN.SPECIAL], g.frame);
    g.step();
    expect(f.action).toBe(null);
  });
});
