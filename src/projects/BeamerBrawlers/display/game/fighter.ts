import {
  CRACKS,
  DI_MAX_DEG,
  DODGE,
  FEEL,
  FINAL,
  GRAB,
  KB,
  MOVES,
  PHYS,
  PROJECTILES,
  RECOVERIES,
  REVIVAL,
  RULES,
  SHIELD,
  SMASH,
  WORLD,
  type BotKind,
  type CharacterStats,
  type MoveDef,
  type MoveId,
} from '../../shared/config';
import { floorYAt, type Segment } from '../../shared/map';
import { BTN } from '../../shared/protocol';
import type { AnimName } from '../../common/figure';
import { deadzone, stickDir, type PlayerInput } from './input';
import { floorNear, ledgesOf, moveBody, wallSideAt, type Body, type Ledge } from './physics';

export type GameEvent =
  | { type: 'hit'; x: number; y: number; dmg: number; kb: number; attacker: string; defender: string; strong: boolean; projectile: boolean; combo?: number }
  | { type: 'ko'; x: number; y: number; id: string; out: boolean }
  | { type: 'respawn'; x: number; y: number; id: string }
  | { type: 'jump'; x: number; y: number; id: string; double: boolean }
  | { type: 'land'; x: number; y: number; id: string; hard: boolean }
  /** Riss in Boden/Wand; (nx, ny) = Richtung aus der Oberfläche heraus */
  | { type: 'crack'; x: number; y: number; nx: number; ny: number; id: string }
  | { type: 'swing'; x: number; y: number; id: string; move: MoveId }
  | { type: 'smash'; x: number; y: number; id: string; charge: number }
  | { type: 'chargeStart'; id: string }
  | { type: 'projectile'; x: number; y: number; id: string; kind: string }
  | { type: 'recovery'; x: number; y: number; id: string }
  | { type: 'drop'; x: number; y: number; id: string }
  | { type: 'skid'; x: number; y: number; id: string; dir: number }
  | { type: 'walljump'; x: number; y: number; id: string; dir: number }
  | { type: 'ledge'; x: number; y: number; id: string }
  | { type: 'getup'; x: number; y: number; id: string }
  | { type: 'portal'; x: number; y: number; tx: number; ty: number; id: string }
  | { type: 'burn'; x: number; y: number; id: string; lava: boolean }
  | { type: 'suddenDeath' }
  | { type: 'splat'; x: number; y: number; wall: boolean }
  // --- Smash-Mechaniken ---
  | { type: 'block'; x: number; y: number; id: string }
  | { type: 'shieldBreak'; x: number; y: number; id: string }
  | { type: 'dodge'; x: number; y: number; id: string; kind: DodgeKind }
  | { type: 'tech'; x: number; y: number; id: string }
  | { type: 'grab'; x: number; y: number; id: string; target: string }
  | { type: 'throw'; x: number; y: number; id: string }
  | { type: 'release'; x: number; y: number; id: string }
  | { type: 'puddle'; x: number; y: number; id: string }
  | { type: 'trip'; x: number; y: number; id: string }
  | { type: 'final'; x: number; y: number; id: string }
  | { type: 'finalReady'; id: string }
  | { type: 'item'; x: number; y: number; id: string; kind: string }
  | { type: 'heal'; x: number; y: number; id: string }
  // --- Invasion ---
  | { type: 'invWave'; n: number; boss: boolean; final: boolean }
  | { type: 'invCleared'; n: number }
  | { type: 'invOver'; won: boolean; wave: number }
  | { type: 'invBoss' }
  | { type: 'invSpawn'; x: number; y: number; kind: string }
  | { type: 'invHit'; x: number; y: number; dmg: number; crit: boolean }
  | { type: 'invDie'; x: number; y: number; color: string; big: boolean; kind: string }
  | { type: 'invHurt'; x: number; y: number; id: string; dmg: number }
  | { type: 'invDown'; x: number; y: number; id: string }
  | { type: 'invRevive'; x: number; y: number; id: string; by: string }
  | { type: 'invCoreHit'; x: number; y: number; dmg: number }
  | { type: 'invZap'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'invBoom'; x: number; y: number; r: number }
  | { type: 'invSlam'; x: number; y: number }
  | { type: 'invSummon'; x: number; y: number }
  | { type: 'invHop'; x: number; y: number }
  | { type: 'invWallHit'; x: number; y: number }
  | { type: 'invBreak'; x: number; y: number }
  | { type: 'invBuild'; x: number; y: number; kind: string }
  | { type: 'invTurret'; x: number; y: number }
  | { type: 'invPick' }
  | { type: 'invSelect'; id: string }
  | { type: 'invChosen'; id: string; card: string; rarity: string }
  | { type: 'invBuildStart' };

export type DodgeKind = 'roll' | 'spot' | 'air';

/** Wer hängt gerade an welcher Kante (pro Kante nur einer). */
const ledgeOwner = new Map<string, Fighter>();
export function resetLedges() {
  ledgeOwner.clear();
}

type ActionKind = MoveId | 'pending' | 'charge';

export interface Action {
  kind: ActionKind;
  t: number;
  /** dieser Angriff hat schon einen Riss gemacht */
  cracked?: boolean;
  charge: number;
  mult: number;
  hit: Set<Fighter>;
  air: boolean;
  /** Bei pending/charge: welcher Tilt (kurz drücken) bzw. Smash (halten) daraus wird */
  tilt?: MoveId;
  smash?: MoveId;
}

export interface Dodge {
  kind: DodgeKind;
  t: number;
  dir: number;
  /** Luft-Ausweichen: Richtung */
  vx: number;
  vy: number;
}

export interface Projectile {
  kind: string;
  owner: Fighter;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: number;
  t: number;
  life: number;
  w: number;
  h: number;
  dead: boolean;
  /** schon getroffene Figuren (nur bei durchdringenden Geschossen) */
  hits?: Set<Fighter>;
}

export interface FighterInfo {
  id: string;
  name: string;
  slot: number;
  color: string;
  char: CharacterStats;
  bot?: BotKind;
  /** Team (0/1), -1 = jeder gegen jeden */
  team?: number;
}

/** Würfe nach Richtung (relativ zur Blickrichtung) */
type ThrowKind = keyof typeof GRAB.throws;

export class Fighter implements Body {
  id: string;
  name: string;
  slot: number;
  color: string;
  char: CharacterStats;
  s: number; // Weltmaßstab
  bot: BotKind | undefined;
  team: number;
  /** Dummy: unendlich Leben, zählt nicht fürs Spielende */
  infinite: boolean;

  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  w: number;
  h: number;
  ground: Segment | null = null;
  ignore = new Map<string, number>();

