// =====================================================================
//  Invasion: Koop-Roguelike-Defense. Läuft innerhalb von `Game` (gleicher
//  60-Hz-Takt, gleiche Figuren und Map), bringt Gegner, Kern, Wellen,
//  Zufalls-Karten und gebaute Objekte (echte Gegenstände an der Wand) mit.
//  Gegner haben eine eigene, sehr einfache Physik (Pool-Größe = Leistung!).
// =====================================================================
import { MOVES, PROJECTILES, WORLD, type CharacterStats } from '../../shared/config';
import {
  BUILDS,
  CORE,
  DIFF,
  drawCards,
  ELITE,
  ENEMIES,
  HEAL_PS,
  HORDE_MAX,
  INV_TIMING,
  modsOf,
  pickWeighted,
  PLAYER_HP,
  REVIVE,
  TRAP_DPS,
  TURRET,
  UPGRADE_BY_ID,
  wavePlan,
  type BuildKind,
  type EnemyDef,
  type EnemyKind,
  type InvasionSettings,
  type InvMods,
  type UpgradeDef,
  type WavePlan,
} from '../../shared/invasion';
import { floorYAt, wallXAt, type Segment } from '../../shared/map';
import { BTN } from '../../shared/protocol';
import type { Fighter, GameEvent, Projectile } from './fighter';
import type { Game } from './game';
import type { PlayerInput } from './input';

/** Spieler machen gegen Gegner mehr Schaden als gegen andere Spieler (Hack & Slay) */
export const INV_PLAYER_DMG = 2.2;
const GRAV = 0.22;
const MAX_FALL = 4.2;
/** Gegner bleiben so lange an einer Wand hängen, bevor sie zu klettern beginnen (Kletterer sofort) */
const CLIMB_DELAY = 45;

export type InvPhase = 'warn' | 'wave' | 'cleared' | 'pick' | 'build' | 'over';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  def: EnemyDef;
  x: number;
  /** Füße (Unterkante) */
  y: number;
  vx: number;
  vy: number;
  /** Rückstoß (verfällt) */
  kx: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  ground: Segment | null;
  climb: Segment | null;
  dir: 1 | -1;
  elite: boolean;
  burn: number;
  burnDps: number;
  atkCd: number;
  flash: number;
  stuck: number;
  hopCd: number;
  t: number;
  dead: boolean;
  // Boss
  slam: number;
  slamCd: number;
  summonCd: number;
  bombCd: number;
}

/** Geschoss, das nicht zu den Figuren gehört (Turm, Schockwelle, Boss-Bombe) */
export interface Shot {
  kind: 'turret' | 'wave' | 'bomb';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  dmg: number;
  owner: Fighter | null;
  pierce: boolean;
  hit: Set<Enemy>;
  dead: boolean;
}

export interface Structure {
  id: number;
  kind: BuildKind;
  /** Rechteck in Welt-Pixeln (oben links) */
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  owner: string;
  segs: Segment[];
  cd: number;
  flash: number;
}

export interface PickState {
  cards: UpgradeDef[];
  sel: number;
  done: boolean;
  chosen: string | null;
  lastY: number;
}

export interface BuildCursor {
  id: string;
  x: number;
  y: number;
  /** erste Ecke (nach dem ersten Drücken) */
  a: { x: number; y: number } | null;
  done: boolean;
}

export interface Marker {
  x: number;
  y: number;
  kind: EnemyKind;
  elite: boolean;
  t: number;
  climbWall: Segment | null;
  fromSide: number;
}

export interface InvPlayer {
  owned: Record<string, number>;
  mods: InvMods;
  base: CharacterStats;
  /** noch aufzustellende Objekte */
  builds: BuildKind[];
  regenAcc: number;
  atkAcc: number;
  downs: number;
  kills: number;
}

export class Invasion {
  phase: InvPhase = 'warn';
  phaseT = 0;
  wave = 1;
  plan: WavePlan;
  enemies: Enemy[] = [];
  shots: Shot[] = [];
  structures: Structure[] = [];
  markers: Marker[] = [];
  picks = new Map<string, PickState>();
  cursors = new Map<string, BuildCursor>();
  players = new Map<string, InvPlayer>();
  core: { x: number; y: number; hp: number; max: number; flash: number } | null = null;
  /** noch zu spawnende Gegner dieser Welle */
  toSpawn = 0;
  spawnT = 0;
  bossSpawned = false;
  luck = 0;
  over = false;
  won = false;
  kills = 0;
  private nextId = 1;
  private floors: Segment[] = [];
  private walls: Segment[] = [];
  private hitByAction = new WeakMap<object, Set<Enemy>>();
  private projHits = new WeakMap<Projectile, Set<Enemy>>();
  private seenProj = new WeakSet<Projectile>();
  private waveDone = new WeakSet<object>();
  private max: number;

  constructor(
    private game: Game,
    public s: InvasionSettings,
  ) {
    this.max = HORDE_MAX[s.horde];
    for (const f of game.fighters) {
      const base = { ...f.char };
      this.players.set(f.id, { owned: {}, mods: modsOf({}), base, builds: [], regenAcc: 0, atkAcc: 0, downs: 0, kills: 0 });
      f.maxHp = f.hp = PLAYER_HP;
      f.stocks = 99;
    }
    this.refreshTerrain();
    if (s.core) {
      const c = this.corePos();
      const max = Math.round(CORE.hp * DIFF[s.diff].core);
      this.core = { x: c.x, y: c.y, hp: max, max, flash: 0 };
    }
    this.plan = wavePlan(1, s, game.fighters.length);
    this.startWarn();
  }

  // -------------------------------------------------------------------
  //  Gelände
  // -------------------------------------------------------------------
  /** Böden (zum Abwerfen) und Wände (zum Klettern) – nach jedem Bauen neu */
  refreshTerrain() {
    const g = this.game;
    this.floors = g.segs.filter((q) => q.kind !== 'wall' && !q.moving && Math.abs(q.x2 - q.x1) > 16 && !q.id.startsWith('inv'));
    this.walls = g.segs.filter((q) => q.kind === 'wall');
  }

  /** Kern: Mitte des breitesten Bodens */
  private corePos(): { x: number; y: number } {
    let best: Segment | null = null;
    for (const f of this.floors) if (!best || Math.abs(f.x2 - f.x1) > Math.abs(best.x2 - best.x1)) best = f;
    if (!best) return { x: WORLD.W / 2, y: WORLD.H * 0.8 };
    const x = (best.x1 + best.x2) / 2;
    return { x, y: floorYAt(best, x) ?? best.y1 };
  }

  private get sc() {
    return this.game.scale;
  }

  private emit(e: GameEvent) {
    this.game.events.push(e);
  }

