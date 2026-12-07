import { expect, it } from 'vitest';
import { DEFAULT_STATS } from '../shared/config';
import { demoMap, type MapData } from '../shared/map';
import { INV_DEFAULTS } from '../shared/invasion';
import { Game } from '../display/game/game';

const char = (id: string) => ({ ...DEFAULT_STATS, id, name: id });
const boxMap: MapData = {
  name: 'b', scale: 1, spawns: [],
  lines: [{ id: 'w', a: { x: 0.62, y: 0.35 }, b: { x: 0.62, y: 0.62 }, type: 'solid' }, { id: 'l', a: { x: 0.1, y: 0.3 }, b: { x: 0.38, y: 0.3 }, type: 'solid' }],
  boxes: [
    { id: 'a', x: 0.18, y: 0.38, w: 0.27, h: 0.42, top: 'solid', walls: true, virtual: false },
    { id: 'b', x: 0.55, y: 0.62, w: 0.2, h: 0.2, top: 'solid', walls: true, virtual: false },
    { id: 'c', x: 0.62, y: 0.35, w: 0.12, h: 0.27, top: 'pass', walls: true, virtual: false },
  ],
} as MapData;
for (const [name, map] of [['demo', demoMap()], ['boxes', boxMap]] as const)
  for (let seed = 1; seed <= 3; seed++)
    // Stresstest: zufällige Eingaben durch alle Wellen (auch Kartenwahl/Bauen) – darf nie abstürzen
    it(`Invasion-Stresstest ${name} ${seed}`, () => {
      const g = new Game(map, [0, 1, 2].map((i) => ({ id: 'p' + i, name: 'P', slot: i, color: '#fff', char: char('c' + i) })), { lives: 3, timeLimit: 0, mode: 'invasion', invasion: { ...INV_DEFAULTS, waves: 6, horde: 'horde', diff: 'easy' } });
      let r = seed * 99991;
      const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      for (let f = 0; f < 60 * 60 * 12 && !g.over; f++) {
        if (f % 7 === 0) for (const p of g.fighters) g.inputs.get(p.id)!.apply([Math.round(rnd() * 200 - 100), Math.round(rnd() * 200 - 100), Math.floor(rnd() * 32)], g.frame);
        const v = g.inv!;
        if (v.core) v.core.hp = v.core.max;
        for (const p of g.fighters) if (!p.down) p.hp = p.maxHp;
        if (f % 900 === 899) for (const e of [...v.enemies]) v.damageEnemy(e, 99999, g.fighters[0], {});
        try {
          g.step();
          g.status();
          g.drainEvents();
        } catch (e) {
          throw new Error(`frame ${f} wave ${g.inv!.wave} phase ${g.inv!.phase}: ${(e as Error).stack}`);
        }
      }
      expect(g.inv!.won).toBe(true);
    });