  /** Knockback-Geschwindigkeit (verfällt linear) */
  lvx = 0;
  lvy = 0;
  facing: 1 | -1 = 1;
  coyote = 0;
  jumps = 1;
  usedRecovery = false;
  usedSide = false;
  airDodged = false;
  helpless = false;
  fastFall = false;
  downHeld = 0;
  action: Action | null = null;
  hitstun = 0;
  hitlag = 0;
  invuln = 0;
  flash = 0;
  landLag = 0;
  specialCd = 0;
  spin = 0;
  // Wand und Kante
  wallSide: -1 | 0 | 1 = 0;
  wallGrace = 0;
  wallJumps = 0;
  sliding = false;
  ledge: Ledge | null = null;
  ledgeT = 0;
  ledgeCd = 0;
  /** Sperre bis zum nächsten Treffer durch Lava/Säge und bis zum nächsten Portal */
  hazardCd = 0;
  portalCd = 0;
  // Laufen
  moveHeld = 0;
  heldDir = 0;
  running = false;
  // --- Schild / Ausweichen ---
  shieldHp: number = SHIELD.max;
  shielding = false;
  shieldStun = 0;
  /** Schild zerbrochen: betäubt */
  dizzy = 0;
  dodge: Dodge | null = null;
  // --- Griff ---
  holding: Fighter | null = null;
  grabbedBy: Fighter | null = null;
  holdT = 0;
  pummelCd = 0;
  // --- Sonstiges ---
  /** DI wird nach dem Hitlag angewendet */
  diPending = false;
  /** Wiedereinstieg: schwebt auf einer Plattform */
  revival = 0;
  /** Final-Smash-Leiste (0..FINAL.max) */
  fs = 0;
  finalEnabled = false;
  heldItem: string | null = null;
  trip = 0;
  tripCd = 0;
  /** Treffer in Folge, ohne dass die Figur sich befreien konnte */
  combo = 0;
  lastHurt = -999;
  /** Punkte im Zeit-Modus */
  score = 0;
  // --- Invasion: Lebenspunkte statt Prozent, liegt am Boden bis zur Wiederbelebung ---
  hp = 0;
  maxHp = 0;
  down = false;
  reviveT = 0;

  pct = 0;
  stocks: number;
  out = false;
  koTimer = 0;
  lastHitBy: Fighter | null = null;
  lastHitFrame = -9999;
  stats = { kos: 0, damage: 0, falls: 0 };

  anim: AnimName = 'idle';
  animT = 0;

  constructor(info: FighterInfo, stocks: number, scale: number) {
    this.id = info.id;
    this.name = info.name;
    this.slot = info.slot;
    this.color = info.color;
    this.char = info.char;
    this.s = scale;
    this.w = PHYS.hurtboxW * scale;
    this.h = PHYS.hurtboxH * scale;
    this.bot = info.bot;
    this.team = info.team ?? -1;
    this.infinite = info.bot === 'stand' || info.bot === 'jump';
    this.stocks = this.infinite ? 99 : stocks;
  }

  get alive() {
    return !this.out && this.koTimer <= 0 && !this.down;
  }

  /** Unverwundbar durch Ausweichen (Treffer gehen durch) */
  intangible(): boolean {
    const d = this.dodge;
    if (!d) return false;
    const def = DODGE[d.kind];
    return d.t >= def.from && d.t < def.to;
  }

  /** Gleiches Team (bei Teams) */
  ally(o: Fighter): boolean {
    return this.team >= 0 && this.team === o.team;
  }

  get finalReady(): boolean {
    return this.finalEnabled && this.fs >= FINAL.max;
  }

  addMeter(v: number, emit?: (e: GameEvent) => void) {
    if (!this.finalEnabled) return;
    const was = this.fs >= FINAL.max;
    this.fs = Math.min(FINAL.max, this.fs + v);
    if (!was && this.fs >= FINAL.max) emit?.({ type: 'finalReady', id: this.id });
  }

  spawnAt(x: number, y: number, invuln: number = RULES.respawnInvuln, pct = 0) {
    this.x = x;
    this.y = y;
    this.vx = this.vy = this.lvx = this.lvy = 0;
    this.ground = null;
    this.action = null;
    this.hitstun = this.hitlag = 0;
    this.helpless = false;
    this.usedRecovery = false;
    this.usedSide = false;
    this.airDodged = false;
    this.jumps = 1;
    this.invuln = invuln;
    this.pct = pct;
    this.spin = 0;
    this.hazardCd = this.portalCd = 0;
    this.releaseLedge();
    this.wallJumps = this.wallGrace = 0;
    this.shieldHp = SHIELD.max;
    this.shielding = false;
    this.shieldStun = this.dizzy = 0;
    this.dodge = null;
    this.releaseGrab();
    this.revival = 0;
    this.trip = 0;
    this.combo = 0;
    this.diPending = false;
  }

  /** Wiedereinstieg: auf einer schwebenden Plattform über dem Spawn */
  reviveAt(x: number, y: number, pct = 0) {
    this.spawnAt(x, y - REVIVAL.lift * this.s, RULES.respawnInvuln, pct);
    this.revival = REVIVAL.frames;
  }

