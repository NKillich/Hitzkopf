import { afterEach, describe, expect, it } from 'vitest';
import { applyFeel, DEFAULT_STATS, FEEL, FEEL_DEFAULTS, PHYS, sanitizeFeel } from '../shared/config';
import type { MapData } from '../shared/map';
import { BTN } from '../shared/protocol';
import { Game } from '../display/game/game';

const char = (id: string) => ({ ...DEFAULT_STATS, id, name: id.toUpperCase() });
const L = (id: string, ax: number, ay: number, bx: number, by: number, type: 'pass' | 'solid' = 'solid') => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  type,
});

function game(map: MapData, n = 1) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, slot: i, color: '#fff', char: char('c' + i) }));
  return new Game(map, players, { lives: 3, timeLimit: 0 });
}
const run = (g: Game, frames: number) => {
  for (let i = 0; i < frames; i++) g.step();
};
const mapOf = (lines: MapData['lines'], spawn: { x: number; y: number }): MapData => ({ name: 't', scale: 1, boxes: [], lines, spawns: [spawn] });

afterEach(() => applyFeel());

describe('Laufen', () => {
  const floor = L('floor', 0.05, 0.7, 0.95, 0.7);

  it('Teil-Auslenkung geht langsamer als Anschlag', () => {
    const dist = (x: number) => {
      const g = game(mapOf([floor], { x: 0.2, y: 0.69 }));
      run(g, 20);
      const f = g.fighters[0];
      const x0 = f.x;
      g.inputs.get(f.id)!.apply([x, 0, 0], g.frame);
      run(g, 40);
      return f.x - x0;
    };
    const gentle = dist(45);
    const full = dist(100);
    expect(gentle).toBeGreaterThan(0);
    expect(gentle).toBeLessThan(full * 0.5);
  });

  it('Steuerkreuz: erst Gehen, nach Halten Rennen', () => {
    const g = game(mapOf([floor], { x: 0.2, y: 0.69 }));
    run(g, 20);
    const f = g.fighters[0];
    const inp = g.inputs.get(f.id)!;
    inp.apply([100, 0, BTN.DPAD], g.frame);
    run(g, 8);
    const walk = FEEL.walkSpeed * f.char.runSpeed;
    expect(f.vx).toBeLessThanOrEqual(walk + 0.01);
    run(g, FEEL.runHold + 20);
    expect(f.vx).toBeGreaterThan(f.char.runSpeed * 0.95);
  });

  it('Doppeltipp rennt sofort', () => {
    const g = game(mapOf([floor], { x: 0.2, y: 0.69 }));
    run(g, 20);
    const f = g.fighters[0];
    const inp = g.inputs.get(f.id)!;
    inp.apply([100, 0, BTN.DPAD], g.frame);
    run(g, 3);
    inp.apply([0, 0, BTN.DPAD], g.frame);
    run(g, 4);
    inp.apply([100, 0, BTN.DPAD], g.frame);
    run(g, 10);
    expect(inp.dash).toBe(true);
    expect(f.vx).toBeGreaterThan(f.char.runSpeed * 0.9);
  });

  it('Kantenbremse: beim Gehen bleibt man am Rand stehen, beim Rennen fällt man runter', () => {
    const small = L('small', 0.4, 0.7, 0.6, 0.7);
    const walk = game(mapOf([small], { x: 0.55, y: 0.69 }));
    run(walk, 20);
    const w = walk.fighters[0];
    walk.inputs.get(w.id)!.apply([45, 0, 0], walk.frame);
    run(walk, 400);
    expect(w.ground).not.toBe(null);
    expect(w.x).toBeLessThanOrEqual(0.6 * 480 + 0.01);

    const rennen = game(mapOf([small], { x: 0.55, y: 0.69 }));
    run(rennen, 20);
    const r = rennen.fighters[0];
    rennen.inputs.get(r.id)!.apply([100, 0, 0], rennen.frame);
    run(rennen, 50);
    expect(r.ground).toBe(null);

    applyFeel({ edgeStop: false });
    const aus = game(mapOf([small], { x: 0.55, y: 0.69 }));
    run(aus, 20);
    const a = aus.fighters[0];
    aus.inputs.get(a.id)!.apply([45, 0, 0], aus.frame);
    run(aus, 110);
    expect(a.ground).toBe(null);
  });
});

