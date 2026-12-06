import type { Analysis } from '../shared/analyze';
import { WORLD } from '../shared/config';
import { resolveSpawns, toSegments, type MapData } from '../shared/map';
import { HANDLES, handlePos } from '../shared/boxes';
import { PLAYER_COLORS, type EditorSelection } from '../shared/protocol';
import { drawFrame, frameAt, placeholderSheet, type CharacterData, type Sheet } from '../common/figure';
import type { Fighter, Projectile } from './game/fighter';
import type { Game } from './game/game';
import type { Fx } from './fx';

export type PlatformMode = 'hidden' | 'faint' | 'line' | 'editor';

export interface RenderOpts {
  platforms: PlatformMode;
  sel?: EditorSelection | null;
  fighterAlpha?: number;
  calibration?: boolean;
  spawns?: boolean;
  /** Spielbarkeits-Analyse (nur im Editor: nicht erreichbare Plattformen markieren) */
  analysis?: Analysis | null;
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
    this.drawBoxes(map, opts.platforms, opts.sel ?? null);
    if (opts.platforms !== 'hidden') this.drawPlatforms(map, opts.platforms, opts.sel ?? null);
    if (opts.platforms === 'editor' && opts.analysis) this.drawIssues(opts.analysis);
    if (opts.spawns) this.drawSpawns(map, opts.sel ?? null);

    if (game) {
      ctx.save();
      ctx.scale(K, K);
      for (const p of game.projectiles) this.drawProjectile(p, game.frame);
      ctx.restore();
      for (const f of game.fighters) this.drawFighter(f, game, charOf(f), opts.fighterAlpha ?? 1);
    }
    ctx.save();
    ctx.scale(K, K);
    fx.drawWorld(ctx);
    ctx.restore();
    fx.drawText(ctx, K);
    ctx.restore();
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
  private drawBoxes(map: MapData, mode: PlatformMode, sel: EditorSelection | null) {
    const ctx = this.ctx;
    for (const b of map.boxes ?? []) {
      const x = b.x * SW,
        y = b.y * SH,
        w = b.w * SW,
        h = b.h * SH;
      const editor = mode === 'editor';
      const selected = editor && (sel?.all || sel?.box === b.id);
      if (b.virtual) {
        // Gibt es nicht an der Wand → immer sichtbar: helle Fläche, Lichtkante oben
        const col = selected ? '#FF3DA5' : editor ? '#6FF2FF' : '#FFFFFF';
        ctx.fillStyle = editor ? 'rgba(111,242,255,0.16)' : 'rgba(255,255,255,0.14)';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = col;
        const th = Math.max(6, Math.min(12, h * 0.4));
        if (b.top === 'pass') {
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
        ctx.setLineDash(b.top === 'solid' ? [] : [36, 20]);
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
        const label = `${b.virtual ? 'PLATTFORM' : 'KASTEN'} · ${fmtH((b.w * WORLD.W) / H)} × ${fmtH((b.h * WORLD.H) / H)} H · ${b.top === 'solid' ? 'FEST' : 'DURCHLÄSSIG'}${b.walls ? ' · WÄNDE' : ''}`;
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
    if (f.invuln > 0 && (game.frame >> 2) % 2 === 0) a *= 0.3;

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

    // Spieler-Markierung über dem Kopf
    const top = py - (f.h + 8) * K;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.moveTo(px - 10, top - 10);
    ctx.lineTo(px + 10, top - 10);
    ctx.lineTo(px, top + 2);
    ctx.closePath();
    ctx.fill();
    ctx.font = "700 24px 'Pixelify Sans', monospace";
    ctx.textAlign = 'center';
    ctx.fillText('P' + (f.slot + 1), px, top - 16);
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

function fmtH(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString('de-DE');
}