  // -------------------------------------------------------------------
  //  Ein Simulations-Frame
  // -------------------------------------------------------------------
  update(inp: PlayerInput, frame: number, segs: Segment[], spawnProjectile: (p: Projectile) => void, emit: (e: GameEvent) => void) {
    if (this.flash > 0) this.flash--;
    if (!this.alive) return;
    if (this.hitlag > 0) {
      this.hitlag--;
      return;
    }
    const s = this.s;
    const ix = deadzone(inp.x),
      iy = deadzone(inp.y);
    // DI: Richtung beim Treffer dreht die Flugbahn ein wenig
    if (this.diPending) {
      this.diPending = false;
      this.applyDI(inp.x, inp.y);
    }
    if (this.invuln > 0) this.invuln--;
    if (this.specialCd > 0) this.specialCd--;
    if (this.landLag > 0) this.landLag--;
    if (this.ledgeCd > 0) this.ledgeCd--;
    if (this.hazardCd > 0) this.hazardCd--;
    if (this.portalCd > 0) this.portalCd--;
    if (this.pummelCd > 0) this.pummelCd--;
    if (this.tripCd > 0) this.tripCd--;
    if (this.hitstun <= 0 && this.hitlag <= 0) this.combo = 0;

    // --- Wiedereinstieg: schwebt, bis man sich bewegt oder die Zeit um ist ---
    if (this.revival > 0) {
      this.revival--;
      this.invuln = Math.max(this.invuln, 30);
      const moved = ix !== 0 || iy !== 0 || inp.btns & (BTN.JUMP | BTN.ATTACK | BTN.SPECIAL | BTN.SHIELD);
      if (!moved && this.revival > 0) {
        this.vx = this.vy = this.lvx = this.lvy = 0;
        this.updateAnim(iy);
        return;
      }
      this.revival = 0;
    }

    // --- Gegriffen: festgehalten, Knöpfe drücken befreit schneller ---
    if (this.grabbedBy) {
      for (const b of [BTN.JUMP, BTN.ATTACK, BTN.SPECIAL, BTN.SHIELD]) if (inp.consume(b, frame)) this.grabbedBy.holdT += 8;
      this.vx = this.vy = this.lvx = this.lvy = 0;
      this.anim = 'hurt';
      return;
    }

    // --- Am Rand hängen ---
    if (this.ledge) {
      this.stepLedge(inp, ix, iy, frame, emit);
      this.updateAnim(iy);
      return;
    }

    // --- Hält jemanden fest ---
    if (this.holding) {
      this.stepHold(inp, ix, iy, frame, emit);
      this.updateAnim(iy);
      return;
    }

    // --- Steuerung ---
    if (this.hitstun > 0) {
      this.hitstun--;
      this.spin += Math.sign(this.lvx || 1) * 0.35;
      if (this.hitstun === 0) this.spin = 0;
    } else if (this.dizzy > 0) {
      this.dizzy--;
    } else if (this.trip > 0) {
      this.trip--;
    } else if (this.dodge) {
      this.stepDodge();
    } else {
      this.control(inp, ix, iy, frame, emit);
    }

    // Schild: hält, schrumpft beim Halten, wächst sonst nach
    if (this.shielding) {
      if (this.shieldStun > 0) this.shieldStun--;
      this.shieldHp -= SHIELD.drain;
      if (this.shieldHp <= 0) this.breakShield(emit);
    } else if (this.shieldHp < SHIELD.max) this.shieldHp = Math.min(SHIELD.max, this.shieldHp + SHIELD.regen);

    // --- Aktion fortschreiben ---
    if (this.action) this.stepAction(inp, ix, spawnProjectile, emit);

    // --- Bewegung ---
    const air = !this.ground;
    const busy = !!this.action || this.hitstun > 0 || this.landLag > 0 || this.shielding || this.dizzy > 0 || this.trip > 0 || !!this.dodge;
    if (!air) {
      let target = 0;
      if (this.dodge?.kind === 'roll') {
        const R = DODGE.roll;
        target = this.dodge.dir * ((R.dist / R.total) * 1.6) * s * (this.dodge.t < R.total * 0.7 ? 1 : 0.2);
        this.vx = target;
      } else if (!busy && ix) {
        target = Math.sign(ix) * this.groundSpeed(inp, Math.abs(ix)) * s;
        if (Math.sign(ix) !== this.heldDir) {
          this.heldDir = Math.sign(ix);
          this.moveHeld = 0;
        }
        this.moveHeld++;
      } else {
        this.moveHeld = 0;
        this.heldDir = 0;
        this.running = false;
      }
      if (this.dodge?.kind !== 'roll') {
        // Beschleunigen oder bremsen (Richtungswechsel und Abbremsen nutzen die Bremskraft)
        const braking = Math.abs(target) < Math.abs(this.vx) || (target !== 0 && Math.sign(target) !== Math.sign(this.vx) && this.vx !== 0);
        const accel = (braking ? FEEL.brake : FEEL.accel) * s * (this.trip > 0 ? 0.25 : 1);
        if (!busy && ix && Math.sign(ix) !== Math.sign(this.vx) && Math.abs(this.vx) > 1.2 * s) {
          emit({ type: 'skid', x: this.x, y: this.y, id: this.id, dir: Math.sign(this.vx) });
        }
        this.vx = approach(this.vx, target, accel);
      }
      if (!busy && ix) this.facing = ix > 0 ? 1 : -1;
      this.vy = 0;
      // Kantenbremse: beim Gehen (nicht Rennen) an der Plattformkante stehen bleiben – auch beim Rollen
      const rolling = this.dodge?.kind === 'roll';
      if ((FEEL.edgeStop && !busy && ix && !this.running) || rolling) {
        const g = this.ground!;
        const nx = this.x + this.vx;
        if (this.vx !== 0 && (nx < g.x1 || nx > g.x2) && !floorNear(segs, nx, this.y, PHYS.snapDown, g)) {
          this.x = Math.max(g.x1, Math.min(g.x2, this.x));
          this.vx = 0;
        }
      }
    } else {
      const maxAir = this.char.airSpeed * s;
      if (this.dodge?.kind === 'air') {
        // Luft-Ausweichen: feste Richtung, schnell abbremsend, keine Schwerkraft während der unverwundbaren Frames
        const d = this.dodge;
        const k = Math.max(0, 1 - d.t / DODGE.air.to);
        this.vx = d.vx * k * s;
        this.vy = d.vy * k * s;
      } else {
        if (this.hitstun <= 0 && ix && this.dizzy <= 0) {
          if (Math.abs(this.vx) < maxAir || Math.sign(ix) !== Math.sign(this.vx)) {
            this.vx = clamp(this.vx + ix * FEEL.airControl * s, -maxAir, maxAir);
          }
        } else {
          this.vx = approach(this.vx, 0, PHYS.airFriction * s);
        }
        // Schwerkraft
        const k = this.action?.kind;
        const recov = k === 'recovery' && this.action!.t < MOVES.recovery.startup + MOVES.recovery.active;
        const hover = (k === 'sspecial' || k === 'final') && this.action!.t < this.moveDef(k).startup + this.moveDef(k).active;
        const g = PHYS.gravity * s * (this.hitstun > 0 ? KB.hitstunGravity : 1) * (recov ? 0.35 : hover ? 0.1 : 1);
        this.vy += g;
        if (this.hitstun <= 0 && this.vy >= 0 && iy > PHYS.fastFallThreshold && !this.helpless) this.fastFall = true;
        const cap = (this.fastFall ? PHYS.fastFall : PHYS.maxFall) * s * this.char.fallSpeed;
        if (this.fastFall) this.vy = Math.max(this.vy, cap);
        if (this.vy > cap) this.vy = cap;
      }
      // Wand: Kontakt merken, an der Wand langsam rutschen (wenn man zur Wand drückt)
      this.sliding = false;
      if (FEEL.wallJump) {
        const ws = wallSideAt(this, segs);
        if (ws) {
          this.wallSide = ws;
          this.wallGrace = PHYS.wallCoyote;
          if (this.hitstun <= 0 && !this.helpless && this.vy > 0 && ix * ws > 0.3) {
            this.vy = Math.min(this.vy, PHYS.wallSlide * s);
            this.fastFall = false;
            this.sliding = true;
          }
        } else if (this.wallGrace > 0) this.wallGrace--;
      }
    }

    // Durch durchlässige Plattformen fallen (Joystick unten halten)
    if (this.ground && this.ground.type === 'pass' && !this.action && !this.shielding && this.hitstun <= 0 && iy > 0.7) {
      this.downHeld++;
      if (this.downHeld >= PHYS.dropHoldFrames) {
        this.ignore.set(this.ground.id, frame + PHYS.dropThroughFrames);
        this.ground = null;
        this.vy = 1 * s;
        this.coyote = 0;
        this.downHeld = 0;
        emit({ type: 'drop', x: this.x, y: this.y, id: this.id });
      }
    } else this.downHeld = 0;

    // Knockback-Geschwindigkeit verfallen lassen
    const lmag = Math.hypot(this.lvx, this.lvy);
    if (lmag > 0) {
      const nm = Math.max(0, lmag - KB.decay * s);
      this.lvx *= nm / lmag;
      this.lvy *= nm / lmag;
    }

    const wasGround = this.ground;
    const vyBefore = this.vy + this.lvy;
    const r = moveBody(this, this.vx + this.lvx, this.vy + this.lvy, segs, frame);
    if (r.hitWall && this.hitstun > 0) {
      if (this.techable(inp, frame)) this.doTech(emit, true);
      else {
        // Gegen die Wand geschleudert → Riss (nur bei starkem Rückstoß)
        if (r.wallSide && Math.hypot(this.lvx, this.lvy) >= CRACKS.wallSlam * this.s) {
          emit({ type: 'crack', x: this.x + (r.wallSide * this.w) / 2, y: this.y - this.h / 2, nx: -r.wallSide, ny: 0, id: this.id });
        }
        this.lvx = -this.lvx * 0.6;
        this.vx = -this.vx * 0.6;
      }
    }
    if (r.bonked) this.lvy = Math.max(0, this.lvy);
    if (r.leftGround && wasGround && this.vy >= 0) {
      this.coyote = PHYS.coyoteFrames;
      if (this.shielding) this.shielding = false;
    } else if (this.coyote > 0) this.coyote--;
    if (r.landed) {
      if (this.hitstun > 0 && this.techable(inp, frame)) {
        // Abrollen: Schild kurz vor dem Aufprall
        this.onLand(emit, 0);
        this.doTech(emit, false);
      } else if (this.hitstun > 0 && vyBefore > 4 * s) {
        // Harte Landung im Hitstun → abprallen
        this.ground = null;
        this.vy = -vyBefore * 0.45;
        this.lvy = 0;
        emit({ type: 'land', x: this.x, y: this.y, id: this.id, hard: true });
      } else {
        this.onLand(emit, vyBefore);
      }
    }
    if (!this.ground) this.tryGrabLedge(segs, iy, emit);
    this.updateAnim(iy);
  }

