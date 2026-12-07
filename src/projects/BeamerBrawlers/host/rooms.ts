import { NET, RULES, SPLATTER_MODES, sanitizeFeel, type BotKind } from '../shared/config';
import { DEFAULT_HUD, sanitizeHud } from '../shared/hud';
import { INV_DEFAULTS, sanitizeInvasion } from '../shared/invasion';
import { demoMap, sanitizeMap, type MapData } from '../shared/map';
import type { HostCommand, Phase, PlayerInfo, ResultRow, RoomState, Settings } from '../shared/protocol';

// Ohne Zeichen, die in der Pixelschrift verwechselbar sind (B/8, Z/2, S/5, O/0, I/1)
const CODE_CHARS = 'ACDEFGHJKLMNPQRTUVWXY34679';
export const MAX_PLAYERS = 4;

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export type JoinResult = { ok: true; player: PlayerInfo } | { ok: false; error: string };

/**
 * Zustand eines Raums (ein Beamer + bis zu 4 Handys). Rein logisch, ohne Sockets –
 * damit testbar. Änderungen meldet der Raum über `onChange`.
 */
export class Room {
  phase: Phase = 'lobby';
  /** Eigener Spieler des Hosts, wenn er mitspielt (meldet die Regie per `cmd me`). Nur für Anzeige/Krone – Rechte hat nur die Regie. */
  hostId: string | null = null;
  /** Regie (Host-Handy oder -Laptop): Kennung + ob gerade verbunden. regieId ≠ null = Platz vergeben. */
  regieId: string | null = null;
  regieConnected = false;
  players: PlayerInfo[] = [];
  settings: Settings = { lives: RULES.defaultLives, timeLimit: 0, showPlatforms: false, calibration: false, feel: {}, hud: { ...DEFAULT_HUD, pos: [null, null, null, null] }, suddenDeath: true, splatter: 'blood', mode: 'stock', teams: false, friendlyFire: false, items: false, finalSmash: true, invasion: { ...INV_DEFAULTS } };
  map: MapData = demoMap();
  results: ResultRow[] | null = null;
  displayConnected = false;
  paused = false;
  joinUrl = '';
  lanUrls: string[] = [];
  private removeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    public code: string,
    private onChange: () => void,
    private figures: () => string[],
    /** Anzeigename einer Figur – Spieler haben keinen eigenen Namen, sie heißen wie ihre Figur */
    private nameOf: (figureId: string) => string = (id) => id.toUpperCase(),
  ) {}

  state(): RoomState {
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      regie: this.regieConnected,
      regieClaimed: this.regieId !== null,
      players: this.players,
      settings: this.settings,
      map: this.map,
      results: this.results,
      displayConnected: this.displayConnected,
      joinUrl: this.joinUrl,
      lanUrls: this.lanUrls,
      paused: this.paused,
    };
  }

  get(id: string) {
    return this.players.find((p) => p.id === id);
  }

  freeSlot(): number {
    for (let s = 0; s < MAX_PLAYERS; s++) if (!this.players.some((p) => p.slot === s)) return s;
    return -1;
  }

  join(id: string | undefined, name: string): JoinResult {
    const clean = cleanName(name);
    const existing = id ? this.get(id) : undefined;
    if (existing) {
      this.fixFigures();
      existing.connected = true;
      if (clean) existing.name = clean;
      else existing.name = this.nameOf(existing.figure) || existing.name;
      const t = this.removeTimers.get(existing.id);
      if (t) clearTimeout(t);
      this.removeTimers.delete(existing.id);
      this.onChange();
      return { ok: true, player: existing };
    }
    const slot = this.freeSlot();
    if (slot < 0) return { ok: false, error: 'Der Raum ist voll (4 Spieler).' };
    const figs = this.figures();
    const used = new Set(this.players.map((p) => p.figure));
    const figure = figs.find((f) => !used.has(f)) ?? figs[0] ?? 'ketchupkid';
    const player: PlayerInfo = {
      id: id && /^[a-z0-9]{6,20}$/.test(id) ? id : randomId(),
      name: clean || this.nameOf(figure) || 'Spieler ' + (slot + 1),
      slot,
      figure,
      ready: false,
      connected: true,
    };
    this.players.push(player);
    this.players.sort((a, b) => a.slot - b.slot);
    this.onChange();
    return { ok: true, player };
  }

  /** Figuren, die es nicht (mehr) gibt (z. B. abgeschaltetes Ketchup Kid in einer gespeicherten Lobby), durch freie ersetzen */
  fixFigures() {
    const figs = this.figures();
    if (!figs.length) return;
    for (const p of this.players) {
      if (figs.includes(p.figure)) continue;
      const used = new Set(this.players.map((q) => q.figure));
      p.figure = figs.find((f) => !used.has(f)) ?? figs[0];
      if (!p.bot) p.name = this.nameOf(p.figure) || p.name;
    }
  }

  disconnect(id: string) {
    const p = this.get(id);
    if (!p) return;
    p.connected = false;
    if (this.phase === 'lobby' || this.phase === 'editor') {
      const t = setTimeout(() => this.remove(id), NET.disconnectGraceMs);
      this.removeTimers.set(id, t);
    }
    this.onChange();
  }

  remove(id: string) {
    this.players = this.players.filter((p) => p.id !== id);
    this.removeTimers.delete(id);
    if (this.hostId === id) this.hostId = null;
    this.onChange();
  }

  /** Host-Rechte hat nur die verbundene Regie (wer den Start-QR zuerst gescannt hat). Handys nie. */
  isHost(id: string) {
    return this.regieConnected && id === this.regieId;
  }

  /** Host-Platz freigeben (Host zu lange weg oder Spiel beendet) – der Beamer zeigt wieder den Start-QR. */
  release() {
    this.regieId = null;
    this.regieConnected = false;
    if (this.phase === 'editor' || this.phase === 'test' || this.phase === 'results') this.phase = 'lobby';
    this.onChange();
  }

  /** Spiel beenden: alle Spieler raus, Host frei, zurück zur Lobby (Map und Beamer-Einstellungen bleiben). */
  endGame() {
    for (const t of this.removeTimers.values()) clearTimeout(t);
    this.removeTimers.clear();
    this.players = [];
    this.hostId = null;
    this.results = null;
    this.paused = false;
    this.phase = 'lobby';
    this.release();
  }

  setRegie(id: string | null, connected: boolean) {
    this.regieId = id;
    this.regieConnected = connected;
    this.onChange();
  }

  /** Computer-Spieler hinzufügen (Dummy oder CPU) – belegt einen freien Farb-Slot */
  addBot(kind: BotKind): boolean {
    const slot = this.freeSlot();
    if (slot < 0) return false;
    const figs = this.figures();
    const figure = figs[0] ?? 'ketchupkid';
    const n = this.players.filter((p) => p.bot === kind).length + 1;
    const label = kind === 'cpu' ? 'CPU' : 'DUMMY';
    this.players.push({ id: 'bot' + randomId(), name: `${label} ${n}`, slot, figure, ready: true, connected: true, bot: kind });
    this.players.sort((a, b) => a.slot - b.slot);
    this.onChange();
    return true;
  }

  /** Spieler entfernen (Regie) */
  kick(id: string) {
    if (!this.get(id)) return;
    this.remove(id);
  }

  profile(id: string, data: Partial<Pick<PlayerInfo, 'slot' | 'figure' | 'ready'>>) {
    const p = this.get(id);
    if (!p) return;
    if (typeof data.slot === 'number' && data.slot >= 0 && data.slot < MAX_PLAYERS) {
      const other = this.players.find((q) => q.slot === data.slot && q.id !== id);
      if (!other) p.slot = data.slot;
      this.players.sort((a, b) => a.slot - b.slot);
    }
    if (typeof data.figure === 'string' && this.figures().includes(data.figure)) {
      p.figure = data.figure;
      p.name = this.nameOf(data.figure) || p.name; // der Name folgt der Figur
    }
    if (typeof data.ready === 'boolean') p.ready = data.ready;
    this.onChange();
  }

  updateSettings(data: Partial<Settings>) {
    const s = this.settings;
    if (typeof data.lives === 'number') s.lives = Math.max(RULES.minLives, Math.min(RULES.maxLives, Math.round(data.lives)));
    if (typeof data.timeLimit === 'number' && (RULES.timeLimits as readonly number[]).includes(data.timeLimit)) s.timeLimit = data.timeLimit;
    if (typeof data.showPlatforms === 'boolean') s.showPlatforms = data.showPlatforms;
    if (typeof data.calibration === 'boolean') s.calibration = data.calibration;
    if (data.hud !== undefined) s.hud = sanitizeHud(data.hud);
    if (typeof data.suddenDeath === 'boolean') s.suddenDeath = data.suddenDeath;
    if (typeof data.splatter === 'string' && (SPLATTER_MODES as readonly string[]).includes(data.splatter)) s.splatter = data.splatter;
    if (data.mode === 'stock' || data.mode === 'time' || data.mode === 'invasion') s.mode = data.mode;
    if (data.invasion !== undefined) s.invasion = sanitizeInvasion({ ...s.invasion, ...(data.invasion as object) }, s.invasion);
    if (typeof data.teams === 'boolean') s.teams = data.teams;
    if (typeof data.friendlyFire === 'boolean') s.friendlyFire = data.friendlyFire;
    if (typeof data.items === 'boolean') s.items = data.items;
    if (typeof data.finalSmash === 'boolean') s.finalSmash = data.finalSmash;
    if (data.feel !== undefined) s.feel = data.feel === null ? {} : sanitizeFeel(data.feel);
    this.onChange();
  }

  setMap(raw: unknown, notify = true): boolean {
    const m = sanitizeMap(raw);
    if (!m) return false;
    this.map = m;
    if (notify) this.onChange();
    return true;
  }

  activePlayers() {
    return this.players.filter((p) => p.connected);
  }

  canStart(): { ok: boolean; reason?: string } {
    const act = this.activePlayers();
    if (!this.displayConnected) return { ok: false, reason: 'Beamer-Seite ist nicht verbunden.' };
    if (act.length < 1) return { ok: false, reason: 'Keine Spieler.' };
    const notReady = act.filter((p) => !p.ready);
    if (notReady.length) return { ok: false, reason: `Warte auf ${notReady.map((p) => p.name).join(', ')}` };
    return { ok: true };
  }

  /** Gibt zurück, ob der Befehl an den Beamer weitergereicht werden soll. */
  command(cmd: HostCommand): boolean {
    switch (cmd.type) {
      case 'editor':
        if (cmd.open && (this.phase === 'lobby' || this.phase === 'results')) this.phase = 'editor';
        else if (!cmd.open && (this.phase === 'editor' || this.phase === 'test')) this.phase = 'lobby';
        else return false;
        break;
      case 'test':
        if (this.phase !== 'editor' && this.phase !== 'lobby') return false;
        this.phase = 'test';
        break;
      case 'testEnd':
        if (this.phase !== 'test') return false;
        this.phase = 'editor';
        break;
      case 'start':
      case 'again':
        if (!['lobby', 'results', 'editor', 'test'].includes(this.phase)) return false;
        if (!this.canStart().ok) return false;
        this.phase = 'countdown';
        this.results = null;
        this.paused = false;
        break;
      case 'lobby':
        this.phase = 'lobby';
        this.paused = false;
        break;
      case 'kick':
        this.kick(cmd.id);
        return false;
      case 'bot':
        if (cmd.kind !== 'stand' && cmd.kind !== 'jump' && cmd.kind !== 'cpu') return false;
        this.addBot(cmd.kind);
        return false;
      case 'me':
        // Regie meldet ihren eigenen Spieler (Host spielt mit) – null = spielt nicht mehr mit
        this.hostId = cmd.id && this.get(cmd.id) ? cmd.id : null;
        this.onChange();
        return false;
      case 'resetPct':
        return true; // nur an den Beamer weiterreichen
      case 'pause':
        if (this.phase !== 'game') return false;
        this.paused = !this.paused;
        break;
    }
    this.onChange();
    return true;
  }

  /** Vom Beamer gemeldete Phasenwechsel (Countdown fertig, Spiel vorbei). */
  displayPhase(phase: Phase, results?: ResultRow[]) {
    if (phase === 'game' && this.phase === 'countdown') this.phase = 'game';
    else if (phase === 'results' && this.phase === 'game') {
      this.phase = 'results';
      this.results = results ?? [];
      this.paused = false;
    } else return;
    this.onChange();
  }

  dispose() {
    for (const t of this.removeTimers.values()) clearTimeout(t);
  }
}

function cleanName(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .trim()
    .slice(0, 10)
    .toUpperCase();
}
