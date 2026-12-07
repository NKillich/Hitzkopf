import { BLAST, CRACKS, FINAL, FPS, ITEMS, KB, PROJECTILES, PUDDLE, RULES, STAINS, WORLD, type GameMode, type SplatterMode } from '../../shared/config';
import { AUTO_LAVA, fanAccel, fanActive, FAN_VEC, lavaLevel, moverFactor, sawPoint, type Lava } from '../../shared/hazards';
import { floorYAt, wallXAt, resolveSpawns, solidRects, toSegments, type MapBox, type MapData, type Rect, type Segment } from '../../shared/map';
import { PHYS } from '../../shared/config';
import type { FighterStatus, ResultRow } from '../../shared/protocol';
import { Fighter, resetLedges, type FighterInfo, type GameEvent, type Projectile } from './fighter';
import { PlayerInput } from './input';
import { botPacket } from './bots';
import { pushOutOfRects } from './physics';
import { Invasion } from './invasion';
import type { InvasionSettings } from '../../shared/invasion';

export interface GameOptions {
  lives: number;
  timeLimit: number; // Sekunden, 0 = aus
  /** Test-Modus im Editor: unendlich Leben, kein Spielende */
  test?: boolean;
  /** Sudden Death in der letzten Minute (Standard: an) */
  sudden?: boolean;
  /** Spritzer bei Treffern (Standard: Blut) */
  splatter?: SplatterMode;
  /** Leben (Standard) oder Zeit mit Punkten */
  mode?: GameMode;
  /** Treffer gegen das eigene Team */
  friendlyFire?: boolean;
  /** Items fallen vom Himmel */
  items?: boolean;
  /** Final Smash (Standard: an) */
  finalSmash?: boolean;
  /** Einstellungen für den Modus Invasion */
  invasion?: InvasionSettings;
}

/** Item auf dem Spielfeld */
export interface Item {
  id: number;
  kind: 'senf' | 'burger';
  x: number;
  y: number;
  vy: number;
  landed: boolean;
  born: number;
}

/** Pfütze (Spezial unten): Gegner rutschen beim Rennen aus */
export interface Puddle {
  x: number;
  y: number;
  w: number;
  owner: string;
  team: number;
  born: number;
}

interface MoverState {
  box: MapBox;
  seg: Segment;
  base: { x1: number; x2: number; y1: number; y2: number };
  ox: number;
  oy: number;
}

/**
 * Eine Spielrunde. Läuft rein logisch mit festem 60-Hz-Takt (`step()`),
 * das Zeichnen übernimmt der Renderer, Effekte/Sound hören auf `events`.
 */
/** Fleck von einem Hot Dog (Ketchup oder Gurkenscheibe) auf Boden oder Wand */
export interface Stain {
  x: number;
  y: number;
  kind: 'ketchup' | 'gherkin' | 'blood';
  /** 'floor' liegt flach, 'wall' klebt seitlich (side = Richtung der Wand) */
  surface: 'floor' | 'wall';
  side: number;
  size: number;
  born: number;
}

/** Riss in einer Plattform (nur Optik) */
export interface Crack {
  x: number;
  y: number;
  /** Richtung aus der Oberfläche heraus: Boden (0, -1), Wand (±1, 0) */
  nx: number;
  ny: number;
  /** Stufe 1–4: wächst, wenn man mehrmals an dieselbe Stelle haut */
  level: number;
  size: number;
  seed: number;
  /** zuletzt getroffen (für Verblassen) */
  born: number;
  /** zuletzt gewachsen (für die Wachs-Animation) */
  grown: number;
}

/** Schnittpunkt zweier Strecken (Welt), sonst null */
function segHit(ax: number, ay: number, bx: number, by: number, s: Segment): { x: number; y: number } | null {
  const rx = bx - ax,
    ry = by - ay,
    qx = s.x2 - s.x1,
    qy = s.y2 - s.y1;
  const den = rx * qy - ry * qx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((s.x1 - ax) * qy - (s.y1 - ay) * qx) / den;
  const u = ((s.x1 - ax) * ry - (s.y1 - ay) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: ax + rx * t, y: ay + ry * t };
}

export class Game {
  frame = 0;
  /** Flecken auf Boden/Wand (verschwinden nach `STAINS.life` Frames) */
  stains: Stain[] = [];
  /** feste Kästen (Welt) – niemand darf hinein */
  solids: Rect[] = [];
  cracks: Crack[] = [];
  items: Item[] = [];
  puddles: Puddle[] = [];
  private itemId = 0;
  private nextItem: number = ITEMS.firstAt;
  private seed = 12345;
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
  // --- Gefahren und Dynamik ---
  suddenDeath = false;
  suddenAt: number | null = null;
  /** aktuelle Lavahöhe in Weltpixeln (null = keine Lava) */
  lavaY: number | null = null;
  /** aktuelle Positionen der Sägen (Weltpixel) */
  sawPos: { x: number; y: number }[] = [];
  private movers: MoverState[] = [];
  /** Modus Invasion (Gegner, Kern, Wellen) – sonst null */
  inv: Invasion | null = null;
  /** leere Eingabe für gesperrte Figuren (Kartenwahl, Bauen) */
  private idle = new PlayerInput();

