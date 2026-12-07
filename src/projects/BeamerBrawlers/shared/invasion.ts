// =====================================================================
//  Invasion: Koop-Roguelike-Defense (zweiter Spielmodus neben Smash).
//  Reine Daten + kleine Rechenhilfen – ohne DOM, damit testbar.
// =====================================================================

export type InvDiff = 'easy' | 'normal' | 'hard';
export type InvHorde = 'few' | 'many' | 'horde';

/** Regie-Einstellungen für den Modus Invasion */
export interface InvasionSettings {
  /** Anzahl Wellen, 0 = endlos */
  waves: number;
  diff: InvDiff;
  /** Wie viele Gegner gleichzeitig (Leistung des Beamers!) */
  horde: InvHorde;
  /** Bau-Karten (echte Gegenstände aufstellen und nachzeichnen) */
  build: boolean;
  /** Sekunden für die Bauphase */
  buildSecs: number;
  /** Kern verteidigen (sonst: nur überleben) */
  core: boolean;
}

export const INV_WAVES = [5, 10, 15, 20, 0] as const;
export const INV_BUILD_SECS = [30, 60, 90] as const;
export const INV_DEFAULTS: InvasionSettings = { waves: 10, diff: 'normal', horde: 'many', build: true, buildSecs: 60, core: true };

export function sanitizeInvasion(raw: unknown, base: InvasionSettings = INV_DEFAULTS): InvasionSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<InvasionSettings>;
  return {
    waves: typeof r.waves === 'number' && (INV_WAVES as readonly number[]).includes(r.waves) ? r.waves : base.waves,
    diff: r.diff === 'easy' || r.diff === 'normal' || r.diff === 'hard' ? r.diff : base.diff,
    horde: r.horde === 'few' || r.horde === 'many' || r.horde === 'horde' ? r.horde : base.horde,
    build: typeof r.build === 'boolean' ? r.build : base.build,
    buildSecs: typeof r.buildSecs === 'number' && (INV_BUILD_SECS as readonly number[]).includes(r.buildSecs) ? r.buildSecs : base.buildSecs,
    core: typeof r.core === 'boolean' ? r.core : base.core,
  };
}

/** Höchstens so viele Gegner gleichzeitig auf dem Feld */
export const HORDE_MAX: Record<InvHorde, number> = { few: 50, many: 110, horde: 200 };
/** Gesamtmenge pro Welle (Faktor) */
const HORDE_COUNT: Record<InvHorde, number> = { few: 0.6, many: 1, horde: 1.7 };

export const DIFF: Record<InvDiff, { hp: number; dmg: number; count: number; core: number }> = {
  easy: { hp: 0.7, dmg: 0.6, count: 0.8, core: 1.4 },
  normal: { hp: 1, dmg: 1, count: 1, core: 1 },
  hard: { hp: 1.4, dmg: 1.4, count: 1.25, core: 0.8 },
};

// ---------------------------------------------------------------------
//  Gegner
// ---------------------------------------------------------------------
export type EnemyKind = 'crawler' | 'climber' | 'jumper' | 'flyer' | 'driller' | 'boss';
export type EnemyMove = 'walk' | 'climb' | 'jump' | 'fly';

