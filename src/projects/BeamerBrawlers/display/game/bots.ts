import { BTN, type InputPacket } from '../../shared/protocol';
import { PHYS } from '../../shared/config';
import { maxRiseH, reachH, REACH_SAFETY, unitH } from '../../shared/analyze';
import type { Fighter } from './fighter';
import type { Game } from './game';

// =====================================================================
//  Computer-Spieler
//  stand = Trainings-Dummy (steht still), jump = Dummy springt ab und zu,
//  cpu = einfacher Gegner (läuft hin, schlägt, schützt sich, kommt zurück).
// =====================================================================

interface BotMem {
  next: number;
  packet: InputPacket;
  hadButtons: boolean;
  /** Feststecken erkennen: letzte Position und wie lange sich nichts getan hat */
  lastX: number;
  lastY: number;
  lastFrame: number;
  still: number;
  /** bis zu diesem Frame: anderen Weg versuchen (Richtung unstickDir, springen) */
  unstick: number;
  unstickDir: number;
}

const mem = new WeakMap<Fighter, BotMem>();

/** nach so vielen Frames ohne Bewegung (Ziel weit weg) → anderer Weg */
const STUCK_FRAMES = 50;

export function botPacket(f: Fighter, g: Game, frame: number): InputPacket {
  if (f.bot === 'stand') return [0, 0, 0];
  if (f.bot === 'jump') return frame % 100 < 2 ? [0, 0, BTN.JUMP] : [0, 0, 0];
  return cpu(f, g, frame);
}

function cpu(f: Fighter, g: Game, frame: number): InputPacket {
  let m = mem.get(f);
  if (!m) {
    m = { next: 0, packet: [0, 0, 0], hadButtons: false, lastX: f.x, lastY: f.y, lastFrame: frame, still: 0, unstick: 0, unstickDir: 1 };
    mem.set(f, m);
  }
  if (frame < m.next) return m.packet;
  // Nach einem Knopfdruck einmal loslassen, damit der nächste Druck wieder zählt
  if (m.hadButtons) {
    m.hadButtons = false;
    m.packet = [m.packet[0], m.packet[1], 0];
    m.next = frame + 2;
    return m.packet;
  }
  trackStuck(f, g, m, frame);
  const p = decide(f, g, m, frame);
  m.packet = p;
  m.hadButtons = p[2] !== 0;
  m.next = frame + 3 + Math.floor(g.rand() * 3);
  return p;
}

/** Steht der Bot lange fast still, obwohl das Ziel weiter weg ist → eine Weile anders versuchen */
function trackStuck(f: Fighter, g: Game, m: BotMem, frame: number) {
  const dt = frame - m.lastFrame;
  const moved = Math.hypot(f.x - m.lastX, f.y - m.lastY);
  m.lastX = f.x;
  m.lastY = f.y;
  m.lastFrame = frame;
  const t = target(f, g);
  const far = t && Math.hypot(t.x - f.x, t.y - f.y) > 24 * g.scale;
  if (far && moved < 1.5 * g.scale && !f.action) m.still += dt;
  else m.still = 0;
  if (m.still >= STUCK_FRAMES && t) {
    m.still = 0;
    m.unstick = frame + 45;
    // meist Richtung Ziel, manchmal außen herum
    const toward = Math.sign(t.x - f.x) || 1;
    m.unstickDir = g.rand() < 0.7 ? toward : -toward;
  }
}

/** Gibt es in Richtung dir einen Boden, den man mit Anlauf + Doppelsprung erreicht? (Sprungweite wie im Map-Check) */
function landingAhead(f: Fighter, g: Game, dir: number): boolean {
  const s = g.scale;
  const u = unitH(s);
  const top = f.y - maxRiseH() * u;
  for (let k = 10; k <= 200; k += 6) {
    const x = f.x + dir * k * s;
    const fb = g.floorBelow(x, top);
    if (!fb || fb.y > f.y + 80 * s) continue;
    const r = reachH((f.y - fb.y) / u);
    if (r !== null && (k - 6) * s <= r * u * REACH_SAFETY) return true;
  }
  return false;
}

