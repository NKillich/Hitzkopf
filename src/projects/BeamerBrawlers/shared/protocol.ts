import type { BotKind, Feel, GameMode, SplatterMode } from './config';
import type { HudSettings } from './hud';
import type { MapData } from './map';
import type { InvasionSettings } from './invasion';

export type Phase = 'lobby' | 'editor' | 'test' | 'countdown' | 'game' | 'results';

export interface PlayerInfo {
  id: string;
  name: string;
  /** Farb-Slot 0..3 (P1..P4) */
  slot: number;
  figure: string;
  ready: boolean;
  connected: boolean;
  /** Computer-Spieler: stand = Dummy steht, jump = Dummy springt, cpu = einfacher Gegner */
  bot?: BotKind;
}

export interface Settings {
  lives: number;
  /** Sekunden, 0 = aus */
  timeLimit: number;
  /** Plattformen im Spiel als feine Linie zeigen */
  showPlatforms: boolean;
  /** Kalibrier-Rahmen und Gitter im Editor */
  calibration: boolean;
  /** Abweichungen vom Standard-„Feel“ (Regie-Schieberegler) */
  feel: Partial<Feel>;
  /** Größe und Position der Prozent-/Leben-Anzeigen */
  hud: HudSettings;
  /** Sudden Death in der letzten Minute (nur mit Zeitlimit über 90 s) */
  suddenDeath: boolean;
  /** Spritzer bei Treffern */
  splatter: SplatterMode;
  /** Leben oder Zeit mit Punkten (K.O. +1, Absturz −1) */
  mode: GameMode;
  /** 2 gegen 2 (Team = Farb-Slot gerade/ungerade) */
  teams: boolean;
  /** Treffer gegen das eigene Team */
  friendlyFire: boolean;
  items: boolean;
  finalSmash: boolean;
  /** Modus Invasion: Wellen, Schwierigkeit, Gegnermenge, Bauen, Kern */
  invasion: InvasionSettings;
}

export interface ResultRow {
  id: string;
  place: number;
  kos: number;
  damage: number;
  falls: number;
  /** Invasion: geschaffte Wellen, gewonnen? */
  wave?: number;
  won?: boolean;
}

export interface RoomState {
  code: string;
  phase: Phase;
  hostId: string | null;
  players: PlayerInfo[];
  settings: Settings;
  map: MapData;
  results: ResultRow[] | null;
  displayConnected: boolean;
  joinUrl: string;
  lanUrls: string[];
  paused: boolean;
  /** Ist die Regie (Host) gerade verbunden? */
  regie: boolean;
  /** Hat der Raum einen Host (auch wenn er gerade kurz weg ist)? Sonst zeigt der Beamer den Start-QR. */
  regieClaimed: boolean;
}

/** Live-Status eines Spielers während des Matches (Display → Handys). */
export interface FighterStatus {
  id: string;
  pct: number;
  stocks: number;
  /** ok = im Spiel, ko = wartet auf Respawn, out = ausgeschieden */
  state: 'ok' | 'ko' | 'out';
  respawnIn: number;
  /** Punkte im Zeit-Modus */
  score?: number;
  /** Final Smash bereit */
  final?: boolean;
  /** Invasion: Lebenspunkte, liegt am Boden */
  hp?: number;
  maxHp?: number;
  down?: boolean;
  inv?: InvStatus;
}

/** Invasion-Zustand für das Handy (Hinweise, Karten) */
export interface InvStatus {
  phase: 'warn' | 'wave' | 'cleared' | 'pick' | 'build' | 'over';
  wave: number;
  /** Kartenwahl: Karten, markierte Karte, gewählte Karte (Index, sobald gewählt) */
  pick?: { cards: { name: string; text: string; rarity: string; kind: string }[]; sel: number; chosen: number | null };
  build?: { kind: string; corner: number };
  secs: number;
}

export interface EditorSelection {
  line: string | null;
  /** 'a' | 'b' = Endpunkt, null = ganze Linie */
  point: 'a' | 'b' | null;
  spawn: number | null;
  all: boolean;
  /** ausgewählter Kasten und ggf. dessen Anfasser (tl, t, tr, l, r, bl, b, br) */
  box?: string | null;
  handle?: string | null;
  /** ausgewählte Gefahr: 'lava' oder die id einer Säge/Turbine/eines Portals, ggf. Endpunkt */
  haz?: string | null;
  hpt?: 'a' | 'b' | null;
}

/** Kompakter Input: [x, y, Buttons]. x/y = -100..100, Buttons als Bitmaske. */
export type InputPacket = [number, number, number];

/** DPAD = Eingabe kommt von Tasten (Steuerkreuz/Tastatur): Richtung ist digital (Gehen, dann Rennen) */
export const BTN = { JUMP: 1, ATTACK: 2, SPECIAL: 4, DPAD: 8, SHIELD: 16 } as const;

/** Spieler-ID der Testfigur, die die Regie per Tastatur steuert */
export const REGIE_FIGHTER = 'regie';

export type HostCommand =
  | { type: 'start' }
  | { type: 'test' }
  | { type: 'testEnd' }
  | { type: 'again' }
  | { type: 'lobby' }
  | { type: 'pause' }
  | { type: 'editor'; open: boolean }
  | { type: 'kick'; id: string }
  | { type: 'bot'; kind: BotKind }
  | { type: 'resetPct' }
  /** Spiel beenden: alle trennen, Host frei, Beamer zeigt wieder den Start-QR */
  | { type: 'end' }
  /** Eigener Spieler der Regie (Host spielt mit), null = nicht mehr */
  | { type: 'me'; id: string | null };

export interface MapListEntry {
  name: string;
  file: string;
  lines: number;
  updated: number;
}

export const PLAYER_COLORS = [
  { main: '#3D7BFF', shadow: '#1B3F9E', name: 'Blau', symbol: 'circle' },
  { main: '#FF7A1A', shadow: '#9A3E00', name: 'Orange', symbol: 'triangle' },
  { main: '#FFE14D', shadow: '#9A7E00', name: 'Gelb', symbol: 'square' },
  { main: '#6FF2FF', shadow: '#16838F', name: 'Cyan', symbol: 'diamond' },
] as const;

/** Schadensrampe aus dem Design-System */
export function damageColor(pct: number): string {
  if (pct >= 120) return '#FF2E2E';
  if (pct >= 90) return '#FF5A3D';
  if (pct >= 60) return '#FF9A4D';
  if (pct >= 30) return '#FFD9A8';
  return '#FFFFFF';
}

/** Teamfarben (Team = Slot % 2) */
export const TEAM_COLORS = ['#FF3B3B', '#3D7BFF'] as const;
export const TEAM_NAMES = ['ROT', 'BLAU'] as const;

export const UI = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#FF3B3B',
  redDark: '#8A1020',
  pink: '#FF3DA5',
  ink: '#0B0B12',
  panel: '#171725',
  line: '#2A2A3D',
  text: '#F4F1E8',
  muted: '#A0A0C0',
} as const;