export interface EnemyDef {
  name: string;
  hp: number;
  /** Laufgeschwindigkeit (Weltpixel pro Frame bei Maßstab 1) */
  speed: number;
  /** Schaden an Spielern (Lebenspunkte) */
  dmg: number;
  /** Schaden am Kern pro Treffer */
  coreDmg: number;
  /** Schaden an gebauten Wänden pro Treffer */
  wallDmg: number;
  w: number;
  h: number;
  move: EnemyMove;
  /** Grundfarbe (Pixel-Figur wird damit eingefärbt) */
  color: string;
  /** Wie stark Treffer sie wegschieben (1 = normal, 0 = gar nicht) */
  push: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  crawler: { name: 'Krabbler', hp: 18, speed: 0.55, dmg: 6, coreDmg: 6, wallDmg: 4, w: 11, h: 8, move: 'walk', color: '#7CFF6B', push: 1 },
  climber: { name: 'Kletterer', hp: 22, speed: 0.6, dmg: 7, coreDmg: 7, wallDmg: 4, w: 10, h: 10, move: 'climb', color: '#C791FF', push: 0.9 },
  jumper: { name: 'Springer', hp: 26, speed: 0.7, dmg: 8, coreDmg: 8, wallDmg: 5, w: 11, h: 11, move: 'jump', color: '#3DE0D0', push: 0.8 },
  flyer: { name: 'Flieger', hp: 14, speed: 0.75, dmg: 5, coreDmg: 12, wallDmg: 6, w: 12, h: 8, move: 'fly', color: '#FF5AA0', push: 1.2 },
  driller: { name: 'Bohrer', hp: 40, speed: 0.4, dmg: 9, coreDmg: 10, wallDmg: 18, w: 13, h: 11, move: 'walk', color: '#FF8A1F', push: 0.5 },
  boss: { name: 'Mutterschiff', hp: 900, speed: 0.45, dmg: 16, coreDmg: 40, wallDmg: 40, w: 40, h: 22, move: 'fly', color: '#FF3B3B', push: 0.05 },
};

/** Elite: größer, stärker, leuchtet, lässt eine seltenere Karte springen */
export const ELITE = { hp: 3.5, size: 1.5, dmg: 1.5 } as const;

export interface WavePlan {
  n: number;
  /** Gegner insgesamt (ohne Boss) */
  total: number;
  /** Gewichtete Mischung */
  mix: [EnemyKind, number][];
  /** Frames zwischen zwei Spawns */
  every: number;
  /** Chance auf Elite pro Gegner */
  elite: number;
  boss: boolean;
  /** Letzte Welle (Finale) */
  final: boolean;
  /** Lebenspunkte-Faktor (wird mit jeder Welle höher) */
  hpMul: number;
}

/** Plan für Welle n (1-basiert). players = Anzahl Spieler. */
export function wavePlan(n: number, s: InvasionSettings, players: number): WavePlan {
  const d = DIFF[s.diff];
  const p = Math.max(1, Math.min(4, players));
  const final = s.waves > 0 && n >= s.waves;
  const boss = final || n % 5 === 0;
  const base = 10 + n * 5;
  const total = Math.round(base * d.count * HORDE_COUNT[s.horde] * (0.7 + 0.2 * p) * (boss ? 0.5 : 1));
  const mix: [EnemyKind, number][] = [['crawler', 6]];
  if (n >= 2) mix.push(['climber', 3 + Math.min(3, n * 0.3)]);
  if (n >= 3) mix.push(['flyer', 2 + Math.min(3, n * 0.25)]);
  if (n >= 4) mix.push(['jumper', 2 + Math.min(3, n * 0.2)]);
  if (n >= 6) mix.push(['driller', 1 + Math.min(2, n * 0.1)]);
  return {
    n,
    total,
    mix,
    every: Math.max(6, Math.round(42 - n * 2.2 - (s.horde === 'horde' ? 10 : 0))),
    elite: Math.min(0.12, 0.01 * (n - 2)),
    boss,
    final,
    hpMul: d.hp * (1 + (n - 1) * 0.09),
  };
}

/** Gewichtete Zufallsauswahl */
export function pickWeighted<T>(list: [T, number][], r: number): T {
  const sum = list.reduce((a, [, w]) => a + w, 0);
  let x = r * sum;
  for (const [v, w] of list) {
    x -= w;
    if (x <= 0) return v;
  }
  return list[list.length - 1][0];
}

// ---------------------------------------------------------------------
//  Kern, Spieler
// ---------------------------------------------------------------------
export const CORE = { hp: 600, r: 13 } as const;
export const PLAYER_HP = 100;
export const REVIVE = { frames: 150, range: 26, hpAfter: 0.4 } as const;
/** Pausen (Frames) */
export const INV_TIMING = { warn: 180, cleared: 120, pickMax: 60 * 30, fallRespawn: 90, fallDmg: 15 } as const;