  constructor(
    public map: MapData,
    players: FighterInfo[],
    public opts: GameOptions,
  ) {
    resetLedges();
    this.segs = toSegments(map);
    this.solids = solidRects(map);
    this.initMovers();
    this.spawns = resolveSpawns(map);
    this.scale = map.scale || 1;
    for (const p of players) {
      const f = new Fighter(p, opts.test || opts.mode === 'time' || opts.mode === 'invasion' ? 99 : opts.lives, this.scale);
      // Final Smash „Ketchup-Flut“ gehört zur Tube (Ketchup Kid) – Figuren ohne Waffe haben keinen
      f.finalEnabled = opts.finalSmash !== false && !!p.char.weapon;
      this.fighters.push(f);
      this.inputs.set(p.id, new PlayerInput());
    }
    this.fighters.forEach((f, i) => {
      const sp = this.spawnFor(f, i);
      f.spawnAt(sp.x, sp.y, 0);
      f.facing = sp.x < WORLD.W / 2 ? 1 : -1;
    });
    this.startCount = this.fighters.filter((f) => !f.infinite).length;
    if (opts.mode === 'invasion' && opts.invasion && !opts.test) this.inv = new Invasion(this, opts.invasion);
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
    this.solids = solidRects(map);
    this.initMovers();
    this.spawns = resolveSpawns(map);
    for (const f of this.fighters) {
      if (f.ground && !this.segs.some((s) => s.id === f.ground!.id)) f.ground = null;
      else if (f.ground) f.ground = this.segs.find((s) => s.id === f.ground!.id) ?? null;
    }
  }

  private initMovers() {
    this.movers = [];
    for (const b of this.map.boxes ?? []) {
      if (!b.move) continue;
      const seg = this.segs.find((q) => q.id === b.id + ':t');
      if (seg) this.movers.push({ box: b, seg, base: { x1: seg.x1, x2: seg.x2, y1: seg.y1, y2: seg.y2 }, ox: 0, oy: 0 });
    }
  }

  /** Aktueller Versatz einer bewegten Plattform (normalisiert) – für das Zeichnen */
  moverOffset(boxId: string): { x: number; y: number } | null {
    const m = this.movers.find((q) => q.box.id === boxId);
    return m ? { x: m.ox / WORLD.W, y: m.oy / WORLD.H } : null;
  }

