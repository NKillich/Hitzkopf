import { describe, expect, it } from 'vitest';
import { DEFAULT_STATS } from '../shared/config';
import type { MapData } from '../shared/map';
import { BTN } from '../shared/protocol';
import { drawCards, ENEMIES, HORDE_MAX, INV_DEFAULTS, INV_TIMING, REVIVE, sanitizeInvasion, UPGRADES, wavePlan, type InvasionSettings } from '../shared/invasion';
import { Game } from '../display/game/game';
import type { FighterInfo } from '../display/game/fighter';
import { upgrade, type Enemy } from '../display/game/invasion';
import { Room } from '../host/rooms';

const char = (id: string) => ({ ...DEFAULT_STATS, id, name: id.toUpperCase() });
const map: MapData = {
  name: 't',
  scale: 1,
  spawns: [
    { x: 0.4, y: 0.6 },
    { x: 0.6, y: 0.6 },
  ],
  lines: [{ id: 'floor', a: { x: 0.05, y: 0.8 }, b: { x: 0.95, y: 0.8 }, type: 'solid' }],
  // Kasten links: Wände zum Klettern
  boxes: [{ id: 'k', x: 0.15, y: 0.55, w: 0.1, h: 0.25, top: 'solid', walls: true, virtual: false }],
} as MapData;
const info = (i: number): FighterInfo => ({ id: 'p' + i, name: 'P' + i, slot: i, color: '#fff', char: char('c' + i) });
const inv = (o: Partial<InvasionSettings> = {}): InvasionSettings => ({ ...INV_DEFAULTS, ...o });
const game = (n = 2, o: Partial<InvasionSettings> = {}) => new Game(map, Array.from({ length: n }, (_, i) => info(i)), { lives: 3, timeLimit: 0, mode: 'invasion', invasion: inv(o) });
const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
const killAll = (g: Game) => {
  const v = g.inv!;
  v.toSpawn = 0;
  v.bossSpawned = true;
  v.markers = [];
  for (const e of [...v.enemies]) v.damageEnemy(e, 99999, g.fighters[0], { noChain: true, noBoom: true });
};

describe('Invasion: Daten', () => {
  it('Einstellungen werden geprüft', () => {
    expect(sanitizeInvasion(null)).toEqual(INV_DEFAULTS);
    const s = sanitizeInvasion({ waves: 7, diff: 'x', horde: 'horde', build: false, buildSecs: 30, core: false });
    expect(s.waves).toBe(INV_DEFAULTS.waves);
    expect(s.diff).toBe('normal');
    expect(s).toMatchObject({ horde: 'horde', build: false, buildSecs: 30, core: false });
  });

  it('Boss alle 5 Wellen und im Finale, neue Gegner nach und nach', () => {
    const s = inv({ waves: 7 });
    expect(wavePlan(1, s, 2).boss).toBe(false);
    expect(wavePlan(5, s, 2).boss).toBe(true);
    expect(wavePlan(7, s, 2)).toMatchObject({ boss: true, final: true });
    expect(wavePlan(1, s, 2).mix.map(([k]) => k)).toEqual(['crawler']);
    expect(wavePlan(6, s, 2).mix.map(([k]) => k)).toContain('driller');
    expect(wavePlan(3, inv({ horde: 'horde' }), 2).total).toBeGreaterThan(wavePlan(3, inv({ horde: 'few' }), 2).total);
    // endlos: nie Finale
    expect(wavePlan(40, inv({ waves: 0 }), 2).final).toBe(false);
  });

  it('Karten: keine Doppelten, ohne Bauen/Kern keine passenden Karten, max wird beachtet', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) {
      const cards = drawCards(rand, { pierce: 1 }, { build: false, core: false });
      expect(cards).toHaveLength(3);
      expect(new Set(cards.map((c) => c.id)).size).toBe(3);
      expect(cards.some((c) => c.kind === 'build' || c.needsCore || c.id === 'pierce')).toBe(false);
    }
    expect(UPGRADES.filter((u) => u.kind === 'build')).toHaveLength(4);
    for (let i = 0; i < 200; i++) expect(drawCards(rand, {}, { build: true, core: true }).filter((c) => c.kind === 'build').length).toBeLessThanOrEqual(1);
  });
});

