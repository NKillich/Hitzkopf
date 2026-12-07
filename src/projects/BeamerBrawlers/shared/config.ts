// =====================================================================
//  BEAMER BRAWLERS – alle Balancing-Werte an einer Stelle.
//  Einheiten: Welt-Pixel (Spielwelt = 480 × 270) und Frames (60 pro Sekunde).
//  Alle Distanzen/Geschwindigkeiten werden zusätzlich mit dem
//  „Weltmaßstab“ der Map multipliziert (Standard 1).
// =====================================================================

export const FPS = 60;

/** Spielwelt in Welt-Pixeln. Der Beamer zeigt sie in 1920 × 1080 (Faktor 4). */
export const WORLD = { W: 480, H: 270, RENDER_SCALE: 4 } as const;

/** Blast-Zones: Wer diese Grenzen überschreitet, verliert ein Leben. */
export const BLAST = { left: -44, right: 524, top: -60, bottom: 300 } as const;

export const PHYS = {
  gravity: 0.3,
  maxFall: 4.2,
  fastFall: 6.2,
  runAccel: 0.55,
  groundFriction: 0.32, // Abbremsen am Boden pro Frame
  airAccel: 0.2,
  airFriction: 0.035,
  coyoteFrames: 6, // kurz nach Kantenverlassen noch springen
  inputBufferFrames: 6, // ≈ 100 ms Input-Puffer
  dropThroughFrames: 14, // so lange ignoriert man eine durchlässige Plattform nach „runter“
  dropHoldFrames: 4, // Joystick so lange unten halten → durchfallen
  fastFallThreshold: 0.65,
  landingLag: 3,
  wallAngleDeg: 45, // steiler = Wand (immer fest)
  snapDown: 4, // beim Gehen über Kanten von Plattform zu Plattform „einrasten“
  hurtboxW: 10,
  hurtboxH: 18,
  stickDeadzone: 0.25,
  stickDirThreshold: 0.5,
  // Wand
  wallSlide: 1.1, // max. Fallgeschwindigkeit an der Wand (wenn man zur Wand drückt)
  wallJumps: 3, // Wandsprünge pro Luftaufenthalt
  wallJumpHeight: 46,
  wallJumpPush: 2.6,
  wallCoyote: 6, // so lange nach Wandkontakt geht der Wandsprung noch
  wallTouch: 1.2, // Abstand, bis zu dem eine Wand als „berührt“ gilt
  // Kantengriff
  ledgeInvuln: 40,
  ledgeMax: 220, // max. Frames am Rand hängen
  ledgeReachX: 7, // wie weit neben der Kante man greifen kann
  ledgeCooldown: 28, // Pause bis zum nächsten Greifen
} as const;

/**
 * „Feel“: Werte, die der Host in der Regie live verstellen kann (Schieberegler).
 * Standardwerte unten, die Regie schickt Abweichungen über die Raum-Einstellungen.
 */
export interface Feel {
  /** Gehtempo als Anteil des Renntempos (bei Teil-Auslenkung bzw. kurzem Tippen am Steuerkreuz) */
  walkSpeed: number;
  /** Ab welcher Joystick-Auslenkung (0–1) die Figur rennt */
  runAt: number;
  /** Steuerkreuz: so viele Frames halten, bis die Figur rennt (Doppeltipp rennt sofort) */
  runHold: number;
  /** Beschleunigung am Boden pro Frame */
  accel: number;
  /** Bremskraft am Boden pro Frame (höher = kürzerer Bremsweg) */
  brake: number;
  /** Steuerung in der Luft */
  airControl: number;
  /** Faktor auf die Sprunghöhe */
  jumpMult: number;
  /** Hit-Freeze (Faktor auf die Dauer) */
  freeze: number;
  /** Beim Gehen (nicht Rennen) an Plattformkanten stehen bleiben */
  edgeStop: boolean;
  wallJump: boolean;
  ledge: boolean;
}

