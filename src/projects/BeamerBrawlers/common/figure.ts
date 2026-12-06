import { DEFAULT_STATS, type CharacterStats } from '../shared/config';

// =====================================================================
//  Figuren: Daten laden, Platzhalter-Pixelfiguren animieren, Sprite-Sheets.
// =====================================================================

export interface CharacterData extends CharacterStats {
  hasSprites?: boolean;
  placeholder?: { palette: Record<string, string>; pixels: string[] };
}

export const ANIMS = [
  'idle',
  'run',
  'jump',
  'fall',
  'attack_side',
  'attack_up',
  'attack_down',
  'attack_down_air',
  'smash_charge',
  'smash',
  'special',
  'recovery',
  'hurt',
  'helpless',
  'ko',
  'wall',
  'ledge',
] as const;
export type AnimName = (typeof ANIMS)[number];

export interface AnimDef {
  frames: number[];
  durations: number[];
  loop: boolean;
}

export interface Sheet {
  image: CanvasImageSource;
  fw: number;
  fh: number;
  /** Anker = Mitte zwischen den Füßen */
  ax: number;
  ay: number;
  cols: number;
  anims: Partial<Record<AnimName, AnimDef>>;
}

/** Figuren liegen statisch unter public/beamer-brawlers/characters/ (Liste in index.json). */
export const CHAR_BASE = `${import.meta.env.BASE_URL}beamer-brawlers/characters/`;

let charCache: Promise<CharacterData[]> | null = null;

export function loadCharacters(): Promise<CharacterData[]> {
  if (!charCache) {
    charCache = (async () => {
      const idx = (await (await fetch(CHAR_BASE + 'index.json')).json()) as { characters: { id: string; sprites?: boolean }[] };
      const list = await Promise.all(
        idx.characters.map(async (e) => {
          try {
            const raw = (await (await fetch(`${CHAR_BASE}${e.id}/character.json`)).json()) as Partial<CharacterData>;
            return normalizeCharacter({ ...raw, id: e.id, hasSprites: !!e.sprites });
          } catch {
            console.warn(`[Beamer Brawlers] Figur ${e.id}: character.json fehlt oder ist kaputt.`);
            return null;
          }
        }),
      );
      return list.filter((c): c is CharacterData => !!c);
    })().catch(() => []);
  }
  return charCache;
}

export function normalizeCharacter(raw: Partial<CharacterData>): CharacterData {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    ...DEFAULT_STATS,
    ...raw,
    id: String(raw.id ?? 'figur'),
    name: String(raw.name ?? raw.id ?? 'FIGUR').toUpperCase(),
    weight: num(raw.weight, DEFAULT_STATS.weight),
    runSpeed: num(raw.runSpeed, DEFAULT_STATS.runSpeed),
    airSpeed: num(raw.airSpeed, DEFAULT_STATS.airSpeed),
    jumpHeight: num(raw.jumpHeight, DEFAULT_STATS.jumpHeight),
    doubleJumpHeight: num(raw.doubleJumpHeight, DEFAULT_STATS.doubleJumpHeight),
    fallSpeed: num(raw.fallSpeed, DEFAULT_STATS.fallSpeed),
    damage: num(raw.damage, DEFAULT_STATS.damage),
    knockback: num(raw.knockback, DEFAULT_STATS.knockback),
  };
}

// ---------------------------------------------------------------------
//  Platzhalter: 16 × 20-Pixelfigur → 32 × 32-Frames mit einfachen Posen
// ---------------------------------------------------------------------

const FALLBACK_PIXELS = [
  '................',
  '....hhhhhhhh....',
  '...hhhhhhhhhh...',
  '..hhhhhhhhhhhh..',
  '..hhssssssssh...',
  '..hssccsscchs...',
  '...sscwsscwss...',
  '...ssssssssss...',
  '...ssssmmssss...',
  '....ssssssss....',
  '......ssss......',
  '...TTTTTTTTTT...',
  '..TTTTTTTTTTTT..',
  '.TTTTTTTTTTTTTT.',
  '.TTTTTTTTTTTTTT.',
  '.ss.TTTTTTTT.ss.',
  '...pppppppppp...',
  '...pppp..pppp...',
  '...pppp..pppp...',
  '..fffff..fffff..',
];
const FALLBACK_PALETTE: Record<string, string> = {
  h: '#5A3A2B',
  s: '#F2C29B',
  c: '#000000',
  w: '#FFFFFF',
  m: '#7A2E2E',
  p: '#4C4C70',
  f: '#F4F1E8',
};

type Grid = string[][];
const FW = 32,
  FH = 32,
  OX = 8,
  OY = 12;

