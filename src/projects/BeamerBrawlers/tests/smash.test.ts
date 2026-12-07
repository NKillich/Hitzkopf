import { describe, expect, it } from 'vitest';
import { DEFAULT_STATS, FINAL, ITEMS, SHIELD } from '../shared/config';
import type { MapData } from '../shared/map';
import { BTN, type InputPacket } from '../shared/protocol';
import { Game, type GameOptions } from '../display/game/game';
import type { FighterInfo } from '../display/game/fighter';
import { Room } from '../host/rooms';

const char = (id: string) => ({ ...DEFAULT_STATS, id, name: id.toUpperCase() });
/** Figur mit Tube (wie Ketchup Kid): hat Pfütze und Final Smash */
const tube = (id: string) => ({ ...char(id), weapon: { kind: 'tube' } });
const map: MapData = {
  name: 't',
  scale: 1,
  boxes: [],
  spawns: [
    { x: 0.485, y: 0.6 },
    { x: 0.515, y: 0.6 },
    { x: 0.3, y: 0.6 },
    { x: 0.7, y: 0.6 },
  ],
  lines: [{ id: 'floor', a: { x: 0.1, y: 0.7 }, b: { x: 0.9, y: 0.7 }, type: 'solid' }],
};
const info = (i: number, extra: Partial<FighterInfo> = {}): FighterInfo => ({ id: 'p' + i, name: 'P' + i, slot: i, color: '#fff', char: char('c' + i), ...extra });
const game = (players: FighterInfo[], opts: Partial<GameOptions> = {}) => new Game(map, players, { lives: 3, timeLimit: 0, ...opts });
const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
/** Paket setzen und n Schritte laufen lassen */
const hold = (g: Game, id: string, p: InputPacket, n = 1) => {
  g.inputs.get(id)!.apply(p, g.frame);
  run(g, n);
};
const tap = (g: Game, id: string, p: InputPacket, after = 25) => {
  hold(g, id, p, 1);
  hold(g, id, [0, 0, 0], after);
};

describe('Schild', () => {
  it('blockt Schaden und schrumpft', () => {
    const g = game([info(0), info(1)]);
    run(g, 30);
    const [a, d] = g.fighters;
    a.facing = 1;
    hold(g, d.id, [0, 0, BTN.SHIELD], 5);
    expect(d.shielding).toBe(true);
    g.inputs.get(a.id)!.apply([0, 0, BTN.ATTACK], g.frame);
    g.step();
    g.inputs.get(a.id)!.apply([0, 0, 0], g.frame);
    hold(g, d.id, [0, 0, BTN.SHIELD], 20);
    expect(d.pct).toBe(0);
    expect(d.shieldHp).toBeLessThan(SHIELD.max);
    expect(g.events.some((e) => e.type === 'block')).toBe(true);
  });

  it('bricht bei 0 und betäubt', () => {
    const g = game([info(0), info(1)]);
    run(g, 30);
    const d = g.fighters[1];
    hold(g, d.id, [0, 0, BTN.SHIELD], 3);
    d.shieldHp = 1;
    d.blockHit(10, 1, (e) => g.events.push(e));
    expect(d.dizzy).toBeGreaterThan(0);
    expect(d.shielding).toBe(false);
  });
});

describe('Ausweichen', () => {
  it('Rolle macht kurz unverwundbar und bewegt zur Seite', () => {
    const g = game([info(0), info(1)]);
    run(g, 30);
    const d = g.fighters[1];
    const x0 = d.x;
    hold(g, d.id, [0, 0, BTN.SHIELD], 3);
    hold(g, d.id, [100, 0, BTN.SHIELD], 8);
    expect(d.intangible()).toBe(true);
    hold(g, d.id, [0, 0, 0], 30);
    expect(d.x).toBeGreaterThan(x0 + 10);
  });

  it('Luft-Ausweichen nur einmal pro Sprung', () => {
    const g = game([info(0)]);
    run(g, 30);
    const f = g.fighters[0];
    tap(g, f.id, [0, 0, BTN.JUMP], 4);
    tap(g, f.id, [0, 0, BTN.SHIELD], 2);
    expect(f.dodge?.kind).toBe('air');
    expect(f.airDodged).toBe(true);
  });
});

