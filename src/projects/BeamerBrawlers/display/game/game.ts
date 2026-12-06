import { BLAST, FPS, KB, MOVES, PROJECTILES, RULES, WORLD } from '../../shared/config';
import { resolveSpawns, toSegments, type MapData, type Segment } from '../../shared/map';
import type { FighterStatus, ResultRow } from '../../shared/protocol';
import { Fighter, resetLedges, type FighterInfo, type GameEvent, type Projectile } from './fighter';
import { PlayerInput } from './input';

export interface GameOptions {
  lives: number;
  timeLimit: number; // Sekunden, 0 = aus
  /** Test-Modus im Editor: unendlich Leben, kein Spielende */
  test?: boolean;
}

/**
 * Eine Spielrunde. Läuft rein logisch mit festem 60-Hz-Takt (`step()`),
 * das Zeichnen übernimmt der Renderer, Effekte/Sound hören auf `events`.
 */
export class Game {
  frame = 0;
  fighters: Fighter[] = [];
  inputs = new Map<string, PlayerInput>();
  projectiles: Projectile[] = [];
  segs: Segment[];
  spawns: { x: number; y: number }[];
  scale: number;
  events: GameEvent[] = [];
  eliminated: Fighter[] = [];
  over = false;
  overTimer = 0;
  startCount: number;

  constructor(
    public map: MapData,
    players: FighterInfo[],
    public opts: GameOptions,
  ) {
    resetLedges();
    this.segs = toSegments(map);
    this.spawns = resolveSpawns(map);
    this.scale = map.scale || 1;
    for (const p of players) {
      const f = new Fighter(p, opts.test ? 99 : opts.lives, this.scale);
      this.fighters.push(f);
      this.inputs.set(p.id, new PlayerInput());
    }
    this.fighters.forEach((f, i) => {
      const sp = this.spawnFor(f, i);
      f.spawnAt(sp.x, sp.y, 0);
      f.facing = sp.x < WORLD.W / 2 ? 1 : -1;
    });
    this.startCount = this.fighters.length;
  }

  private spawnFor(f: Fighter, i = f.slot) {
    const sp = this.spawns[i % this.spawns.length] ?? { x: WORLD.W / 2, y: 60 };
    void f;
    return sp;
  }

  /** Map im laufenden Test aktualisieren (Editor ändert live). */
  setMap(map: MapData) {
    this.map = map;
    this.segs = toSegments(map);
    this.spawns = resolveSpawns(map);
    for (const f of this.fighters) {
      if (f.ground && !this.segs.some((s) => s.id === f.ground!.id)) f.ground = null;
      else if (f.ground) f.ground = this.segs.find((s) => s.id === f.ground!.id) ?? null;
    }
  }

  get timeLeft(): number {
    if (!this.opts.timeLimit || this.opts.test) return -1;
    return Math.max(0, this.opts.timeLimit - this.frame / FPS);
  }

  step() {
    this.frame++;
    const frame = this.frame;
    const emit = (e: GameEvent) => this.events.push(e);
    const spawnProj = (p: Projectile) => this.projectiles.push(p);

    for (const f of this.fighters) {
      if (f.koTimer > 0) {
        f.koTimer--;
        if (f.koTimer === 0) {
          const sp = this.spawnFor(f);
          f.spawnAt(sp.x, sp.y);
          emit({ type: 'respawn', x: sp.x, y: sp.y, id: f.id });
        }
        continue;
      }
      f.update(this.inputs.get(f.id)!, frame, this.segs, spawnProj, emit);
    }

    this.resolveHits(frame, emit);
    this.updateProjectiles(frame, emit);
    this.checkBlastZones(emit);
    this.checkEnd();
  }

  private resolveHits(frame: number, emit: (e: GameEvent) => void) {
    for (const a of this.fighters) {
      if (!a.alive || a.hitlag > 0) continue;
      const hb = a.activeHitbox();
      if (!hb) continue;
      const act = a.action!;
      const m = MOVES[act.kind as keyof typeof MOVES];
      for (const d of this.fighters) {
        if (d === a || !d.alive || d.invuln > 0 || act.hit.has(d)) continue;
        if (!overlap(hb, d.hurtbox())) continue;
        act.hit.add(d);
        const frontal = act.kind === 'jab' || act.kind === 'smash';
        const dir = frontal ? a.facing : d.x >= a.x ? 1 : -1;
        const r = d.takeHit(a, m.damage, m.angle, m.kbBase, m.kbGrowth, dir, act.mult, frame);
        const lag = act.kind === 'smash' ? Math.min(KB.hitlagMax + 4, r.hitlag + Math.round(act.charge * 6)) : r.hitlag;
        a.hitlag = d.hitlag = lag;
        emit({
          type: 'hit',
          x: (Math.max(hb.x, d.x - d.w / 2) + Math.min(hb.x + hb.w, d.x + d.w / 2)) / 2,
          y: d.y - d.h / 2,
          dmg: r.dmg,
          kb: r.kb,
          attacker: a.id,
          defender: d.id,
          strong: r.kb >= 6 || act.kind === 'smash',
          projectile: false,
        });
      }
    }
  }