function baseOf(c: CharacterData) {
  const px = c.placeholder?.pixels?.length === 20 ? c.placeholder.pixels : FALLBACK_PIXELS;
  const palette = c.placeholder?.palette ?? FALLBACK_PALETTE;
  const rows = px.map((r) => r.padEnd(16, '.').slice(0, 16).split(''));
  // Hautfarbe = Zeichen an der Hand (Zeile 15, Spalte 1), sonst häufigstes Gesichts-Zeichen.
  const skin = rows[15][1] !== '.' ? rows[15][1] : rows[7][6];
  return { rows, palette, skin };
}

function emptyGrid(): Grid {
  return Array.from({ length: FH }, () => Array(FW).fill('.'));
}

function put(g: Grid, x: number, y: number, ch: string) {
  if (x >= 0 && x < FW && y >= 0 && y < FH && ch !== '.') g[y][x] = ch;
}

/** Kopiert Zeilen [r0, r1] des Basisbilds mit Versatz. Optional nur Spalten [c0, c1]. */
function blit(g: Grid, rows: string[][], r0: number, r1: number, dx: number, dy: number, c0 = 0, c1 = 15) {
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) put(g, OX + c + dx, OY + r + dy, rows[r][c]);
}

function rect(g: Grid, x: number, y: number, w: number, h: number, ch: string) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, OX + x + i, OY + y + j, ch);
}

function clearHands(rows: string[][]): string[][] {
  const r = rows.map((x) => x.slice());
  for (const c of [0, 1, 2, 13, 14, 15]) r[15][c] = '.';
  return r;
}

interface Pose {
  bodyDx?: number;
  bodyDy?: number;
  legs?: 'stand' | 'stepA' | 'stepB' | 'tuck' | 'spread' | 'kick' | 'stomp' | 'crouch';
  hands?: 'down' | 'none';
  extra?: (g: Grid, skin: string) => void;
}

function renderPose(rows: string[][], skin: string, p: Pose): Grid {
  const g = emptyGrid();
  const bdx = p.bodyDx ?? 0,
    bdy = p.bodyDy ?? 0;
  const body = p.hands === 'none' ? clearHands(rows) : rows;
  // Beine
  switch (p.legs ?? 'stand') {
    case 'stand':
      blit(g, rows, 16, 19, 0, 0);
      break;
    case 'stepA':
      blit(g, rows, 16, 16, 0, 0);
      blit(g, rows, 17, 19, -1, 0, 0, 7);
      blit(g, rows, 17, 18, 1, 0, 8, 15);
      blit(g, rows, 19, 19, 1, -1, 8, 15);
      break;
    case 'stepB':
      blit(g, rows, 16, 16, 0, 0);
      blit(g, rows, 17, 18, -1, 0, 0, 7);
      blit(g, rows, 19, 19, -1, -1, 0, 7);
      blit(g, rows, 17, 19, 1, 0, 8, 15);
      break;
    case 'tuck':
      blit(g, rows, 16, 18, 0, -1);
      blit(g, rows, 19, 19, 0, -2);
      break;
    case 'spread':
      blit(g, rows, 16, 16, 0, 0);
      blit(g, rows, 17, 19, -1, 0, 0, 7);
      blit(g, rows, 17, 19, 1, 0, 8, 15);
      break;
    case 'kick':
      blit(g, rows, 16, 17, 0, 0, 0, 7);
      blit(g, rows, 18, 19, 0, -1, 0, 7);
      // vorderes Bein waagerecht nach vorn
      rect(g, 8, 16 + bdy, 8, 2, rows[17][10]);
      rect(g, 14, 15 + bdy, 4, 3, rows[19][10]);
      break;
    case 'stomp':
      blit(g, rows, 16, 18, 0, 0);
      blit(g, rows, 16, 18, 0, 1);
      rect(g, 2, 20, 5, 1, rows[19][3]);
      rect(g, 9, 20, 5, 1, rows[19][10]);
      break;
    case 'crouch':
      blit(g, rows, 17, 19, 0, 0);
      break;
  }
  blit(g, body, 0, 15, bdx, bdy);
  p.extra?.(g, skin);
  return g;
}