  /** Gehtempo am Boden: Teil-Auslenkung = langsam, Anschlag = Rennen; Steuerkreuz: gehen, nach Halten/Doppeltipp rennen. */
  private groundSpeed(inp: PlayerInput, mx: number): number {
    const t = clamp((mx - PHYS.stickDeadzone) / (1 - PHYS.stickDeadzone), 0, 1);
    const top = this.char.runSpeed;
    const walk = FEEL.walkSpeed * top;
    if (inp.digital) {
      this.running = inp.dash || this.moveHeld >= FEEL.runHold;
      return this.running ? top : walk;
    }
    this.running = t >= FEEL.runAt;
    if (this.running) return top;
    const t0 = Math.max(0.2, FEEL.runAt - 0.15);
    if (t <= t0) return walk * (t / t0); // von 0 bis Gehtempo stufenlos
    return walk + (top - walk) * ((t - t0) / (FEEL.runAt - t0));
  }

  // -------------------------------------------------------------------
  //  DI und Abrollen
  // -------------------------------------------------------------------
  /** Dreht die Flugbahn senkrecht zur Stick-Richtung um bis zu DI_MAX_DEG Grad. */
  private applyDI(sx: number, sy: number) {
    const m = Math.hypot(this.lvx, this.lvy);
    const sm = Math.hypot(sx, sy);
    if (m < 0.5 || sm < 0.3) return;
    // Anteil des Sticks senkrecht zur Flugbahn
    const nx = this.lvx / m,
      ny = this.lvy / m;
    const cross = nx * (sy / sm) - ny * (sx / sm);
    const ang = Math.atan2(this.lvy, this.lvx) + (cross * DI_MAX_DEG * Math.PI) / 180;
    this.lvx = Math.cos(ang) * m;
    this.lvy = Math.sin(ang) * m;
  }

  private techable(inp: PlayerInput, frame: number): boolean {
    return frame - inp.pressedAt(BTN.SHIELD) <= DODGE.tech;
  }

  private doTech(emit: (e: GameEvent) => void, wall: boolean) {
    this.hitstun = 0;
    this.spin = 0;
    this.lvx = this.lvy = 0;
    this.vx = 0;
    if (wall) this.vy = Math.min(this.vy, 0);
    this.invuln = Math.max(this.invuln, 20);
    this.landLag = 10;
    emit({ type: 'tech', x: this.x, y: this.y, id: this.id });
  }

  // -------------------------------------------------------------------
  //  Kantengriff
  // -------------------------------------------------------------------
  private tryGrabLedge(segs: Segment[], iy: number, emit: (e: GameEvent) => void) {
    if (!FEEL.ledge || this.ledge || this.ledgeCd > 0 || this.hitstun > 0 || iy > 0.5 || this.dodge) return;
    if (this.action && this.action.kind !== 'recovery') return;
    if (this.vy < -0.8 * this.s) return; // beim schnellen Aufsteigen nicht greifen
    const s = this.s;
    const head = this.y - this.h;
    for (const L of ledgesOf(segs)) {
      const o = ledgeOwner.get(L.key);
      if (o && o !== this && o.ledge && o.alive) continue;
      const out = (this.x - L.x) * L.side; // > 0 = außerhalb der Plattform
      if (out < -2 * s || out > this.w / 2 + PHYS.ledgeReachX * s) continue;
      if (head < L.y - 8 * s || head > L.y + 12 * s) continue;
      this.ledge = L;
      this.ledgeT = 0;
      ledgeOwner.set(L.key, this);
      this.action = null;
      this.helpless = false;
      this.fastFall = false;
      this.vx = this.vy = this.lvx = this.lvy = 0;
      this.jumps = 1;
      this.usedRecovery = false;
      this.usedSide = false;
      this.airDodged = false;
      this.invuln = Math.max(this.invuln, PHYS.ledgeInvuln);
      this.facing = (-L.side) as 1 | -1;
      this.placeAtLedge();
      emit({ type: 'ledge', x: L.x, y: L.y, id: this.id });
      return;
    }
  }

  private placeAtLedge() {
    const L = this.ledge!;
    this.x = L.x + L.side * (this.w / 2 + 1.5 * this.s);
    this.y = L.y + this.h + 2 * this.s;
  }

  private releaseLedge() {
    if (this.ledge && ledgeOwner.get(this.ledge.key) === this) ledgeOwner.delete(this.ledge.key);
    this.ledge = null;
  }

  private climb(emit: (e: GameEvent) => void, extra = 0) {
    const L = this.ledge!;
    const inward = -L.side;
    this.releaseLedge();
    this.ledgeCd = PHYS.ledgeCooldown;
    this.x = L.x + inward * (this.w / 2 + (2 + extra) * this.s);
    this.y = floorYAt(L.seg, this.x) ?? L.y;
    this.ground = L.seg;
    this.invuln = Math.max(this.invuln, 20);
    emit({ type: 'getup', x: this.x, y: this.y, id: this.id });
  }

