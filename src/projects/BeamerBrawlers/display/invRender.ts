// =====================================================================
//  Invasion zeichnen: Gegner (Pixelfiguren, einmal pro Art/Farbe gerendert
//  und danach nur noch kopiert → leicht für den Beamer), Kern, Bauten,
//  Cursor der Bauphase, Spieler am Boden. Koordinaten = Welt × K.
// =====================================================================
import { WORLD } from '../shared/config';
import { BUILDS, CORE, REVIVE, type EnemyKind } from '../shared/invasion';
import { PLAYER_COLORS } from '../shared/protocol';
import type { Enemy, Invasion } from './game/invasion';
import type { Game } from './game/game';

const K = WORLD.RENDER_SCALE;

/** Pixelmuster je Art, 2 Bilder (Laufen/Flattern). # = Farbe, o = dunkel, w = Auge (weiß), r = Pupille */
const ART: Record<EnemyKind, [string[], string[]]> = {
  crawler: [
    ['...#####...', '..#######..', '.##wr#wr##.', '.#########.', '###########', '.#o#o#o#o#.', '.#.#.#.#.#.', '#.#.#.#.#.#'],
    ['...#####...', '..#######..', '.##wr#wr##.', '.#########.', '###########', '.#o#o#o#o#.', '#.#.#.#.#.#', '.#.#.#.#.#.'],
  ],
  climber: [
    ['#...##...#', '.#.####.#.', '..######..', '.#wr##wr#.', '##########', '..######..', '.#.####.#.', '#..#..#..#', '..#....#..', '.#......#.'],
    ['..#.##.#..', '.#.####.#.', '#.######.#', '.#wr##wr#.', '##########', '..######..', '.#.####.#.', '.#.#..#.#.', '#..#..#..#', '..........'],
  ],
  jumper: [
    ['....###....', '...#####...', '..#wr#wr#..', '..#######..', '.#########.', '###oo#oo###', '.#########.', '..#######..', '..##...##..', '.##.....##.', '##.......##'],
    ['....###....', '...#####...', '..#wr#wr#..', '..#######..', '.#########.', '###oo#oo###', '.#########.', '..#######..', '...##.##...', '...##.##...', '..##...##..'],
  ],
  flyer: [
    ['#..........#', '##...##...##', '###.####.###', '.##########.', '..##wr#wr#..', '...######...', '....#oo#....', '.....##.....'],
    ['............', '.....##.....', '...######...', '############', '#.##wr#wr#.#', '...######...', '....#oo#....', '.....##.....'],
  ],
  driller: [
    ['.....####....', '....######...', '...#wr##wr#..', '..#########oo', '.###########o', '#############', '#############', '.#oo#oo#oo#..', '..#.#..#.#...', '.#.#..#.#.#..', '#.#..#.#..#..'],
    ['.....####....', '....######...', '...#wr##wr#.o', '..#########o.', '.###########o', '#############', '#############', '.#oo#oo#oo#..', '.#.#..#.#.#..', '..#.#..#.#...', '.#..#.#..#...'],
  ],
  boss: [
    [
      '..........####################..........',
      '.......##########################.......',
      '.....##############################.....',
      '...####wwww####wwww####wwww####wwww#....',
      '..#####wrrw####wrrw####wrrw####wrrw##...',
      '.####################################...',
      '########################################',
      '########################################',
      '#oo##oo##oo##oo##oo##oo##oo##oo##oo##oo#',
      '.######################################.',
      '..####################################..',
      '....################################....',
      '......##..##..##..##..##..##..##..##....',
      '.....#...#...#...#...#...#...#...#......',
    ],
    [
      '..........####################..........',
      '.......##########################.......',
      '.....##############################.....',
      '...####wwww####wwww####wwww####wwww#....',
      '..#####wrrw####wrrw####wrrw####wrrw##...',
      '.####################################...',
      '########################################',
      '########################################',
      '##oo##oo##oo##oo##oo##oo##oo##oo##oo##o#',
      '.######################################.',
      '..####################################..',
      '....################################....',
      '.....##..##..##..##..##..##..##..##.....',
      '......#...#...#...#...#...#...#...#.....',
    ],
  ],
};

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f),
    g = Math.round(((n >> 8) & 255) * f),
    b = Math.round((n & 255) * f);
  return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
}

