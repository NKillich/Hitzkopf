import type { Analysis } from '../shared/analyze';
import { CRACKS, SHIELD, STAINS, WORLD } from '../shared/config';
import { subtractRect, type Rect4 } from '../shared/boxes';
import { boxTop, resolveSpawns, toSegments, type MapData } from '../shared/map';
import { HANDLES, handlePos } from '../shared/boxes';
import { fanActive, FAN_VEC, sawPoint } from '../shared/hazards';
import { PLAYER_COLORS, TEAM_COLORS, type EditorSelection } from '../shared/protocol';
import { drawFrame, frameAt, placeholderSheet, type CharacterData, type Sheet } from '../common/figure';
import type { Fighter, Projectile } from './game/fighter';
import type { Game } from './game/game';
import type { Fx } from './fx';
import { drawInvasion } from './invRender';

export type PlatformMode = 'hidden' | 'faint' | 'line' | 'editor';

export interface RenderOpts {
  platforms: PlatformMode;
  sel?: EditorSelection | null;
  fighterAlpha?: number;
  calibration?: boolean;
  spawns?: boolean;
  /** Spielbarkeits-Analyse (nur im Editor: nicht erreichbare Plattformen markieren) */
  analysis?: Analysis | null;
  /** Map gar nicht zeichnen (Lobby, Ergebnis) */
  noMap?: boolean;
}

const K = WORLD.RENDER_SCALE; // 4 Beamer-Pixel pro Welt-Pixel
const SW = WORLD.W * K,
  SH = WORLD.H * K;

export class Renderer {
  ctx: CanvasRenderingContext2D;
  chars = new Map<string, CharacterData>();
  customSheets = new Map<string, Sheet | null>();
  private scratch = document.createElement('canvas');

  constructor(public canvas: HTMLCanvasElement) {
    canvas.width = SW;
    canvas.height = SH;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  sheetFor(charId: string, color: string): Sheet {
    const custom = this.customSheets.get(charId);
    if (custom) return custom;
    const c = this.chars.get(charId) ?? this.chars.values().next().value;
    return placeholderSheet(c ?? ({ id: 'x', name: 'X' } as CharacterData), color);
  }

  draw(game: Game | null, map: MapData, fx: Fx, opts: RenderOpts, charOf: (f: Fighter) => string) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SW, SH);
    const off = fx.offset();
    ctx.save();
    ctx.translate(off.x * K, off.y * K);

    if (opts.calibration) this.drawCalibration();
    if (!opts.noMap) {
      this.drawHazards(game, map, opts.platforms === 'editor', opts.sel ?? null);
      this.drawBoxes(map, opts.platforms, opts.sel ?? null, game);
      if (opts.platforms !== 'hidden') this.drawPlatforms(map, opts.platforms, opts.sel ?? null);
    }
    if (opts.platforms === 'editor' && opts.analysis) this.drawIssues(opts.analysis);
    if (opts.spawns) this.drawSpawns(map, opts.sel ?? null);

