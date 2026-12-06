import {
  FEEL,
  KB,
  MOVES,
  PHYS,
  PROJECTILES,
  RECOVERIES,
  RULES,
  SMASH,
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
  | { type: 'hit'; x: number; y: number; dmg: number; kb: number; attacker: string; defender: string; strong: boolean; projectile: boolean }
  | { type: 'ko'; x: number; y: number; id: string; out: boolean }
  | { type: 'respawn'; x: number; y: number; id: string }
  | { type: 'jump'; x: number; y: number; id: string; double: boolean }
  | { type: 'land'; x: number; y: number; id: string; hard: boolean }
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
  | { type: 'splat'; x: number; y: number; wall: boolean };

/** Wer hängt gerade an welcher Kante (pro Kante nur einer). */
const ledgeOwner = new Map<string, Fighter>();
export function resetLedges() {
  ledgeOwner.clear();
}

type ActionKind = MoveId | 'pending' | 'charge';

export interface Action {
  kind: ActionKind;
  t: number;
  charge: number;
  mult: number;
  hit: Set<Fighter>;
  air: boolean;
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
}

export interface FighterInfo {
  id: string;
  name: string;
  slot: number;
  color: string;
  char: CharacterStats;
}

export class Fighter implements Body {
  id: string;
  name: string;
  slot: number;
  color: string;
  char: CharacterStats;
  s: number; // Weltmaßstab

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
    this.stocks = stocks;
  }

  get alive() {
    return !this.out && this.koTimer <= 0;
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
    this.jumps = 1;
    this.invuln = invuln;
    this.pct = pct;
    this.spin = 0;
    this.hazardCd = this.portalCd = 0;
    this.releaseLedge();
    this.wallJumps = this.wallGrace = 0;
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
    if (this.invuln > 0) this.invuln--;
    if (this.specialCd > 0) this.specialCd--;
    if (this.landLag > 0) this.landLag--;
    if (this.ledgeCd > 0) this.ledgeCd--;
    if (this.hazardCd > 0) this.hazardCd--;
    if (this.portalCd > 0) this.portalCd--;

    const s = this.s;
    const ix = deadzone(inp.x),
      iy = deadzone(inp.y);

    // --- Am Rand hängen ---
    if (this.ledge) {
      this.stepLedge(inp, ix, iy, frame, emit);
      this.updateAnim(iy);
      return;
    }

    // --- Steuerung ---
    if (this.hitstun > 0) {
      this.hitstun--;
      this.spin += Math.sign(this.lvx || 1) * 0.35;
      if (this.hitstun === 0) this.spin = 0;
    } else {
      this.control(inp, ix, iy, frame, emit);
    }

    // --- Aktion fortschreiben ---
    if (this.action) this.stepAction(inp, ix, spawnProjectile, emit);

    // --- Bewegung ---
    const air = !this.ground;
    const busy = !!this.action || this.hitstun > 0 || this.landLag > 0;
    if (!air) {
      let target = 0;
      if (!busy && ix) {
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
      // Beschleunigen oder bremsen (Richtungswechsel und Abbremsen nutzen die Bremskraft)
      const braking = Math.abs(target) < Math.abs(this.vx) || (target !== 0 && Math.sign(target) !== Math.sign(this.vx) && this.vx !== 0);
      const accel = (braking ? FEEL.brake : FEEL.accel) * s;
      if (!busy && ix && Math.sign(ix) !== Math.sign(this.vx) && Math.abs(this.vx) > 1.2 * s) {
        emit({ type: 'skid', x: this.x, y: this.y, id: this.id, dir: Math.sign(this.vx) });
      }
      this.vx = approach(this.vx, target, accel);
      if (!busy && ix) this.facing = ix > 0 ? 1 : -1;
      this.vy = 0;
      // Kantenbremse: beim Gehen (nicht Rennen) an der Plattformkante stehen bleiben
      if (FEEL.edgeStop && !busy && ix && !this.running && this.ground && this.vx !== 0) {
        const g = this.ground;
        const nx = this.x + this.vx;
        if ((nx < g.x1 || nx > g.x2) && !floorNear(segs, nx, this.y, PHYS.snapDown, g)) {
          this.x = Math.max(g.x1, Math.min(g.x2, this.x));
          this.vx = 0;
        }
      }
    } else {
      const maxAir = this.char.airSpeed * s;
      if (this.hitstun <= 0 && ix) {
        if (Math.abs(this.vx) < maxAir || Math.sign(ix) !== Math.sign(this.vx)) {
          this.vx = clamp(this.vx + ix * FEEL.airControl * s, -maxAir, maxAir);
        }
      } else {
        this.vx = approach(this.vx, 0, PHYS.airFriction * s);
      }
      // Schwerkraft
      const recov = this.action?.kind === 'recovery' && this.action.t < MOVES.recovery.startup + MOVES.recovery.active;
      const g = PHYS.gravity * s * (this.hitstun > 0 ? KB.hitstunGravity : 1) * (recov ? 0.35 : 1);
      this.vy += g;
      if (this.hitstun <= 0 && this.vy >= 0 && iy > PHYS.fastFallThreshold && !this.helpless) this.fastFall = true;
      const cap = (this.fastFall ? PHYS.fastFall : PHYS.maxFall) * s * this.char.fallSpeed;
      if (this.fastFall) this.vy = Math.max(this.vy, cap);
      if (this.vy > cap) this.vy = cap;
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
    if (this.ground && this.ground.type === 'pass' && !this.action && this.hitstun <= 0 && iy > 0.7) {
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
      this.lvx = -this.lvx * 0.6;
      this.vx = -this.vx * 0.6;
    }
    if (r.bonked) this.lvy = Math.max(0, this.lvy);
    if (r.leftGround && wasGround && this.vy >= 0) this.coyote = PHYS.coyoteFrames;
    else if (this.coyote > 0) this.coyote--;
    if (r.landed) {
      // Harte Landung im Hitstun → abprallen
      if (this.hitstun > 0 && vyBefore > 4 * s) {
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
  //  Kantengriff
  // -------------------------------------------------------------------
  private tryGrabLedge(segs: Segment[], iy: number, emit: (e: GameEvent) => void) {
    if (!FEEL.ledge || this.ledge || this.ledgeCd > 0 || this.hitstun > 0 || iy > 0.5) return;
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
    // Hochklettern: hoch oder zur Plattform drücken
    if (iy < -0.6 || ix * inward > 0.6) {
      this.releaseLedge();
      this.ledgeCd = PHYS.ledgeCooldown;
      this.x = L.x + inward * (this.w / 2 + 2 * s);
      this.y = floorYAt(L.seg, this.x) ?? L.y;
      this.ground = L.seg;
      this.invuln = Math.max(this.invuln, 20);
      this.landLag = 8;
      emit({ type: 'getup', x: this.x, y: this.y, id: this.id });
      return;
    }
    // Loslassen: runter, weg von der Plattform oder zu lange gehangen
    if (iy > 0.6 || ix * inward < -0.6 || this.ledgeT > PHYS.ledgeMax) {
      this.releaseLedge();
      this.ledgeCd = PHYS.ledgeCooldown;
      this.ground = null;
    }
  }

  private onLand(emit: (e: GameEvent) => void, vy: number) {
    this.lvy = 0;
    this.lvx *= 0.5;
    this.vy = 0;
    this.fastFall = false;
    this.jumps = 1;
    this.usedRecovery = false;
    this.wallJumps = 0;
    this.wallGrace = 0;
    this.sliding = false;
    if (this.helpless) this.landLag = PHYS.landingLag * 3;
    else if (!this.action) this.landLag = PHYS.landingLag;
    this.helpless = false;
    if (this.hitstun > 0) this.hitstun = Math.min(this.hitstun, 8);
    if (this.action?.air) {
      // Luftangriff endet bei der Landung (kurze Landeverzögerung)
      if (this.action.kind !== 'recovery') this.landLag = 6;
      this.action = null;
    }
    emit({ type: 'land', x: this.x, y: this.y, id: this.id, hard: vy > 3.5 * this.s });
  }

  private control(inp: PlayerInput, ix: number, _iy: number, frame: number, emit: (e: GameEvent) => void) {
    const s = this.s;
    const canAct = !this.action && !this.helpless && this.landLag <= 0;
    if (!canAct) return;

    // Sprung
    if (inp.consume(BTN.JUMP, frame)) {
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
      } else if (this.specialCd <= 0) {
        this.start('special');
      }
      return;
    }

    // Angriff
    const at = inp.consume(BTN.ATTACK, frame);
    if (at) {
      const dir = stickDir(at.x, at.y);
      if (Math.abs(at.x) > 0.25 && this.ground) this.facing = at.x > 0 ? 1 : -1;
      if (dir === 'up') this.start('up');
      else if (dir === 'down') this.start(this.ground ? 'sweep' : 'stomp');
      else this.start('pending');
    }
  }

  private start(kind: ActionKind) {
    this.action = { kind, t: 0, charge: 0, mult: 1, hit: new Set(), air: !this.ground };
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

  /** Ist die Hitbox gerade aktiv? */
  activeHitbox(): { x: number; y: number; w: number; h: number } | null {
    const m = this.move();
    const a = this.action;
    if (!m || !a || m.damage <= 0) return null;
    if (a.t < m.startup || a.t >= m.startup + m.active) return null;
    const s = this.s,
      hb = m.hitbox;
    const w = hb.w * s,
      h = hb.h * s;
    const x = this.facing === 1 ? this.x + hb.x * s : this.x - (hb.x + hb.w) * s;
    return { x, y: this.y + hb.y * s, w, h };
  }

  private stepAction(inp: PlayerInput, ix: number, spawnProjectile: (p: Projectile) => void, emit: (e: GameEvent) => void) {
    const a = this.action!;
    const s = this.s;
    a.t++;
    if (a.kind === 'pending') {
      if (!inp.held(BTN.ATTACK)) {
        this.start('jab');
        this.action!.t = 1;
        this.action!.air = a.air;
        emit({ type: 'swing', x: this.x, y: this.y, id: this.id, move: 'jab' });
      } else if (a.t >= SMASH.holdToCharge) {
        this.start('charge');
        this.action!.air = a.air;
        emit({ type: 'chargeStart', id: this.id });
      }
      return;
    }
    if (a.kind === 'charge') {
      a.charge++;
      if (!inp.held(BTN.ATTACK) || a.charge >= SMASH.maxCharge) {
        const c = a.charge / SMASH.maxCharge;
        this.start('smash');
        this.action!.mult = 1 + (SMASH.maxMult - 1) * c;
        this.action!.charge = c;
        this.action!.air = a.air;
        emit({ type: 'smash', x: this.x, y: this.y, id: this.id, charge: c });
      }
      return;
    }
    const m = this.moveDef(a.kind);
    if (a.t === m.startup && a.kind !== 'special' && a.kind !== 'recovery') {
      emit({ type: 'swing', x: this.x, y: this.y, id: this.id, move: a.kind });
    }
    if (a.kind === 'special' && a.t === m.startup) {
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
    this.lvx = lvx;
    this.lvy = lvy;
    this.vx = 0;
    this.vy = 0;
    if (lvy < 0) this.ground = null;
    this.releaseLedge();
    this.hitstun = Math.floor(kb * KB.hitstunPerKb);
    this.action = null;
    this.helpless = false;
    this.usedRecovery = false;
    this.fastFall = false;
    this.flash = 2 + 2; // zwei sichtbare Frames (inkl. Hitlag-Start)
    if (attacker) {
      this.lastHitBy = attacker;
      this.lastHitFrame = frame;
      attacker.stats.damage += dmg;
    }
    const raw = KB.hitlagBase + dmg * KB.hitlagPerDamage + (kb >= KB.smokeTrailKb ? KB.hitlagStrong : 0);
    const hitlag = Math.min(Math.round(KB.hitlagMax * FEEL.freeze), Math.floor(raw * FEEL.freeze));
    return { dmg, kb, hitlag };
  }

  hurtbox() {
    return { x: this.x - this.w / 2, y: this.y - this.h, w: this.w, h: this.h };
  }

  private updateAnim(iy: number) {
    let a: AnimName;
    const act = this.action;
    if (this.hitstun > 0) a = 'hurt';
    else if (this.ledge) a = 'ledge';
    else if (act) {
      switch (act.kind) {
        case 'pending':
        case 'jab':
          a = 'attack_side';
          break;
        case 'up':
          a = 'attack_up';
          break;
        case 'sweep':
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
          a = 'special';
          break;
        case 'recovery':
          a = 'recovery';
          break;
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