  /** Zufall, aber reproduzierbar (für Tests und gleiche Abläufe) */
  rand(): number {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  /** Dürfen sich a und d treffen? (Teams ohne Eigentreffer) */
  canHurt(a: Fighter, d: Fighter): boolean {
    if (this.inv) return false; // Koop: Spieler treffen sich nicht
    return a !== d && !(a.ally(d) && !this.opts.friendlyFire);
  }

  /** Prozent aller Computer-Spieler auf 0 (Regie-Knopf im Training) */
  resetBotPct() {
    for (const f of this.fighters) if (f.bot) f.pct = 0;
  }

  /** Boden direkt unter (x, y) – oder null, wenn darunter nichts ist */
  floorBelow(x: number, y: number): { y: number; seg: Segment } | null {
    let best: { y: number; seg: Segment } | null = null;
    for (const seg of this.segs) {
      if (seg.kind === 'wall') continue;
      if (x < Math.min(seg.x1, seg.x2) || x > Math.max(seg.x1, seg.x2)) continue;
      const fy = floorYAt(seg, x);
      if (fy === null || fy < y - 2) continue;
      if (!best || fy < best.y) best = { y: fy, seg };
    }
    return best;
  }

  /** Spielzeit in Sekunden */
  get time(): number {
    return this.frame / FPS;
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
    const ev0 = this.events.length;

    this.checkSuddenDeath(emit);
    this.stepMovers();
    for (const f of this.fighters) if (f.bot) this.inputs.get(f.id)!.apply(botPacket(f, this, frame), frame);

    for (const f of this.fighters) {
      if (f.koTimer > 0) {
        f.koTimer--;
        if (f.koTimer === 0) {
          const sp = this.spawnFor(f);
          f.reviveAt(sp.x, sp.y, this.suddenDeath ? RULES.suddenPct : 0);
          emit({ type: 'respawn', x: sp.x, y: sp.y, id: f.id });
        }
        continue;
      }
      const py = f.y;
      f.update(this.inv?.frozen(f) ? this.idle : this.inputs.get(f.id)!, frame, this.segs, spawnProj, emit);
      // Niemand darf in einem festen Kasten stecken
      if (this.solids.length && f.alive && !f.grabbedBy) {
        const d = pushOutOfRects(f, this.solids, py);
        if (d === 'left' || d === 'right') f.lvx = 0;
        else if (d) f.lvy = 0;
      }
    }

    this.resolveGrabs(emit);
    this.resolveHits(frame, emit);
    this.inv?.step(frame);
    this.updateProjectiles(frame, emit);
    this.stepItems(frame, emit);
    this.stepPuddles(frame, emit);
    this.stepHazards(frame, emit);
    this.checkBlastZones(emit);
    this.checkEnd();
    for (let i = ev0; i < this.events.length; i++) {
      const e = this.events[i];
      if (e.type === 'crack') this.addCrack(e.x, e.y, e.nx, e.ny, frame);
      if (e.type === 'puddle') this.addPuddle(e, frame);
    }
    this.cracks = this.cracks.filter((c) => frame - c.born < CRACKS.life);
  }

  /** Riss an (x, y); an derselben Stelle wächst der vorhandene Riss stattdessen */
  addCrack(x: number, y: number, nx: number, ny: number, frame: number) {
    const near = this.cracks.find((c) => c.nx === nx && c.ny === ny && Math.hypot(c.x - x, c.y - y) <= CRACKS.merge * this.scale);
    if (near) {
      if (near.level < CRACKS.maxLevel) {
        near.level++;
        near.grown = frame;
      }
      near.born = frame;
      return;
    }
    this.cracks.push({ x, y, nx, ny, level: 1, size: this.scale, seed: ((frame * 31 + Math.round(x * 7 + y)) % 997) + 1, born: frame, grown: frame });
    while (this.cracks.length > CRACKS.max) this.cracks.shift();
  }

  /** Runter-Angriffe reißen den Boden an, Schläge gegen eine Wand die Wand – einmal pro Angriff */
  private attackCracks(a: Fighter, hb: { x: number; y: number; w: number; h: number }, emit: (e: GameEvent) => void) {
    const act = a.action;
    if (!act || act.cracked) return;
    const s = this.scale;
    if (act.kind === 'sweep' || act.kind === 'dsmash' || act.kind === 'stomp') {
      let best: number | null = null;
      for (const seg of this.segs) {
        if (seg.kind !== 'floor' || seg.moving) continue;
        const fy = floorYAt(seg, a.x);
        if (fy === null || fy < hb.y || fy > hb.y + hb.h + 1 * s) continue;
        if (best === null || fy < best) best = fy;
      }
      if (best !== null) {
        act.cracked = true;
        emit({ type: 'crack', x: a.x, y: best, nx: 0, ny: -1, id: a.id });
        return;
      }
    }
    for (const seg of this.segs) {
      if (seg.kind !== 'wall') continue;
      const py = Math.min(seg.y2, Math.max(seg.y1, hb.y + hb.h / 2));
      if (py < hb.y || py > hb.y + hb.h) continue;
      const wx = wallXAt(seg, py);
      if (wx === null || wx < hb.x || wx > hb.x + hb.w) continue;
      act.cracked = true;
      emit({ type: 'crack', x: wx, y: py, nx: a.x < wx ? -1 : 1, ny: 0, id: a.id });
      return;
    }
  }

  /** Spritzer an Boden und Wand, wenn jemand getroffen wird */
  private bleed(d: Fighter, ground: Segment | null, dir: number, dmg: number, strong: boolean, frame: number, forceKetchup = false) {
    const mode = this.opts.splatter ?? 'blood';
    if (mode === 'off' && !forceKetchup) return;
    const kind: Stain['kind'] = forceKetchup || mode === 'ketchup' ? 'ketchup' : 'blood';
    const s = this.scale;
    const j = (frame * 13 + Math.round(d.x)) % 5;
    const size = Math.min(7, 2 + dmg * 0.3) * s;
    if (ground && !ground.moving) {
      const fy = floorYAt(ground, d.x);
      if (fy !== null) {
        this.stains.push({ x: d.x + (j - 2) * s, y: fy, kind, surface: 'floor', side: 0, size, born: frame });
        if (strong) this.stains.push({ x: d.x + (3 + j) * dir * s, y: fy, kind, surface: 'floor', side: 0, size: size * 0.5, born: frame });
      }
    }
    if (strong) {
      const cy = d.y - d.h / 2;
      for (const seg of this.segs) {
        if (Math.abs(seg.y2 - seg.y1) <= Math.abs(seg.x2 - seg.x1) || seg.moving) continue;
        const wx = seg.x1;
        if ((wx - d.x) * dir <= 0 || Math.abs(wx - d.x) > 26 * s) continue;
        if (cy < Math.min(seg.y1, seg.y2) || cy > Math.max(seg.y1, seg.y2)) continue;
        this.stains.push({ x: wx, y: cy, kind, surface: 'wall', side: dir, size: size * 0.9, born: frame });
        this.stains.push({ x: wx, y: cy + (4 + j) * s, kind, surface: 'wall', side: dir, size: size * 0.4, born: frame });
        break;
      }
    }
    while (this.stains.length > STAINS.max) this.stains.shift();
  }

  // -------------------------------------------------------------------
  //  Sudden Death
  // -------------------------------------------------------------------
  private checkSuddenDeath(emit: (e: GameEvent) => void) {
    if (this.suddenDeath || this.opts.test || this.opts.sudden === false || this.over) return;
    if (this.opts.timeLimit <= RULES.suddenMinLimit) return;
    if (this.timeLeft > RULES.suddenSecs) return;
    this.suddenDeath = true;
    this.suddenAt = this.time;
    for (const f of this.fighters) if (!f.out) f.pct = Math.max(f.pct, RULES.suddenPct);
    emit({ type: 'suddenDeath' });
  }

  // -------------------------------------------------------------------
  //  Bewegte Plattformen
  // -------------------------------------------------------------------
  private stepMovers() {
    const t = this.time;
    for (const m of this.movers) {
      const mv = m.box.move!;
      const f = moverFactor(mv, t);
      const nx = mv.dx * f * WORLD.W,
        ny = mv.dy * f * WORLD.H;
      const dx = nx - m.ox;
      m.seg.x1 = m.base.x1 + nx;
      m.seg.x2 = m.base.x2 + nx;
      m.seg.y1 = m.base.y1 + ny;
      m.seg.y2 = m.base.y2 + ny;
      // Wer darauf steht, fährt mit
      for (const fi of this.fighters) if (fi.ground === m.seg && fi.alive) fi.x += dx;
      m.ox = nx;
      m.oy = ny;
    }
  }

  // -------------------------------------------------------------------
  //  Lava, Sägen, Turbinen, Portale
  // -------------------------------------------------------------------
  private activeLava(): Lava | null {
    if (this.map.lava) return this.map.lava;
    return this.suddenDeath ? AUTO_LAVA : null;
  }

  private stepHazards(frame: number, emit: (e: GameEvent) => void) {
    const t = this.time;
    const s = this.scale;
    const H = PHYS.hurtboxH * s;

    // Lava
    const lava = this.activeLava();
    this.lavaY = lava ? lavaLevel(lava, t, this.suddenAt) * WORLD.H : null;
    if (this.lavaY !== null) {
      for (const f of this.fighters) {
        if (!f.alive || f.invuln > 0 || f.hazardCd > 0 || f.y <= this.lavaY + 1 * s) continue;
        f.takeHit(null, 8, 86, 5.5, 0.9, 1, 1, frame);
        f.hazardCd = 40;
        f.hitlag = 5;
        emit({ type: 'burn', x: f.x, y: this.lavaY, id: f.id, lava: true });
        emit({ type: 'hit', x: f.x, y: f.y - f.h / 2, dmg: 8, kb: 6, attacker: '', defender: f.id, strong: true, projectile: false });
      }
    }

    // Kreissägen
    this.sawPos = [];
    for (const saw of this.map.saws ?? []) {
      const p = sawPoint(saw, t, H / s, WORLD.W, WORLD.H);
      const pos = { x: p.x, y: p.y };
      this.sawPos.push(pos);
      const r = saw.r * H * 0.85;
      for (const f of this.fighters) {
        if (!f.alive || f.invuln > 0 || f.hazardCd > 0) continue;
        const hb = f.hurtbox();
        const nx = Math.max(hb.x, Math.min(pos.x, hb.x + hb.w)),
          ny = Math.max(hb.y, Math.min(pos.y, hb.y + hb.h));
        if (Math.hypot(pos.x - nx, pos.y - ny) > r) continue;
        const dx = f.x - pos.x,
          dy = f.y - f.h / 2 - pos.y;
        const ang = Math.max(25, (Math.atan2(-dy, Math.abs(dx) + 0.01) * 180) / Math.PI);
        f.takeHit(null, 7, ang, 3.2, 0.8, Math.sign(dx) || 1, 1, frame);
        f.hazardCd = 40;
        f.hitlag = 6;
        emit({ type: 'burn', x: pos.x, y: pos.y, id: f.id, lava: false });
        emit({ type: 'hit', x: f.x, y: f.y - f.h / 2, dmg: 7, kb: 5, attacker: '', defender: f.id, strong: true, projectile: false });
      }
    }

    // Turbinen (Wind)
    for (const fan of this.map.fans ?? []) {
      if (!fanActive(fan, t)) continue;
      const x1 = fan.x * WORLD.W,
        y1 = fan.y * WORLD.H,
        x2 = (fan.x + fan.w) * WORLD.W,
        y2 = (fan.y + fan.h) * WORLD.H;
      const v = FAN_VEC[fan.dir];
      const acc = fanAccel(fan.power) * s;
      for (const f of this.fighters) {
        if (!f.alive || f.ledge) continue;
        const cx = f.x,
          cy = f.y - f.h / 2;
        if (cx < x1 || cx > x2 || cy < y1 || cy > y2) continue;
        if (v.y !== 0) {
          if (v.y < 0 && f.ground) f.ground = null;
          if (!f.ground) f.vy = Math.max(-4 * s, Math.min(PHYS.fastFall * s, f.vy + v.y * acc));
        } else {
          f.lvx = Math.max(-3 * s, Math.min(3 * s, f.lvx + v.x * acc * 0.5));
        }
      }
    }

    // Portale
    const R = 0.9 * H;
    for (const por of this.map.portals ?? []) {
      const ends = [
        { x: por.a.x * WORLD.W, y: por.a.y * WORLD.H },
        { x: por.b.x * WORLD.W, y: por.b.y * WORLD.H },
      ];
      for (const f of this.fighters) {
        if (!f.alive || f.portalCd > 0 || f.ledge) continue;
        for (let i = 0; i < 2; i++) {
          const from = ends[i],
            to = ends[1 - i];
          if (Math.hypot(f.x - from.x, f.y - f.h / 2 - from.y) > R) continue;
          emit({ type: 'portal', x: from.x, y: from.y, tx: to.x, ty: to.y, id: f.id });
          f.x = to.x;
          f.y = to.y + f.h / 2;
          f.ground = null;
          f.portalCd = 50;
          break;
        }
      }
    }
  }

  /** Hot Dog trifft Boden oder Wand → Flecken. Gibt true zurück, wenn er zerplatzt ist. */
  private splatOnSurface(p: Projectile, ox: number, oy: number, frame: number, emit: (e: GameEvent) => void): boolean {
    let best: { x: number; y: number; seg: Segment; d: number } | null = null;
    for (const seg of this.segs) {
      const horiz = Math.abs(seg.y2 - seg.y1) <= Math.abs(seg.x2 - seg.x1);
      // Durchlässige Plattformen nur von oben treffen, Wände nur Kästen mit Wand
      if (horiz && seg.type === 'pass' && p.vy <= 0) continue;
      const h = segHit(ox, oy, p.x, p.y, seg);
      if (!h) continue;
      const d = Math.hypot(h.x - ox, h.y - oy);
      if (!best || d < best.d) best = { ...h, seg, d };
    }
    if (!best) return false;
    const wall = Math.abs(best.seg.y2 - best.seg.y1) > Math.abs(best.seg.x2 - best.seg.x1);
    p.dead = true;
    const s = this.scale;
    const side = wall ? Math.sign(p.vx) || 1 : 0;
    const add = (kind: Stain['kind'], dx: number, dy: number, size: number) =>
      this.stains.push({ x: best!.x + dx * s, y: best!.y + dy * s, kind, surface: wall ? 'wall' : 'floor', side, size: size * s, born: frame });
    // Ketchup-Klecks (+ Tropfen) und eine Gurkenscheibe, je nach Aufprall leicht versetzt
    const j = (frame * 7 + Math.round(best.x)) % 5;
    if (wall) {
      add('ketchup', 0, 0, 7);
      add('ketchup', 0, 5 + j, 3);
      add('gherkin', 0, -5, 3.5);
    } else {
      add('ketchup', 0, 0, 8);
      add('ketchup', -7 + j, 0, 3);
      add('gherkin', 6 - j, 0, 3.5);
    }
    while (this.stains.length > STAINS.max) this.stains.shift();
    emit({ type: 'splat', x: best.x, y: best.y, wall });
    return true;
  }

  // -------------------------------------------------------------------
  //  Griff
  // -------------------------------------------------------------------
  private resolveGrabs(emit: (e: GameEvent) => void) {
    for (const a of this.fighters) {
      if (!a.alive || a.hitlag > 0 || a.holding) continue;
      const gb = a.grabBox();
      if (!gb) continue;
      for (const d of this.fighters) {
        if (!d.alive || !this.canHurt(a, d) || d.invuln > 0 || d.intangible() || d.ledge || d.grabbedBy || d.holding) continue;
        if (!overlap(gb, d.hurtbox())) continue;
        a.grabTarget(d, emit);
        break;
      }
    }
  }

  private resolveHits(frame: number, emit: (e: GameEvent) => void) {
    for (const a of this.fighters) {
      if (!a.alive || a.hitlag > 0) continue;
      const hb = a.activeHitbox();
      if (!hb) continue;
      this.attackCracks(a, hb, emit);
      const act = a.action!;
      const m = a.move()!;
      for (const d of this.fighters) {
        if (!d.alive || !this.canHurt(a, d) || d.invuln > 0 || d.intangible() || act.hit.has(d)) continue;
        if (!overlap(hb, d.hurtbox())) continue;
        act.hit.add(d);
        const frontal = act.kind === 'jab' || act.kind === 'smash' || act.kind === 'fair' || act.kind === 'sspecial' || act.kind === 'ledgeatk';
        const back = act.kind === 'bair';
        const dir = frontal ? a.facing : back ? -a.facing : d.x >= a.x ? 1 : -1;
        const smashy = act.kind === 'smash' || act.kind === 'usmash' || act.kind === 'dsmash';
        // Schild hält den Treffer ab
        if (d.blockHit(m.damage * act.mult * a.char.damage, dir, emit)) {
          a.hitlag = d.hitlag = Math.min(8, 3 + Math.round(m.damage * 0.3));
          continue;
        }
        const g0 = d.ground;
        const r = d.takeHit(a, m.damage, m.angle, m.kbBase, m.kbGrowth, dir, act.mult, frame);
        a.addMeter(r.dmg * FINAL.perDealt, emit);
        d.addMeter(r.dmg * FINAL.perTaken, emit);
        this.bleed(d, g0, dir, r.dmg, r.kb >= 6 || smashy, frame);
        const lag = smashy ? Math.min(KB.hitlagMax + 4, r.hitlag + Math.round(act.charge * 6)) : r.hitlag;
        a.hitlag = d.hitlag = lag;
        emit({
          type: 'hit',
          x: (Math.max(hb.x, d.x - d.w / 2) + Math.min(hb.x + hb.w, d.x + d.w / 2)) / 2,
          y: d.y - d.h / 2,
          dmg: r.dmg,
          kb: r.kb,
          attacker: a.id,
          defender: d.id,
          strong: r.kb >= 6 || smashy,
          projectile: false,
          combo: d.combo,
        });
      }
    }
  }

  // -------------------------------------------------------------------
  //  Items
  // -------------------------------------------------------------------
  private stepItems(frame: number, emit: (e: GameEvent) => void) {
    if (!this.opts.items) return;
    const s = this.scale;
    if (frame >= this.nextItem) {
      this.nextItem = frame + ITEMS.every;
      if (this.items.length < ITEMS.max) this.spawnItem(frame);
    }
    for (const it of this.items) {
      if (!it.landed) {
        const oy = it.y;
        it.vy = Math.min(3 * s, it.vy + 0.12 * s);
        it.y += it.vy;
        const fb = this.floorBelow(it.x, oy);
        if (fb && it.y >= fb.y) {
          it.y = fb.y;
          it.landed = true;
        }
        if (it.y > BLAST.bottom) it.born = -99999; // ins Nichts gefallen
      }
      // Aufheben: Burger heilt sofort, Senf nimmt man in die Hand
      for (const f of this.fighters) {
        if (!f.alive || f.grabbedBy || f.holding) continue;
        const hb = f.hurtbox();
        if (!overlap(hb, { x: it.x - 6 * s, y: it.y - 10 * s, w: 12 * s, h: 10 * s })) continue;
        if (it.kind === 'burger') {
          f.pct = Math.max(0, f.pct - ITEMS.heal);
          emit({ type: 'heal', x: it.x, y: it.y, id: f.id });
        } else if (!f.heldItem) {
          f.heldItem = 'senf';
          emit({ type: 'item', x: it.x, y: it.y, id: f.id, kind: it.kind });
        } else continue;
        it.born = -99999;
        break;
      }
    }
    this.items = this.items.filter((it) => frame - it.born < ITEMS.life);
  }

  private spawnItem(frame: number) {
    const floors = this.segs.filter((q) => q.kind !== 'wall' && !q.moving && Math.abs(q.x2 - q.x1) > 30);
    if (!floors.length) return;
    const seg = floors[Math.floor(this.rand() * floors.length)];
    const x = Math.min(seg.x1, seg.x2) + 10 + this.rand() * (Math.abs(seg.x2 - seg.x1) - 20);
    this.items.push({ id: ++this.itemId, kind: this.rand() < 0.6 ? 'senf' : 'burger', x, y: -12, vy: 0, landed: false, born: frame });
  }

  // -------------------------------------------------------------------
  //  Pfützen
  // -------------------------------------------------------------------
  private addPuddle(e: { x: number; y: number; id: string }, frame: number) {
    const f = this.fighters.find((q) => q.id === e.id);
    const fb = this.floorBelow(e.x, e.y - 4 * this.scale);
    if (!f || !fb || fb.seg.moving || fb.y - e.y > 120) return;
    this.puddles.push({ x: e.x, y: fb.y, w: PUDDLE.w * this.scale, owner: f.id, team: f.team, born: frame });
    const mine = this.puddles.filter((p) => p.owner === f.id);
    if (mine.length > PUDDLE.max) this.puddles.splice(this.puddles.indexOf(mine[0]), 1);
    this.stains.push({ x: e.x, y: fb.y, kind: 'ketchup', surface: 'floor', side: 0, size: 6 * this.scale, born: frame });
  }

  private stepPuddles(frame: number, emit: (e: GameEvent) => void) {
    this.puddles = this.puddles.filter((p) => frame - p.born < PUDDLE.life);
    for (const p of this.puddles) {
      for (const f of this.fighters) {
        if (!f.alive || !f.ground || f.tripCd > 0 || f.trip > 0 || f.id === p.owner) continue;
        if (p.team >= 0 && p.team === f.team && !this.opts.friendlyFire) continue;
        if (Math.abs(f.vx) < 1.2 * this.scale || Math.abs(f.y - p.y) > 3 || Math.abs(f.x - p.x) > p.w / 2) continue;
        f.slip(emit);
      }
    }
  }

  private updateProjectiles(frame: number, emit: (e: GameEvent) => void) {
    this.stains = this.stains.filter((st) => frame - st.born < STAINS.life);
    for (const p of this.projectiles) {
      const def = PROJECTILES[p.kind];
      const ox = p.x,
        oy = p.y;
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
      if (def.splat && this.splatOnSurface(p, ox, oy, frame, emit)) continue;
      if (p.t > p.life * (def.returns ? 2.5 : 1)) p.dead = true;
      if (!def.pierce && (p.x < BLAST.left || p.x > BLAST.right || p.y > BLAST.bottom || p.y < BLAST.top)) p.dead = true;
      if (def.pierce && (p.x < -WORLD.W * 0.3 || p.x > WORLD.W * 1.3)) p.dead = true;
      if (p.dead) continue;
      const box = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
      for (const d of this.fighters) {
        if (!d.alive || !this.canHurt(p.owner, d) || d.invuln > 0 || d.intangible() || p.hits?.has(d)) continue;
        if (!overlap(box, d.hurtbox())) continue;
        const dir = Math.sign(p.vx) || p.dir;
        if (!def.pierce && d.blockHit(def.damage * p.owner.char.damage, dir, emit)) {
          p.dead = true;
          break;
        }
        const g0 = d.ground;
        const r = d.takeHit(p.owner, def.damage, def.angle, def.kbBase, def.kbGrowth, dir, 1, frame);
        d.hitlag = Math.max(2, r.hitlag - 2);
        // Der Final Smash selbst lädt keine Leiste
        if (p.kind !== 'flut') {
          p.owner.addMeter(r.dmg * FINAL.perDealt, emit);
          d.addMeter(r.dmg * FINAL.perTaken, emit);
        }
        this.bleed(d, g0, dir, r.dmg, r.kb >= 6, frame, p.kind === 'hotdog' || p.kind === 'flut');
        emit({ type: 'hit', x: p.x, y: p.y, dmg: r.dmg, kb: r.kb, attacker: p.owner.id, defender: d.id, strong: r.kb >= 6, projectile: true, combo: d.combo });
        if (def.pierce) {
          p.hits!.add(d);
          continue;
        }
        p.dead = true;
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
      if (this.inv) {
        // Invasion: kein Leben verloren, zurück an den Start (kostet etwas Lebenspunkte)
        f.releaseGrab();
        f.lastHitBy = null;
        this.inv.fellOut(f, this.frame);
        continue;
      }
      // KO!
      const killer = f.lastHitBy && this.frame - f.lastHitFrame <= KB.koCreditFrames ? f.lastHitBy : null;
      if (killer && killer !== f) {
        killer.stats.kos++;
        if (!killer.ally(f)) killer.score++;
      }
      f.stats.falls++;
      f.score--;
      f.releaseGrab();
      f.heldItem = null;
      if (!this.opts.test && !f.infinite && this.opts.mode !== 'time') f.stocks--;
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
    if (this.inv) {
      if (this.inv.over) {
        this.over = true;
        this.overTimer = 0;
      }
      return;
    }
    const alive = this.fighters.filter((f) => !f.out && !f.infinite);
    const timeUp = this.opts.timeLimit > 0 && this.timeLeft <= 0;
    let lastStanding: boolean;
    if (this.opts.mode === 'time') lastStanding = false;
    else if (this.fighters.some((f) => f.team >= 0)) {
      const teams = new Set(alive.map((f) => f.team));
      const startTeams = new Set(this.fighters.filter((f) => !f.infinite).map((f) => f.team));
      lastStanding = startTeams.size >= 2 ? teams.size <= 1 : alive.length === 0;
    } else lastStanding = this.startCount >= 2 ? alive.length <= 1 : alive.length === 0;
    if (timeUp || lastStanding) {
      this.over = true;
      this.overTimer = 0;
    }
  }

  /** Platzierung: Überlebende nach Leben/Prozent, dann Ausgeschiedene rückwärts; Zeit-Modus nach Punkten; Teams gemeinsam. Dummys zählen nicht. */
  results(): ResultRow[] {
    const real = this.fighters.filter((f) => !f.infinite);
    if (this.inv) {
      // Koop: alle gemeinsam; sortiert nach besiegten Gegnern
      const inv = this.inv;
      return [...real]
        .sort((a, b) => b.stats.kos - a.stats.kos)
        .map((f) => ({ id: f.id, place: 1, kos: f.stats.kos, damage: Math.round(f.stats.damage), falls: f.stats.falls, wave: inv.wavesDone, won: inv.won }));
    }
    const elim = this.eliminated.filter((f) => !f.infinite);
    // Rangfolge einzelner Figuren (kleiner = besser)
    const order =
      this.opts.mode === 'time'
        ? [...real].sort((a, b) => b.score - a.score || a.pct - b.pct)
        : [...real.filter((f) => !f.out).sort((a, b) => b.stocks - a.stocks || a.pct - b.pct), ...[...elim].reverse()];
    const same = (a: Fighter, b: Fighter) =>
      this.opts.mode === 'time' ? a.score === b.score && Math.round(a.pct) === Math.round(b.pct) : !a.out && !b.out && a.stocks === b.stocks && Math.round(a.pct) === Math.round(b.pct);
    const row = (f: Fighter, place: number): ResultRow => ({ id: f.id, place, kos: f.stats.kos, damage: Math.round(f.stats.damage), falls: f.stats.falls });
    if (real.some((f) => f.team >= 0)) {
      // Teams: Platz des Teams = Platz seines besten Mitglieds
      const teamRank = new Map<number, number>();
      order.forEach((f, i) => {
        if (!teamRank.has(f.team)) teamRank.set(f.team, i);
      });
      const ranks = [...new Set(teamRank.values())].sort((a, b) => a - b);
      return order.map((f) => row(f, ranks.indexOf(teamRank.get(f.team)!) + 1)).sort((a, b) => a.place - b.place);
    }
    let place = 0;
    let prev: Fighter | null = null;
    return order.map((f, i) => {
      if (!(prev && same(prev, f))) place = i + 1;
      prev = f;
      return row(f, place);
    });
  }

  status(): FighterStatus[] {
    return this.fighters.map((f) => ({
      id: f.id,
      pct: Math.round(f.pct),
      stocks: f.stocks,
      state: f.out ? 'out' : f.koTimer > 0 ? 'ko' : 'ok',
      respawnIn: Math.ceil(f.koTimer / FPS),
      score: this.opts.mode === 'time' ? f.score : undefined,
      final: f.finalReady,
      ...(this.inv ? this.invStatus(f) : {}),
    }));
  }

  /** Zusatz für die Handys im Modus Invasion */
  private invStatus(f: Fighter): Partial<FighterStatus> {
    const inv = this.inv!;
    const pk = inv.phase === 'pick' ? inv.picks.get(f.id) : undefined;
    const cur = inv.phase === 'build' ? inv.cursors.get(f.id) : undefined;
    return {
      hp: Math.ceil(f.hp),
      maxHp: f.maxHp,
      down: f.down,
      inv: {
        phase: inv.phase,
        wave: inv.wave,
        pick: pk ? { cards: pk.cards.map((c) => ({ name: c.name, text: c.text, rarity: c.rarity, kind: c.kind })), sel: pk.sel, chosen: pk.done ? pk.cards.findIndex((c) => c.id === pk.chosen) : null } : undefined,
        build: cur && !cur.done ? { kind: inv.players.get(f.id)!.builds[0] ?? 'wall', corner: cur.a ? 2 : 1 } : undefined,
        secs: inv.secsLeft,
      },
    };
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
