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
} as const;

/** Knockback = Basis + (Prozent × Schaden × Wachstum) / Gewicht  (Gewicht 100 = normal). */
export const KB = {
  growth: 0.36,
  hitstunPerKb: 3.6, // Hitstun-Frames pro Knockback-Einheit
  decay: 0.12, // Knockback-Geschwindigkeit verfällt pro Frame um diesen Wert
  hitstunGravity: 0.55, // Schwerkraft-Faktor während Hitstun
  hitlagBase: 3,
  hitlagPerDamage: 0.45,
  hitlagMax: 14,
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
}

export const PROJECTILES: Record<string, ProjectileDef> = {
  feuerball: { speed: 3.4, damage: 6, angle: 30, kbBase: 2.0, kbGrowth: 0.5, life: 80, w: 8, h: 8, cooldown: 30 },
  wurfstern: { speed: 5.2, damage: 3, angle: 20, kbBase: 1.4, kbGrowth: 0.3, life: 50, w: 6, h: 6, cooldown: 18 },
  stein: { speed: 2.6, damage: 11, angle: 40, kbBase: 3.0, kbGrowth: 0.9, life: 110, w: 9, h: 9, gravity: 0.16, launchVy: -3.2, cooldown: 50 },
  strahl: { speed: 7.5, damage: 5, angle: 10, kbBase: 1.6, kbGrowth: 0.45, life: 45, w: 16, h: 4, cooldown: 36 },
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

export const NET = {
  heartbeatMs: 250,
  statusHz: 10,
  disconnectGraceMs: 60_000, // so lange bleibt ein getrennter Spieler in der Lobby
} as const;