export const FEEL_DEFAULTS: Feel = {
  walkSpeed: 0.45,
  runAt: 0.85,
  runHold: 14,
  accel: 0.55,
  brake: 0.5,
  airControl: 0.2,
  jumpMult: 1,
  freeze: 1,
  edgeStop: true,
  wallJump: true,
  ledge: true,
};

export const FEEL_LIMITS: { key: keyof Feel; label: string; hint: string; min: number; max: number; step: number }[] = [
  { key: 'walkSpeed', label: 'Gehtempo', hint: 'Teil-Auslenkung / kurzes Tippen', min: 0.2, max: 0.8, step: 0.05 },
  { key: 'runAt', label: 'Renn-Schwelle', hint: 'Joystick ab hier = Rennen', min: 0.6, max: 0.98, step: 0.01 },
  { key: 'runHold', label: 'Steuerkreuz: Rennen nach', hint: 'Frames halten (60 = 1 s)', min: 4, max: 40, step: 1 },
  { key: 'accel', label: 'Beschleunigung', hint: 'Anlaufen am Boden', min: 0.2, max: 1.2, step: 0.05 },
  { key: 'brake', label: 'Bremskraft', hint: 'höher = kürzerer Bremsweg', min: 0.15, max: 1.2, step: 0.05 },
  { key: 'airControl', label: 'Luftsteuerung', hint: 'Lenken im Sprung', min: 0.05, max: 0.5, step: 0.01 },
  { key: 'jumpMult', label: 'Sprunghöhe', hint: 'Faktor', min: 0.7, max: 1.3, step: 0.05 },
  { key: 'freeze', label: 'Hit-Freeze', hint: 'Stärke des Einfrierens bei Treffern', min: 0.5, max: 2.5, step: 0.1 },
];

/** Steuerungs-Presets der Regie (nur die 8 Zahlenwerte; Kantenbremse/Walljump/Kantengriff bleiben, wie sie sind). */
export type FeelPresetId = 'arcade' | 'smash64' | 'schwer';
export type FeelNumbers = Pick<Feel, 'walkSpeed' | 'runAt' | 'runHold' | 'accel' | 'brake' | 'airControl' | 'jumpMult' | 'freeze'>;
export const FEEL_PRESETS: { id: FeelPresetId; name: string; text: string; values: FeelNumbers }[] = [
  {
    id: 'arcade',
    name: 'ARCADE',
    text: 'Schnell, viel Luftsteuerung, kurzer Hit-Freeze',
    values: { walkSpeed: 0.5, runAt: 0.8, runHold: 10, accel: 0.8, brake: 0.7, airControl: 0.32, jumpMult: 1.1, freeze: 0.7 },
  },
  {
    id: 'smash64',
    name: 'SMASH 64',
    text: 'Standardwerte',
    values: { walkSpeed: 0.45, runAt: 0.85, runHold: 14, accel: 0.55, brake: 0.5, airControl: 0.2, jumpMult: 1, freeze: 1 },
  },
  {
    id: 'schwer',
    name: 'SCHWER',
    text: 'Träge, wenig Luftsteuerung, längerer Hit-Freeze',
    values: { walkSpeed: 0.4, runAt: 0.9, runHold: 18, accel: 0.35, brake: 0.3, airControl: 0.1, jumpMult: 0.9, freeze: 1.4 },
  },
];

export const FEEL: Feel = { ...FEEL_DEFAULTS };

/** Setzt die globalen Feel-Werte (fehlende Werte = Standard). */
export function applyFeel(p?: Partial<Feel> | null) {
  Object.assign(FEEL, FEEL_DEFAULTS, sanitizeFeel(p));
}