describe('Invasion: Spiel', () => {
  it('Wellen kommen, Gegner bleiben unter der Höchstzahl, Spieler treffen sich nicht', () => {
    const g = game(2, { horde: 'few' });
    expect(g.inv!.core).not.toBeNull();
    expect(g.canHurt(g.fighters[0], g.fighters[1])).toBe(false);
    run(g, INV_TIMING.warn + 600);
    expect(g.inv!.phase).toBe('wave');
    expect(g.inv!.enemies.length).toBeGreaterThan(0);
    run(g, 3000);
    expect(g.inv!.enemies.length).toBeLessThanOrEqual(HORDE_MAX.few);
    // ohne Gegenwehr leidet der Kern oder die Spieler
    const hurt = g.inv!.core!.hp < g.inv!.core!.max || g.fighters.some((f) => f.hp < f.maxHp || f.down);
    expect(hurt).toBe(true);
  });

  it('Welle geschafft → Kartenwahl per Stick + Angriff → Bauen → nächste Welle', () => {
    const g = game(1, { build: true });
    const v = g.inv!;
    run(g, INV_TIMING.warn + 5);
    killAll(g);
    run(g, 2);
    expect(v.phase).toBe('cleared');
    run(g, INV_TIMING.cleared + 1);
    expect(v.phase).toBe('pick');
    const f = g.fighters[0];
    // Bau-Karte erzwingen und auswählen
    const pk = v.picks.get(f.id)!;
    pk.cards = [upgrade('dmg'), upgrade('b_wall'), upgrade('speed')];
    run(g, 35);
    g.inputs.get(f.id)!.apply([0, 100, 0], g.frame); // Stick nach unten → Karte 2
    run(g, 2);
    g.inputs.get(f.id)!.apply([0, 0, BTN.ATTACK], g.frame);
    run(g, 2);
    g.inputs.get(f.id)!.apply([0, 0, 0], g.frame);
    run(g, 25);
    expect(pk.chosen).toBe('b_wall');
    expect(v.phase).toBe('build');
    // Ecke 1, Cursor bewegen, Ecke 2
    g.inputs.get(f.id)!.apply([0, 0, BTN.ATTACK], g.frame);
    run(g, 1);
    g.inputs.get(f.id)!.apply([100, 100, 0], g.frame);
    run(g, 12);
    g.inputs.get(f.id)!.apply([0, 0, BTN.ATTACK], g.frame);
    run(g, 2);
    expect(v.structures).toHaveLength(1);
    expect(g.segs.some((q) => q.id.startsWith('inv') && q.kind === 'wall')).toBe(true);
    expect(v.phase).toBe('warn');
    expect(v.wave).toBe(2);
  });

  it('Karte per Antippen am Handy wählen', () => {
    const g = game(1, { build: false });
    const v = g.inv!;
    run(g, INV_TIMING.warn + 5);
    killAll(g);
    run(g, INV_TIMING.cleared + 5);
    expect(v.phase).toBe('pick');
    const f = g.fighters[0];
    v.pickCard(f.id, 7); // ungültig
    expect(v.picks.get(f.id)!.done).toBe(false);
    const id = v.picks.get(f.id)!.cards[2].id;
    v.pickCard(f.id, 2);
    expect(v.picks.get(f.id)!.chosen).toBe(id);
    expect(g.status()[0].inv!.pick!.chosen).toBe(2);
    run(g, 25);
    expect(v.phase).toBe('warn');
  });

  it('Upgrades wirken: Tempo und Leben', () => {
    const g = game(1);
    const f = g.fighters[0];
    const v = g.inv!;
    const speed0 = f.char.runSpeed;
    v.applyUpgrade(f, upgrade('speed'));
    v.applyUpgrade(f, upgrade('hp'));
    expect(f.char.runSpeed).toBeGreaterThan(speed0);
    expect(f.maxHp).toBe(125);
    expect(f.hp).toBe(125);
  });

  it('Am Boden → Mitspieler belebt wieder; alle am Boden → verloren', () => {
    const g = game(2);
    const v = g.inv!;
    run(g, 30);
    const [a, b] = g.fighters;
    v.hurtPlayer(a, 999, a.x - 5, g.frame);
    expect(a.down).toBe(true);
    expect(a.alive).toBe(false);
    b.x = a.x + 4;
    b.y = a.y;
    run(g, REVIVE.frames + 5);
    expect(a.down).toBe(false);
    expect(a.hp).toBeGreaterThan(0);
    a.invuln = b.invuln = 0;
    v.hurtPlayer(a, 999, 0, g.frame);
    v.hurtPlayer(b, 999, 0, g.frame);
    run(g, 2);
    expect(v.over).toBe(true);
    expect(g.over).toBe(true);
    const rows = g.results();
    expect(rows.every((r) => r.place === 1 && r.won === false)).toBe(true);
  });

  it('Kern zerstört → verloren', () => {
    const g = game(1);
    g.inv!.core!.hp = 0;
    run(g, 2);
    expect(g.over).toBe(true);
    expect(g.inv!.won).toBe(false);
  });

  it('Finale geschafft → gewonnen', () => {
    const g = game(1, { waves: 5 });
    const v = g.inv!;
    v.wave = 5;
    run(g, INV_TIMING.warn + 5);
    // Welle 1 läuft mit dem Plan von Welle 1 – Plan für das Finale setzen
    (v as unknown as { startWarn(): void }).startWarn();
    run(g, INV_TIMING.warn + 70);
    killAll(g);
    run(g, INV_TIMING.cleared + 5);
    expect(v.won).toBe(true);
    expect(g.over).toBe(true);
  });

  it('Kletterer steigt die Wand des Kastens hoch', () => {
    const g = game(1, { core: false });
    const v = g.inv!;
    v.toSpawn = 0;
    run(g, INV_TIMING.warn + 2);
    const wall = g.segs.find((q) => q.id === 'k:l')!;
    v.markers.push({ x: wall.x1 - 6, y: wall.y2, kind: 'climber', elite: false, t: 1, climbWall: wall, fromSide: 0 });
    run(g, 2);
    const e = v.enemies[0] as Enemy;
    expect(e.climb).toBe(wall);
    const top = Math.min(wall.y1, wall.y2);
    let reached = false;
    for (let i = 0; i < 400 && !reached; i++) {
      g.step();
      if (!e.climb && e.y <= top + 1) reached = true;
    }
    expect(reached).toBe(true);
  });

  it('Spieler-Treffer schaden Gegnern, Sturz kostet kein Leben', () => {
    const g = game(1, { core: false });
    const v = g.inv!;
    v.toSpawn = 0;
    run(g, INV_TIMING.warn + 2);
    const f = g.fighters[0];
    run(g, 40);
    v.markers.push({ x: f.x + 8, y: f.y - 1, kind: 'crawler', elite: false, t: 1, climbWall: null, fromSide: 0 });
    run(g, 2);
    const e = v.enemies[0];
    e.x = f.x + 9;
    e.y = f.y;
    f.facing = 1;
    f.invuln = 999;
    const hp0 = e.hp;
    g.inputs.get(f.id)!.apply([0, 0, BTN.ATTACK], g.frame);
    run(g, 1);
    g.inputs.get(f.id)!.apply([0, 0, 0], g.frame);
    run(g, 10);
    expect(e.hp < hp0 || e.dead).toBe(true);
    const stocks = f.stocks;
    f.y = 2000;
    run(g, 2);
    expect(f.stocks).toBe(stocks);
    expect(f.y).toBeLessThan(400);
    expect(ENEMIES.crawler.hp).toBeGreaterThan(0);
  });
});

describe('Invasion: Raum', () => {
  it('Modus und Einstellungen werden übernommen und geprüft', () => {
    const r = new Room('ABCD', () => {}, () => ['niklas']);
    r.updateSettings({ mode: 'invasion', invasion: { waves: 20, diff: 'hard', horde: 'nope' } as unknown as InvasionSettings });
    expect(r.settings.mode).toBe('invasion');
    expect(r.settings.invasion).toMatchObject({ waves: 20, diff: 'hard', horde: INV_DEFAULTS.horde });
  });
});