/** Zwischenspeicher: ein kleines Bild pro Art/Farbe/Bild/Blitz */
const cache = new Map<string, HTMLCanvasElement>();
function sprite(kind: EnemyKind, color: string, frame: number, flash: boolean, elite: boolean): HTMLCanvasElement {
  const key = `${kind}|${color}|${frame}|${flash ? 1 : 0}|${elite ? 1 : 0}`;
  let c = cache.get(key);
  if (c) return c;
  const rows = ART[kind][frame];
  const h = rows.length,
    w = rows[0].length;
  const pad = elite ? 1 : 0;
  c = document.createElement('canvas');
  c.width = w + pad * 2;
  c.height = h + pad * 2;
  const x = c.getContext('2d')!;
  const col = flash ? '#FFFFFF' : color;
  const dark = flash ? '#FFFFFF' : shade(color, 0.45);
  // Elite: heller Rand (ein Pixel um die Figur)
  if (elite)
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        if (rows[yy][xx] === '.') continue;
        x.fillStyle = '#FFE14D';
        x.fillRect(xx, yy, 3, 3);
      }
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const ch = rows[yy][xx];
      if (ch === '.') continue;
      x.fillStyle = ch === '#' ? col : ch === 'o' ? dark : ch === 'w' ? '#FFFFFF' : '#0B0B12';
      x.fillRect(xx + pad, yy + pad, 1, 1);
    }
  cache.set(key, c);
  return c;
}

export function drawInvasion(ctx: CanvasRenderingContext2D, game: Game, inv: Invasion, layer: 'back' | 'front') {
  const s = game.scale;
  const fr = game.frame;
  if (layer === 'back') {
    drawStructures(ctx, inv, s, fr);
    drawCore(ctx, inv, s, fr);
    drawMarkers(ctx, inv, s, fr);
    for (const e of inv.enemies) drawEnemy(ctx, e, fr);
    drawShots(ctx, inv, s);
    return;
  }
  drawDowned(ctx, game, s, fr);
  drawCursors(ctx, game, inv, s, fr);
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, fr: number) {
  const anim = e.climb || e.def.move === 'fly' ? (fr >> 3) & 1 : Math.abs(e.kx) > 0.3 || e.ground ? ((fr + e.id * 5) >> 3) & 1 : 0;
  const img = sprite(e.kind, e.def.color, anim, e.flash > 0, e.elite);
  const w = e.w * K,
    h = e.h * K;
  const x = Math.round((e.x - e.w / 2) * K),
    y = Math.round((e.y - e.h) * K);
  ctx.save();
  if (e.climb) {
    // an der Wand: gedreht
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((e.dir > 0 ? -1 : 1) * Math.PI * 0.5);
    ctx.drawImage(img, -h / 2, -w / 2, h, w);
  } else if (e.dir < 0) {
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, w, h);
  } else ctx.drawImage(img, x, y, w, h);
  ctx.restore();
  if (e.burn > 0 && (fr >> 2) % 2 === 0) {
    ctx.fillStyle = '#FF8A1F';
    ctx.fillRect(x + ((fr * 7) % Math.max(1, w)), y - K * 2, K * 2, K * 2);
  }
  // Lebensbalken nur für Elite/Boss oder wenn verletzt
  if (e.kind === 'boss' || ((e.elite || e.hp < e.maxHp) && e.hp > 0)) {
    const bw = Math.max(w, 10 * K);
    const bx = x + w / 2 - bw / 2,
      by = y - K * (e.kind === 'boss' ? 5 : 3);
    ctx.fillStyle = '#2A2A3D';
    ctx.fillRect(bx, by, bw, K * (e.kind === 'boss' ? 2 : 1));
    ctx.fillStyle = e.kind === 'boss' ? '#FF3B3B' : '#7CFF6B';
    ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), K * (e.kind === 'boss' ? 2 : 1));
  }
}