  private stepLedge(inp: PlayerInput, ix: number, iy: number, frame: number, emit: (e: GameEvent) => void) {
    const L = this.ledge!;
    const s = this.s;
    const inward = -L.side; // Richtung zur Plattform
    this.ledgeT++;
    this.vx = this.vy = this.lvx = this.lvy = 0;
    this.placeAtLedge();
    this.facing = inward as 1 | -1;
    // Ledge-Sprung
    if (inp.consume(BTN.JUMP, frame)) {
      this.releaseLedge();
      this.ledgeCd = PHYS.ledgeCooldown;
      this.vy = -Math.sqrt(2 * PHYS.gravity * s * this.char.jumpHeight * FEEL.jumpMult * 1.1 * s);
      this.vx = inward * 1.4 * s;
      this.ground = null;
      emit({ type: 'jump', x: this.x, y: this.y, id: this.id, double: false });
      return;
    }
    // Kantenangriff: hochklettern und zuschlagen
    if (inp.consume(BTN.ATTACK, frame)) {
      this.climb(emit);
      this.start('ledgeatk');
      this.invuln = Math.max(this.invuln, 12);
      return;
    }
    // Kantenrolle: hochklettern und nach innen rollen
    if (inp.consume(BTN.SHIELD, frame)) {
      this.climb(emit);
      this.startDodge('roll', inward, 0, 0, emit);
      return;
    }
    // Hochklettern: hoch oder zur Plattform drücken
    if (iy < -0.6 || ix * inward > 0.6) {
      this.climb(emit);
      this.landLag = 8;
      return;
    }
    // Loslassen: runter, weg von der Plattform oder zu lange gehangen
    if (iy > 0.6 || ix * inward < -0.6 || this.ledgeT > PHYS.ledgeMax) {
      this.releaseLedge();
      this.ledgeCd = PHYS.ledgeCooldown;
      this.ground = null;
    }
  }

  // -------------------------------------------------------------------
  //  Griff und Würfe
  // -------------------------------------------------------------------
  /** Wird vom Spiel aufgerufen, wenn der Griff trifft. */
  grabTarget(d: Fighter, emit: (e: GameEvent) => void) {
    this.action = null;
    this.holding = d;
    this.holdT = 0;
    this.pummelCd = 10;
    this.vx = 0;
    d.grabbedBy = this;
    d.action = null;
    d.shielding = false;
    d.dodge = null;
    d.hitstun = 0;
    d.releaseLedge();
    d.ground = this.ground;
    d.facing = (-this.facing) as 1 | -1;
    this.placeHeld();
    emit({ type: 'grab', x: (this.x + d.x) / 2, y: this.y - this.h / 2, id: this.id, target: d.id });
  }

  private placeHeld() {
    const d = this.holding;
    if (!d) return;
    d.x = this.x + this.facing * (this.w * 0.9);
    d.y = this.y;
  }

  releaseGrab() {
    if (this.holding) {
      this.holding.grabbedBy = null;
      this.holding = null;
    }
    if (this.grabbedBy) {
      this.grabbedBy.holding = null;
      this.grabbedBy = null;
    }
  }

  private stepHold(inp: PlayerInput, ix: number, iy: number, frame: number, emit: (e: GameEvent) => void) {
    const d = this.holding!;
    this.holdT++;
    this.vx = this.vy = 0;
    if (!d.alive) return this.releaseGrab();
    this.placeHeld();
    // Werfen: Richtung
    const dir = stickDir(ix, iy);
    let kind: ThrowKind | null = null;
    if (dir === 'up') kind = 'uthrow';
    else if (dir === 'down') kind = 'dthrow';
    else if (dir === 'side' && Math.abs(ix) > 0.6) kind = Math.sign(ix) === this.facing ? 'fthrow' : 'bthrow';
    if (kind) return this.doThrow(kind, frame, emit);
    // Draufhauen
    if (inp.consume(BTN.ATTACK, frame) && this.pummelCd <= 0) {
      this.pummelCd = GRAB.pummelCd;
      d.pct = Math.min(999, d.pct + GRAB.pummelDmg * this.char.damage);
      d.flash = 3;
      d.lastHurt = frame;
      this.stats.damage += GRAB.pummelDmg;
      emit({ type: 'hit', x: d.x, y: d.y - d.h / 2, dmg: GRAB.pummelDmg, kb: 0, attacker: this.id, defender: d.id, strong: false, projectile: false });
    }
    // Losgerissen
    if (this.holdT > GRAB.hold) {
      this.releaseGrab();
      d.lvx = -this.facing * 1.6 * this.s;
      this.lvx = this.facing * -1.2 * this.s;
      d.landLag = this.landLag = 10;
      emit({ type: 'release', x: d.x, y: d.y, id: d.id });
    }
  }

  private doThrow(kind: ThrowKind, frame: number, emit: (e: GameEvent) => void) {
    const d = this.holding!;
    const t = GRAB.throws[kind];
    const dirSign = kind === 'bthrow' ? -this.facing : this.facing;
    this.releaseGrab();
    if (kind === 'bthrow') this.facing = (-this.facing) as 1 | -1;
    // Der Wurfwinkel ist relativ zur Wurfrichtung; Rückwurf zeigt nach hinten
    const angle = kind === 'bthrow' ? 180 - t.angle : t.angle;
    const r = d.takeHit(this, t.damage, angle, t.kbBase, t.kbGrowth, dirSign, 1, frame);
    d.hitlag = this.hitlag = Math.min(8, r.hitlag);
    this.landLag = 12;
    this.addMeter(r.dmg * FINAL.perDealt, emit);
    d.addMeter(r.dmg * FINAL.perTaken, emit);
    emit({ type: 'throw', x: d.x, y: d.y, id: this.id });
    emit({ type: 'hit', x: d.x, y: d.y - d.h / 2, dmg: r.dmg, kb: r.kb, attacker: this.id, defender: d.id, strong: r.kb >= 6, projectile: false });
  }

  // -------------------------------------------------------------------
  //  Schild und Ausweichen
  // -------------------------------------------------------------------
  private breakShield(emit: (e: GameEvent) => void) {
    this.shielding = false;
    this.shieldStun = 0;
    this.shieldHp = SHIELD.max * 0.4;
    this.dizzy = SHIELD.stunBreak;
    this.action = null;
    this.vy = -3.5 * this.s;
    this.ground = null;
    emit({ type: 'shieldBreak', x: this.x, y: this.y - this.h / 2, id: this.id });
  }

  /** Treffer gegen das Schild. Gibt true zurück, wenn das Schild gehalten hat. */
  blockHit(dmg: number, dir: number, emit: (e: GameEvent) => void): boolean {
    if (!this.shielding) return false;
    this.shieldHp -= dmg * SHIELD.dmgMult;
    this.shieldStun = Math.max(this.shieldStun, Math.round(dmg * SHIELD.stunPerDmg));
    this.vx = dir * dmg * SHIELD.pushPerDmg * this.s;
    emit({ type: 'block', x: this.x, y: this.y - this.h / 2, id: this.id });
    if (this.shieldHp <= 0) this.breakShield(emit);
    return true;
  }