  // -------------------------------------------------------------------
  //  Ablauf
  // -------------------------------------------------------------------
  private setPhase(p: InvPhase) {
    this.phase = p;
    this.phaseT = 0;
  }

  private startWarn() {
    this.plan = wavePlan(this.wave, this.s, this.game.fighters.length);
    this.toSpawn = this.plan.total;
    this.spawnT = 0;
    this.bossSpawned = !this.plan.boss;
    this.setPhase('warn');
    this.emit({ type: 'invWave', n: this.wave, boss: this.plan.boss, final: this.plan.final });
  }

  /** Läuft die Welle gerade (Figuren dürfen sich bewegen)? */
  get fighting(): boolean {
    return this.phase === 'warn' || this.phase === 'wave' || this.phase === 'cleared' || this.phase === 'over';
  }

  /** Eingaben der Figuren gesperrt? (Kartenwahl, Bauen) */
  frozen(f: Fighter): boolean {
    if (this.phase === 'pick') return true;
    if (this.phase === 'build') return this.cursors.has(f.id) && !this.cursors.get(f.id)!.done;
    return false;
  }

  step(frame: number) {
    this.phaseT++;
    this.stepPlayers(frame);
    switch (this.phase) {
      case 'warn':
        if (this.phaseT >= INV_TIMING.warn) this.setPhase('wave');
        break;
      case 'wave':
        this.stepSpawning();
        if (this.toSpawn <= 0 && this.bossSpawned && !this.enemies.length && !this.markers.length) this.waveCleared();
        break;
      case 'cleared':
        if (this.phaseT >= INV_TIMING.cleared) {
          if (this.plan.final) this.finish(true);
          else this.startPick();
        }
        break;
      case 'pick':
        this.stepPick(frame);
        break;
      case 'build':
        this.stepBuild(frame);
        break;
      case 'over':
        break;
    }
    this.stepMarkers();
    this.stepEnemies(frame);
    this.playerHits(frame);
    this.stepShots();
    this.stepStructures();
    if (this.core && this.core.flash > 0) this.core.flash--;
    this.checkLose();
  }