describe('Greifen und Werfen', () => {
  it('Schild + Angriff greift, Richtung wirft', () => {
    const g = game([info(0), info(1)]);
    run(g, 30);
    const [a, d] = g.fighters;
    a.facing = 1;
    hold(g, a.id, [0, 0, BTN.SHIELD], 3);
    hold(g, a.id, [0, 0, BTN.SHIELD | BTN.ATTACK], 10);
    expect(a.holding).toBe(d);
    expect(d.grabbedBy).toBe(a);
    hold(g, a.id, [0, 0, 0], 2);
    hold(g, a.id, [100, 0, 0], 30);
    expect(a.holding).toBeNull();
    expect(d.pct).toBeGreaterThan(0);
    expect(g.events.some((e) => e.type === 'throw')).toBe(true);
  });
});

describe('Angriffe nach Richtung', () => {
  it('in der Luft: vorne/hinten/oben/neutral', () => {
    const kinds: Record<string, InputPacket> = { fair: [100, 0, BTN.ATTACK], bair: [-100, 0, BTN.ATTACK], uair: [0, -100, BTN.ATTACK], nair: [0, 0, BTN.ATTACK] };
    for (const [kind, p] of Object.entries(kinds)) {
      const g = game([info(0)]);
      run(g, 30);
      const f = g.fighters[0];
      f.facing = 1;
      tap(g, f.id, [0, 0, BTN.JUMP], 6);
      f.facing = 1;
      hold(g, f.id, p, 2);
      expect(f.action?.kind, kind).toBe(kind);
    }
  });
});

describe('Teams', () => {
  it('kein Schaden im eigenen Team ohne Eigentreffer', () => {
    const g = game([info(0, { team: 0 }), info(1, { team: 0 })]);
    run(g, 30);
    const [a, d] = g.fighters;
    a.facing = 1;
    tap(g, a.id, [0, 0, BTN.ATTACK]);
    expect(d.pct).toBe(0);
    const g2 = game([info(0, { team: 0 }), info(1, { team: 0 })], { friendlyFire: true });
    run(g2, 30);
    g2.fighters[0].facing = 1;
    tap(g2, 'p0', [0, 0, BTN.ATTACK]);
    expect(g2.fighters[1].pct).toBeGreaterThan(0);
  });

  it('Spiel endet, wenn nur noch ein Team übrig ist', () => {
    const g = game([info(0, { team: 0 }), info(1, { team: 1 }), info(2, { team: 0 })], { lives: 1 });
    run(g, 30);
    const d = g.fighters[1];
    d.x = -500;
    run(g, 5);
    expect(g.over).toBe(true);
  });
});

describe('Zeit-Modus', () => {
  it('K.O. gibt Punkte, Ergebnis nach Punkten', () => {
    const g = game([info(0), info(1)], { mode: 'time', timeLimit: 60 });
    run(g, 30);
    const [a, d] = g.fighters;
    d.lastHitBy = a;
    d.lastHitFrame = g.frame;
    d.x = -500;
    run(g, 5);
    expect(a.score).toBe(1);
    expect(d.score).toBe(-1);
    expect(d.out).toBe(false);
    const res = g.results();
    expect(res[0].id).toBe(a.id);
  });
});

describe('Dummys und CPU', () => {
  it('Dummy steht still, hat unendlich Leben und zählt nicht fürs Ende', () => {
    const g = game([info(0), info(1, { bot: 'stand' })], { lives: 1 });
    run(g, 30);
    const d = g.fighters[1];
    expect(d.infinite).toBe(true);
    const x0 = d.x;
    run(g, 100);
    expect(d.x).toBeCloseTo(x0, 3);
    d.x = -500;
    run(g, 5);
    expect(g.over).toBe(false);
    d.pct = 80;
    g.resetBotPct();
    expect(d.pct).toBe(0);
  });

  it('springender Dummy springt', () => {
    const g = game([info(0), info(1, { bot: 'jump' })]);
    let minY = Infinity;
    for (let i = 0; i < 250; i++) {
      g.step();
      minY = Math.min(minY, g.fighters[1].y);
    }
    expect(minY).toBeLessThan(g.fighters[1].y - 10);
  });

  it('CPU läuft zum Gegner und greift an', () => {
    const g = game([info(0), info(1, { bot: 'cpu' })]);
    run(g, 30);
    const [a, c] = g.fighters;
    a.x = 180;
    c.x = 330;
    run(g, 600);
    expect(a.pct).toBeGreaterThan(0);
  });
});