    if (game) {
      // Risse, Spritzer und Pfützen gehören auf die Oberfläche → nicht ausgeblendet
      ctx.save();
      ctx.scale(K, K);
      this.drawCracks(game);
      this.drawStains(game);
      this.drawPuddles(game);
      ctx.restore();
    }
    // Alles Bewegte wird dort ausgeblendet, wo ein Kasten ist – der Beamer projiziert nichts auf echte Gegenstände
    ctx.save();
    if (game && !opts.noMap) this.clipBoxes(map, game);
    if (game) {
      ctx.save();
      ctx.scale(K, K);
      this.drawItems(game);
      for (const p of game.projectiles) this.drawProjectile(p, game.frame);
      ctx.restore();
      if (game.inv) drawInvasion(ctx, game, game.inv, 'back');
      for (const f of game.fighters) this.drawFighter(f, game, charOf(f), opts.fighterAlpha ?? 1);
      if (game.inv) drawInvasion(ctx, game, game.inv, 'front');
    }
    ctx.save();
    ctx.scale(K, K);
    fx.drawWorld(ctx);
    ctx.restore();
    fx.drawText(ctx, K);
    ctx.restore();
    ctx.restore();
  }

  /** Zeichenbereich = Bildschirm ohne die Kästen (überlappende Kästen vorher in getrennte Rechtecke zerlegt) */
  private clipBoxes(map: MapData, game: Game) {
    const boxes = map.boxes ?? [];
    if (!boxes.length) return;
    const parts: Rect4[] = [];
    for (const b of boxes) {
      let x = b.x * SW,
        y = b.y * SH;
      const off = game.moverOffset(b.id);
      if (off) {
        x += off.x * SW;
        y += off.y * SH;
      }
      let pieces: Rect4[] = [[x, y, x + b.w * SW, y + b.h * SH]];
      for (const q of parts) pieces = pieces.flatMap((p) => subtractRect(p, q));
      parts.push(...pieces);
    }
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.rect(-SW, -SH, SW * 3, SH * 3);
    for (const [x1, y1, x2, y2] of parts) ctx.rect(x1, y1, x2 - x1, y2 - y1);
    ctx.clip('evenodd');
  }

  // -----------------------------------------------------------------
  private drawCalibration() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (let x = 120; x < SW; x += 120) ctx.fillRect(x - 1, 0, 2, SH);
    for (let y = 120; y < SH; y += 120) ctx.fillRect(0, y - 1, SW, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(SW / 2 - 2, 0, 4, SH);
    ctx.fillRect(0, SH / 2 - 2, SW, 4);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, SW - 8, SH - 8);
    ctx.fillStyle = '#FF3DA5';
    for (const [x, y] of [
      [0, 0],
      [SW - 60, 0],
      [0, SH - 60],
      [SW - 60, SH - 60],
    ])
      ctx.fillRect(x, y, 60, 60);
    ctx.font = "700 28px 'Pixelify Sans', monospace";
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText('16:9 · 1920 × 1080 · DER RAHMEN MUSS KOMPLETT AN DER WAND SEIN', SW / 2, 100);
  }

  private drawPlatforms(map: MapData, mode: PlatformMode, sel: EditorSelection | null) {
    const ctx = this.ctx;
    const segs = toSegments(map);
    if (mode === 'line') this.drawGlow(map);
    ctx.lineCap = 'butt';
    for (const l of map.lines) {
      const ax = l.a.x * SW,
        ay = l.a.y * SH,
        bx = l.b.x * SW,
        by = l.b.y * SH;
      const selected = mode === 'editor' && (sel?.all || sel?.line === l.id);
      const seg = segs.find((s) => s.id === l.id);
      const isWall = seg?.kind === 'wall';
      const solid = l.type === 'solid' || isWall;
      if (mode === 'faint' || mode === 'line') {
        ctx.strokeStyle = mode === 'faint' ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 4;
        ctx.setLineDash(solid ? [] : [20, 14]);
      } else {
        ctx.strokeStyle = selected ? '#FF3DA5' : '#FFFFFF';
        ctx.lineWidth = selected ? 10 : 8;
        ctx.setLineDash(solid ? [] : [36, 20]);
      }
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      if (mode === 'editor') {
        for (const [pt, x, y] of [
          ['a', ax, ay],
          ['b', bx, by],
        ] as const) {
          const big = selected && sel?.point === pt;
          const sz = big ? 32 : 22;
          ctx.fillStyle = '#000';
          ctx.fillRect(x - sz / 2 - 4, y - sz / 2 - 4, sz + 8, sz + 8);
          ctx.fillStyle = selected && !big ? '#FF3DA5' : '#FFFFFF';
          ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
        if (selected && !sel?.all) {
          const idx = map.lines.indexOf(l) + 1;
          const len = Math.round(Math.hypot(bx - ax, by - ay));
          const label = `LINIE ${idx} · ${isWall ? 'WAND' : l.type === 'solid' ? 'FEST' : 'DURCHLÄSSIG'} · ${len} PX`;
          ctx.font = "700 30px 'Pixelify Sans', monospace";
          ctx.textAlign = 'center';
          const mx = (ax + bx) / 2,
            my = Math.min(ay, by) - 40;
          const w = ctx.measureText(label).width + 24;
          const lx = Math.max(w / 2 + 8, Math.min(SW - w / 2 - 8, mx));
          const ly = Math.max(40, my);
          ctx.fillStyle = '#FF3DA5';
          ctx.fillRect(lx - w / 2, ly - 30, w, 42);
          ctx.fillStyle = '#000';
          ctx.fillText(label, lx, ly);
        }
      }
    }
  }

  /** Kästen: virtuelle immer als Licht, echte nur im Editor bzw. als feine Kontur. */
  private drawBoxes(map: MapData, mode: PlatformMode, sel: EditorSelection | null, game: Game | null) {
    const ctx = this.ctx;
    for (const b of map.boxes ?? []) {
      let x = b.x * SW,
        y = b.y * SH;
      const w = b.w * SW,
        h = b.h * SH;
      const off = game?.moverOffset(b.id);
      if (off) {
        x += off.x * SW;
        y += off.y * SH;
      }
      const editor = mode === 'editor';
      if (editor && b.move) {
        // Weg der bewegten Plattform: Endposition gestrichelt
        const ex = x + b.move.dx * SW,
          ey = y + b.move.dy * SH;
        ctx.strokeStyle = '#6FF2FF';
        ctx.lineWidth = 3;
        ctx.setLineDash([14, 10]);
        ctx.strokeRect(ex, ey, w, h);
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + h / 2);
        ctx.lineTo(ex + w / 2, ey + h / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const selected = editor && (sel?.all || sel?.box === b.id);
      if (b.virtual) {
        // Gibt es nicht an der Wand → immer sichtbar: helle Fläche, Lichtkante oben
        const col = selected ? '#FF3DA5' : editor ? '#6FF2FF' : '#FFFFFF';
        ctx.fillStyle = editor ? 'rgba(111,242,255,0.16)' : 'rgba(255,255,255,0.14)';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = col;
        const th = Math.max(6, Math.min(12, h * 0.4));
        if (boxTop(b) === 'pass') {
          for (let dx = 0; dx < w; dx += 36) ctx.fillRect(x + dx, y, Math.min(24, w - dx), th);
        } else ctx.fillRect(x, y, w, th);
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x, y, 3, h);
        ctx.fillRect(x + w - 3, y, 3, h);
        ctx.globalAlpha = 1;
      } else if (mode === 'hidden') {
        continue;
      } else {
        const strong = editor;
        ctx.fillStyle = strong ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = selected ? '#FF3DA5' : strong ? '#FFFFFF' : 'rgba(255,255,255,0.24)';
        ctx.lineWidth = strong ? 8 : 4;
        ctx.setLineDash(boxTop(b) === 'solid' ? [] : [36, 20]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = b.walls ? (strong ? 6 : 3) : 2;
        ctx.globalAlpha = b.walls ? 1 : 0.4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + h);
        ctx.moveTo(x + w, y);
        ctx.lineTo(x + w, y + h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w, y + h);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (editor && selected && !sel?.all) {
        ctx.fillStyle = '#FF3DA5';
        ctx.strokeStyle = '#FF3DA5';
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, w, h);
        for (const hd of HANDLES) {
          const p = handlePos(hd, x, y, w, h);
          const big = sel?.handle === hd;
          const sz = big ? 34 : 22;
          ctx.fillStyle = '#000';
          ctx.fillRect(p.x - sz / 2 - 4, p.y - sz / 2 - 4, sz + 8, sz + 8);
          ctx.fillStyle = big ? '#FF3DA5' : '#FFFFFF';
          ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
        }
        const H = 18 * map.scale;
        const label = `${b.virtual ? 'PLATTFORM' : 'KASTEN'} · ${fmtH((b.w * WORLD.W) / H)} × ${fmtH((b.h * WORLD.H) / H)} H · ${boxTop(b) === 'solid' ? 'FEST' : 'DURCHLÄSSIG'}${b.walls ? ' · WÄNDE' : ''}`;
        ctx.font = "700 30px 'Pixelify Sans', monospace";
        ctx.textAlign = 'center';
        const tw = ctx.measureText(label).width + 24;
        const lx = Math.max(tw / 2 + 8, Math.min(SW - tw / 2 - 8, x + w / 2));
        const ly = Math.max(60, y - 40);
        ctx.fillStyle = '#FF3DA5';
        ctx.fillRect(lx - tw / 2, ly - 30, tw, 42);
        ctx.fillStyle = '#000';
        ctx.fillText(label, lx, ly);
        ctx.textAlign = 'left';
      }
    }
  }

  // -----------------------------------------------------------------
  //  Gefahren: Lava, Sägen, Turbinen, Portale
  // -----------------------------------------------------------------
  private drawHazards(game: Game | null, map: MapData, editor: boolean, sel: EditorSelection | null) {
    const ctx = this.ctx;
    const now = performance.now() / 1000;
    const H = 18 * map.scale;
    const pink = '#FF3DA5';

    // Lava
    const lavaWorld = game?.lavaY ?? (map.lava ? map.lava.y * WORLD.H : null);
    if (lavaWorld !== null) {
      const top = lavaWorld * K;
      const grad = ctx.createLinearGradient(0, top, 0, SH);
      grad.addColorStop(0, '#FFE14D');
      grad.addColorStop(0.1, '#FF8A1F');
      grad.addColorStop(0.5, '#FF3B3B');
      grad.addColorStop(1, '#8A1020');
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, SH + 10);
      for (let x = 0; x <= SW; x += 16) ctx.lineTo(x, top + Math.sin(x * 0.02 + now * 3) * 7 + Math.sin(x * 0.055 - now * 2) * 4);
      ctx.lineTo(SW, SH + 10);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = editor && sel?.haz === 'lava' ? pink : '#FFFFFF';
      ctx.lineWidth = editor && sel?.haz === 'lava' ? 8 : 4;
      ctx.beginPath();
      for (let x = 0; x <= SW; x += 16) {
        const y = top + Math.sin(x * 0.02 + now * 3) * 7 + Math.sin(x * 0.055 - now * 2) * 4;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (editor && !game) {
        ctx.font = "700 28px 'Pixelify Sans', monospace";
        ctx.fillStyle = '#000';
        const rise = map.lava?.rise === 'slow' ? 'STEIGT LANGSAM' : map.lava?.rise === 'sudden' ? 'STEIGT IM SUDDEN DEATH' : 'LAVA';
        ctx.fillText(rise, 40, Math.min(SH - 20, top + 56));
      }
    }

    // Turbinen
    (map.fans ?? []).forEach((f) => {
      const x = f.x * SW,
        y = f.y * SH,
        w = f.w * SW,
        h = f.h * SH;
      const active = game ? fanActive(f, game.time) : true;
      const isSel = editor && sel?.haz === f.id;
      ctx.fillStyle = active ? 'rgba(111,242,255,0.10)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = isSel ? pink : active ? 'rgba(111,242,255,0.6)' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = isSel ? 6 : 3;
      ctx.setLineDash([14, 10]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      if (active) {
        // laufende Pfeilspitzen in Windrichtung
        const v = FAN_VEC[f.dir];
        const gap = 70;
        const along = v.x !== 0 ? w : h;
        const shift = (now * (120 + f.power * 60)) % gap;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 6;
        for (let p = -gap; p < along + gap; p += gap) {
          const d = (v.x + v.y > 0 ? p : along - p) + (v.x + v.y > 0 ? shift : -shift);
          for (let q = 0; q < 1; q++) {
            ctx.beginPath();
            if (v.y !== 0) {
              const cx = x + w / 2;
              const cy = y + d;
              const s2 = Math.min(w / 2 - 6, 40);
              ctx.moveTo(cx - s2, cy - v.y * s2 * 0.6);
              ctx.lineTo(cx, cy + v.y * s2 * 0.2);
              ctx.lineTo(cx + s2, cy - v.y * s2 * 0.6);
            } else {
              const cy = y + h / 2;
              const cx = x + d;
              const s2 = Math.min(h / 2 - 6, 40);
              ctx.moveTo(cx - v.x * s2 * 0.6, cy - s2);
              ctx.lineTo(cx + v.x * s2 * 0.2, cy);
              ctx.lineTo(cx - v.x * s2 * 0.6, cy + s2);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      if (editor) {
        ctx.font = "700 24px 'Pixelify Sans', monospace";
        ctx.fillStyle = isSel ? pink : '#6FF2FF';
        ctx.fillText(`TURBINE ${'I'.repeat(f.power)}${f.off > 0 ? ` · ${f.on}s AN / ${f.off}s AUS` : ''}`, x + 6, y - 10);
        if (isSel) {
          for (const hd of HANDLES) {
            const p = handlePos(hd, x, y, w, h);
            const big = sel?.handle === hd;
            const sz = big ? 34 : 22;
            ctx.fillStyle = '#000';
            ctx.fillRect(p.x - sz / 2 - 4, p.y - sz / 2 - 4, sz + 8, sz + 8);
            ctx.fillStyle = big ? pink : '#FFFFFF';
            ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
          }
        }
      }
    });

    // Portale
    (map.portals ?? []).forEach((p) => {
      const isSel = editor && sel?.haz === p.id;
      const ends: [NPointLike, string][] = [
        [p.a, '#6FF2FF'],
        [p.b, '#FF7A1A'],
      ];
      if (editor) {
        ctx.strokeStyle = isSel ? pink : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 12]);
        ctx.beginPath();
        ctx.moveTo(p.a.x * SW, p.a.y * SH);
        ctx.lineTo(p.b.x * SW, p.b.y * SH);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ends.forEach(([pt, col], i) => {
        const cx = pt.x * SW,
          cy = pt.y * SH;
        const r = H * 0.9 * K;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < 3; k++) {
          ctx.strokeStyle = k === 0 ? col : k === 1 ? '#FFFFFF' : col;
          ctx.lineWidth = 6 - k * 1.5;
          ctx.setLineDash([20 + k * 6, 14]);
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1 - k * 0.22), now * (i ? -2.4 : 2.4) * (k % 2 ? -1 : 1), now * (i ? -2.4 : 2.4) * (k % 2 ? -1 : 1) + Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        if (isSel && editor) {
          ctx.strokeStyle = pink;
          ctx.lineWidth = 6;
          ctx.strokeRect(cx - r - 8, cy - r - 8, r * 2 + 16, r * 2 + 16);
        }
        if (editor) {
          ctx.font = "700 24px 'Pixelify Sans', monospace";
          ctx.fillStyle = col;
          ctx.textAlign = 'center';
          ctx.fillText(i ? 'PORTAL B' : 'PORTAL A', cx, cy - r - 14);
          ctx.textAlign = 'left';
        }
      });
    });

    // Kreissägen
    (map.saws ?? []).forEach((s, i) => {
      const isSel = editor && sel?.haz === s.id;
      const live = game?.sawPos[i];
      const pos = live ? { x: live.x * K, y: live.y * K } : (() => {
        const p = sawPoint(s, editor ? 0 : now, H, WORLD.W, WORLD.H);
        return { x: p.x * K, y: p.y * K };
      })();
      if (editor) {
        ctx.strokeStyle = isSel ? pink : 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 12]);
        ctx.beginPath();
        ctx.moveTo(s.a.x * SW, s.a.y * SH);
        ctx.lineTo(s.b.x * SW, s.b.y * SH);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const [pt, k] of [[s.a, 'a'], [s.b, 'b']] as const) {
          const big = isSel && sel?.hpt === k;
          const sz = big ? 30 : 20;
          ctx.fillStyle = '#000';
          ctx.fillRect(pt.x * SW - sz / 2 - 4, pt.y * SH - sz / 2 - 4, sz + 8, sz + 8);
          ctx.fillStyle = big ? pink : '#FFFFFF';
          ctx.fillRect(pt.x * SW - sz / 2, pt.y * SH - sz / 2, sz, sz);
        }
      }
      this.drawSaw(pos.x, pos.y, s.r * H * 0.85 * K, now, isSel);
      if (editor && s.speed > 0 && (s.a.x !== s.b.x || s.a.y !== s.b.y)) {
        // Ghost am Ende des Weges
        this.drawSaw(s.b.x * SW, s.b.y * SH, s.r * H * 0.85 * K, now, false, 0.3);
      }
    });
  }

  private drawSaw(cx: number, cy: number, r: number, now: number, selected: boolean, alpha = 1) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(now * 9);
    const teeth = 12;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 ? r * 0.8 : r * 1.12;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#E8E8F0';
    ctx.fill();
    ctx.strokeStyle = selected ? '#FF3DA5' : '#FF3B3B';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#FF3B3B';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8A8AA0';
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
      ctx.lineTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Nicht erreichbare Plattformen rot markieren (nur im Editor). */
  private drawIssues(a: Analysis) {
    const ctx = this.ctx;
    for (const s of a.surfaces) {
      if (a.reachable.has(s.id)) continue;
      const x = s.x1 * K,
        w = (s.x2 - s.x1) * K,
        y = s.y * K;
      ctx.strokeStyle = '#FF2E2E';
      ctx.lineWidth = 6;
      ctx.setLineDash([16, 12]);
      ctx.strokeRect(x - 14, y - 36, w + 28, 64);
      ctx.setLineDash([]);
      ctx.font = "700 24px 'Pixelify Sans', monospace";
      ctx.textAlign = 'center';
      const label = 'NICHT ERREICHBAR';
      const tw = ctx.measureText(label).width + 16;
      ctx.fillStyle = '#FF2E2E';
      ctx.fillRect(x + w / 2 - tw / 2, y + 34, tw, 32);
      ctx.fillStyle = '#000';
      ctx.fillText(label, x + w / 2, y + 58);
      ctx.textAlign = 'left';
    }
  }

  private drawSpawns(map: MapData, sel: EditorSelection | null) {
    const ctx = this.ctx;
    const auto = !map.spawns.length;
    const pts = resolveSpawns(map);
    pts.forEach((p, i) => {
      const x = p.x * K,
        y = p.y * K;
      const col = PLAYER_COLORS[i % 4].main;
      ctx.globalAlpha = auto ? 0.45 : 1;
      const selected = sel?.spawn === i;
      if (selected) {
        ctx.fillStyle = '#FF3DA5';
        ctx.fillRect(x - 32, y - 84, 64, 76);
      }
      ctx.fillStyle = col;
      ctx.fillRect(x - 26, y - 78, 52, 52);
      ctx.beginPath();
      ctx.moveTo(x - 14, y - 26);
      ctx.lineTo(x + 14, y - 26);
      ctx.lineTo(x, y - 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.font = "700 30px 'Pixelify Sans', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P' + (i + 1), x, y - 51);
      ctx.textBaseline = 'alphabetic';
      if (auto && i === 0) {
        ctx.fillStyle = '#A0A0C0';
        ctx.font = "700 22px 'Pixelify Sans', monospace";
        ctx.fillText('AUTO', x, y - 92);
      }
      ctx.globalAlpha = 1;
    });
  }

  private drawFighter(f: Fighter, game: Game, charId: string, alpha: number) {
    if (!f.alive) return;
    const ctx = this.ctx;
    const sheet = this.sheetFor(charId, f.color);
    const idx = frameAt(sheet, f.anim, f.animT);
    const sc = Math.max(1, Math.round(K * game.scale));
    const px = Math.round(f.x) * K,
      py = Math.round(f.y) * K;
    let a = alpha;
    if (f.invuln > 0 && f.revival <= 0 && (game.frame >> 2) % 2 === 0) a *= 0.3;
    if (f.intangible()) a *= 0.45;

    // Wiedereinstieg: schwebende Plattform unter den Füßen
    if (f.revival > 0) {
      const pw = 30 * game.scale * K;
      ctx.save();
      ctx.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(game.frame * 0.2));
      ctx.fillStyle = f.color;
      ctx.fillRect(px - pw / 2, py, pw, 3 * K);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(px - pw / 2 + K, py, pw - 2 * K, K);
      ctx.restore();
    }
    // Final Smash bereit: pulsierender Ring in Regenbogenfarben
    if (f.finalReady) {
      const r = (16 + Math.sin(game.frame * 0.25) * 2) * game.scale * K;
      ctx.save();
      ctx.globalAlpha = alpha * 0.8;
      ctx.strokeStyle = `hsl(${(game.frame * 8) % 360},100%,60%)`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(px, py - (f.h / 2) * K, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Aufladen: pulsierende Rauten in Spielerfarbe
    if (f.action?.kind === 'charge') {
      const c = f.action.charge;
      const r = (14 + c / 4) * game.scale * K + ((game.frame % 12) / 12) * 24;
      ctx.save();
      ctx.globalAlpha = 0.85 * a;
      ctx.strokeStyle = (game.frame >> 2) % 2 ? '#FFFFFF' : f.color;
      ctx.lineWidth = 8;
      const cy = py - (f.h / 2) * K;
      ctx.beginPath();
      ctx.moveTo(px, cy - r);
      ctx.lineTo(px + r, cy);
      ctx.lineTo(px, cy + r);
      ctx.lineTo(px - r, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = a;
    if (f.helpless) ctx.filter = 'brightness(0.55)';
    if (f.spin) {
      const cy = py - (f.h / 2) * K;
      ctx.translate(px, cy);
      ctx.rotate(f.spin);
      ctx.translate(-px, -cy);
    }
    if (f.flash > 0) this.drawSilhouette(sheet, idx, px, py, sc, f.facing === -1, '#FFFFFF');
    else drawFrame(ctx, sheet, idx, px, py, sc, f.facing === -1);
    ctx.restore();
    if (f.char.weapon) this.drawWeapon(f, game, px, py, a);
    // Item in der Hand (Senfflasche)
    if (f.heldItem) {
      const u = K * game.scale;
      ctx.fillStyle = '#FFD23F';
      ctx.fillRect(px - f.facing * 6 * u - 2 * u, py - 14 * u, 4 * u, 7 * u);
      ctx.fillStyle = '#C8281E';
      ctx.fillRect(px - f.facing * 6 * u - u, py - 16 * u, 2 * u, 2 * u);
    }
    // Schild: Blase in Spielerfarbe, schrumpft mit den Schild-Punkten
    if (f.shielding) {
      const k = Math.max(0.25, f.shieldHp / SHIELD.max);
      const r = (6 + 9 * k) * game.scale * K;
      ctx.save();
      ctx.globalAlpha = alpha * (0.25 + 0.35 * k);
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(px, py - (f.h / 2) * K, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    // Betäubt (Schild zerbrochen): Sterne über dem Kopf
    if (f.dizzy > 0) {
      const u = K * game.scale;
      ctx.fillStyle = '#FFE14D';
      for (let i = 0; i < 3; i++) {
        const ang = game.frame * 0.15 + (i * Math.PI * 2) / 3;
        ctx.fillRect(px + Math.cos(ang) * 8 * u - u, py - (f.h + 4) * u + Math.sin(ang) * 2 * u, 2 * u, 2 * u);
      }
    }

    // Spieler-Markierung über dem Kopf
    const top = py - (f.h + 8) * K;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = f.team >= 0 ? TEAM_COLORS[f.team] : f.color;
    ctx.beginPath();
    ctx.moveTo(px - 10, top - 10);
    ctx.lineTo(px + 10, top - 10);
    ctx.lineTo(px, top + 2);
    ctx.closePath();
    ctx.fill();
    ctx.font = "700 24px 'Pixelify Sans', monospace";
    ctx.textAlign = 'center';
    ctx.fillText(f.bot ? (f.bot === 'cpu' ? 'CPU' : 'DUMMY') : 'P' + (f.slot + 1), px, top - 16);
    ctx.globalAlpha = 1;
  }

  private drawSilhouette(sheet: Sheet, idx: number, x: number, y: number, sc: number, flip: boolean, color: string) {
    const c = this.scratch;
    c.width = sheet.fw;
    c.height = sheet.fh;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(sheet.image, (idx % sheet.cols) * sheet.fw, Math.floor(idx / sheet.cols) * sheet.fh, sheet.fw, sheet.fh, 0, 0, sheet.fw, sheet.fh);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    drawFrame(this.ctx, { ...sheet, image: c, cols: 1 }, 0, x, y, sc, flip);
  }

  /** Risse in Boden/Wand: gezackte Linien in die Oberfläche hinein; je Stufe länger und mit mehr Ästen, verblassen langsam */
  private drawCracks(game: Game) {
    const ctx = this.ctx;
    for (const c of game.cracks) {
      const age = game.frame - c.born;
      const fade = Math.min(1, (CRACKS.life - age) / 90);
      if (fade <= 0) continue;
      // wächst von der alten auf die neue Stufe
      const g = Math.min(1, (game.frame - c.grown) / 8);
      const lvl = c.level - 1 + g;
      // u = entlang der Oberfläche, v = in die Oberfläche hinein
      const ux = -c.ny,
        uy = c.nx,
        vx = -c.nx,
        vy = -c.ny;
      ctx.globalAlpha = Math.max(0, fade) * 0.9;
      ctx.strokeStyle = '#D8DCEB';
      ctx.lineWidth = c.level >= 3 ? 1.5 : 1;
      const branches = 1 + 2 * c.level;
      for (let b = 0; b < branches; b++) {
        // jeder Ast hat seinen eigenen Zufall → beim Wachsen bleiben die alten Äste gleich
        let seed = (c.seed * 977 + b * 7919) & 0x7fffffff || 1;
        const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
        const side = b === 0 ? 0 : b % 2 ? -1 : 1;
        const born = b < 3 ? 0 : Math.floor((b - 1) / 2); // Äste ab Stufe 2 kommen dazu
        const grow = born === 0 ? Math.min(1, lvl) : Math.max(0, Math.min(1, lvl - born));
        if (grow <= 0) continue;
        const start = b < 3 ? 0 : (rnd() - 0.5) * 6;
        let u = start,
          v = 0;
        ctx.beginPath();
        ctx.moveTo(c.x + ux * u, c.y + uy * u);
        const n = 3 + Math.floor(rnd() * 2) + Math.floor(lvl / 2);
        const len = c.size * (0.5 + 0.2 * lvl) * grow;
        for (let i = 0; i < n; i++) {
          u += (side * (2 + rnd() * 3) + (rnd() - 0.5) * 2) * len;
          v += (rnd() + 0.1) * 1.8 * len * (b === 0 ? 1.4 : 0.6);
          ctx.lineTo(Math.round(c.x + ux * u + vx * v), Math.round(c.y + uy * u + vy * v));
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Ketchup-Pfützen (Spezial unten) */
  private drawPuddles(game: Game) {
    const ctx = this.ctx;
    for (const p of game.puddles) {
      const w = p.w,
        x = Math.round(p.x - w / 2),
        y = Math.round(p.y);
      ctx.fillStyle = '#8E1212';
      ctx.fillRect(x - 1, y - 2, w + 2, 3);
      ctx.fillStyle = '#D62A1E';
      ctx.fillRect(x, y - 2, w, 2);
      ctx.fillStyle = '#F05A4A';
      ctx.fillRect(x + 2, y - 2, Math.round(w / 4), 1);
    }
  }

  /** Items: Senfflasche und Burger, beim Fallen mit kleinem Fallschirm */
  private drawItems(game: Game) {
    const ctx = this.ctx;
    const u = game.scale;
    for (const it of game.items) {
      const x = Math.round(it.x),
        y = Math.round(it.y);
      if (!it.landed) {
        ctx.fillStyle = '#F4F1E8';
        ctx.fillRect(x - 7 * u, y - 20 * u, 14 * u, 2 * u);
        ctx.fillRect(x - 5 * u, y - 22 * u, 10 * u, 2 * u);
        ctx.fillRect(x - 6 * u, y - 18 * u, 1, 8 * u);
        ctx.fillRect(x + 6 * u, y - 18 * u, 1, 8 * u);
      }
      if ((game.frame >> 3) % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(x - 6 * u, y - 11 * u, 12 * u, 11 * u);
      }
      if (it.kind === 'senf') {
        ctx.fillStyle = '#B08A00';
        ctx.fillRect(x - 3 * u, y - 9 * u, 6 * u, 9 * u);
        ctx.fillStyle = '#FFD23F';
        ctx.fillRect(x - 2 * u, y - 8 * u, 4 * u, 8 * u);
        ctx.fillStyle = '#C8281E';
        ctx.fillRect(x - u, y - 11 * u, 2 * u, 2 * u);
      } else {
        ctx.fillStyle = '#C88A3A';
        ctx.fillRect(x - 5 * u, y - 8 * u, 10 * u, 3 * u);
        ctx.fillStyle = '#6FBF3A';
        ctx.fillRect(x - 5 * u, y - 5 * u, 10 * u, u);
        ctx.fillStyle = '#6B3A1E';
        ctx.fillRect(x - 5 * u, y - 4 * u, 10 * u, 2 * u);
        ctx.fillStyle = '#C88A3A';
        ctx.fillRect(x - 5 * u, y - 2 * u, 10 * u, 2 * u);
      }
    }
  }

  /** Weicher Lichtrand um die Plattformlinien – einmal pro Karte vorgezeichnet */
  private glowCache: { key: string; canvas: HTMLCanvasElement } | null = null;
  private drawGlow(map: MapData) {
    const key = JSON.stringify([map.lines, map.boxes?.filter((b) => !b.virtual).length]);
    if (!this.glowCache || this.glowCache.key !== key) {
      const cv = this.glowCache?.canvas ?? document.createElement('canvas');
      cv.width = SW;
      cv.height = SH;
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, SW, SH);
      g.shadowColor = 'rgba(150,190,255,0.95)';
      g.shadowBlur = 22;
      g.strokeStyle = 'rgba(190,215,255,0.35)';
      g.lineWidth = 4;
      for (const seg of toSegments(map)) {
        if (seg.moving || seg.box) continue;
        g.beginPath();
        g.moveTo(seg.x1 * K, seg.y1 * K);
        g.lineTo(seg.x2 * K, seg.y2 * K);
        g.stroke();
      }
      this.glowCache = { key, canvas: cv };
    }
    this.ctx.drawImage(this.glowCache.canvas, 0, 0);
  }

  /** Ketchup-/Gurkenflecken auf Boden und Wand (Welt-Maßstab, ctx ist schon skaliert) */
  private drawStains(game: Game) {
    const ctx = this.ctx;
    for (const st of game.stains) {
      const age = game.frame - st.born;
      const fade = Math.min(1, (STAINS.life - age) / 180);
      ctx.globalAlpha = Math.max(0, fade);
      const r = Math.max(1, st.size);
      const w = st.surface === 'floor' ? r * 2 : r * 0.7;
      const h = st.surface === 'floor' ? r * 0.7 : r * 2;
      const x = Math.round(st.x - (st.surface === 'floor' ? w / 2 : st.side > 0 ? w : 0));
      const y = Math.round(st.y - (st.surface === 'floor' ? h : h / 2));
      if (st.kind === 'ketchup' || st.kind === 'blood') {
        const c = st.kind === 'blood' ? ['#4A0707', '#8E1212', '#B83030'] : ['#9E1B14', '#D62A1E', '#F05A4A'];
        ctx.fillStyle = c[0];
        ctx.fillRect(x - 1, y, w + 2, h);
        ctx.fillStyle = c[1];
        ctx.fillRect(x, y, w, Math.max(1, h - 1));
        ctx.fillStyle = c[2];
        ctx.fillRect(x + 1, y + 1, Math.max(1, Math.round(w / 3)), 1);
      } else {
        ctx.fillStyle = '#3F6B1E';
        ctx.fillRect(x - 1, y, w + 2, h);
        ctx.fillStyle = '#8FBF4A';
        ctx.fillRect(x, y, w, Math.max(1, h - 1));
        ctx.fillStyle = '#C9E58A';
        ctx.fillRect(x + 1, y + 1, Math.max(1, Math.round(w / 3)), 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Waffe in der Hand (derzeit: Ketchup-Tube) – schwingt mit dem aktuellen Move */
  private drawWeapon(f: Fighter, game: Game, px: number, py: number, alpha: number) {
    const w = f.char.weapon;
    if (!w || w.kind !== 'ketchup') return;
    const ctx = this.ctx;
    const s = game.scale,
      u = K * s;
    const a = f.action;
    let deg = 75,
      reach = 0,
      hy = -9;
    if (a) {
      if (a.kind === 'pending') deg = -60;
      else if (a.kind === 'charge') deg = -150 + Math.sin(a.t * 0.8) * 6;
      else if (a.kind !== 'special' && a.kind !== 'recovery') {
        const m = f.moveDef(a.kind);
        const p = Math.min(1, a.t / Math.max(1, m.startup + m.active));
        const ease = p * p * (3 - 2 * p);
        if (a.kind === 'jab' || a.kind === 'fair' || a.kind === 'nair' || a.kind === 'sspecial' || a.kind === 'ledgeatk' || a.kind === 'grab') {
          deg = -40 + 40 * ease;
          reach = 4 * ease;
        } else if (a.kind === 'smash') {
          deg = -150 + 190 * ease;
          reach = 3 * ease;
        } else if (a.kind === 'sweep') {
          deg = 80 - 90 * ease;
          hy = -5;
          reach = 4 * ease;
        } else if (a.kind === 'bair') {
          deg = 220 - 40 * ease;
          reach = -2 * ease;
        } else if (a.kind === 'dsmash') {
          deg = 80 - 90 * ease;
          hy = -5;
          reach = 4 * ease;
        } else if (a.kind === 'up' || a.kind === 'uair' || a.kind === 'usmash') {
          deg = -100 + 20 * ease;
          reach = 2 * ease;
        } else if (a.kind === 'stomp') {
          deg = 90;
        }
      }
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px + f.facing * (5 + reach) * u, py + hy * u);
    ctx.scale(f.facing, 1);
    ctx.rotate((deg * Math.PI) / 180);
    const L = 12 * u;
    const T = 4 * u;
    ctx.fillStyle = '#7A130D';
    ctx.fillRect(-1 * u, -T / 2 - 4, L * 0.75 + 2 * u, T + 8);
    ctx.fillStyle = '#D62A1E';
    ctx.fillRect(0, -T / 2, L * 0.75, T);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(L * 0.2, -T / 2, L * 0.18, T);
    ctx.fillStyle = '#FFD23F';
    ctx.fillRect(L * 0.75, -T * 0.3, L * 0.25, T * 0.6);
    ctx.restore();
  }

  private drawProjectile(p: Projectile, frame: number) {
    const ctx = this.ctx;
    const x = Math.round(p.x),
      y = Math.round(p.y);
    const w = Math.max(2, Math.round(p.w)),
      h = Math.max(2, Math.round(p.h));
    const col = p.owner.color;
    switch (p.kind) {
      case 'strahl':
        ctx.fillStyle = col;
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x - w / 2 + 1, y - 1, w - 2, 2);
        break;
      case 'stein':
        ctx.fillStyle = col;
        ctx.fillRect(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
        ctx.fillStyle = '#8A8AA0';
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
        ctx.fillStyle = '#C8C8D8';
        ctx.fillRect(x - w / 2 + 1, y - h / 2 + 1, Math.ceil(w / 2), Math.ceil(h / 3));
        break;
      case 'flut': {
        // Ketchup-Welle über die ganze Höhe
        const fw = 40,
          left = x - fw / 2;
        ctx.fillStyle = '#7A0E0A';
        ctx.fillRect(left - 4, -40, fw + 8, WORLD.H + 80);
        ctx.fillStyle = '#C8281E';
        ctx.fillRect(left, -40, fw, WORLD.H + 80);
        ctx.fillStyle = '#F05A4A';
        for (let yy = 0; yy < WORLD.H; yy += 18) {
          const o = Math.sin((yy + frame * 6) * 0.08) * 6;
          ctx.fillRect(left + fw / 2 + o * p.dir, yy, 6, 9);
        }
        ctx.fillStyle = '#6FBF3A';
        for (let yy = 10; yy < WORLD.H; yy += 46) ctx.fillRect(left + ((yy * 7) % fw), yy, 5, 3);
        break;
      }
      case 'senf': {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((frame * 0.3) % (Math.PI * 2));
        ctx.fillStyle = '#B08A00';
        ctx.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
        ctx.fillStyle = '#FFD23F';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = '#C8281E';
        ctx.fillRect(-1, -h / 2 - 2, 2, 2);
        ctx.restore();
        break;
      }
      case 'hotdog': {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(p.dir >= 0 ? 1 : -1, 1);
        ctx.rotate(((frame * 0.25) % (Math.PI * 2)) * 0.15);
        ctx.fillStyle = '#B07A2E';
        ctx.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
        ctx.fillStyle = '#EBC070';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = '#C23B22';
        ctx.fillRect(-w / 2 - 1, -1, w + 2, 3);
        ctx.fillStyle = '#FFD23F';
        for (let i = -w / 2 + 1; i < w / 2 - 1; i += 3) ctx.fillRect(i, -1, 1, 1);
        ctx.restore();
        break;
      }
      case 'wurfstern':
      case 'bumerang': {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((frame * (p.kind === 'wurfstern' ? 0.6 : 0.35)) % (Math.PI * 2));
        ctx.fillStyle = col;
        if (p.kind === 'wurfstern') {
          ctx.fillRect(-w / 2, -1, w, 2);
          ctx.fillRect(-1, -h / 2, 2, h);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-1, -1, 2, 2);
        } else {
          ctx.fillRect(-w / 2, -h / 2, w, 3);
          ctx.fillRect(-w / 2, -h / 2, 3, h);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-w / 2, -h / 2, 2, 2);
        }
        ctx.restore();
        break;
      }
      default: {
        // Feuerball: Rand in Spielerfarbe, Kern Weiß/Gelb
        ctx.fillStyle = col;
        ctx.fillRect(x - w / 2, y - h / 2 + 1, w, h - 2);
        ctx.fillRect(x - w / 2 + 1, y - h / 2, w - 2, h);
        ctx.fillStyle = '#FFE14D';
        ctx.fillRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, h - 4);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }
}

interface NPointLike {
  x: number;
  y: number;
}

function fmtH(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString('de-DE');
}