  private startDodge(kind: DodgeKind, dir: number, vx: number, vy: number, emit: (e: GameEvent) => void) {
    this.shielding = false;
    this.action = null;
    this.dodge = { kind, t: 0, dir, vx, vy };
    if (kind === 'roll') this.facing = (-dir) as 1 | -1; // Smash-typisch: nach dem Rollen schaut man zurück
    if (kind === 'air') {
      this.airDodged = true;
      this.fastFall = false;
    }
    emit({ type: 'dodge', x: this.x, y: this.y, id: this.id, kind });
  }

  private stepDodge() {
    const d = this.dodge!;
    d.t++;
    if (d.t >= DODGE[d.kind].total) {
      this.dodge = null;
      if (d.kind !== 'air') this.landLag = 2;
    }
  }

  // -------------------------------------------------------------------
  //  Landen
  // -------------------------------------------------------------------
  private onLand(emit: (e: GameEvent) => void, vy: number) {
    this.lvy = 0;
    this.lvx *= 0.5;
    this.vy = 0;
    this.fastFall = false;
    this.jumps = 1;
    this.usedRecovery = false;
    this.usedSide = false;
    this.airDodged = false;
    this.wallJumps = 0;
    this.wallGrace = 0;
    this.sliding = false;
    if (this.dodge?.kind === 'air') {
      this.dodge = null;
      this.landLag = 8;
    }
    if (this.helpless) this.landLag = PHYS.landingLag * 3;
    else if (!this.action) this.landLag = Math.max(this.landLag, PHYS.landingLag);
    this.helpless = false;
    if (this.hitstun > 0) this.hitstun = Math.min(this.hitstun, 8);
    if (this.action?.air && this.action.kind !== 'final') {
      // Stampfer (Luftangriff nach unten) schlägt in den Boden → Riss
      const a = this.action;
      if (a.kind === 'stomp' && !a.cracked && a.t >= this.moveDef('stomp').startup && this.ground && !this.ground.moving) {
        a.cracked = true;
        emit({ type: 'crack', x: this.x, y: this.y, nx: 0, ny: -1, id: this.id });
      }
      // Luftangriff endet bei der Landung (kurze Landeverzögerung)
      if (this.action.kind !== 'recovery') this.landLag = 6;
      this.action = null;
    }
    emit({ type: 'land', x: this.x, y: this.y, id: this.id, hard: vy > 3.5 * this.s });
  }

  // -------------------------------------------------------------------
  //  Eingaben
  // -------------------------------------------------------------------
  private control(inp: PlayerInput, ix: number, iy: number, frame: number, emit: (e: GameEvent) => void) {
    const s = this.s;

    // Schild halten (am Boden) bzw. Luft-Ausweichen
    if (this.shielding) {
      if (this.shieldStun > 0) return;
      // Raus springen
      if (inp.consume(BTN.JUMP, frame)) {
        this.shielding = false;
        this.jump(ix, emit);
        return;
      }
      // Griff aus dem Schild
      if (inp.consume(BTN.ATTACK, frame)) {
        this.shielding = false;
        this.start('grab');
        return;
      }
      if (ix && Math.abs(ix) > 0.6) return this.startDodge('roll', Math.sign(ix), 0, 0, emit);
      if (iy > 0.6) return this.startDodge('spot', 0, 0, 0, emit);
      if (!inp.held(BTN.SHIELD)) {
        this.shielding = false;
        this.landLag = SHIELD.dropLag;
      }
      return;
    }

    const canAct = !this.action && !this.helpless && this.landLag <= 0;
    if (!canAct) return;

    const sh = inp.held(BTN.SHIELD);
    const shPress = inp.consume(BTN.SHIELD, frame);
    if (this.ground && (sh || shPress)) {
      // Griff: Schild + Angriff gleichzeitig
      if (inp.consume(BTN.ATTACK, frame)) {
        this.start('grab');
        return;
      }
      this.shielding = true;
      this.vx = approach(this.vx, 0, 0.6 * s);
      return;
    }
    if (!this.ground && shPress && !this.airDodged) {
      const m = Math.hypot(ix, iy);
      const vx = m > 0.3 ? (ix / m) * DODGE.air.speed : 0;
      const vy = m > 0.3 ? (iy / m) * DODGE.air.speed : 0;
      this.startDodge('air', Math.sign(ix), vx, vy, emit);
      return;
    }

    // Sprung
    if (inp.consume(BTN.JUMP, frame)) this.jump(ix, emit);

    // Spezial
    const sp = inp.consume(BTN.SPECIAL, frame);
    if (sp) {
      const dir = stickDir(sp.x, sp.y);
      if (sp.x && Math.abs(sp.x) > 0.25) this.facing = sp.x > 0 ? 1 : -1;
      if (dir === 'up') {
        if (!this.usedRecovery) {
          this.usedRecovery = true;
          this.start('recovery');
        }
      } else if (dir === 'side') {
        if (!this.usedSide) {
          if (!this.ground) this.usedSide = true;
          this.start('sspecial');
        }
      } else if (dir === 'down' && this.char.weapon) {
        // Ketchup-Pfütze gibt es nur mit Tube (Ketchup Kid); andere Figuren schießen normal
        this.start('dspecial');
      } else if (this.finalReady) {
        this.start('final');
      } else if (this.specialCd <= 0) {
        this.start('special');
      }
      return;
    }

    // Angriff
    const at = inp.consume(BTN.ATTACK, frame);
    if (at) {
      if (this.heldItem) {
        this.start('special');
        this.action!.tilt = 'jab'; // Kennzeichen: Item werfen
        return;
      }
      const dir = stickDir(at.x, at.y);
      if (this.ground) {
        if (Math.abs(at.x) > 0.25) this.facing = at.x > 0 ? 1 : -1;
        // Kurz drücken = Tilt, halten = Smash in dieselbe Richtung
        if (dir === 'up') this.startPending('up', 'usmash');
        else if (dir === 'down') this.startPending('sweep', 'dsmash');
        else this.startPending('jab', 'smash');
      } else {
        // Luftangriffe nach Richtung (Blickrichtung bleibt)
        if (dir === 'up') this.start('uair');
        else if (dir === 'down') this.start('stomp');
        else if (dir === 'side') this.start(Math.sign(at.x) === this.facing ? 'fair' : 'bair');
        else this.start('nair');
      }
    }
    void iy;
  }