describe('Items, Pfütze, Final Smash, Wiedereinstieg', () => {
  it('Burger heilt beim Aufheben', () => {
    const g = game([info(0)], { items: true });
    run(g, 30);
    const f = g.fighters[0];
    f.pct = 50;
    g.items.push({ id: 1, kind: 'burger', x: f.x, y: f.y - 30, vy: 0, landed: false, born: g.frame });
    run(g, 60);
    expect(f.pct).toBe(50 - ITEMS.heal);
  });

  it('Ketchup-Pfütze lässt Gegner ausrutschen', () => {
    const g = game([info(0, { char: tube('c0') }), info(1)]);
    run(g, 30);
    const [a, d] = g.fighters;
    a.facing = 1;
    hold(g, a.id, [0, 100, BTN.SPECIAL], 1);
    hold(g, a.id, [0, 0, 0], 40);
    expect(g.puddles.length).toBe(1);
    const p = g.puddles[0];
    d.x = p.x;
    d.tripCd = 0;
    hold(g, d.id, [100, 0, 0], 20);
    expect(g.events.some((e) => e.type === 'trip')).toBe(true);
  });

  it('Figuren ohne Waffe: keine Pfütze, kein Final Smash', () => {
    const g = game([info(0), info(1)]);
    run(g, 30);
    const [a] = g.fighters;
    expect(a.finalEnabled).toBe(false);
    a.facing = 1;
    hold(g, a.id, [0, 100, BTN.SPECIAL], 1);
    hold(g, a.id, [0, 0, 0], 40);
    expect(g.puddles.length).toBe(0);
  });

  it('Final Smash: Leiste füllt sich, Flut trifft', () => {
    const g = game([info(0, { char: tube('c0') }), info(1)]);
    run(g, 30);
    const [a, d] = g.fighters;
    a.fs = FINAL.max;
    a.facing = 1;
    tap(g, a.id, [0, 0, BTN.SPECIAL], 200);
    expect(g.events.some((e) => e.type === 'final')).toBe(true);
    expect(d.pct).toBeGreaterThan(15);
    expect(a.fs).toBe(0);
  });

  it('nach K.O. auf Plattform zurück, kurz unverwundbar', () => {
    const g = game([info(0), info(1)]);
    run(g, 30);
    const d = g.fighters[1];
    d.x = -500;
    run(g, 200);
    expect(d.alive).toBe(true);
    expect(d.revival).toBeGreaterThan(0);
  });
});

describe('Raum: Bots und Einstellungen', () => {
  it('fügt Dummys hinzu und nimmt neue Einstellungen an', () => {
    const r = new Room('ABCD', () => {}, () => ['ketchupkid']);
    r.command({ type: 'bot', kind: 'stand' });
    r.command({ type: 'bot', kind: 'cpu' });
    const bots = r.players.filter((p) => p.bot);
    expect(bots.length).toBe(2);
    expect(bots.every((p) => p.ready && p.connected)).toBe(true);
    r.updateSettings({ mode: 'time', teams: true, items: true, finalSmash: false, friendlyFire: true });
    expect(r.settings.mode).toBe('time');
    expect(r.settings.teams).toBe(true);
    expect(r.settings.items).toBe(true);
    expect(r.settings.finalSmash).toBe(false);
    r.updateSettings({ mode: 'quatsch' as never });
    expect(r.settings.mode).toBe('time');
  });

  it('ersetzt abgeschaltete Figuren (gespeicherte Lobby) durch freie', () => {
    const r = new Room('ABCD', () => {}, () => ['niklas', 'marie'], (id) => id.toUpperCase());
    r.players = [
      { id: 'aaaaaa', name: 'KETCHUP KID', slot: 0, figure: 'ketchupkid', ready: true, connected: false },
      { id: 'bbbbbb', name: 'NIKLAS', slot: 1, figure: 'niklas', ready: true, connected: false },
    ];
    r.fixFigures();
    expect(r.players[0].figure).toBe('marie');
    expect(r.players[0].name).toBe('MARIE');
    expect(r.players[1].figure).toBe('niklas');
  });
});