function drawCore(ctx: CanvasRenderingContext2D, inv: Invasion, s: number, fr: number) {
  const c = inv.core;
  if (!c) return;
  const r = CORE.r * s * K;
  const cx = c.x * K,
    cy = (c.y - CORE.r * s) * K;
  const frac = c.hp / c.max;
  const col = c.flash > 0 ? '#FFFFFF' : frac > 0.5 ? '#6FF2FF' : frac > 0.25 ? '#FFE14D' : '#FF3B3B';
  const pulse = 1 + Math.sin(fr * 0.08) * 0.06;
  ctx.save();
  // Leuchten
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.6 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Kristall (Raute)
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * pulse);
  ctx.lineTo(cx + r * 0.7, cy);
  ctx.lineTo(cx, cy + r * pulse);
  ctx.lineTo(cx - r * 0.7, cy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(cx - K * 2, cy - r * 0.5, K * 2, r * 0.6);
  // Sockel
  ctx.fillStyle = '#2A2A3D';
  ctx.fillRect(cx - r, c.y * K - K * 3, r * 2, K * 3);
  // Lebensring
  ctx.strokeStyle = '#2A2A3D';
  ctx.lineWidth = K * 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = col;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, frac));
  ctx.stroke();
  ctx.restore();
}

function drawStructures(ctx: CanvasRenderingContext2D, inv: Invasion, s: number, fr: number) {
  for (const st of inv.structures) {
    const def = BUILDS[st.kind];
    const x = st.x * K,
      y = st.y * K,
      w = st.w * K,
      h = st.h * K;
    const col = st.flash > 0 ? '#FFFFFF' : def.color;
    ctx.save();
    if (st.kind === 'trap') {
      // Stromfalle: Zickzack auf der Fläche
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      ctx.lineWidth = K;
      ctx.beginPath();
      for (let i = 0; i <= w; i += K * 4) ctx.lineTo(x + i, y + (((i / (K * 4) + (fr >> 3)) % 2) * h) / 2 + h / 4);
      ctx.stroke();
    } else {
      // Rahmen um den echten Gegenstand (der Gegenstand selbst ist echt an der Wand)
      ctx.strokeStyle = col;
      ctx.lineWidth = K;
      ctx.strokeRect(x + K / 2, y + K / 2, w - K, h - K);
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      if (st.kind === 'heal') {
        ctx.fillStyle = col;
        const cx = x + w / 2,
          cy = y + h / 2,
          a = Math.min(w, h) * 0.3;
        ctx.fillRect(cx - a / 3, cy - a, (a * 2) / 3, a * 2);
        ctx.fillRect(cx - a, cy - a / 3, a * 2, (a * 2) / 3);
      }
      if (st.kind === 'turret') {
        ctx.fillStyle = col;
        ctx.fillRect(x + w / 2 - K * 2, y - K * 4, K * 4, K * 4);
      }
      if (st.kind === 'wall' || st.kind === 'turret') {
        ctx.fillStyle = '#2A2A3D';
        ctx.fillRect(x, y - K * 3, w, K);
        ctx.fillStyle = col;
        ctx.fillRect(x, y - K * 3, w * Math.max(0, st.hp / st.maxHp), K);
      }
    }
    ctx.font = `${Math.round(5 * K * Math.min(1.2, s))}px "Pixelify Sans", monospace`;
    ctx.textAlign = 'center';
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.8;
    ctx.fillText(def.name, x + w / 2, y + h + K * 6);
    ctx.restore();
  }
}