function poses(rows: string[][], skin: string): Record<string, Grid> {
  const T = 'T';
  const fist = (x: number, y: number, w = 3, h = 2) => (g: Grid, s: string) => {
    rect(g, x - 2, y, 2, h, T);
    rect(g, x, y, w, h, s);
  };
  return {
    idle0: renderPose(rows, skin, {}),
    idle1: renderPose(rows, skin, { bodyDy: 1 }),
    run0: renderPose(rows, skin, { legs: 'stepA' }),
    run1: renderPose(rows, skin, { legs: 'stand', bodyDy: -1 }),
    run2: renderPose(rows, skin, { legs: 'stepB' }),
    jump: renderPose(rows, skin, {
      legs: 'tuck',
      hands: 'none',
      extra: (g, s) => {
        rect(g, 0, 11, 2, 2, s);
        rect(g, 14, 11, 2, 2, s);
      },
    }),
    fall: renderPose(rows, skin, {
      legs: 'spread',
      hands: 'none',
      extra: (g, s) => {
        rect(g, -1, 10, 2, 2, s);
        rect(g, 15, 10, 2, 2, s);
      },
    }),
    jab: renderPose(rows, skin, { bodyDx: 1, hands: 'none', extra: fist(17, 13, 3, 2) }),
    up: renderPose(rows, skin, {
      hands: 'none',
      legs: 'spread',
      extra: (g, s) => {
        rect(g, 12, -1, 2, 12, T);
        rect(g, 11, -4, 4, 3, s);
      },
    }),
    sweep: renderPose(rows, skin, { legs: 'kick', bodyDy: 3, bodyDx: -1, hands: 'none' }),
    stomp: renderPose(rows, skin, { legs: 'stomp', bodyDy: -1, hands: 'none', extra: (g, s) => (rect(g, 0, 9, 2, 2, s), rect(g, 14, 9, 2, 2, s)) }),
    charge: renderPose(rows, skin, {
      bodyDx: -1,
      legs: 'spread',
      hands: 'none',
      extra: (g, s) => {
        rect(g, -3, 12, 3, 3, s);
      },
    }),
    smash: renderPose(rows, skin, {
      bodyDx: 2,
      legs: 'spread',
      hands: 'none',
      extra: (g, s) => {
        rect(g, 16, 12, 3, 3, T);
        rect(g, 19, 11, 4, 5, s);
        rect(g, 23, 12, 1, 3, '!');
      },
    }),
    special: renderPose(rows, skin, {
      bodyDx: 1,
      hands: 'none',
      extra: (g, s) => {
        rect(g, 15, 12, 2, 2, T);
        rect(g, 17, 11, 2, 4, s);
      },
    }),
    recovery: renderPose(rows, skin, {
      legs: 'tuck',
      hands: 'none',
      extra: (g, s) => {
        rect(g, 1, -3, 2, 4, s);
        rect(g, 13, -3, 2, 4, s);
      },
    }),
    hurt: renderPose(rows, skin, {
      bodyDx: -1,
      legs: 'spread',
      hands: 'none',
      extra: (g, s) => {
        rect(g, -2, 8, 2, 2, s);
        rect(g, 15, 7, 2, 2, s);
      },
    }),
  };
}

const PLACEHOLDER_ORDER = ['idle0', 'idle1', 'run0', 'run1', 'run2', 'jump', 'fall', 'jab', 'up', 'sweep', 'stomp', 'charge', 'smash', 'special', 'recovery', 'hurt'];

function A(frames: string[], d: number | number[], loop = true): AnimDef {
  const idx = frames.map((f) => PLACEHOLDER_ORDER.indexOf(f));
  return { frames: idx, durations: Array.isArray(d) ? d : idx.map(() => d), loop };
}

const PLACEHOLDER_ANIMS: Record<AnimName, AnimDef> = {
  idle: A(['idle0', 'idle1'], [32, 24]),
  run: A(['run0', 'run1', 'run2', 'run1'], 6),
  jump: A(['jump'], 10),
  fall: A(['fall'], 10),
  attack_side: A(['jab'], 10, false),
  attack_up: A(['up'], 10, false),
  attack_down: A(['sweep'], 10, false),
  attack_down_air: A(['stomp'], 10, false),
  smash_charge: A(['charge', 'idle0'], [6, 2]),
  smash: A(['smash'], 10, false),
  special: A(['special'], 10, false),
  recovery: A(['recovery'], 10),
  hurt: A(['hurt'], 10),
  helpless: A(['fall'], 10),
  ko: A(['hurt'], 10),
  wall: A(['fall'], 10),
  ledge: A(['recovery'], 10),
};

const sheetCache = new Map<string, Sheet>();

/** Platzhalter-Sheet für eine Figur in einer Spielerfarbe. */
export function placeholderSheet(c: CharacterData, color: string): Sheet {
  const key = c.id + '|' + color;
  const hit = sheetCache.get(key);
  if (hit) return hit;
  const { rows, palette, skin } = baseOf(c);
  const ps = poses(rows, skin);
  const cols = PLACEHOLDER_ORDER.length;
  const cv = document.createElement('canvas');
  cv.width = FW * cols;
  cv.height = FH;
  const ctx = cv.getContext('2d')!;
  PLACEHOLDER_ORDER.forEach((name, i) => {
    const g = ps[name];
    for (let y = 0; y < FH; y++)
      for (let x = 0; x < FW; x++) {
        const ch = g[y][x];
        if (ch === '.') continue;
        ctx.fillStyle = ch === 'T' ? color : ch === '!' ? '#FFFFFF' : (palette[ch] ?? '#FF00FF');
        ctx.fillRect(i * FW + x, y, 1, 1);
      }
  });
  const sheet: Sheet = { image: cv, fw: FW, fh: FH, ax: 16, ay: 32, cols, anims: PLACEHOLDER_ANIMS };
  sheetCache.set(key, sheet);
  return sheet;
}