  private jump(ix: number, emit: (e: GameEvent) => void) {
    const s = this.s;
    if (this.ground || this.coyote > 0) {
      this.vy = -Math.sqrt(2 * PHYS.gravity * s * this.char.jumpHeight * FEEL.jumpMult * s);
      this.ground = null;
      this.coyote = 0;
      this.fastFall = false;
      this.wallJumps = 0;
      emit({ type: 'jump', x: this.x, y: this.y, id: this.id, double: false });
    } else if (FEEL.wallJump && this.wallGrace > 0 && this.wallSide && this.wallJumps < PHYS.wallJumps) {
      // Wandsprung: von der Wand weg, zählt nicht als Doppelsprung
      const side = this.wallSide;
      this.vy = -Math.sqrt(2 * PHYS.gravity * s * PHYS.wallJumpHeight * FEEL.jumpMult * s);
      this.vx = -side * PHYS.wallJumpPush * s;
      this.facing = (-side) as 1 | -1;
      this.wallJumps++;
      this.wallGrace = 0;
      this.sliding = false;
      this.fastFall = false;
      emit({ type: 'walljump', x: this.x + side * (this.w / 2), y: this.y - this.h / 2, id: this.id, dir: side });
    } else if (this.jumps > 0) {
      this.jumps--;
      this.vy = -Math.sqrt(2 * PHYS.gravity * s * this.char.doubleJumpHeight * FEEL.jumpMult * s);
      this.fastFall = false;
      if (ix) {
        this.vx = ix * this.char.airSpeed * s;
        this.facing = ix > 0 ? 1 : -1;
      }
      emit({ type: 'jump', x: this.x, y: this.y, id: this.id, double: true });
    }
  }

  private start(kind: ActionKind) {
    this.action = { kind, t: 0, charge: 0, mult: 1, hit: new Set(), air: !this.ground };
  }

  private startPending(tilt: MoveId, smash: MoveId) {
    this.start('pending');
    this.action!.tilt = tilt;
    this.action!.smash = smash;
  }

  /** Aktueller Move (für Hitbox/Startup), `null` bei pending/charge */
  move(): MoveDef | null {
    const a = this.action;
    if (!a || a.kind === 'pending' || a.kind === 'charge') return null;
    return this.moveDef(a.kind);
  }

  /** Move-Werte dieser Figur: Standard + Änderungen ihrer Waffe */
  moveDef(kind: MoveId): MoveDef {
    const base = MOVES[kind];
    const o = (this.char.weapon?.moves as Partial<Record<MoveId, Partial<MoveDef>>> | undefined)?.[kind];
    if (!o) return base;
    return { ...base, ...o, hitbox: { ...base.hitbox, ...(o.hitbox ?? {}) } };
  }

  /** Box einer Move-Hitbox (Weltpixel) */
  boxOf(m: MoveDef): { x: number; y: number; w: number; h: number } {
    const s = this.s,
      hb = m.hitbox;
    const w = hb.w * s,
      h = hb.h * s;
    const x = this.facing === 1 ? this.x + hb.x * s : this.x - (hb.x + hb.w) * s;
    return { x, y: this.y + hb.y * s, w, h };
  }

  /** Ist die Hitbox gerade aktiv? */
  activeHitbox(): { x: number; y: number; w: number; h: number } | null {
    const m = this.move();
    const a = this.action;
    if (!m || !a || m.damage <= 0) return null;
    if (a.t < m.startup || a.t >= m.startup + m.active) return null;
    return this.boxOf(m);
  }

  /** Greif-Box, solange der Griff aktiv ist */
  grabBox(): { x: number; y: number; w: number; h: number } | null {
    const a = this.action;
    if (!a || a.kind !== 'grab') return null;
    const m = this.moveDef('grab');
    if (a.t < m.startup || a.t >= m.startup + m.active) return null;
    return this.boxOf(m);
  }

  private stepAction(inp: PlayerInput, ix: number, spawnProjectile: (p: Projectile) => void, emit: (e: GameEvent) => void) {
    const a = this.action!;
    const s = this.s;
    a.t++;
    if (a.kind === 'pending') {
      if (!inp.held(BTN.ATTACK)) {
        const tilt = a.tilt ?? 'jab';
        this.start(tilt);
        this.action!.t = 1;
        this.action!.air = a.air;
        emit({ type: 'swing', x: this.x, y: this.y, id: this.id, move: tilt });
      } else if (a.t >= SMASH.holdToCharge) {
        const sm = a.smash ?? 'smash';
        this.start('charge');
        this.action!.smash = sm;
        this.action!.air = a.air;
        emit({ type: 'chargeStart', id: this.id });
      }
      return;
    }
    if (a.kind === 'charge') {
      a.charge++;
      if (!inp.held(BTN.ATTACK) || a.charge >= SMASH.maxCharge) {
        const c = a.charge / SMASH.maxCharge;
        this.start(a.smash ?? 'smash');
        this.action!.mult = 1 + (SMASH.maxMult - 1) * c;
        this.action!.charge = c;
        this.action!.air = a.air;
        emit({ type: 'smash', x: this.x, y: this.y, id: this.id, charge: c });
      }
      return;
    }
    const m = this.moveDef(a.kind);
    const silent = a.kind === 'special' || a.kind === 'recovery' || a.kind === 'dspecial' || a.kind === 'final' || a.kind === 'grab';
    if (a.t === m.startup && !silent) {
      emit({ type: 'swing', x: this.x, y: this.y, id: this.id, move: a.kind });
    }
    if (a.kind === 'special' && a.t === m.startup) {
      if (a.tilt === 'jab' && this.heldItem) this.throwItem(spawnProjectile, emit);
      else this.shoot(spawnProjectile, emit);
    }
    if (a.kind === 'sspecial') {
      // Vorstoß nach vorn, in der Luft fast schwebend
      if (a.t >= m.startup && a.t < m.startup + m.active) {
        this.vx = this.facing * 3.4 * s;
        if (!this.ground) this.vy = Math.min(this.vy, 0.4 * s);
      } else if (a.t === m.startup + m.active) this.vx *= 0.3;
    }
    if (a.kind === 'dspecial' && a.t === m.startup) {
      emit({ type: 'puddle', x: this.x + this.facing * 6 * s, y: this.y, id: this.id });
    }
    if (a.kind === 'final') {
      this.invuln = Math.max(this.invuln, 2);
      if (a.t === 1) emit({ type: 'final', x: this.x, y: this.y - this.h / 2, id: this.id });
      if (a.t === m.startup) {
        this.fs = 0;
        const def = PROJECTILES.flut;
        const fromLeft = this.facing === 1;
        spawnProjectile({
          kind: 'flut',
          owner: this,
          x: fromLeft ? -def.w : WORLD.W + def.w,
          y: WORLD.H / 2,
          vx: def.speed * this.facing,
          vy: 0,
          dir: this.facing,
          t: 0,
          life: def.life,
          w: def.w,
          h: def.h,
          dead: false,
          hits: new Set(),
        });
        emit({ type: 'projectile', x: this.x, y: this.y, id: this.id, kind: 'flut' });
      }
    }
    if (a.kind === 'recovery') {
      const rec = RECOVERIES[this.char.recovery] ?? RECOVERIES.rakete;
      if (a.t === m.startup) {
        let dirX = 0;
        if (rec.diagonal) dirX = ix ? Math.sign(ix) : this.facing;
        if (dirX) this.facing = dirX > 0 ? 1 : -1;
        this.vy = rec.vy * s;
        this.vx = rec.diagonal ? dirX * rec.vx * s : this.vx * 0.4;
        this.lvx = this.lvy = 0;
        this.ground = null;
        this.fastFall = false;
        emit({ type: 'recovery', x: this.x, y: this.y, id: this.id });
      } else if (a.t > m.startup && a.t < m.startup + m.active) {
        if (ix) this.vx = clamp(this.vx + ix * 0.15 * rec.steer * s, -2.6 * s, 2.6 * s);
        if (rec.multiHit && (a.t - m.startup) % rec.multiHit === 0) a.hit.clear();
      }
    }
    if (a.t >= m.startup + m.active + m.recovery) {
      const wasRecovery = a.kind === 'recovery';
      this.action = null;
      if (wasRecovery && !this.ground) this.helpless = true;
    }
  }