  private updateProjectiles(frame: number, emit: (e: GameEvent) => void) {
    for (const p of this.projectiles) {
      const def = PROJECTILES[p.kind];
      p.t++;
      if (def.gravity) p.vy += def.gravity * this.scale;
      if (def.returns && p.t > p.life / 2) {
        // Bumerang: zurück zum Werfer
        const o = p.owner;
        const tx = o.x - p.x,
          ty = o.y - 12 * this.scale - p.y;
        const d = Math.hypot(tx, ty) || 1;
        const sp = def.speed * this.scale;
        p.vx += (tx / d) * sp * 0.18;
        p.vy += (ty / d) * sp * 0.18;
        const m = Math.hypot(p.vx, p.vy);
        if (m > sp) {
          p.vx *= sp / m;
          p.vy *= sp / m;
        }
        if (d < 8 * this.scale) p.dead = true;
      }
      p.x += p.vx;
      p.y += p.vy;
      if (p.t > p.life * (def.returns ? 2.5 : 1)) p.dead = true;
      if (p.x < BLAST.left || p.x > BLAST.right || p.y > BLAST.bottom || p.y < BLAST.top) p.dead = true;
      if (p.dead) continue;
      const box = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
      for (const d of this.fighters) {
        if (d === p.owner || !d.alive || d.invuln > 0) continue;
        if (!overlap(box, d.hurtbox())) continue;
        const dir = Math.sign(p.vx) || p.dir;
        const r = d.takeHit(p.owner, def.damage, def.angle, def.kbBase, def.kbGrowth, dir, 1, frame);
        d.hitlag = Math.max(2, r.hitlag - 2);
        p.dead = true;
        emit({ type: 'hit', x: p.x, y: p.y, dmg: r.dmg, kb: r.kb, attacker: p.owner.id, defender: d.id, strong: r.kb >= 6, projectile: true });
        break;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  private checkBlastZones(emit: (e: GameEvent) => void) {
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const midY = f.y - f.h / 2;
      if (f.x > BLAST.left && f.x < BLAST.right && midY > BLAST.top && f.y - f.h < BLAST.bottom) continue;
      // KO!
      const killer = f.lastHitBy && this.frame - f.lastHitFrame <= KB.koCreditFrames ? f.lastHitBy : null;
      if (killer && killer !== f) killer.stats.kos++;
      f.stats.falls++;
      if (!this.opts.test) f.stocks--;
      const out = f.stocks <= 0;
      emit({
        type: 'ko',
        x: Math.max(0, Math.min(WORLD.W, f.x)),
        y: Math.max(0, Math.min(WORLD.H, midY)),
        id: f.id,
        out,
      });
      f.vx = f.vy = f.lvx = f.lvy = 0;
      f.action = null;
      f.hitstun = 0;
      f.lastHitBy = null;
      if (out) {
        f.out = true;
        this.eliminated.push(f);
      } else {
        f.koTimer = RULES.respawnDelay;
      }
    }
  }

  private checkEnd() {
    if (this.opts.test || this.over) {
      if (this.over) this.overTimer++;
      return;
    }
    const alive = this.fighters.filter((f) => !f.out);
    const timeUp = this.opts.timeLimit > 0 && this.timeLeft <= 0;
    const lastStanding = this.startCount >= 2 ? alive.length <= 1 : alive.length === 0;
    if (timeUp || lastStanding) {
      this.over = true;
      this.overTimer = 0;
    }
  }

  /** Platzierung: Überlebende nach Leben/Prozent, dann Ausgeschiedene rückwärts. */
  results(): ResultRow[] {
    const alive = this.fighters.filter((f) => !f.out).sort((a, b) => b.stocks - a.stocks || a.pct - b.pct);
    const order = [...alive, ...[...this.eliminated].reverse()];
    let place = 0;
    let prev: Fighter | null = null;
    return order.map((f, i) => {
      const tie = prev && !prev.out && !f.out && prev.stocks === f.stocks && Math.round(prev.pct) === Math.round(f.pct);
      if (!tie) place = i + 1;
      prev = f;
      return { id: f.id, place, kos: f.stats.kos, damage: Math.round(f.stats.damage), falls: f.stats.falls };
    });
  }

  status(): FighterStatus[] {
    return this.fighters.map((f) => ({
      id: f.id,
      pct: Math.round(f.pct),
      stocks: f.stocks,
      state: f.out ? 'out' : f.koTimer > 0 ? 'ko' : 'ok',
      respawnIn: Math.ceil(f.koTimer / FPS),
    }));
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}

function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