  private waveCleared() {
    this.setPhase('cleared');
    this.emit({ type: 'invCleared', n: this.wave });
    // Wer am Boden liegt, steht wieder auf
    for (const f of this.game.fighters) {
      if (f.down) this.revive(f, REVIVE.hpAfter);
      f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.15);
    }
  }

  private finish(won: boolean) {
    if (this.over) return;
    this.over = true;
    this.won = won;
    this.setPhase('over');
    this.emit({ type: 'invOver', won, wave: this.wave });
  }

  private checkLose() {
    if (this.over) return;
    if (this.core && this.core.hp <= 0) {
      this.finish(false);
      return;
    }
    const real = this.game.fighters.filter((f) => !f.out);
    if (real.length && real.every((f) => f.down)) this.finish(false);
  }

  /** Abgeschlossene Wellen (für das Ergebnis) */
  get wavesDone(): number {
    return this.won ? this.wave : this.wave - 1;
  }

  // -------------------------------------------------------------------
  //  Spieler: Leben, Wiederbeleben, Upgrades wirken
  // -------------------------------------------------------------------
  private stepPlayers(frame: number) {
    const g = this.game;
    for (const f of g.fighters) {
      const ip = this.players.get(f.id);
      if (!ip) continue;
      if (f.down) {
        // Wiederbeleben: ein Mitspieler steht daneben
        const helper = g.fighters.find((o) => o !== f && o.alive && Math.hypot(o.x - f.x, o.y - f.y) < REVIVE.range * this.sc);
        if (helper) {
          f.reviveT++;
          if (f.reviveT >= REVIVE.frames) {
            this.revive(f, REVIVE.hpAfter);
            this.emit({ type: 'invRevive', x: f.x, y: f.y, id: f.id, by: helper.id });
          }
        } else f.reviveT = Math.max(0, f.reviveT - 2);
        continue;
      }
      if (!f.alive) continue;
      // Selbstheilung
      if (ip.mods.regen > 0 && this.fighting) {
        ip.regenAcc += ip.mods.regen / 60;
        if (ip.regenAcc >= 1) {
          const n = Math.floor(ip.regenAcc);
          ip.regenAcc -= n;
          f.hp = Math.min(f.maxHp, f.hp + n);
        }
      }
      // Schnellere Angriffe: Aktion läuft schneller ab
      if (ip.mods.atk > 1 && f.action && f.action.kind !== 'pending' && f.action.kind !== 'charge') {
        ip.atkAcc += ip.mods.atk - 1;
        while (ip.atkAcc >= 1) {
          ip.atkAcc -= 1;
          f.action.t++;
        }
      }
      if (ip.mods.atk > 1 && f.specialCd > 0) f.specialCd = Math.max(0, f.specialCd - (ip.mods.atk - 1));
      // Schockwelle beim Smash
      const act = f.action;
      if (ip.mods.wave && act && (act.kind === 'smash' || act.kind === 'usmash' || act.kind === 'dsmash') && !this.waveDone.has(act)) {
        const m = f.move();
        if (m && act.t >= m.startup) {
          this.waveDone.add(act);
          for (const dir of act.kind === 'smash' ? [f.facing] : [-1, 1]) {
            this.shots.push({ kind: 'wave', x: f.x + dir * 8 * this.sc, y: f.y - 4 * this.sc, vx: dir * 4 * this.sc, vy: 0, life: 55, dmg: 16 * ip.mods.dmg * act.mult, owner: f, pierce: true, hit: new Set(), dead: false });
          }
        }
      }
    }
    void frame;
  }

  private revive(f: Fighter, hpFrac: number) {
    f.down = false;
    f.reviveT = 0;
    f.hp = Math.max(1, Math.round(f.maxHp * hpFrac));
    f.invuln = 90;
    f.hitstun = 0;
    f.action = null;
  }

  /** Spieler nimmt Schaden (Gegner, Bombe, Sturz) */
  hurtPlayer(f: Fighter, dmg: number, fromX: number, frame: number) {
    if (!f.alive || f.invuln > 0 || this.over) return;
    const d = Math.round(dmg * DIFF[this.s.diff].dmg);
    f.hp -= d;
    const dir = f.x >= fromX ? 1 : -1;
    // kleiner Rückstoß, Prozent spielen hier keine Rolle
    f.takeHit(null, 0, 50, 2.6, 0, dir, 1, frame);
    f.pct = 0;
    f.invuln = 36;
    f.hitlag = 3;
    this.emit({ type: 'invHurt', x: f.x, y: f.y - f.h / 2, id: f.id, dmg: d });
    if (f.hp <= 0) {
      f.hp = 0;
      f.down = true;
      f.reviveT = 0;
      f.action = null;
      f.stats.falls++;
      this.players.get(f.id)!.downs++;
      const fb = this.game.floorBelow(f.x, f.y - 2);
      if (fb && fb.y - f.y < 140) f.y = fb.y;
      f.vx = f.vy = f.lvx = f.lvy = 0;
      this.emit({ type: 'invDown', x: f.x, y: f.y, id: f.id });
    }
  }

  /** Aus dem Bild gefallen: zurück an den Start, kostet etwas Leben */
  fellOut(f: Fighter, frame: number) {
    const sp = this.game.spawns[f.slot % Math.max(1, this.game.spawns.length)] ?? { x: WORLD.W / 2, y: 60 };
    f.reviveAt(sp.x, sp.y, 0);
    this.emit({ type: 'respawn', x: sp.x, y: sp.y, id: f.id });
    f.invuln = 0;
    this.hurtPlayer(f, INV_TIMING.fallDmg / DIFF[this.s.diff].dmg, f.x, frame);
    if (f.alive) f.invuln = 60;
  }

  // -------------------------------------------------------------------
  //  Gegner erzeugen
  // -------------------------------------------------------------------
  private stepSpawning() {
    const g = this.game;
    if (!this.bossSpawned && this.phaseT > 60) {
      this.bossSpawned = true;
      this.markers.push({ x: WORLD.W / 2, y: 30 * this.sc, kind: 'boss', elite: false, t: 90, climbWall: null, fromSide: 0 });
      this.emit({ type: 'invBoss' });
    }
    if (this.toSpawn <= 0) return;
    if (--this.spawnT > 0) return;
    this.spawnT = this.plan.every;
    if (this.enemies.length + this.markers.length >= this.max) return;
    // Kleine Gruppe aus derselben Richtung (Überraschung!)
    const n = Math.min(this.toSpawn, 1 + Math.floor(g.rand() * (this.wave >= 3 ? 3 : 2)));
    const kind = pickWeighted(this.plan.mix, g.rand());
    const anchor = this.spawnSpot(kind);
    for (let i = 0; i < n; i++) {
      const k = i === 0 ? kind : pickWeighted(this.plan.mix, g.rand());
      const spot = k === kind ? anchor : this.spawnSpot(k);
      const elite = g.rand() < this.plan.elite;
      this.markers.push({ ...spot, x: spot.x + (i - (n - 1) / 2) * 10 * this.sc * (spot.fromSide ? 0 : 1), y: spot.y + (spot.fromSide ? i * 12 * this.sc : 0), kind: k, elite, t: 45 + i * 6 });
      this.toSpawn--;
    }
  }

  private spawnSpot(kind: EnemyKind): Omit<Marker, 'kind' | 'elite' | 't'> {
    const g = this.game;
    const s = this.sc;
    if (kind === 'flyer') {
      const side = g.rand() < 0.5 ? -1 : 1;
      return { x: side < 0 ? 6 * s : WORLD.W - 6 * s, y: (30 + g.rand() * 90) * s, climbWall: null, fromSide: side };
    }
    if (kind === 'climber' && this.walls.length && g.rand() < 0.75) {
      const w = this.walls[Math.floor(g.rand() * this.walls.length)];
      const side = this.outerSide(w);
      const bottom = Math.max(w.y1, w.y2);
      return { x: (w.x1 + w.x2) / 2 + side * 7 * s, y: Math.min(WORLD.H - 4, bottom), climbWall: w, fromSide: 0 };
    }
    // Von oben auf einen Boden (nicht direkt auf den Kern)
    const floors = this.floors.length ? this.floors : [];
    if (!floors.length) return { x: 20 + g.rand() * (WORLD.W - 40), y: 6 * s, climbWall: null, fromSide: 0 };
    for (let tries = 0; tries < 6; tries++) {
      const f = floors[Math.floor(g.rand() * floors.length)];
      const lo = Math.min(f.x1, f.x2) + 6,
        hi = Math.max(f.x1, f.x2) - 6;
      const x = lo + g.rand() * Math.max(1, hi - lo);
      if (this.core && Math.abs(x - this.core.x) < 50 * s && tries < 5) continue;
      return { x, y: 6 * s, climbWall: null, fromSide: 0 };
    }
    return { x: g.rand() < 0.5 ? 30 : WORLD.W - 30, y: 6 * s, climbWall: null, fromSide: 0 };
  }

  /** Auf welcher Seite der Wand ist „außen“ (weg vom Kasten)? */
  private outerSide(w: Segment): -1 | 1 {
    if (w.id.endsWith(':l')) return -1;
    if (w.id.endsWith(':r')) return 1;
    return (w.x1 + w.x2) / 2 < WORLD.W / 2 ? -1 : 1;
  }

  private stepMarkers() {
    for (const m of this.markers) {
      if (--m.t > 0) continue;
      this.spawnEnemy(m);
    }
    this.markers = this.markers.filter((m) => m.t > 0);
  }

  private spawnEnemy(m: Marker) {
    const def = ENEMIES[m.kind];
    const s = this.sc;
    const boss = m.kind === 'boss';
    const players = Math.max(1, this.game.fighters.length);
    const size = (m.elite ? ELITE.size : 1) * s;
    const hp = Math.round(def.hp * this.plan.hpMul * (m.elite ? ELITE.hp : 1) * (boss ? 0.6 + 0.4 * players : 1));
    const e: Enemy = {
      id: this.nextId++,
      kind: m.kind,
      def,
      x: m.x,
      y: m.y,
      vx: 0,
      vy: 0,
      kx: 0,
      w: def.w * size,
      h: def.h * size,
      hp,
      maxHp: hp,
      dmg: def.dmg * (m.elite ? ELITE.dmg : 1),
      speed: def.speed * s * (0.9 + this.game.rand() * 0.25),
      ground: null,
      climb: m.climbWall,
      dir: m.fromSide ? (m.fromSide < 0 ? 1 : -1) : this.game.rand() < 0.5 ? -1 : 1,
      elite: m.elite,
      burn: 0,
      burnDps: 0,
      atkCd: 30,
      flash: 0,
      stuck: 0,
      hopCd: 60,
      t: 0,
      dead: false,
      slam: 0,
      slamCd: 360,
      summonCd: 240,
      bombCd: 150,
    };
    if (e.climb) e.dir = this.outerSide(e.climb) === -1 ? 1 : -1;
    this.enemies.push(e);
    this.emit({ type: 'invSpawn', x: e.x, y: e.y - e.h / 2, kind: e.kind });
  }

  // -------------------------------------------------------------------
  //  Gegner bewegen
  // -------------------------------------------------------------------
  /** Ziel eines Gegners: Kern, außer ein Spieler ist ganz nah (oder es gibt keinen Kern) */
  private targetOf(e: Enemy): { x: number; y: number; player: Fighter | null } | null {
    let best: Fighter | null = null;
    let bd = Infinity;
    for (const f of this.game.fighters) {
      if (!f.alive) continue;
      const d = Math.hypot(f.x - e.x, f.y - e.y);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    const aggro = (e.kind === 'boss' ? 140 : 60) * this.sc;
    if (this.core && !(best && bd < aggro && e.kind !== 'flyer')) return { x: this.core.x, y: this.core.y, player: null };
    return best ? { x: best.x, y: best.y, player: best } : null;
  }

  private stepEnemies(frame: number) {
    const s = this.sc;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.t++;
      if (e.flash > 0) e.flash--;
      if (e.atkCd > 0) e.atkCd--;
      if (e.hopCd > 0) e.hopCd--;
      if (e.burn > 0) {
        e.burn--;
        if (e.burn % 20 === 0) this.damageEnemy(e, (e.burnDps * 20) / 60, null, { noFx: true });
        if (e.dead) continue;
      }
      if (this.phase === 'over') continue;
      const tgt = this.targetOf(e);
      if (e.kind === 'boss') this.moveBoss(e, tgt, frame);
      else if (e.def.move === 'fly') this.moveFlyer(e, tgt);
      else this.moveWalker(e, tgt);
      if (e.y > WORLD.H + 60 || e.x < -80 || e.x > WORLD.W + 80) {
        e.dead = true;
        continue;
      }
      this.enemyContact(e, frame);
    }
    if (this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);
    void s;
  }

  private moveFlyer(e: Enemy, tgt: { x: number; y: number; player: Fighter | null } | null) {
    const s = this.sc;
    const tx = tgt ? tgt.x : WORLD.W / 2;
    const ty = tgt ? tgt.y - (tgt.player ? tgt.player.h / 2 : CORE.r * s) : WORLD.H / 2;
    const cy = e.y - e.h / 2;
    const a = Math.atan2(ty - cy, tx - e.x);
    const sp = e.speed * 1.4;
    e.vx += (Math.cos(a) * sp - e.vx) * 0.06;
    e.vy += (Math.sin(a) * sp - e.vy) * 0.06 + Math.sin((e.t + e.id * 17) * 0.12) * 0.05 * s;
    e.x += e.vx + e.kx;
    e.y += e.vy;
    e.kx *= 0.85;
    e.dir = e.vx >= 0 ? 1 : -1;
  }

  private moveBoss(e: Enemy, tgt: { x: number; y: number; player: Fighter | null } | null, frame: number) {
    const s = this.sc;
    const g = this.game;
    const tx = tgt ? tgt.x : WORLD.W / 2;
    const floor = g.floorBelow(e.x, e.y);
    if (e.slam > 0) {
      // Stampfen: fällt herunter, bleibt kurz liegen (verwundbar), steigt wieder
      e.slam++;
      if (e.slam < 40) {
        e.vy = Math.min(MAX_FALL * 1.6 * s, e.vy + 0.4 * s);
        e.y += e.vy;
        if (floor && e.y >= floor.y) {
          e.y = floor.y;
          e.slam = 40;
          e.vy = 0;
          this.emit({ type: 'invSlam', x: e.x, y: e.y });
          for (const f of g.fighters) if (f.alive && Math.abs(f.x - e.x) < 60 * s && Math.abs(f.y - e.y) < 30 * s) this.hurtPlayer(f, 18, e.x, frame);
          if (this.core && Math.abs(this.core.x - e.x) < 50 * s && Math.abs(this.core.y - e.y) < 30 * s) this.hurtCore(e.def.coreDmg, e.x, e.y);
        }
      } else if (e.slam < 130) {
        // liegt am Boden
      } else {
        e.y -= 1.2 * s;
        if (e.slam > 180) {
          e.slam = 0;
          e.slamCd = 360;
        }
      }
      return;
    }
    const hoverY = Math.max(e.h + 14 * s, (tgt ? tgt.y : WORLD.H * 0.7) - 52 * s);
    const dx = tx - e.x;
    e.vx += (Math.sign(dx) * Math.min(Math.abs(dx) * 0.02, e.speed) - e.vx) * 0.05;
    e.x += e.vx + e.kx;
    e.kx *= 0.9;
    e.y += (hoverY - e.y) * 0.03 + Math.sin(e.t * 0.05) * 0.15 * s;
    e.dir = e.vx >= 0 ? 1 : -1;
    if (--e.summonCd <= 0) {
      e.summonCd = 300;
      for (let i = 0; i < 3 && this.enemies.length + this.markers.length < this.max; i++) {
        this.markers.push({ x: e.x + (i - 1) * 14 * s, y: e.y, kind: this.wave >= 6 && i === 1 ? 'jumper' : 'crawler', elite: false, t: 20 + i * 8, climbWall: null, fromSide: 0 });
      }
      this.emit({ type: 'invSummon', x: e.x, y: e.y });
    }
    if (--e.bombCd <= 0) {
      e.bombCd = 110;
      this.shots.push({ kind: 'bomb', x: e.x, y: e.y, vx: e.vx * 0.5, vy: 0.5 * s, life: 400, dmg: 12, owner: null, pierce: false, hit: new Set(), dead: false });
    }
    if (--e.slamCd <= 0 && Math.abs(dx) < 30 * s) {
      e.slam = 1;
      e.vy = 0;
    }
  }

  private moveWalker(e: Enemy, tgt: { x: number; y: number; player: Fighter | null } | null) {
    const s = this.sc;
    const g = this.game;
    // --- Klettern ---
    if (e.climb) {
      const w = e.climb;
      const top = Math.min(w.y1, w.y2);
      e.y -= e.speed * (e.kind === 'climber' ? 1.3 : 0.6);
      const wx = wallXAt(w, Math.max(top, Math.min(Math.max(w.y1, w.y2), e.y))) ?? w.x1;
      const side = e.dir > 0 ? -1 : 1; // Gegner steht vor der Wand, Blick zur Wand
      e.x = wx + side * (e.w / 2 + 0.5);
      if (e.y - e.h * 0.3 <= top) {
        // oben angekommen: über die Kante auf den Boden dahinter
        const fx = wx + e.dir * (e.w / 2 + 2);
        const fb = g.floorBelow(fx, top - 3);
        e.climb = null;
        e.stuck = 0;
        if (fb && Math.abs(fb.y - top) < 6) {
          e.x = fx;
          e.y = fb.y;
          e.ground = fb.seg;
        } else {
          e.x = fx;
          e.y = top - 1;
          e.ground = null;
          e.vy = 0;
        }
      }
      return;
    }
    // --- In der Luft ---
    if (!e.ground) {
      const oy = e.y;
      e.vy = Math.min(MAX_FALL * s, e.vy + GRAV * s);
      e.y += e.vy;
      e.x += e.vx + e.kx;
      e.kx *= 0.9;
      if (e.vy >= 0) {
        const fb = g.floorBelow(e.x, oy);
        if (fb && e.y >= fb.y) {
          e.y = fb.y;
          e.ground = fb.seg;
          e.vy = 0;
          e.vx = 0;
        }
      }
      // Wand im Flug: abprallen
      const wall = this.wallAhead(e, e.x - (e.vx + e.kx), e.x);
      if (wall) {
        e.x = wall.x - Math.sign(e.vx + e.kx || e.dir) * (e.w / 2 + 0.5);
        e.vx = e.kx = 0;
      }
      return;
    }
    // --- Am Boden ---
    let want = 0;
    if (tgt) {
      const dx = tgt.x - e.x;
      want = Math.abs(dx) < 2 * s ? 0 : Math.sign(dx);
      const above = tgt.y < e.y - 20 * s;
      // Ziel liegt höher: Springer springen gezielt, alle anderen hüpfen, wenn sie darunter festhängen
      if (above && e.hopCd <= 0) {
        const under = Math.abs(dx) < 40 * s;
        if (e.kind === 'jumper' || (under && e.stuck > 50)) {
          const hgt = Math.min(95 * s, e.y - tgt.y + 16 * s);
          e.vy = -Math.sqrt(2 * GRAV * s * hgt);
          e.vx = Math.sign(dx || e.dir) * e.speed * (e.kind === 'jumper' ? 1.6 : 1);
          e.ground = null;
          e.hopCd = e.kind === 'jumper' ? 70 : 130;
          e.stuck = 0;
          this.emit({ type: 'invHop', x: e.x, y: e.y });
          return;
        }
      }
      if (above && Math.abs(dx) < 40 * s) e.stuck++;
    }
    if (want !== 0) e.dir = want as 1 | -1;
    const nx = e.x + want * e.speed + e.kx;
    e.kx *= 0.85;
    const wall = this.wallAhead(e, e.x, nx);
    if (wall) {
      e.x = wall.x - Math.sign(nx - e.x || e.dir) * (e.w / 2 + 0.5);
      const st = this.structureOf(wall.seg);
      if (st && e.atkCd <= 0) {
        // Gebaute Wand: angreifen (Bohrer besonders stark)
        e.atkCd = 40;
        st.hp -= e.def.wallDmg * DIFF[this.s.diff].dmg;
        st.flash = 6;
        this.emit({ type: 'invWallHit', x: wall.x, y: e.y - e.h / 2 });
      } else if (!st) {
        e.stuck++;
        if (e.kind === 'climber' || e.stuck > CLIMB_DELAY) {
          e.climb = wall.seg;
          e.ground = null;
          e.stuck = 0;
          e.dir = (Math.sign(nx - e.x) || e.dir) as 1 | -1;
        }
      }
    } else e.x = nx;
    // Boden unter den Füßen weg → fallen
    // fängt gerade an zu klettern (Boden ist weg)
    if (e.climb || !e.ground) return;
    const gr = e.ground;
    const fy = floorYAt(gr, e.x);
    if (fy === null || !g.segs.includes(gr)) {
      e.ground = null;
      e.vy = 0;
      e.vx = want * e.speed * 0.6;
    } else e.y = fy;
  }

  /** Wand zwischen x0 und x1 auf Körperhöhe? */
  private wallAhead(e: Enemy, x0: number, x1: number): { x: number; seg: Segment } | null {
    if (x0 === x1) return null;
    const dir = Math.sign(x1 - x0);
    const front0 = x0 + (dir * e.w) / 2,
      front1 = x1 + (dir * e.w) / 2;
    const yTop = e.y - e.h + 1,
      yBot = e.y - 1;
    for (const w of this.walls) {
      const lo = Math.min(w.y1, w.y2),
        hi = Math.max(w.y1, w.y2);
      if (hi < yTop || lo > yBot) continue;
      const wx = wallXAt(w, Math.max(lo, Math.min(hi, (yTop + yBot) / 2))) ?? w.x1;
      if (dir > 0 ? front0 <= wx + 0.01 && front1 > wx : front0 >= wx - 0.01 && front1 < wx) return { x: wx, seg: w };
    }
    return null;
  }

  private structureOf(seg: Segment): Structure | null {
    if (!seg.id.startsWith('inv')) return null;
    return this.structures.find((st) => st.segs.includes(seg)) ?? null;
  }

  /** Gegner berühren Spieler und Kern */
  private enemyContact(e: Enemy, frame: number) {
    const s = this.sc;
    const ex = e.x - e.w / 2,
      ey = e.y - e.h;
    for (const f of this.game.fighters) {
      if (!f.alive || f.invuln > 0) continue;
      const hb = f.hurtbox();
      if (!(ex < hb.x + hb.w && ex + e.w > hb.x && ey < hb.y + hb.h && ey + e.h > hb.y)) continue;
      if (e.atkCd > 0) continue;
      e.atkCd = 50;
      this.hurtPlayer(f, e.dmg, e.x, frame);
      const th = this.players.get(f.id)?.mods.thorns ?? 0;
      if (th > 0) this.damageEnemy(e, th, f, { noChain: true });
      if (e.dead) return;
    }
    if (this.core && e.kind !== 'boss') {
      const c = this.core;
      const d = Math.hypot(c.x - e.x, c.y - CORE.r * s - (e.y - e.h / 2));
      if (d < CORE.r * s + e.w / 2) {
        if (e.kind === 'flyer') {
          // Flieger stürzen sich auf den Kern
          this.hurtCore(e.def.coreDmg * (e.elite ? ELITE.dmg : 1), e.x, e.y - e.h / 2);
          e.dead = true;
          this.emit({ type: 'invDie', x: e.x, y: e.y - e.h / 2, color: e.def.color, big: false, kind: e.kind });
        } else if (e.atkCd <= 0) {
          e.atkCd = 45;
          this.hurtCore(e.def.coreDmg * (e.elite ? ELITE.dmg : 1), e.x, e.y - e.h / 2);
        }
      }
    }
  }

  private hurtCore(dmg: number, x: number, y: number) {
    if (!this.core || this.over) return;
    const d = Math.round(dmg * DIFF[this.s.diff].dmg);
    this.core.hp = Math.max(0, this.core.hp - d);
    this.core.flash = 6;
    this.emit({ type: 'invCoreHit', x, y, dmg: d });
  }

  // -------------------------------------------------------------------
  //  Spieler treffen Gegner
  // -------------------------------------------------------------------
  private playerHits(frame: number) {
    const g = this.game;
    // Nahkampf
    for (const f of g.fighters) {
      if (!f.alive || f.hitlag > 0) continue;
      const hb0 = f.activeHitbox();
      if (!hb0) continue;
      const act = f.action!;
      const m = f.move()!;
      const ip = this.players.get(f.id)!;
      const r = ip.mods.reach;
      const hb = r > 1 ? { x: hb0.x - (hb0.w * (r - 1)) / 2, y: hb0.y - (hb0.h * (r - 1)) / 2, w: hb0.w * r, h: hb0.h * r } : hb0;
      let set = this.hitByAction.get(act);
      if (!set) this.hitByAction.set(act, (set = new Set()));
      const smashy = act.kind === 'smash' || act.kind === 'usmash' || act.kind === 'dsmash';
      for (const e of this.enemies) {
        if (e.dead || set.has(e)) continue;
        if (!(hb.x < e.x + e.w / 2 && hb.x + hb.w > e.x - e.w / 2 && hb.y < e.y && hb.y + hb.h > e.y - e.h)) continue;
        set.add(e);
        const dir = e.x >= f.x ? 1 : -1;
        const dmg = m.damage * act.mult * INV_PLAYER_DMG * ip.mods.dmg;
        this.knock(e, dir, dmg, smashy || m.angle > 60);
        this.damageEnemy(e, dmg, f, {});
        if (set.size === 1) f.hitlag = Math.max(f.hitlag, smashy ? 6 : 3);
      }
    }
    // Geschosse der Figuren
    for (const p of g.projectiles) {
      if (p.dead) continue;
      const ip = this.players.get(p.owner.id);
      if (!ip) continue;
      if (!this.seenProj.has(p)) {
        this.seenProj.add(p);
        // Mehrfachschuss: zusätzliche Geschosse im Fächer
        for (let i = 1; i <= ip.mods.multi; i++) {
          for (const sgn of [-1, 1]) {
            if (i === ip.mods.multi && sgn === 1 && i % 2 === 0) continue;
            const c: Projectile = { ...p, vy: p.vy + sgn * 0.7 * i * this.sc, hits: undefined, dead: false };
            this.seenProj.add(c);
            g.projectiles.push(c);
          }
        }
      }
      const def = PROJECTILES[p.kind] ?? PROJECTILES.feuerball;
      let set = this.projHits.get(p);
      if (!set) this.projHits.set(p, (set = new Set()));
      const bx = p.x - p.w / 2,
        by = p.y - p.h / 2;
      for (const e of this.enemies) {
        if (e.dead || set.has(e)) continue;
        if (!(bx < e.x + e.w / 2 && bx + p.w > e.x - e.w / 2 && by < e.y && by + p.h > e.y - e.h)) continue;
        set.add(e);
        const dmg = def.damage * INV_PLAYER_DMG * ip.mods.dmg;
        this.knock(e, Math.sign(p.vx) || p.dir, dmg * 0.6, false);
        this.damageEnemy(e, dmg, p.owner, {});
        if (!ip.mods.pierce && !def.pierce) {
          p.dead = true;
          break;
        }
      }
    }
    void frame;
  }

  private knock(e: Enemy, dir: number, dmg: number, up: boolean) {
    const p = e.def.push;
    e.kx = dir * Math.min(5, 1.2 + dmg * 0.09) * p * this.sc;
    if (up && e.kind !== 'boss' && e.def.move !== 'fly' && !e.climb) {
      e.ground = null;
      e.vy = -Math.min(4, 1.5 + dmg * 0.06) * p * this.sc;
      e.vx = 0;
    }
  }

  /** Schaden an einem Gegner (mit allen Upgrade-Effekten des Angreifers) */
  damageEnemy(e: Enemy, raw: number, by: Fighter | null, o: { noChain?: boolean; noFx?: boolean; noBoom?: boolean }) {
    if (e.dead) return;
    const ip = by ? this.players.get(by.id) : undefined;
    let dmg = raw;
    let crit = false;
    if (ip && ip.mods.crit > 0 && !o.noFx && this.game.rand() < ip.mods.crit) {
      dmg *= 2;
      crit = true;
    }
    e.hp -= dmg;
    e.flash = 4;
    if (by) {
      by.stats.damage += dmg;
      if (ip && ip.mods.steal > 0) by.hp = Math.min(by.maxHp, by.hp + dmg * ip.mods.steal);
    }
    if (!o.noFx) this.emit({ type: 'invHit', x: e.x, y: e.y - e.h / 2, dmg: Math.round(dmg), crit });
    if (ip && ip.mods.fire > 0 && !o.noFx) {
      e.burn = 180;
      e.burnDps = 4 * ip.mods.fire;
    }
    // Kettenblitz
    if (ip && ip.mods.chain > 0 && !o.noChain) {
      const near = this.enemies
        .filter((q) => q !== e && !q.dead && Math.abs(q.x - e.x) < 70 * this.sc && Math.abs(q.y - e.y) < 70 * this.sc)
        .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))
        .slice(0, ip.mods.chain);
      for (const q of near) {
        this.emit({ type: 'invZap', x1: e.x, y1: e.y - e.h / 2, x2: q.x, y2: q.y - q.h / 2 });
        this.damageEnemy(q, raw * 0.5, by, { noChain: true });
      }
    }
    if (e.hp <= 0) this.killEnemy(e, by, o.noBoom ?? false);
  }

  private killEnemy(e: Enemy, by: Fighter | null, noBoom: boolean) {
    e.dead = true;
    this.kills++;
    const ip = by ? this.players.get(by.id) : undefined;
    if (by) by.stats.kos++;
    if (ip) ip.kills++;
    if (e.elite) this.luck += 0.6;
    this.emit({ type: 'invDie', x: e.x, y: e.y - e.h / 2, color: e.def.color, big: e.elite || e.kind === 'boss', kind: e.kind });
    if (ip && ip.mods.boom > 0 && !noBoom) {
      const r = (24 + 8 * ip.mods.boom) * this.sc;
      this.emit({ type: 'invBoom', x: e.x, y: e.y - e.h / 2, r });
      for (const q of this.enemies) {
        if (q.dead || q === e) continue;
        if (Math.hypot(q.x - e.x, q.y - e.y) > r) continue;
        this.damageEnemy(q, 14 * ip.mods.boom, by, { noChain: true, noBoom: true });
      }
    }
  }

  // -------------------------------------------------------------------
  //  Geschosse (Türme, Schockwellen, Boss-Bomben)
  // -------------------------------------------------------------------
  private stepShots() {
    const s = this.sc;
    const g = this.game;
    for (const sh of this.shots) {
      if (sh.dead) continue;
      const oy = sh.y;
      if (sh.kind === 'bomb') sh.vy = Math.min(4 * s, sh.vy + 0.12 * s);
      sh.x += sh.vx;
      sh.y += sh.vy;
      if (--sh.life <= 0 || sh.x < -20 || sh.x > WORLD.W + 20 || sh.y > WORLD.H + 20) {
        sh.dead = true;
        continue;
      }
      if (sh.kind === 'bomb') {
        const fb = g.floorBelow(sh.x, oy);
        let hit = !!(fb && sh.y >= fb.y);
        for (const f of g.fighters) if (f.alive && Math.abs(f.x - sh.x) < 8 * s && sh.y > f.y - f.h && sh.y < f.y) hit = true;
        if (hit) {
          sh.dead = true;
          this.emit({ type: 'invBoom', x: sh.x, y: sh.y, r: 20 * s });
          for (const f of g.fighters) if (f.alive && Math.hypot(f.x - sh.x, f.y - f.h / 2 - sh.y) < 22 * s) this.hurtPlayer(f, sh.dmg, sh.x, g.frame);
          if (this.core && Math.hypot(this.core.x - sh.x, this.core.y - sh.y) < 24 * s) this.hurtCore(sh.dmg, sh.x, sh.y);
        }
        continue;
      }
      for (const e of this.enemies) {
        if (e.dead || sh.hit.has(e)) continue;
        const hh = sh.kind === 'wave' ? 10 * s : 4 * s;
        if (!(sh.x > e.x - e.w / 2 - 2 && sh.x < e.x + e.w / 2 + 2 && sh.y + hh / 2 > e.y - e.h && sh.y - hh / 2 < e.y)) continue;
        sh.hit.add(e);
        this.knock(e, Math.sign(sh.vx) || 1, sh.dmg * 0.5, sh.kind === 'wave');
        this.damageEnemy(e, sh.dmg, sh.owner, { noChain: sh.kind !== 'wave' });
        if (!sh.pierce) {
          sh.dead = true;
          break;
        }
      }
    }
    if (this.shots.some((q) => q.dead)) this.shots = this.shots.filter((q) => !q.dead);
  }

  // -------------------------------------------------------------------
  //  Gebaute Objekte
  // -------------------------------------------------------------------
  private stepStructures() {
    const s = this.sc;
    const g = this.game;
    let removed = false;
    for (const st of this.structures) {
      if (st.flash > 0) st.flash--;
      if (st.hp <= 0) {
        removed = true;
        continue;
      }
      if (!this.fighting || this.phase === 'over') continue;
      if (st.kind === 'turret') {
        if (--st.cd > 0) continue;
        const cx = st.x + st.w / 2,
          cy = st.y + 2 * s;
        let best: Enemy | null = null;
        let bd = TURRET.range * s;
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - cx, e.y - e.h / 2 - cy);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (!best) continue;
        st.cd = TURRET.every;
        const a = Math.atan2(best.y - best.h / 2 - cy, best.x - cx);
        this.shots.push({ kind: 'turret', x: cx, y: cy, vx: Math.cos(a) * TURRET.speed * s, vy: Math.sin(a) * TURRET.speed * s, life: 60, dmg: TURRET.dmg, owner: null, pierce: false, hit: new Set(), dead: false });
        this.emit({ type: 'invTurret', x: cx, y: cy });
      } else if (st.kind === 'trap') {
        for (const e of this.enemies) {
          if (e.x < st.x || e.x > st.x + st.w || e.y < st.y - 2 || e.y - e.h > st.y + st.h) continue;
          if ((g.frame + e.id) % 15 === 0) this.damageEnemy(e, TRAP_DPS / 4, null, { noFx: true });
          if (g.frame % 30 === 0) this.emit({ type: 'invZap', x1: e.x, y1: st.y, x2: e.x, y2: e.y - e.h });
        }
      } else if (st.kind === 'heal') {
        if (g.frame % 10 !== 0) continue;
        for (const f of g.fighters) {
          if (!f.alive) continue;
          if (f.x < st.x - 16 * s || f.x > st.x + st.w + 16 * s || f.y < st.y - 50 * s || f.y > st.y + st.h + 8 * s) continue;
          f.hp = Math.min(f.maxHp, f.hp + HEAL_PS / 6);
        }
      }
    }
    if (removed) {
      for (const st of this.structures.filter((q) => q.hp <= 0)) {
        this.emit({ type: 'invBreak', x: st.x + st.w / 2, y: st.y + st.h / 2 });
        this.removeSegs(st);
      }
      this.structures = this.structures.filter((q) => q.hp > 0);
      this.refreshTerrain();
    }
  }

  private removeSegs(st: Structure) {
    const g = this.game;
    g.segs = g.segs.filter((q) => !st.segs.includes(q));
    for (const f of g.fighters) if (f.ground && st.segs.includes(f.ground)) f.ground = null;
    for (const e of this.enemies) {
      if (e.ground && st.segs.includes(e.ground)) e.ground = null;
      if (e.climb && st.segs.includes(e.climb)) e.climb = null;
    }
  }

  /** Objekt aus zwei Ecken bauen */
  build(kind: BuildKind, owner: string, a: { x: number; y: number }, b: { x: number; y: number }): Structure {
    const s = this.sc;
    const def = BUILDS[kind];
    let x = Math.min(a.x, b.x),
      y = Math.min(a.y, b.y),
      w = Math.abs(a.x - b.x),
      h = Math.abs(a.y - b.y);
    if (w < def.minW * s) {
      x -= (def.minW * s - w) / 2;
      w = def.minW * s;
    }
    if (h < def.minH * s) {
      y -= def.minH * s - h;
      h = def.minH * s;
    }
    const id = this.nextId++;
    const segs: Segment[] = [];
    const pre = `inv${id}`;
    if (kind === 'wall' || kind === 'turret') {
      segs.push({ id: pre + ':t', x1: x, y1: y, x2: x + w, y2: y, type: 'solid', kind: 'floor' });
      segs.push({ id: pre + ':l', x1: x, y1: y, x2: x, y2: y + h, type: 'solid', kind: 'wall' });
      segs.push({ id: pre + ':r', x1: x + w, y1: y, x2: x + w, y2: y + h, type: 'solid', kind: 'wall' });
    } else if (kind === 'heal') {
      segs.push({ id: pre + ':t', x1: x, y1: y, x2: x + w, y2: y, type: 'pass', kind: 'floor' });
    }
    const hp = Math.round(def.hp * (1 + (this.wave - 1) * 0.06));
    const st: Structure = { id, kind, x, y, w, h, hp, maxHp: hp, owner, segs, cd: 20, flash: 10 };
    this.structures.push(st);
    this.game.segs.push(...segs);
    this.refreshTerrain();
    this.emit({ type: 'invBuild', x: x + w / 2, y: y + h / 2, kind });
    return st;
  }

  // -------------------------------------------------------------------
  //  Kartenwahl (an der Wand, Stick + Angriff)
  // -------------------------------------------------------------------
  private startPick() {
    this.picks.clear();
    const g = this.game;
    for (const f of g.fighters) {
      const ip = this.players.get(f.id)!;
      const cards = drawCards(() => g.rand(), ip.owned, { build: this.s.build, core: !!this.core, luck: this.luck });
      this.picks.set(f.id, { cards, sel: 0, done: !cards.length, chosen: null, lastY: 0 });
    }
    this.luck = 0;
    this.setPhase('pick');
    this.emit({ type: 'invPick' });
  }

  private stepPick(frame: number) {
    const g = this.game;
    const timeout = this.phaseT >= INV_TIMING.pickMax;
    for (const f of g.fighters) {
      const pk = this.picks.get(f.id);
      if (!pk || pk.done) continue;
      const inp = g.inputs.get(f.id)!;
      const y = Math.abs(inp.y) > 0.5 ? Math.sign(inp.y) : 0;
      const x = Math.abs(inp.x) > 0.5 ? Math.sign(inp.x) : 0;
      const d = y || x;
      if (d !== pk.lastY && d !== 0) {
        pk.sel = (pk.sel + d + pk.cards.length) % pk.cards.length;
        this.emit({ type: 'invSelect', id: f.id });
      }
      pk.lastY = d;
      const press = this.phaseT > 30 && (inp.consume(BTN.ATTACK, frame) || inp.consume(BTN.JUMP, frame));
      if (press || timeout) this.choose(f, pk);
    }
    if ([...this.picks.values()].every((p) => p.done) && this.phaseT > 20) this.afterPick();
  }

  /** Karte per Antippen am Handy wählen */
  pickCard(id: string, idx: number) {
    if (this.phase !== 'pick') return;
    const pk = this.picks.get(id);
    const f = this.game.fighters.find((q) => q.id === id);
    if (!pk || pk.done || !f || !Number.isInteger(idx) || idx < 0 || idx >= pk.cards.length) return;
    pk.sel = idx;
    this.choose(f, pk);
  }

  private choose(f: Fighter, pk: PickState) {
    const u = pk.cards[pk.sel];
    pk.done = true;
    pk.chosen = u?.id ?? null;
    if (!u) return;
    this.applyUpgrade(f, u);
    this.emit({ type: 'invChosen', id: f.id, card: u.id, rarity: u.rarity });
  }

  /** Karte anwenden (auch für Tests) */
  applyUpgrade(f: Fighter, u: UpgradeDef) {
    const ip = this.players.get(f.id)!;
    if (u.kind === 'build') {
      ip.builds.push(u.build!);
      return;
    }
    if (u.kind === 'team') {
      if (u.id === 'coreFix' && this.core) this.core.hp = Math.min(this.core.max, this.core.hp + this.core.max * 0.4);
      if (u.id === 'coreMax' && this.core) {
        const add = Math.round(this.core.max * 0.25);
        this.core.max += add;
        this.core.hp += add;
      }
      if (u.id === 'medic') for (const o of this.game.fighters) o.hp = o.maxHp;
      return;
    }
    ip.owned[u.id] = (ip.owned[u.id] ?? 0) + 1;
    ip.mods = modsOf(ip.owned);
    const m = ip.mods;
    f.char = { ...ip.base, runSpeed: ip.base.runSpeed * m.speed, airSpeed: ip.base.airSpeed * m.speed, jumpHeight: ip.base.jumpHeight * m.jump, doubleJumpHeight: ip.base.doubleJumpHeight * m.jump };
    const grow = m.maxHp - f.maxHp;
    f.maxHp = m.maxHp;
    if (u.id === 'hp') f.hp = f.maxHp;
    else f.hp = Math.min(f.maxHp, f.hp + Math.max(0, grow));
  }

  private afterPick() {
    const builders = this.game.fighters.filter((f) => this.players.get(f.id)!.builds.length > 0);
    if (this.s.build && builders.length) {
      this.cursors.clear();
      for (const f of builders) this.cursors.set(f.id, { id: f.id, x: f.x, y: f.y - f.h, a: null, done: false });
      this.setPhase('build');
      this.emit({ type: 'invBuildStart' });
      return;
    }
    this.wave++;
    this.startWarn();
  }

  // -------------------------------------------------------------------
  //  Bauphase: Cursor per Stick, Angriff setzt Ecke 1 und Ecke 2
  // -------------------------------------------------------------------
  private stepBuild(frame: number) {
    const g = this.game;
    const s = this.sc;
    const limit = this.s.buildSecs * 60;
    for (const c of this.cursors.values()) {
      if (c.done) continue;
      const inp: PlayerInput = g.inputs.get(c.id)!;
      const ip = this.players.get(c.id)!;
      const sp = (inp.held(BTN.SHIELD) ? 0.8 : 2.6) * s;
      c.x = Math.max(0, Math.min(WORLD.W, c.x + inp.x * sp));
      c.y = Math.max(0, Math.min(WORLD.H, c.y + inp.y * sp));
      if (inp.consume(BTN.ATTACK, frame)) {
        if (!c.a) {
          c.a = { x: c.x, y: c.y };
          this.emit({ type: 'invSelect', id: c.id });
        } else {
          const kind = ip.builds.shift()!;
          this.build(kind, c.id, c.a, { x: c.x, y: c.y });
          c.a = null;
          if (!ip.builds.length) c.done = true;
        }
      }
      if (inp.consume(BTN.JUMP, frame) && c.a) c.a = null;
      // Spezial = später bauen (Karte bleibt für die nächste Pause)
      if (inp.consume(BTN.SPECIAL, frame)) c.done = true;
    }
    const all = [...this.cursors.values()].every((c) => c.done);
    if (all || this.phaseT >= limit) {
      this.cursors.clear();
      this.wave++;
      this.startWarn();
    }
  }

  /** Sekunden bis zum Ende der Kartenwahl/Bauphase */
  get secsLeft(): number {
    if (this.phase === 'pick') return Math.max(0, Math.ceil((INV_TIMING.pickMax - this.phaseT) / 60));
    if (this.phase === 'build') return Math.max(0, Math.ceil((this.s.buildSecs * 60 - this.phaseT) / 60));
    if (this.phase === 'warn') return Math.max(0, Math.ceil((INV_TIMING.warn - this.phaseT) / 60));
    return 0;
  }

  /** Gegner, die in dieser Welle noch kommen oder leben */
  get remaining(): number {
    return this.toSpawn + this.enemies.length + this.markers.length + (this.bossSpawned ? 0 : 1);
  }
}

/** Für den Movekatalog: Schaden eines Moves gegen Gegner (Tests/Anzeige) */
export function invMoveDamage(kind: keyof typeof MOVES, mods: InvMods): number {
  return MOVES[kind].damage * INV_PLAYER_DMG * mods.dmg;
}

/** Upgrade-Karte per id (für Tests) */
export function upgrade(id: string): UpgradeDef {
  const u = UPGRADE_BY_ID.get(id);
  if (!u) throw new Error('Unbekannte Karte ' + id);
  return u;
}