// ---------------------------------------------------------------------
//  Upgrades (zufällige Karten)
// ---------------------------------------------------------------------
export type Rarity = 'common' | 'rare' | 'epic';
export type BuildKind = 'wall' | 'turret' | 'trap' | 'heal';

export interface UpgradeDef {
  id: string;
  name: string;
  text: string;
  rarity: Rarity;
  /** player = nur für mich, team = für alle/den Kern, build = echten Gegenstand aufstellen */
  kind: 'player' | 'team' | 'build';
  /** wie oft höchstens pro Spieler */
  max?: number;
  build?: BuildKind;
  /** Nur mit Kern sinnvoll */
  needsCore?: boolean;
}

export const RARITY_WEIGHT: Record<Rarity, number> = { common: 60, rare: 28, epic: 12 };
export const RARITY_COLOR: Record<Rarity, string> = { common: '#F4F1E8', rare: '#3D7BFF', epic: '#C791FF' };
export const RARITY_NAME: Record<Rarity, string> = { common: 'NORMAL', rare: 'SELTEN', epic: 'EPISCH' };

export const UPGRADES: UpgradeDef[] = [
  { id: 'dmg', name: 'Scharfe Schläge', text: '+20 % Schaden', rarity: 'common', kind: 'player' },
  { id: 'atk', name: 'Schnelle Kombo', text: 'Angriffe 15 % schneller', rarity: 'common', kind: 'player', max: 4 },
  { id: 'hp', name: 'Zäh', text: '+25 Leben, voll geheilt', rarity: 'common', kind: 'player' },
  { id: 'speed', name: 'Flinke Füße', text: '+12 % Tempo', rarity: 'common', kind: 'player', max: 4 },
  { id: 'jump', name: 'Sprungkraft', text: '+12 % Sprunghöhe', rarity: 'common', kind: 'player', max: 3 },
  { id: 'crit', name: 'Volltreffer', text: '+15 % Chance auf doppelten Schaden', rarity: 'common', kind: 'player', max: 4 },
  { id: 'thorns', name: 'Dornen', text: 'Wer dich berührt, nimmt 8 Schaden', rarity: 'common', kind: 'player', max: 3 },
  { id: 'regen', name: 'Selbstheilung', text: '+1 Leben pro Sekunde', rarity: 'rare', kind: 'player', max: 3 },
  { id: 'steal', name: 'Lebensraub', text: '5 % des Schadens heilen dich', rarity: 'rare', kind: 'player', max: 3 },
  { id: 'multi', name: 'Mehrfachschuss', text: '+1 Geschoss beim Spezial', rarity: 'rare', kind: 'player', max: 3 },
  { id: 'pierce', name: 'Durchschlag', text: 'Geschosse fliegen durch Gegner', rarity: 'rare', kind: 'player', max: 1 },
  { id: 'fire', name: 'Feuerspur', text: 'Treffer setzen in Brand (Schaden über Zeit)', rarity: 'rare', kind: 'player', max: 3 },
  { id: 'reach', name: 'Lange Arme', text: '+25 % Reichweite der Schläge', rarity: 'rare', kind: 'player', max: 2 },
  { id: 'chain', name: 'Kettenblitz', text: 'Treffer springen auf 2 Gegner über', rarity: 'epic', kind: 'player', max: 3 },
  { id: 'boom', name: 'Explosiv', text: 'Besiegte Gegner explodieren', rarity: 'epic', kind: 'player', max: 2 },
  { id: 'wave', name: 'Schockwelle', text: 'Smash-Angriffe schicken eine Welle über den Boden', rarity: 'epic', kind: 'player', max: 1 },
  { id: 'coreFix', name: 'Kern reparieren', text: 'Kern +40 % Leben', rarity: 'common', kind: 'team', needsCore: true },
  { id: 'coreMax', name: 'Kernpanzer', text: 'Kern +25 % maximales Leben', rarity: 'rare', kind: 'team', needsCore: true },
  { id: 'medic', name: 'Erste Hilfe', text: 'Alle Spieler voll geheilt', rarity: 'common', kind: 'team' },
  { id: 'b_wall', name: 'Verstärkte Wand', text: 'Stell einen Karton oder Bilderrahmen auf und zeichne ihn nach', rarity: 'common', kind: 'build', build: 'wall' },
  { id: 'b_turret', name: 'Geschützturm', text: 'Stell eine Tasse, Dose oder Figur auf – sie schießt', rarity: 'rare', kind: 'build', build: 'turret' },
  { id: 'b_trap', name: 'Stromfalle', text: 'Kleb ein Post-it hin – Gegner darauf nehmen Schaden', rarity: 'common', kind: 'build', build: 'trap' },
  { id: 'b_heal', name: 'Heilstation', text: 'Stell einen kleinen Gegenstand auf – heilt Spieler daneben', rarity: 'rare', kind: 'build', build: 'heal' },
];