describe('Wand und Kante', () => {
  it('Wandsprung: an der Wand abspringen, zählt nicht als Doppelsprung', () => {
    const g = game(mapOf([L('floor', 0.05, 0.8, 0.95, 0.8), L('wall', 0.5, 0.2, 0.5, 0.8)], { x: 0.47, y: 0.45 }));
    const f = g.fighters[0];
    const inp = g.inputs.get(f.id)!;
    inp.apply([100, 0, 0], g.frame);
    run(g, 25);
    expect(f.wallGrace).toBeGreaterThan(0);
    expect(f.wallSide).toBe(1);
    const jumpsBefore = f.jumps;
    inp.apply([100, 0, BTN.JUMP], g.frame);
    g.step();
    inp.apply([100, 0, 0], g.frame);
    expect(f.wallJumps).toBe(1);
    expect(f.jumps).toBe(jumpsBefore);
    expect(f.vy).toBeLessThan(0);
    run(g, 3);
    expect(f.vx).toBeLessThan(0.5); // von der Wand weg (trotz Drücken zur Wand noch nicht dort)
  });

  it('ohne Walljump-Option springt man nicht von der Wand ab', () => {
    applyFeel({ wallJump: false });
    const g = game(mapOf([L('floor', 0.05, 0.8, 0.95, 0.8), L('wall', 0.5, 0.2, 0.5, 0.8)], { x: 0.47, y: 0.45 }));
    const f = g.fighters[0];
    const inp = g.inputs.get(f.id)!;
    inp.apply([100, 0, 0], g.frame);
    run(g, 25);
    f.jumps = 0; // kein Doppelsprung mehr
    inp.apply([100, 0, BTN.JUMP], g.frame);
    g.step();
    expect(f.wallJumps).toBe(0);
  });

  it('Kantengriff: greift am Plattformende, klettert hoch', () => {
    const g = game(mapOf([L('p', 0.3, 0.6, 0.7, 0.6)], { x: 140 / 480, y: 180 / 270 }));
    const f = g.fighters[0];
    run(g, 4);
    expect(f.ledge).not.toBe(null);
    expect(f.invuln).toBeGreaterThan(0);
    expect(f.vy).toBe(0);
    run(g, 20);
    expect(f.ledge).not.toBe(null); // bleibt hängen
    g.inputs.get(f.id)!.apply([0, -100, 0], g.frame);
    run(g, 3);
    expect(f.ledge).toBe(null);
    expect(f.ground?.id).toBe('p');
    expect(f.x).toBeGreaterThan(0.3 * 480);
  });

  it('Kantengriff: Runter lässt los, danach kurze Sperre', () => {
    const g = game(mapOf([L('p', 0.3, 0.6, 0.7, 0.6)], { x: 140 / 480, y: 180 / 270 }));
    const f = g.fighters[0];
    run(g, 4);
    expect(f.ledge).not.toBe(null);
    g.inputs.get(f.id)!.apply([0, 100, 0], g.frame);
    run(g, 3);
    expect(f.ledge).toBe(null);
    expect(f.ledgeCd).toBeGreaterThan(0);
    run(g, 5);
    expect(f.ledge).toBe(null); // Sperre verhindert sofortiges Neugreifen
  });

  it('nur ein Spieler pro Kante', () => {
    const g = game(mapOf([L('p', 0.3, 0.6, 0.7, 0.6)], { x: 140 / 480, y: 180 / 270 }), 2);
    const [a, b] = g.fighters;
    b.x = 139;
    b.y = 181;
    run(g, 4);
    const hanging = [a, b].filter((f) => f.ledge);
    expect(hanging).toHaveLength(1);
  });
});

describe('Feel-Einstellungen', () => {
  it('applyFeel setzt Werte, ohne Angabe gilt der Standard', () => {
    applyFeel({ walkSpeed: 0.3, ledge: false });
    expect(FEEL.walkSpeed).toBe(0.3);
    expect(FEEL.ledge).toBe(false);
    applyFeel();
    expect(FEEL.walkSpeed).toBe(FEEL_DEFAULTS.walkSpeed);
    expect(FEEL.ledge).toBe(true);
  });

  it('sanitizeFeel begrenzt Werte und ignoriert Unsinn', () => {
    const s = sanitizeFeel({ walkSpeed: 99, runAt: -5, brake: 'x', edgeStop: false, evil: 1 });
    expect(s.walkSpeed).toBe(0.8);
    expect(s.runAt).toBe(0.6);
    expect(s.brake).toBeUndefined();
    expect(s.edgeStop).toBe(false);
    expect((s as Record<string, unknown>).evil).toBeUndefined();
  });

  it('mehr Hit-Freeze = längeres Einfrieren', () => {
    const g = game(mapOf([L('f', 0.1, 0.7, 0.9, 0.7)], { x: 0.5, y: 0.69 }), 2);
    run(g, 20);
    const [a, d] = g.fighters;
    const lag = () => d.takeHit(a, 8, 45, 3, 1, 1, 1, g.frame).hitlag;
    const normal = lag();
    applyFeel({ freeze: 2 });
    expect(lag()).toBeGreaterThan(normal);
  });

  it('Wandkonstanten sind plausibel', () => {
    expect(PHYS.wallJumps).toBeGreaterThan(0);
    expect(PHYS.wallJumpPush).toBeGreaterThan(0);
  });
});
