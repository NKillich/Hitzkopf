import { KB, WORLD } from '../shared/config';
import { fanActive, FAN_VEC } from '../shared/hazards';
import type { GameEvent } from './game/fighter';
import type { Game } from './game/game';

// =====================================================================
//  Effekte im Broforce-Stil: harte Pixel, Weiß → Gelb → Rot, Schwarz bleibt Schwarz.
//  Alle Koordinaten in Welt-Pixeln (480 × 270).
// =====================================================================

type Kind = 'sq' | 'ring' | 'diamond' | 'column' | 'spark';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  color: string;
  grav: number;
  drag: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  shadow: string;
  size: number;
  life: number;
  max: number;
  vy: number;
  rot: number;
}

const FIRE = ['#FFFFFF', '#FFE14D', '#FF8A1F', '#FF3B3B'];

export class Fx {
  parts: Particle[] = [];
  popups: Popup[] = [];
  shakeMag = 0;
  shakeT = 0;
  scale = 1;

  reset() {
    this.parts = [];
    this.popups = [];
    this.shakeMag = 0;
    this.shakeT = 0;
  }

  private add(p: Partial<Particle> & Pick<Particle, 'x' | 'y' | 'color'>) {
    if (this.parts.length > 900) return;
    this.parts.push({ kind: 'sq', vx: 0, vy: 0, life: 20, max: p.life ?? 20, size: 2, grow: 0, grav: 0, drag: 1, ...p });
  }

  shake(mag: number, frames = 10) {
    this.shakeMag = Math.max(this.shakeMag, Math.min(KB.shakeMax, mag));
    this.shakeT = Math.max(this.shakeT, frames);
  }

  /** Aktueller Wackel-Versatz in Welt-Pixeln (ganzzahlig). */
  offset(): { x: number; y: number } {
    if (this.shakeT <= 0) return { x: 0, y: 0 };
    const m = Math.round(this.shakeMag * (this.shakeT / 12 + 0.3));
    return { x: Math.round((Math.random() * 2 - 1) * m), y: Math.round((Math.random() * 2 - 1) * m) };
  }

  dust(x: number, y: number, n = 4, dir = 0) {
    const s = this.scale;
    for (let i = 0; i < n; i++) {
      const side = dir || (i % 2 ? 1 : -1);
      this.add({
        x: x + side * (2 + Math.random() * 3) * s,
        y: y - 1,
        vx: side * (0.4 + Math.random() * 0.8) * s,
        vy: -(0.1 + Math.random() * 0.4) * s,
        life: 16 + Math.random() * 8,
        size: (2 + Math.round(Math.random() * 2)) * s,
        grow: 0.05,
        color: Math.random() < 0.5 ? '#6A6A80' : '#8A8AA0',
        drag: 0.92,
      });
    }
  }