export function sanitizeFeel(raw: unknown): Partial<Feel> {
  const out: Partial<Feel> = {};
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const l of FEEL_LIMITS) {
    const v = r[l.key];
    if (typeof v === 'number' && Number.isFinite(v)) (out as Record<string, number>)[l.key] = Math.min(l.max, Math.max(l.min, v));
  }
  for (const k of ['edgeStop', 'wallJump', 'ledge'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  return out;
}

/** Knockback = Basis + (Prozent × Schaden × Wachstum) / Gewicht  (Gewicht 100 = normal). */
export const KB = {
  growth: 0.36,
  hitstunPerKb: 3.6, // Hitstun-Frames pro Knockback-Einheit
  decay: 0.12, // Knockback-Geschwindigkeit verfällt pro Frame um diesen Wert
  hitstunGravity: 0.55, // Schwerkraft-Faktor während Hitstun
  hitlagBase: 4,
  hitlagPerDamage: 0.6,
  hitlagMax: 18,
  hitlagStrong: 4, // zusätzlich bei starkem Knockback
  smokeTrailKb: 6.5, // ab hier Rauchspur
  tumbleKb: 5, // ab hier dreht sich die Figur
  shakePerKb: 0.35, // Bildschirmwackeln in Welt-Pixeln pro KB (1 Welt-Pixel = 4 Beamer-Pixel)
  shakeMax: 3,
  koCreditFrames: 300, // letzter Treffer zählt 5 s lang als KO-Verursacher
} as const;

export const RULES = {
  defaultLives: 3,
  minLives: 1,
  maxLives: 9,
  timeLimits: [0, 180, 300, 480], // Sekunden, 0 = aus
  respawnDelay: 60,
  respawnInvuln: 120, // ≈ 2 s unverwundbar (blinkt)
  countdownMs: 900, // pro Zahl
  hitFlashFrames: 2,
  /** Sudden Death: letzte Sekunden der Zeitbegrenzung (nur wenn das Limit länger als suddenMinLimit ist) */
  suddenSecs: 60,
  suddenMinLimit: 90,
  suddenPct: 200,
} as const;

export interface MoveDef {
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  /** Winkel in Grad, 0 = nach vorn, 90 = nach oben, -90 = nach unten */
  angle: number;
  kbBase: number;
  kbGrowth: number;
  /** Hitbox relativ zu den Füßen (x nach vorn, y nach oben negativ) */
  hitbox: { x: number; y: number; w: number; h: number };
}

/** Grundwerte der Moves. Figuren skalieren Schaden/Knockback über `damage`/`knockback`. */
export const MOVES = {
  jab: { startup: 3, active: 3, recovery: 9, damage: 4, angle: 32, kbBase: 1.8, kbGrowth: 0.55, hitbox: { x: 3, y: -15, w: 13, h: 8 } },
  up: { startup: 5, active: 5, recovery: 15, damage: 8, angle: 86, kbBase: 3.2, kbGrowth: 1.45, hitbox: { x: -5, y: -30, w: 15, h: 16 } },
  sweep: { startup: 5, active: 4, recovery: 13, damage: 7, angle: 18, kbBase: 2.6, kbGrowth: 1.0, hitbox: { x: -15, y: -6, w: 30, h: 7 } },
  stomp: { startup: 7, active: 6, recovery: 14, damage: 10, angle: -80, kbBase: 2.6, kbGrowth: 1.0, hitbox: { x: -6, y: -5, w: 12, h: 10 } },
  smash: { startup: 8, active: 4, recovery: 22, damage: 14, angle: 38, kbBase: 3.0, kbGrowth: 1.0, hitbox: { x: 3, y: -17, w: 17, h: 13 } },
  special: { startup: 9, active: 1, recovery: 14, damage: 0, angle: 0, kbBase: 0, kbGrowth: 0, hitbox: { x: 0, y: 0, w: 0, h: 0 } },
  recovery: { startup: 3, active: 16, recovery: 6, damage: 5, angle: 80, kbBase: 2.4, kbGrowth: 0.7, hitbox: { x: -7, y: -22, w: 14, h: 22 } },
  // --- Luftangriffe ---
  nair: { startup: 4, active: 8, recovery: 10, damage: 6, angle: 40, kbBase: 2.0, kbGrowth: 0.7, hitbox: { x: -11, y: -20, w: 22, h: 20 } },
  fair: { startup: 6, active: 4, recovery: 14, damage: 9, angle: 35, kbBase: 2.6, kbGrowth: 1.0, hitbox: { x: 3, y: -17, w: 15, h: 12 } },
  bair: { startup: 6, active: 4, recovery: 13, damage: 10, angle: 145, kbBase: 2.8, kbGrowth: 1.05, hitbox: { x: -18, y: -16, w: 14, h: 11 } },
  uair: { startup: 4, active: 5, recovery: 11, damage: 7, angle: 85, kbBase: 2.4, kbGrowth: 0.9, hitbox: { x: -9, y: -30, w: 18, h: 13 } },
  // --- Smash nach oben / unten (aufladbar) ---
  usmash: { startup: 9, active: 5, recovery: 24, damage: 15, angle: 88, kbBase: 3.0, kbGrowth: 1.05, hitbox: { x: -9, y: -34, w: 18, h: 20 } },
  dsmash: { startup: 8, active: 5, recovery: 24, damage: 13, angle: 25, kbBase: 2.8, kbGrowth: 1.0, hitbox: { x: -19, y: -7, w: 38, h: 8 } },
  // --- Spezial seitlich: Vorstoß ---
  sspecial: { startup: 8, active: 10, recovery: 14, damage: 8, angle: 30, kbBase: 2.6, kbGrowth: 0.8, hitbox: { x: 2, y: -16, w: 14, h: 13 } },
  // --- Spezial unten: Pfütze (macht selbst keinen Schaden) ---
  dspecial: { startup: 10, active: 1, recovery: 16, damage: 0, angle: 0, kbBase: 0, kbGrowth: 0, hitbox: { x: 0, y: 0, w: 0, h: 0 } },
  // --- Griff (Schild + Angriff) und Kantenangriff ---
  grab: { startup: 6, active: 3, recovery: 22, damage: 0, angle: 0, kbBase: 0, kbGrowth: 0, hitbox: { x: 3, y: -15, w: 12, h: 10 } },
  ledgeatk: { startup: 8, active: 4, recovery: 16, damage: 7, angle: 30, kbBase: 2.4, kbGrowth: 0.6, hitbox: { x: 0, y: -14, w: 18, h: 12 } },
  // --- Final Smash (Wert der Flut steht bei PROJECTILES.flut) ---
  final: { startup: 30, active: 1, recovery: 30, damage: 0, angle: 0, kbBase: 0, kbGrowth: 0, hitbox: { x: 0, y: 0, w: 0, h: 0 } },
} satisfies Record<string, MoveDef>;

export type MoveId = keyof typeof MOVES;

export const SMASH = {
  holdToCharge: 7, // Frames gedrückt halten, bevor Aufladen beginnt (sonst normaler Schlag)
  maxCharge: 60, // ≈ 1 s
  maxMult: 1.5, // Schaden & Knockback bei voller Ladung
} as const;

export interface ProjectileDef {
  speed: number;
  damage: number;
  angle: number;
  kbBase: number;
  kbGrowth: number;
  life: number;
  w: number;
  h: number;
  gravity?: number;
  /** Bumerang: kehrt nach `life/2` um */
  returns?: boolean;
  launchVy?: number;
  cooldown: number;
  /** Zerplatzt an Boden/Wand und hinterlässt Flecken */
  splat?: boolean;
  /** Durchdringt Figuren (trifft jede nur einmal) */
  pierce?: boolean;
}

export const PROJECTILES: Record<string, ProjectileDef> = {
  feuerball: { speed: 3.4, damage: 6, angle: 30, kbBase: 2.0, kbGrowth: 0.5, life: 80, w: 8, h: 8, cooldown: 30 },
  wurfstern: { speed: 5.2, damage: 3, angle: 20, kbBase: 1.4, kbGrowth: 0.3, life: 50, w: 6, h: 6, cooldown: 18 },
  stein: { speed: 2.6, damage: 11, angle: 40, kbBase: 3.0, kbGrowth: 0.9, life: 110, w: 9, h: 9, gravity: 0.16, launchVy: -3.2, cooldown: 50 },
  strahl: { speed: 7.5, damage: 5, angle: 10, kbBase: 1.6, kbGrowth: 0.45, life: 45, w: 16, h: 4, cooldown: 36 },
  hotdog: { speed: 3.0, damage: 7, angle: 35, kbBase: 2.2, kbGrowth: 0.6, life: 90, w: 12, h: 6, gravity: 0.1, launchVy: -1.6, cooldown: 34, splat: true },
  // Final Smash „Ketchup-Flut“: Welle über die ganze Höhe
  flut: { speed: 4.2, damage: 24, angle: 38, kbBase: 5.5, kbGrowth: 1.3, life: 150, w: 40, h: 300, cooldown: 0, pierce: true },
  // geworfene Senfflasche (Item)
  senf: { speed: 5.0, damage: 10, angle: 35, kbBase: 3.0, kbGrowth: 0.9, life: 80, w: 8, h: 10, gravity: 0.12, launchVy: -1.8, cooldown: 0, splat: true },
  bumerang: { speed: 4.2, damage: 5, angle: 45, kbBase: 1.8, kbGrowth: 0.5, life: 70, w: 8, h: 8, returns: true, cooldown: 40 },
};

export interface RecoveryDef {
  /** Start-Geschwindigkeit */
  vx: number;
  vy: number;
  /** Lenkbar über den Joystick (x) */
  steer: number;
  /** Diagonal: Richtung folgt dem Joystick */
  diagonal?: boolean;
  /** Mehrfach-Treffer alle n Frames */
  multiHit?: number;
}

export const RECOVERIES: Record<string, RecoveryDef> = {
  rakete: { vx: 0, vy: -5.6, steer: 0.9 },
  diagonal: { vx: 3.4, vy: -4.9, steer: 0.3, diagonal: true },
  wirbel: { vx: 0, vy: -4.6, steer: 1.6, multiHit: 5 },
  sprung: { vx: 0, vy: -6.2, steer: 0.6 },
};

/** Waffe einer Figur: Name für die Darstellung + Änderungen an den Nahkampf-Moves */
export interface WeaponDef {
  kind: string;
  moves?: Partial<Record<'jab' | 'up' | 'sweep' | 'smash' | 'stomp', Partial<Omit<MoveDef, 'hitbox'>> & { hitbox?: Partial<MoveDef['hitbox']> }>>;
}

/** Flecken (Ketchup/Gurke) */
export const STAINS = {
  life: 1200, // Frames (20 s)
  max: 60,
} as const;

/** Spritzer bei Treffern: Blut (gedämpftes Rot), Ketchup oder aus */
export type SplatterMode = 'blood' | 'ketchup' | 'off';
export const SPLATTER_MODES: readonly SplatterMode[] = ['blood', 'ketchup', 'off'];

/** Risse in Plattformen (nur Optik) */
export const CRACKS = {
  life: 420, // Frames (7 s) – jeder neue Schlag auf die Stelle setzt die Zeit zurück
  max: 12,
  merge: 7, // Welt-Pixel: so nah = dieselbe Stelle → Riss wächst
  maxLevel: 4,
  wallSlam: 4, // Rückstoß-Tempo (Welt-Pixel/Frame), ab dem ein Aufprall an der Wand reißt
} as const;

/** Eine Figur aus character.json (alle Werte optional bis auf id/name). */
export interface CharacterStats {
  id: string;
  name: string;
  archetype?: string;
  weight: number;
  runSpeed: number;
  airSpeed: number;
  jumpHeight: number;
  doubleJumpHeight: number;
  fallSpeed: number;
  damage: number;
  knockback: number;
  projectile: string;
  recovery: string;
  weapon?: WeaponDef;
  /** Final-Smash-Art (bisher nur „flut“) */
  final?: string;
}

export const DEFAULT_STATS: Omit<CharacterStats, 'id' | 'name'> = {
  weight: 100,
  runSpeed: 2.3,
  airSpeed: 1.8,
  jumpHeight: 50,
  doubleJumpHeight: 44,
  fallSpeed: 1,
  damage: 1,
  knockback: 1,
  projectile: 'feuerball',
  recovery: 'rakete',
};

/** Schild: hält Treffer ab, schrumpft beim Halten, bricht bei 0 → betäubt */
export const SHIELD = {
  max: 50,
  drain: 0.18, // pro Frame beim Halten
  regen: 0.12, // pro Frame, wenn nicht gehalten
  dmgMult: 0.8, // Schaden am Schild = Trefferschaden × Faktor
  stunBreak: 150, // Frames betäubt nach Schildbruch
  stunPerDmg: 0.6, // Blockstun-Frames pro Schaden
  pushPerDmg: 0.12, // Rückstoß beim Blocken
  dropLag: 7, // Frames nach dem Loslassen
} as const;

/** Ausweichen: unverwundbare Frames (from–to), Gesamtdauer, Weg */
export const DODGE = {
  roll: { total: 28, from: 4, to: 18, dist: 30 },
  spot: { total: 22, from: 3, to: 16 },
  air: { total: 34, from: 3, to: 26, speed: 3.2 },
  tech: 20, // Fenster: Schild so kurz vor dem Aufprall → abrollen
} as const;

/** Griff und Würfe */
export const GRAB = {
  hold: 90, // so lange hält man maximal
  pummelDmg: 1.5,
  pummelCd: 14,
  throws: {
    fthrow: { damage: 8, angle: 40, kbBase: 3.0, kbGrowth: 0.9 },
    bthrow: { damage: 10, angle: 140, kbBase: 3.2, kbGrowth: 1.0 },
    uthrow: { damage: 7, angle: 90, kbBase: 3.2, kbGrowth: 0.85 },
    dthrow: { damage: 6, angle: 70, kbBase: 2.2, kbGrowth: 0.5 },
  },
} as const;

/** DI: Richtung beim Treffer dreht die Flugbahn um höchstens so viel Grad */
export const DI_MAX_DEG = 16;

/** Final Smash: Leiste füllt sich durch ausgeteilten und eingesteckten Schaden */
export const FINAL = {
  max: 100,
  perDealt: 0.7,
  perTaken: 0.35,
} as const;

/** Items: Kisten fallen vom Himmel */
export const ITEMS = {
  firstAt: 600, // Frames bis zur ersten Kiste
  every: 720, // dann alle 12 s
  max: 2, // höchstens so viele gleichzeitig
  heal: 25, // Burger heilt so viel Prozent
  life: 1200, // liegt 20 s
} as const;

/** Wiedereinstieg auf einer schwebenden Plattform */
export const REVIVAL = {
  frames: 150, // max. so lange auf der Plattform
  lift: 34, // so weit über dem Spawn
} as const;

/** Pfütze (Spezial unten) */
export const PUDDLE = {
  life: 420,
  w: 22,
  trip: 40, // Frames ausgerutscht
  max: 3, // pro Spieler
} as const;

export type GameMode = 'stock' | 'time' | 'invasion';
export type BotKind = 'stand' | 'jump' | 'cpu';

export const NET = {
  heartbeatMs: 250,
  statusHz: 10,
  disconnectGraceMs: 60_000, // so lange bleibt ein getrennter Spieler in der Lobby
  hostGraceMs: 120_000, // so lange bleibt der Host-Platz für die getrennte Regie reserviert
} as const;