/**
 * Eigenes Sprite-Sheet (sprites.png + sprites.json). Fehlt es oder ist es kaputt → null,
 * dann nimmt das Spiel den Platzhalter.
 */
export async function loadSpriteSheet(c: CharacterData): Promise<Sheet | null> {
  if (!c.hasSprites) return null;
  try {
    const base = `${CHAR_BASE}${c.id}/`;
    const meta = await (await fetch(base + 'sprites.json')).json();
    const img = new Image();
    img.src = base + 'sprites.png';
    await img.decode();
    const fw = meta.frameWidth ?? 32,
      fh = meta.frameHeight ?? 32;
    const anims: Partial<Record<AnimName, AnimDef>> = {};
    for (const name of ANIMS) {
      const a = meta.animations?.[name];
      if (!a || !Array.isArray(a.frames) || !a.frames.length) continue;
      const d = a.durations ?? a.frames.map(() => a.frameDuration ?? 6);
      anims[name] = { frames: a.frames, durations: d, loop: a.loop ?? true };
    }
    return {
      image: img,
      fw,
      fh,
      ax: meta.anchorX ?? fw / 2,
      ay: meta.anchorY ?? fh,
      cols: Math.max(1, Math.floor(img.naturalWidth / fw)),
      anims,
    };
  } catch (e) {
    console.warn(`Sprite-Sheet für ${c.id} fehlerhaft – nutze Platzhalter.`, e);
    return null;
  }
}

const FALLBACK_ANIM: Partial<Record<AnimName, AnimName>> = {
  attack_down_air: 'attack_down',
  helpless: 'fall',
  ko: 'hurt',
  smash_charge: 'attack_side',
  smash: 'attack_side',
  special: 'attack_side',
  recovery: 'jump',
  wall: 'fall',
  ledge: 'jump',
  hurt: 'fall',
  fall: 'jump',
  jump: 'idle',
  run: 'idle',
};

/** Frame-Index für Animation `anim` nach `t` Frames. Fehlende Animationen fallen zurück. */
export function frameAt(sheet: Sheet, anim: AnimName, t: number): number {
  let name: AnimName | undefined = anim;
  let def = sheet.anims[name];
  while (!def && name) {
    name = FALLBACK_ANIM[name];
    if (name) def = sheet.anims[name];
  }
  def ??= sheet.anims.idle ?? { frames: [0], durations: [10], loop: true };
  const total = def.durations.reduce((a, b) => a + b, 0) || 1;
  let tt = def.loop ? t % total : Math.min(t, total - 1);
  for (let i = 0; i < def.frames.length; i++) {
    if (tt < def.durations[i]) return def.frames[i];
    tt -= def.durations[i];
  }
  return def.frames[def.frames.length - 1];
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  sheet: Sheet,
  index: number,
  x: number,
  y: number,
  scale: number,
  flip: boolean,
) {
  const sx = (index % sheet.cols) * sheet.fw;
  const sy = Math.floor(index / sheet.cols) * sheet.fh;
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(sheet.image, sx, sy, sheet.fw, sheet.fh, -sheet.ax * scale, -sheet.ay * scale, sheet.fw * scale, sheet.fh * scale);
  ctx.restore();
}

/** Figur (16 × 20) als Bild für Menüs. `rows` = 13 für das HUD-Porträt. */
const imageCache = new Map<string, string>();
export function figureImage(c: CharacterData, color: string, px: number, rows = 20): string {
  const key = `${c.id}|${color}|${px}|${rows}`;
  const hit = imageCache.get(key);
  if (hit) return hit;
  const url = renderFigure(c, color, px, rows);
  imageCache.set(key, url);
  return url;
}

function renderFigure(c: CharacterData, color: string, px: number, rows: number): string {
  const { rows: grid, palette } = baseOf(c);
  const cv = document.createElement('canvas');
  cv.width = 16 * px;
  cv.height = rows * px;
  const ctx = cv.getContext('2d')!;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < 16; x++) {
      const ch = grid[y][x];
      if (ch === '.') continue;
      ctx.fillStyle = ch === 'T' ? color : (palette[ch] ?? '#FF00FF');
      ctx.fillRect(x * px, y * px, px, px);
    }
  return cv.toDataURL();
}