function decide(f: Fighter, g: Game, m: BotMem, frame: number): InputPacket {
  const s = g.scale;
  if (f.grabbedBy) return [0, 0, BTN.ATTACK]; // mashen
  if (f.ledge) return [0, -100, 0]; // hochklettern
  if (f.holding) return g.rand() < 0.5 ? [f.facing * 100, 0, 0] : [0, -100, 0]; // werfen

  const t = target(f, g);
  const below = g.floorBelow(f.x, f.y);
  const touchingWall = f.wallGrace > 0 && f.wallSide !== 0;

  // In der Luft über dem Abgrund: zum Ziel (steht es auf einer Plattform in Reichweite), sonst zurück zur Mitte
  if (!f.ground && !below) {
    const aim = t && g.floorBelow(t.x, t.y - 1) && Math.abs(t.x - f.x) < 160 * s && t.y < f.y + 120 * s ? t.x : stageCenter(g);
    const dir = Math.sign(aim - f.x) || 1;
    if (touchingWall && f.wallJumps < PHYS.wallJumps) return [-f.wallSide * 100, 0, BTN.JUMP];
    if (f.vy > 0 && f.jumps > 0) return [dir * 100, 0, BTN.JUMP];
    if (f.vy > 0 && !f.usedRecovery) return [dir * 40, -100, BTN.SPECIAL];
    return [dir * 100, 0, 0];
  }

  if (!t) return [0, 0, 0];
  const dx = t.x - f.x,
    dy = t.y - f.y;
  const adx = Math.abs(dx);
  const dir = Math.sign(dx) || 1;

  // Feststecken: eine Weile in eine Richtung laufen und springen
  if (frame < m.unstick) {
    const d = m.unstickDir;
    if (f.ground) return [d * 100, 0, BTN.JUMP];
    if (touchingWall) return [-f.wallSide * 100, 0, BTN.JUMP];
    if (f.vy > 0 && f.jumps > 0) return [d * 100, 0, BTN.JUMP];
    return [d * 100, 0, 0];
  }

  // Schützen, wenn der Gegner nah ist und zuschlägt
  if (f.ground && t.action && adx < 30 * s && g.rand() < 0.2) return [0, 0, BTN.SHIELD];

  // Nah dran: zuschlagen oder greifen
  if (adx < 22 * s && Math.abs(dy) < 16 * s) {
    const r = g.rand();
    if (!f.ground) return [dir * 60, 0, BTN.ATTACK];
    if (r < 0.45) return [dir * 40, 0, BTN.ATTACK];
    if (r < 0.62) return [0, -100, BTN.ATTACK];
    if (r < 0.8) return [0, 100, BTN.ATTACK];
    if (r < 0.9) return [dir * 100, 0, BTN.ATTACK]; // Smash (hält kurz → lädt nicht)
    return [dir * 30, 0, BTN.SHIELD | BTN.ATTACK];
  }

  // Gegner direkt über mir: hochspringen und nach oben schlagen
  if (dy < -30 * s && adx < 26 * s) {
    if (f.ground) return [dir * 30, 0, BTN.JUMP];
    if (f.vy > -0.5 && f.jumps > 0) return [dir * 30, 0, BTN.JUMP];
    return [0, -100, BTN.ATTACK];
  }

  // In der Luft: zum Ziel steuern; liegt es höher → Doppelsprung bzw. Wandsprung
  if (!f.ground) {
    if (dy < -16 * s) {
      if (f.vy > -0.5 && f.jumps > 0) return [dir * 100, 0, BTN.JUMP];
      if (touchingWall && f.wallJumps < PHYS.wallJumps) return [-f.wallSide * 100, 0, BTN.JUMP];
    }
    if (adx < 40 * s && Math.abs(dy) < 30 * s) return [dir * 80, 0, BTN.ATTACK];
    return [dir * 100, 0, 0];
  }

  // Aus der Ferne: Projektil (oder Final Smash, wenn bereit)
  if (adx > 80 * s && f.specialCd <= 0 && (f.finalReady || g.rand() < 0.15) && Math.sign(dx) === f.facing) return [0, 0, BTN.SPECIAL];

  // Ziel höher (auf einem Kasten/einer Plattform): hinlaufen und hochspringen
  if (dy < -24 * s) {
    if (adx < 70 * s || f.wallSide === dir) return [dir * 100, 0, BTN.JUMP];
  }

  // Kante vor mir: hinüberspringen, wenn drüben Boden ist; sonst warten und schießen
  if (!g.floorBelow(f.x + dir * 14 * s, f.y)) {
    if (landingAhead(f, g, dir)) return [dir * 100, 0, BTN.JUMP];
    if (f.specialCd <= 0 && g.rand() < 0.3) return [dir * 30, 0, BTN.SPECIAL];
    return [0, 0, 0];
  }
  if (dy < -40 * s && g.rand() < 0.3) return [dir * 100, 0, BTN.JUMP];
  return [dir * 100, 0, 0];
}

function target(f: Fighter, g: Game): Fighter | null {
  let best: Fighter | null = null;
  let bd = Infinity;
  for (const o of g.fighters) {
    if (!o.alive || !g.canHurt(f, o)) continue;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

/** Mitte der breitesten Plattform */
function stageCenter(g: Game): number {
  let best = 240,
    w = -1;
  for (const s of g.segs) {
    if (s.kind === 'wall') continue;
    const len = Math.abs(s.x2 - s.x1);
    if (len > w) {
      w = len;
      best = (s.x1 + s.x2) / 2;
    }
  }
  return best;
}