  private shoot(spawnProjectile: (p: Projectile) => void, emit: (e: GameEvent) => void) {
    const s = this.s;
    const def = PROJECTILES[this.char.projectile] ?? PROJECTILES.feuerball;
    this.specialCd = def.cooldown;
    const p: Projectile = {
      kind: PROJECTILES[this.char.projectile] ? this.char.projectile : 'feuerball',
      owner: this,
      x: this.x + this.facing * 9 * s,
      y: this.y - 12 * s,
      vx: def.speed * this.facing * s,
      vy: (def.launchVy ?? 0) * s,
      dir: this.facing,
      t: 0,
      life: def.life,
      w: def.w * s,
      h: def.h * s,
      dead: false,
    };
    spawnProjectile(p);
    emit({ type: 'projectile', x: p.x, y: p.y, id: this.id, kind: p.kind });
  }

  private throwItem(spawnProjectile: (p: Projectile) => void, emit: (e: GameEvent) => void) {
    const s = this.s;
    const kind = this.heldItem!;
    this.heldItem = null;
    const def = PROJECTILES[kind] ?? PROJECTILES.senf;
    spawnProjectile({
      kind,
      owner: this,
      x: this.x + this.facing * 8 * s,
      y: this.y - 13 * s,
      vx: def.speed * this.facing * s,
      vy: (def.launchVy ?? 0) * s,
      dir: this.facing,
      t: 0,
      life: def.life,
      w: def.w * s,
      h: def.h * s,
      dead: false,
    });
    emit({ type: 'throw', x: this.x, y: this.y, id: this.id });
  }

  /** Treffer erhalten. Gibt den Knockback zurück. */
  takeHit(
    attacker: Fighter | null,
    damage: number,
    angleDeg: number,
    kbBase: number,
    kbGrowth: number,
    dirSign: number,
    mult: number,
    frame: number,
  ): { dmg: number; kb: number; hitlag: number } {
    const dmg = damage * (attacker?.char.damage ?? 1) * mult;
    this.pct = Math.min(999, this.pct + dmg);
    const kb = (kbBase + (this.pct * dmg * KB.growth * kbGrowth) / this.char.weight) * (attacker?.char.knockback ?? 1) * mult;
    const rad = (angleDeg * Math.PI) / 180;
    const lvx = Math.cos(rad) * kb * dirSign * this.s;
    let lvy = -Math.sin(rad) * kb * this.s;
    if (this.ground && lvy > 0) lvy = -lvy * 0.6; // nach unten geschlagen am Boden → hochprallen
    if (this.ground && lvy > -1) lvy = -1 * this.s;
    // Combo: Treffer, solange die Figur noch nicht wieder handeln kann
    this.combo = this.hitstun > 0 || this.hitlag > 0 ? this.combo + 1 : 1;
    this.lvx = lvx;
    this.lvy = lvy;
    this.vx = 0;
    this.vy = 0;
    if (lvy < 0) this.ground = null;
    this.releaseLedge();
    this.releaseGrab();
    this.hitstun = Math.floor(kb * KB.hitstunPerKb);
    this.action = null;
    this.shielding = false;
    this.dodge = null;
    this.trip = 0;
    this.dizzy = 0;
    this.revival = 0;
    this.helpless = false;
    this.usedRecovery = false;
    this.usedSide = false;
    this.airDodged = false;
    this.fastFall = false;
    this.flash = 2 + 2; // zwei sichtbare Frames (inkl. Hitlag-Start)
    this.diPending = true;
    this.lastHurt = frame;
    if (attacker) {
      this.lastHitBy = attacker;
      this.lastHitFrame = frame;
      attacker.stats.damage += dmg;
    }
    const raw = KB.hitlagBase + dmg * KB.hitlagPerDamage + (kb >= KB.smokeTrailKb ? KB.hitlagStrong : 0);
    const hitlag = Math.min(Math.round(KB.hitlagMax * FEEL.freeze), Math.floor(raw * FEEL.freeze));
    return { dmg, kb, hitlag };
  }

  /** Ausgerutscht (Pfütze) */
  slip(emit: (e: GameEvent) => void) {
    this.trip = 40;
    this.tripCd = 90;
    this.action = null;
    this.shielding = false;
    this.vx *= 0.4;
    emit({ type: 'trip', x: this.x, y: this.y, id: this.id });
  }

  hurtbox() {
    return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h };
  }

  private updateAnim(iy: number) {
    let a: AnimName;
    const act = this.action;
    if (this.hitstun > 0 || this.grabbedBy || this.trip > 0) a = 'hurt';
    else if (this.dizzy > 0) a = 'helpless';
    else if (this.ledge) a = 'ledge';
    else if (this.dodge) a = this.dodge.kind === 'air' ? 'fall' : this.dodge.kind === 'roll' ? 'run' : 'idle';
    else if (this.holding) a = 'attack_side';
    else if (act) {
      switch (act.kind) {
        case 'pending':
          a = act.tilt === 'up' ? 'attack_up' : act.tilt === 'sweep' ? 'attack_down' : 'attack_side';
          break;
        case 'up':
        case 'uair':
        case 'usmash':
          a = 'attack_up';
          break;
        case 'sweep':
        case 'dsmash':
          a = 'attack_down';
          break;
        case 'stomp':
          a = 'attack_down_air';
          break;
        case 'charge':
          a = 'smash_charge';
          break;
        case 'smash':
          a = 'smash';
          break;
        case 'special':
        case 'dspecial':
        case 'final':
          a = 'special';
          break;
        case 'recovery':
          a = 'recovery';
          break;
        default:
          a = 'attack_side';
      }
    } else if (this.helpless) a = 'helpless';
    else if (this.sliding) a = 'wall';
    else if (!this.ground) a = this.vy < 0 ? 'jump' : 'fall';
    else if (Math.abs(this.vx) > 0.3 * this.s) a = 'run';
    else a = 'idle';
    void iy;
    if (a !== this.anim) {
      this.anim = a;
      this.animT = 0;
    } else this.animT++;
  }
}

function approach(v: number, target: number, step: number) {
  if (v < target) return Math.min(target, v + step);
  if (v > target) return Math.max(target, v - step);
  return v;
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