export const UPGRADE_BY_ID = new Map(UPGRADES.map((u) => [u.id, u]));

/** Gebaute Objekte */
export const BUILDS: Record<BuildKind, { name: string; hp: number; color: string; minW: number; minH: number }> = {
  wall: { name: 'WAND', hp: 260, color: '#3D7BFF', minW: 6, minH: 10 },
  turret: { name: 'TURM', hp: 160, color: '#FFE14D', minW: 6, minH: 6 },
  trap: { name: 'FALLE', hp: 9999, color: '#6FF2FF', minW: 10, minH: 4 },
  heal: { name: 'HEILUNG', hp: 9999, color: '#7CFF6B', minW: 6, minH: 6 },
};
export const TURRET = { range: 150, every: 32, dmg: 9, speed: 4.5 } as const;
export const TRAP_DPS = 14;
export const HEAL_PS = 6;

/**
 * 3 Karten für einen Spieler ziehen (ohne Doppelte, `max` beachtet).
 * `luck` > 0 verschiebt zu selteneren Karten (Elite-Bonus).
 */
export function drawCards(rand: () => number, owned: Record<string, number>, opts: { build: boolean; core: boolean; luck?: number }, n = 3): UpgradeDef[] {
  const pool = UPGRADES.filter((u) => {
    if (u.kind === 'build' && !opts.build) return false;
    if (u.needsCore && !opts.core) return false;
    if (u.max !== undefined && (owned[u.id] ?? 0) >= u.max) return false;
    return true;
  });
  const out: UpgradeDef[] = [];
  const luck = opts.luck ?? 0;
  while (out.length < n && pool.length) {
    const weights: [UpgradeDef, number][] = pool.map((u) => [u, RARITY_WEIGHT[u.rarity] * (u.rarity === 'common' ? 1 : 1 + luck)]);
    const u = pickWeighted(weights, rand());
    out.push(u);
    pool.splice(pool.indexOf(u), 1);
    // höchstens eine Bau-Karte pro Auswahl (sonst zu viel Aufbau)
    if (u.kind === 'build') for (let i = pool.length - 1; i >= 0; i--) if (pool[i].kind === 'build') pool.splice(i, 1);
  }
  return out;
}

/** Werte eines Spielers aus seinen Upgrades */
export interface InvMods {
  dmg: number;
  atk: number;
  maxHp: number;
  speed: number;
  jump: number;
  crit: number;
  thorns: number;
  regen: number;
  steal: number;
  multi: number;
  pierce: boolean;
  fire: number;
  reach: number;
  chain: number;
  boom: number;
  wave: boolean;
}

export function modsOf(owned: Record<string, number>): InvMods {
  const c = (id: string) => owned[id] ?? 0;
  return {
    dmg: 1 + 0.2 * c('dmg'),
    atk: 1 + 0.15 * c('atk'),
    maxHp: 100 + 25 * c('hp'),
    speed: 1 + 0.12 * c('speed'),
    jump: 1 + 0.12 * c('jump'),
    crit: 0.15 * c('crit'),
    thorns: 8 * c('thorns'),
    regen: c('regen'),
    steal: 0.05 * c('steal'),
    multi: c('multi'),
    pierce: c('pierce') > 0,
    fire: c('fire'),
    reach: 1 + 0.25 * c('reach'),
    chain: c('chain') * 2,
    boom: c('boom'),
    wave: c('wave') > 0,
  };
}
