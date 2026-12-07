import { BTN, type InputPacket } from '../../shared/protocol';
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
}

const mem = new WeakMap<Fighter, BotMem>();

export function botPacket(f: Fighter, g: Game, frame: number): InputPacket {
  if (f.bot === 'stand') return [0, 0, 0];
  if (f.bot === 'jump') return frame % 100 < 2 ? [0, 0, BTN.JUMP] : [0, 0, 0];
  return cpu(f, g, frame);
}

function cpu(f: Fighter, g: Game, frame: number): InputPacket {
  let m = mem.get(f);
  if (!m) {
    m = { next: 0, packet: [0, 0, 0], hadButtons: false };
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
  const p = decide(f, g);
  m.packet = p;
  m.hadButtons = p[2] !== 0;
  m.next = frame + 4 + Math.floor(g.rand() * 4);
  return p;
}

function decide(f: Fighter, g: Game): InputPacket {
  const s = g.scale;
  if (f.grabbedBy) return [0, 0, BTN.ATTACK]; // mashen
  if (f.ledge) return [0, -100, 0]; // hochklettern
  if (f.holding) return g.rand() < 0.5 ? [f.facing * 100, 0, 0] : [0, -100, 0]; // werfen

  // Zurück auf die Bühne
  const below = g.floorBelow(f.x, f.y);
  if (!f.ground && !below) {
    const home = stageCenter(g);
    const dir = Math.sign(home - f.x) || 1;
    if (f.vy > 0 && f.jumps > 0) return [dir * 100, 0, BTN.JUMP];
    if (f.vy > 0 && !f.usedRecovery) return [dir * 40, -100, BTN.SPECIAL];
    return [dir * 100, 0, 0];
  }

  const t = target(f, g);
  if (!t) return [0, 0, 0];
  const dx = t.x - f.x,
    dy = t.y - f.y;
  const adx = Math.abs(dx);
  const dir = Math.sign(dx) || 1;

  // Schützen, wenn der Gegner nah ist und zuschlägt
  if (f.ground && t.action && adx < 30 * s && g.rand() < 0.3) return [0, 0, BTN.SHIELD];

  // Nah dran: zuschlagen oder greifen
  if (adx < 20 * s && Math.abs(dy) < 16 * s) {
    const r = g.rand();
    if (!f.ground) return [dir * 60, 0, BTN.ATTACK];
    if (r < 0.45) return [dir * 40, 0, BTN.ATTACK];
    if (r < 0.65) return [0, -100, BTN.ATTACK];
    if (r < 0.8) return [0, 100, BTN.ATTACK];
    return [dir * 30, 0, BTN.SHIELD | BTN.ATTACK];
  }

  // Gegner über mir: hochspringen und nach oben schlagen
  if (dy < -30 * s && adx < 30 * s) {
    if (f.ground) return [dir * 30, 0, BTN.JUMP];
    return [0, -100, BTN.ATTACK];
  }

  // Aus der Ferne: Projektil (oder Final Smash, wenn bereit)
  if (adx > 80 * s && f.specialCd <= 0 && (f.finalReady || g.rand() < 0.12) && Math.sign(dx) === f.facing) return [0, 0, BTN.SPECIAL];

  // Hinlaufen – aber nicht über die Kante
  if (f.ground && !g.floorBelow(f.x + dir * 14 * s, f.y)) return [0, 0, 0];
  if (f.ground && dy < -40 * s && g.rand() < 0.15) return [dir * 100, 0, BTN.JUMP];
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