function drawMarkers(ctx: CanvasRenderingContext2D, inv: Invasion, s: number, fr: number) {
  if ((fr >> 2) % 2) return;
  ctx.save();
  for (const m of inv.markers) {
    const x = m.x * K,
      y = m.y * K;
    ctx.fillStyle = m.kind === 'boss' ? '#FF3B3B' : '#FF5A3D';
    const a = (m.kind === 'boss' ? 10 : 4) * s * K;
    ctx.beginPath();
    if (m.fromSide) {
      // Pfeil vom Rand
      const d = -m.fromSide;
      ctx.moveTo(x + d * a, y);
      ctx.lineTo(x, y - a * 0.7);
      ctx.lineTo(x, y + a * 0.7);
    } else if (m.climbWall) {
      ctx.moveTo(x, y - a * 1.5);
      ctx.lineTo(x - a * 0.7, y - a * 0.5);
      ctx.lineTo(x + a * 0.7, y - a * 0.5);
    } else {
      ctx.moveTo(x, y + a);
      ctx.lineTo(x - a * 0.8, y);
      ctx.lineTo(x + a * 0.8, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawShots(ctx: CanvasRenderingContext2D, inv: Invasion, s: number) {
  for (const sh of inv.shots) {
    if (sh.kind === 'turret') {
      ctx.fillStyle = '#FFE14D';
      ctx.fillRect(sh.x * K - K, sh.y * K - K, K * 2, K * 2);
    } else if (sh.kind === 'wave') {
      ctx.fillStyle = '#6FF2FF';
      const h = 10 * s * K * Math.min(1, sh.life / 30);
      ctx.fillRect(sh.x * K - K * 2, sh.y * K - h / 2, K * 4, h);
    } else {
      ctx.fillStyle = '#FF3B3B';
      ctx.fillRect(sh.x * K - K * 2, sh.y * K - K * 2, K * 4, K * 4);
      ctx.fillStyle = '#FFE14D';
      ctx.fillRect(sh.x * K - K, sh.y * K - K, K * 2, K * 2);
    }
  }
}

function drawDowned(ctx: CanvasRenderingContext2D, game: Game, s: number, fr: number) {
  for (const f of game.fighters) {
    if (!f.down) continue;
    const col = PLAYER_COLORS[f.slot]?.main ?? f.color;
    const x = f.x * K,
      y = f.y * K;
    ctx.save();
    // liegende Figur (flaches Rechteck in Spielerfarbe)
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = col;
    ctx.fillRect(x - f.h * K * 0.5, y - f.w * K * 0.6, f.h * K, f.w * K * 0.6);
    ctx.globalAlpha = 1;
    // Hilfe-Zeichen + Fortschritt der Wiederbelebung
    const r = 9 * s * K;
    const cy = y - 20 * s * K;
    ctx.strokeStyle = '#2A2A3D';
    ctx.lineWidth = K * 1.5;
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#7CFF6B';
    ctx.beginPath();
    ctx.arc(x, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * f.reviveT) / REVIVE.frames);
    ctx.stroke();
    if ((fr >> 4) % 2 === 0 || f.reviveT > 0) {
      ctx.fillStyle = f.reviveT > 0 ? '#7CFF6B' : '#FF3B3B';
      ctx.fillRect(x - K, cy - r * 0.55, K * 2, r * 1.1);
      ctx.fillRect(x - r * 0.55, cy - K, r * 1.1, K * 2);
    }
    ctx.restore();
  }
}

function drawCursors(ctx: CanvasRenderingContext2D, game: Game, inv: Invasion, s: number, fr: number) {
  if (inv.phase !== 'build') return;
  for (const c of inv.cursors.values()) {
    if (c.done) continue;
    const f = game.fighters.find((q) => q.id === c.id);
    const col = f ? (PLAYER_COLORS[f.slot]?.main ?? '#fff') : '#fff';
    const kind = inv.players.get(c.id)?.builds[0] ?? 'wall';
    const x = c.x * K,
      y = c.y * K;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = K;
    if (c.a) {
      // Rechteck aufziehen
      const ax = c.a.x * K,
        ay = c.a.y * K;
      ctx.setLineDash([K * 3, K * 2]);
      ctx.lineDashOffset = -fr;
      ctx.strokeRect(Math.min(ax, x), Math.min(ay, y), Math.abs(x - ax), Math.abs(y - ay));
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.15;
      ctx.fillRect(Math.min(ax, x), Math.min(ay, y), Math.abs(x - ax), Math.abs(y - ay));
      ctx.globalAlpha = 1;
      ctx.fillRect(ax - K * 1.5, ay - K * 1.5, K * 3, K * 3);
    }
    // Fadenkreuz
    const a = 7 * s * K;
    ctx.fillRect(x - a, y - K / 2, a * 2, K);
    ctx.fillRect(x - K / 2, y - a, K, a * 2);
    ctx.strokeRect(x - a * 0.5, y - a * 0.5, a, a);
    ctx.font = `${Math.round(6 * K)}px "Pixelify Sans", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`P${(f?.slot ?? 0) + 1} ${BUILDS[kind].name} · ${c.a ? 'ECKE 2' : 'ECKE 1'}`, x + a * 0.8, y - a * 0.8);
    ctx.restore();
  }
}