  onEvent(e: GameEvent, game: Game, colorOf: (id: string) => string) {
    const s = this.scale;
    switch (e.type) {
      case 'jump':
        if (e.double) {
          this.add({ kind: 'ring', x: e.x, y: e.y, life: 12, size: 4 * s, grow: 0.9 * s, color: '#8A8AA0' });
        } else this.dust(e.x, e.y, 4);
        break;
      case 'crack':
        this.dust(e.x, e.y, 5);
        break;
      case 'land':
        this.dust(e.x, e.y, e.hard ? 8 : 4);
        if (e.hard) this.shake(1, 6);
        break;
      case 'skid':
        this.dust(e.x, e.y, 3, -e.dir);
        break;
      case 'walljump':
        // Staub an der Wand, in Richtung weg von der Wand
        for (let i = 0; i < 5; i++)
          this.add({
            x: e.x,
            y: e.y + (Math.random() * 8 - 2) * s,
            vx: -e.dir * (0.4 + Math.random() * 0.9) * s,
            vy: (Math.random() * 0.8 - 0.4) * s,
            life: 14 + Math.random() * 8,
            size: (2 + Math.round(Math.random() * 2)) * s,
            grow: 0.05,
            color: Math.random() < 0.5 ? '#6A6A80' : '#8A8AA0',
            drag: 0.92,
          });
        break;
      case 'ledge':
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 10, size: 3 * s, grow: 0.6 * s, color: '#FFFFFF' });
        break;
      case 'getup':
        this.dust(e.x, e.y, 3);
        break;
      case 'drop':
        this.dust(e.x, e.y, 2);
        break;
      case 'hit': {
        const big = e.strong;
        const n = big ? 14 : 7;
        // Stern-Aufprall
        this.add({ kind: 'diamond', x: e.x, y: e.y, life: big ? 10 : 7, size: (big ? 10 : 6) * s, grow: (big ? 1.2 : 0.7) * s, color: '#FFFFFF' });
        if (big) this.add({ kind: 'ring', x: e.x, y: e.y, life: 14, size: 6 * s, grow: 1.6 * s, color: '#FFE14D' });
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (1 + Math.random() * (big ? 3.5 : 2)) * s;
          this.add({
            kind: 'spark',
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 10 + Math.random() * 10,
            size: (big ? 3 : 2) * s,
            color: FIRE[Math.floor(Math.random() * (big ? 4 : 2))],
            drag: 0.88,
          });
        }
        this.popup(e.x, e.y - 14 * s, `+${Math.round(e.dmg)}%`, '#FFFFFF', '#FF2E2E', big ? 64 : 44);
        if ((e.combo ?? 0) >= 2) this.popup(e.x, e.y - 34 * s, `${e.combo} HITS`, '#FFE14D', '#8A1020', 40 + Math.min(30, e.combo! * 4), 0, 40);
        this.shake(e.kb * KB.shakePerKb, big ? 14 : 8);
        break;
      }
      case 'ko': {
        const col = colorOf(e.id);
        const ex = Math.max(10, Math.min(WORLD.W - 10, e.x));
        const ey = Math.max(10, Math.min(WORLD.H - 10, e.y));
        ['#FFFFFF', '#FFE14D', '#FF8A1F', '#FF3B3B'].forEach((c, i) =>
          this.add({ kind: 'ring', x: ex, y: ey, life: 26 + i * 6, size: (6 + i * 4) * s, grow: (2.6 - i * 0.3) * s, color: c }),
        );
        for (let i = 0; i < 40; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (2 + Math.random() * 6) * s;
          this.add({
            kind: 'spark',
            x: ex,
            y: ey,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 20 + Math.random() * 30,
            size: (2 + Math.round(Math.random() * 3)) * s,
            color: i % 5 === 0 ? col : FIRE[Math.floor(Math.random() * 4)],
            drag: 0.93,
            grav: 0.05,
          });
        }
        // Lichtstrahl vom Bildrand ins Feld (in Spielerfarbe)
        {
          const cx = WORLD.W / 2,
            cy = WORLD.H / 2;
          const ang = Math.atan2(cy - ey, cx - ex);
          for (let i = 0; i < 26; i++) {
            const d = i * 7 * s;
            this.add({ kind: 'sq', x: ex + Math.cos(ang) * d, y: ey + Math.sin(ang) * d, life: 18 + i, size: (9 - i * 0.3) * s, grow: -0.2 * s, color: i % 3 ? col : '#FFFFFF' });
          }
        }
        this.shake(KB.shakeMax, 24);
        // „KO!“ am Bildrand, nach innen versetzt
        const tx = Math.max(60, Math.min(WORLD.W - 60, ex));
        const ty = Math.max(40, Math.min(WORLD.H - 70, ey));
        this.popup(tx, ty, 'KO!', '#FFFFFF', '#FF2E2E', 140, -8, 70);
        this.shake(KB.shakeMax, 26);
        break;
      }
      case 'respawn': {
        const col = colorOf(e.id);
        this.add({ kind: 'column', x: e.x, y: e.y, life: 40, size: 14 * s, grow: -0.25 * s, color: col });
        for (let i = 0; i < 3; i++) this.add({ kind: 'ring', x: e.x, y: e.y - 10 * s, life: 18 + i * 6, size: 4 * s, grow: (1.2 + i * 0.4) * s, color: col });
        break;
      }
      case 'recovery':
        this.dust(e.x, e.y, 6);
        for (let i = 0; i < 6; i++)
          this.add({ x: e.x + (Math.random() * 8 - 4) * s, y: e.y, vy: (1 + Math.random()) * s, life: 14, size: 3 * s, color: FIRE[1 + (i % 3)], drag: 0.9 });
        break;
      case 'smash':
        if (e.charge > 0.5) this.shake(1, 6);
        break;
      case 'burn':
        for (let i = 0; i < 16; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
          const sp = (1 + Math.random() * 3) * s;
          this.add({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 16 + Math.random() * 16, size: (2 + Math.round(Math.random() * 2)) * s, color: FIRE[Math.floor(Math.random() * 4)], grav: 0.08, drag: 0.94 });
        }
        this.shake(e.lava ? 2 : 1.5, 10);
        break;
      case 'splat':
        for (let i = 0; i < 12; i++) {
          const a = (e.wall ? Math.PI : -Math.PI / 2) + (Math.random() - 0.5) * 2.4;
          const sp = (0.8 + Math.random() * 2.2) * s;
          this.add({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 14 + Math.random() * 12, size: (1.5 + Math.round(Math.random() * 2)) * s, color: i % 4 === 0 ? '#FFD23F' : '#D62A1E', grav: 0.1, drag: 0.94 });
        }
        break;
      case 'block':
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 10, size: 8 * s, grow: 0.8 * s, color: colorOf(e.id) });
        break;
      case 'shieldBreak':
        for (let i = 0; i < 20; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (1 + Math.random() * 3) * s;
          this.add({ kind: 'spark', x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 24, size: 3 * s, color: colorOf(e.id), drag: 0.92 });
        }
        this.popup(e.x, e.y - 20 * s, 'SCHILD WEG!', '#FFFFFF', colorOf(e.id), 50, 0, 60);
        this.shake(2, 14);
        break;
      case 'dodge':
        this.dust(e.x, e.y, 3);
        break;
      case 'tech':
        this.add({ kind: 'ring', x: e.x, y: e.y - 8 * s, life: 12, size: 4 * s, grow: 1.2 * s, color: '#FFFFFF' });
        this.popup(e.x, e.y - 24 * s, 'TECH!', '#FFFFFF', '#3D7BFF', 34, 0, 30);
        break;
      case 'grab':
        this.add({ kind: 'diamond', x: e.x, y: e.y, life: 8, size: 5 * s, grow: 0.5 * s, color: '#FFFFFF' });
        break;
      case 'trip':
        this.popup(e.x, e.y - 24 * s, 'RUTSCH!', '#FFFFFF', '#D62A1E', 34, 0, 36);
        break;
      case 'heal':
        this.popup(e.x, e.y - 20 * s, '-25%', '#7CFF6B', '#1E5A16', 44, 0, 40);
        break;
      case 'finalReady':
        break;
      case 'final':
        this.popup(WORLD.W / 2, 90, 'KETCHUP-FLUT!', '#FFFFFF', '#D62A1E', 110, -4, 90);
        this.shake(3, 40);
        break;
      case 'portal':
        for (const [px, py] of [[e.x, e.y], [e.tx, e.ty]]) {
          this.add({ kind: 'ring', x: px, y: py, life: 14, size: 3 * s, grow: 1.1 * s, color: '#6FF2FF' });
          this.add({ kind: 'ring', x: px, y: py, life: 20, size: 2 * s, grow: 0.8 * s, color: '#FFFFFF' });
        }
        break;
      case 'suddenDeath':
        this.popup(WORLD.W / 2, 90, 'SUDDEN DEATH', '#FFFFFF', '#FF2E2E', 110, 0, 150);
        this.shake(KB.shakeMax, 40);
        break;
      // --- Invasion ---
      case 'invHit':
        this.sparks(e.x, e.y, e.crit ? 6 : 3, e.crit ? 2.5 : 1.6);
        if (e.crit) this.popup(e.x, e.y - 8 * s, `${e.dmg}!`, '#FFE14D', '#8A1020', 46, 0, 30);
        else if (e.dmg >= 20) this.popup(e.x, e.y - 8 * s, String(e.dmg), '#FFFFFF', '#3A3A55', 34, 0, 24);
        break;
      case 'invDie':
        this.burst(e.x, e.y, e.color, e.big ? 22 : 7, e.big ? 3 : 2);
        if (e.big) {
          this.add({ kind: 'ring', x: e.x, y: e.y, life: 18, size: 6 * s, grow: 2 * s, color: '#FFFFFF' });
          this.shake(e.kind === 'boss' ? KB.shakeMax : 4, e.kind === 'boss' ? 40 : 10);
        }
        if (e.kind === 'boss') this.popup(WORLD.W / 2, 80, 'BOSS BESIEGT!', '#FFFFFF', '#FF3B3B', 120, -3, 150);
        break;
      case 'invHurt':
        this.add({ kind: 'diamond', x: e.x, y: e.y, life: 8, size: 6 * s, grow: 0.8 * s, color: '#FF3B3B' });
        this.popup(e.x, e.y - 14 * s, `−${e.dmg}`, '#FFFFFF', '#FF2E2E', 44, 0, 34);
        this.shake(2, 6);
        break;
      case 'invDown':
        this.burst(e.x, e.y - 6 * s, colorOf(e.id), 12, 2);
        this.popup(e.x, e.y - 30 * s, 'AM BODEN!', '#FFFFFF', '#FF2E2E', 60, -4, 90);
        this.shake(6, 16);
        break;
      case 'invRevive':
        this.add({ kind: 'ring', x: e.x, y: e.y - 9 * s, life: 22, size: 4 * s, grow: 1.5 * s, color: '#7CFF6B' });
        this.popup(e.x, e.y - 30 * s, 'WIEDER DA!', '#FFFFFF', '#2E9A3A', 56, 0, 70);
        break;
      case 'invCoreHit':
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 10, size: 3 * s, grow: 1 * s, color: '#6FF2FF' });
        this.shake(2, 6);
        break;
      case 'invZap': {
        const n = 6;
        for (let i = 0; i <= n; i++) {
          const k = i / n;
          this.add({ kind: 'sq', x: e.x1 + (e.x2 - e.x1) * k + (Math.random() - 0.5) * 3, y: e.y1 + (e.y2 - e.y1) * k + (Math.random() - 0.5) * 3, life: 8, size: 2 * s, color: i % 2 ? '#6FF2FF' : '#FFFFFF' });
        }
        break;
      }
      case 'invBoom':
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 14, size: 4, grow: e.r / 12, color: '#FFE14D' });
        this.sparks(e.x, e.y, 12, 3);
        this.shake(4, 10);
        break;
      case 'invSlam':
        this.dust(e.x, e.y, 14);
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 18, size: 8 * s, grow: 3 * s, color: '#FF3B3B' });
        this.shake(KB.shakeMax, 24);
        break;
      case 'invSpawn':
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 10, size: 2 * s, grow: 0.7 * s, color: '#FF5A3D' });
        break;
      case 'invHop':
        this.dust(e.x, e.y, 2);
        break;
      case 'invWallHit':
        this.sparks(e.x, e.y, 3, 1.5);
        break;
      case 'invBreak':
        this.burst(e.x, e.y, '#8A8AA0', 16, 3);
        this.popup(e.x, e.y, 'KAPUTT!', '#FFFFFF', '#3A3A55', 50, 0, 50);
        this.shake(5, 12);
        break;
      case 'invBuild':
        this.add({ kind: 'ring', x: e.x, y: e.y, life: 24, size: 6 * s, grow: 1.8 * s, color: '#FFE14D' });
        this.popup(e.x, e.y - 12 * s, 'GEBAUT!', '#FFFFFF', '#9A7E00', 56, 0, 70);
        break;
      case 'invCleared':
        this.popup(WORLD.W / 2, WORLD.H / 2 - 20, 'WELLE GESCHAFFT!', '#FFFFFF', '#2E9A3A', 130, -3, 120);
        break;
      case 'invBoss':
        this.popup(WORLD.W / 2, 70, 'BOSS!', '#FFFFFF', '#FF3B3B', 160, -5, 110);
        this.shake(6, 30);
        break;
    }
    void game;
  }

  /** Funken in alle Richtungen */
  sparks(x: number, y: number, n: number, speed: number) {
    const s = this.scale;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * speed) * s;
      this.add({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 8 + Math.random() * 8, size: 2 * s, color: FIRE[Math.floor(Math.random() * 3)], drag: 0.86 });
    }
  }

  /** Pixel-Stücke in einer Farbe (Gegner zerplatzt) */
  burst(x: number, y: number, color: string, n: number, size: number) {
    const s = this.scale;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.5 + Math.random() * 2.2) * s;
      this.add({ kind: 'sq', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1 * s, life: 18 + Math.random() * 14, size: size * s, color: i % 4 === 0 ? '#FFFFFF' : color, grav: 0.12 * s, drag: 0.96 });
    }
  }

  /** „GAME!“ zum Spielende (Invasion: eigener Text) */
  gameOver(text = 'GAME!', shadow = '#FF2E2E') {
    this.popup(WORLD.W / 2, WORLD.H / 2 - 10, text, '#FFFFFF', shadow, text.length > 6 ? 150 : 220, -6, 140);
    this.shake(KB.shakeMax, 30);
  }

  popup(x: number, y: number, text: string, color: string, shadow: string, size: number, rot = 0, life = 40) {
    this.popups.push({ x, y, text, color, shadow, size, life, max: life, vy: -0.25, rot });
    if (this.popups.length > 30) this.popups.shift();
  }

  /** Laufende Effekte, die vom Spielzustand abhängen (Rauchspur, Aufladen, Projektil-Spur). */
  update(game: Game | null) {
    if (game) {
      const s = this.scale;
      // Lava: Blasen und Funken an der Oberfläche
      if (game.lavaY !== null && game.frame % 3 === 0) {
        this.add({ kind: 'spark', x: Math.random() * WORLD.W, y: game.lavaY, vx: (Math.random() - 0.5) * 0.4, vy: -(0.5 + Math.random() * 1.5), life: 18 + Math.random() * 14, size: 2 + Math.round(Math.random() * 2), color: FIRE[Math.floor(Math.random() * 3)], grav: 0.03, drag: 0.97 });
      }
      // Turbinen: Windstreifen
      if (game.frame % 2 === 0) {
        for (const fan of game.map.fans ?? []) {
          if (!fanActive(fan, game.time)) continue;
          const v = FAN_VEC[fan.dir];
          const x = (fan.x + Math.random() * fan.w) * WORLD.W,
            y = (fan.y + Math.random() * fan.h) * WORLD.H;
          this.add({ x, y, vx: v.x * (1.5 + fan.power * 0.6), vy: v.y * (1.5 + fan.power * 0.6), life: 14, size: 2, color: '#FFFFFF', drag: 1 });
        }
      }
      for (const f of game.fighters) {
        if (!f.alive) continue;
        const sp = Math.hypot(f.lvx, f.lvy);
        if (f.hitstun > 0 && sp > KB.smokeTrailKb * 0.45 * s && game.frame % 2 === 0) {
          this.add({
            x: f.x + (Math.random() * 4 - 2) * s,
            y: f.y - f.h / 2 + (Math.random() * 4 - 2) * s,
            life: 26,
            size: 3 * s,
            grow: 0.12 * s,
            color: Math.random() < 0.5 ? '#5A5A70' : '#7A7A90',
            vy: -0.1,
            drag: 0.95,
          });
        }
        if (f.action?.kind === 'charge' && game.frame % 3 === 0) {
          const a = Math.random() * Math.PI * 2;
          const r = (10 + f.action.charge / 6) * s;
          this.add({
            kind: 'spark',
            x: f.x + Math.cos(a) * r,
            y: f.y - f.h / 2 + Math.sin(a) * r,
            vx: -Math.cos(a) * 0.6 * s,
            vy: -Math.sin(a) * 0.6 * s,
            life: 12,
            size: 2 * s,
            color: Math.random() < 0.5 ? '#FFFFFF' : f.color,
          });
        }
      }
      for (const p of game.projectiles) {
        if (game.frame % 2 === 0)
          this.add({ x: p.x - Math.sign(p.vx || 1) * p.w * 0.4, y: p.y, life: 12, size: Math.max(2, p.h * 0.45), grow: -0.15, color: p.owner.color, drag: 1 });
      }
    }
    for (const p of this.parts) {
      p.life--;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.grav;
      p.x += p.vx;
      p.y += p.vy;
      p.size = Math.max(0, p.size + p.grow);
    }
    this.parts = this.parts.filter((p) => p.life > 0 && p.size > 0);
    for (const t of this.popups) {
      t.life--;
      t.y += t.vy;
    }
    this.popups = this.popups.filter((t) => t.life > 0);
    if (this.shakeT > 0) this.shakeT--;
    else this.shakeMag = 0;
  }

  /** Zeichnen in Welt-Koordinaten (ctx ist bereits ×4 skaliert). */
  drawWorld(ctx: CanvasRenderingContext2D) {
    for (const p of this.parts) {
      const t = p.life / p.max;
      ctx.globalAlpha = p.kind === 'sq' ? Math.min(1, t * 1.6) : 1;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      const x = Math.round(p.x),
        y = Math.round(p.y),
        sz = Math.max(1, Math.round(p.size));
      switch (p.kind) {
        case 'sq':
        case 'spark':
          ctx.fillRect(x - (sz >> 1), y - (sz >> 1), sz, sz);
          break;
        case 'ring': {
          // eckiger Ring aus vier Balken
          const w = Math.max(1, Math.round(1 + 2 * t));
          ctx.fillRect(x - sz, y - sz, sz * 2, w);
          ctx.fillRect(x - sz, y + sz - w, sz * 2, w);
          ctx.fillRect(x - sz, y - sz, w, sz * 2);
          ctx.fillRect(x + sz - w, y - sz, w, sz * 2);
          break;
        }
        case 'diamond': {
          ctx.beginPath();
          ctx.moveTo(x, y - sz);
          ctx.lineTo(x + sz * 0.35, y - sz * 0.35);
          ctx.lineTo(x + sz, y);
          ctx.lineTo(x + sz * 0.35, y + sz * 0.35);
          ctx.lineTo(x, y + sz);
          ctx.lineTo(x - sz * 0.35, y + sz * 0.35);
          ctx.lineTo(x - sz, y);
          ctx.lineTo(x - sz * 0.35, y - sz * 0.35);
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'column': {
          ctx.globalAlpha = t * 0.85;
          ctx.fillRect(x - (sz >> 1), -10, sz, y + 10);
          ctx.globalAlpha = t;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x - Math.max(1, sz >> 3), -10, Math.max(2, sz >> 2), y + 10);
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Text-Popups in Beamer-Pixeln (scharf, 1920 × 1080). */
  drawText(ctx: CanvasRenderingContext2D, k: number) {
    for (const t of this.popups) {
      const a = Math.min(1, t.life / (t.max * 0.35));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(Math.round(t.x * k), Math.round(t.y * k));
      if (t.rot) ctx.rotate((t.rot * Math.PI) / 180);
      ctx.font = `700 ${t.size}px 'Pixelify Sans', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const d = Math.max(3, Math.round(t.size / 22));
      ctx.fillStyle = '#5A0010';
      ctx.fillText(t.text, d * 2, d * 2);
      ctx.fillStyle = t.shadow;
      ctx.fillText(t.text, d, d);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  }
}
