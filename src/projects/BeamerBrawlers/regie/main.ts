import '../common/base.css';
import './regie.css';
import { FEEL_DEFAULTS, FEEL_LIMITS, FEEL_PRESETS, RULES, type Feel, type FeelNumbers, type FeelPresetId } from '../shared/config';
import { analyzeMap, GUIDE, unitH, type Analysis } from '../shared/analyze';
import { handlePos, HANDLES, moveBox, resizeBox, type Handle } from '../shared/boxes';
import { HAZ_LIMITS, MAX_FANS, MAX_PORTALS, MAX_SAWS, type Fan, type FanDir, type LavaRise, type Portal, type Saw } from '../shared/hazards';
import { DEFAULT_GEN, GENERATOR_ENABLED, generate, TEMPLATES, withoutGenerated, type GenOptions } from '../shared/generate';
import { applyHudPreset, DEFAULT_HUD, HUD_BASE, HUD_PRESETS, HUD_SCALE, hudRects, sanitizeHud, type HudPreset, type HudSettings } from '../shared/hud';
import { demoMap, emptyMap, MAX_BOXES, MAX_SPAWNS, resolveSpawns, SCALE_STEPS, toSegments, type MapBox, type MapData, type NPoint } from '../shared/map';
import { BTN, PLAYER_COLORS, REGIE_FIGHTER, TEAM_COLORS, TEAM_NAMES, damageColor, type EditorSelection, type FighterStatus, type InputPacket, type MapListEntry, type PlayerInfo, type RoomState } from '../shared/protocol';
import { figureImage, loadCharacters, type CharacterData } from '../common/figure';
import { icon, type IconName } from '../common/icons';
import { esc, newPlayerId, save, store } from '../common/net';
import { INV_BUILD_SECS, INV_WAVES, type InvDiff, type InvHorde } from '../shared/invasion';
import { PeerClient } from '../net/client';
import type { SignalError } from '../net/signal';
import { fullscreenSupported, keepAwake, toggleFullscreen } from '../play/device';
import { controllerScreen, type CtrlMode } from '../play/controller';
import type { App, Screen } from '../play/types';

// =====================================================================
//  Regie (Host): mobile-first – Hauptgerät ist ein Handy im Querformat,
//  am Laptop (ab 1100 px) dasselbe Layout großzügiger. Map-Editor mit
//  Finger/Maus/Tastatur, Einstellungen, Spielerliste, Start/Pause.
//  Verbindet sich wie ein Handy per WebRTC mit dem Beamer und koppelt sich
//  per PIN (oder gespeichertem Schlüssel).
// =====================================================================

type Tool = 'select' | 'draw' | 'spawn' | 'haz' | 'del';
type DrawKind = 'line' | 'box';
type Tab = 'map' | 'runde' | 'beamer' | 'steuer';
const PX_W = 1920,
  PX_H = 1080;
const SNAP_DEG = 6;
const PRECISE = 0.25; // Shift beim Ziehen = Feinziehen

export interface RegieOptions {
  onBack: () => void;
  code: string | null;
  /** Mit diesem Code als Spieler beitreten (Host-Platz schon vergeben) */
  onPlay?: (code: string) => void;
}

export function start(root: HTMLElement, opts: RegieOptions): () => void {
  const pid = store<string | null>('bb_regie_pid', null) ?? newPlayerId();
  save('bb_regie_pid', pid);
  const client = new PeerClient(pid);
  let cred = store<{ code: string; token: string } | null>('bb_regie_cred', null);
  let st: RoomState | null = null;
  let paired = false;
  let pairError = '';
  let pairing = false;
  /** Code, bei dem der Host-Platz schon vergeben ist → „Als Spieler beitreten“ anbieten */
  let hostTaken = '';
  /** Hinweis oben auf dem Koppel-Bildschirm (z. B. „Spiel beendet“) */
  let pairNote = '';
  let chars: CharacterData[] = [];
  const status = new Map<string, FighterStatus>();
  let mapList: MapListEntry[] | null = null;
  let alive = true;
  let feelDrag = false;
  let gen: GenOptions = { ...DEFAULT_GEN, seed: 1 };
  let hudDraft: HudSettings | null = null;
  let boxPreview: { a: NPoint; b: NPoint } | null = null;
  let ana: Analysis | null = null;
  let anaKey = '';

  // Editor-Zustand
  let map: MapData = emptyMap();
  let sel: EditorSelection = { line: null, point: null, spawn: null, all: false, box: null, handle: null, haz: null, hpt: null };
  let tool: Tool = 'select';
  let snap = true;
  let zoom = 1,
    panX = 0,
    panY = 0;
  const undo: string[] = [];
  const redo: string[] = [];
  let drawKind: DrawKind = 'line';
  let tab: Tab = 'runde';
  const manualTab: Partial<Record<string, Tab>> = {};
  const storedTab = ((t: unknown): Tab | null => (t === 'map' || t === 'runde' || t === 'beamer' || t === 'steuer' ? t : null))(store('bb_regie_tab', null));
  let lastModeKey = '';
  let nudgeStep = 1;
  /** Ungespeicherte Map-Änderungen (für Rückfragen bei Leer/Laden) */
  let dirty = false;
  let lobbyHintAt = -1e9;
  /** Letzte Eingabe per Finger/Stift → größere Trefferflächen (≥ 44 px) */
  let touchMode = false;
  let hudFlashUntil = 0;

  root.innerHTML = `<div class="rg"></div>`;
  const shell = root.querySelector<HTMLElement>('.rg')!;

  loadCharacters().then((l) => {
    chars = l;
    renderSide();
  });

  // -------------------------------------------------------------------
  //  Verbindung + Koppeln
  // -------------------------------------------------------------------
  /** Koppeln: mit gespeichertem Schlüssel (Wiederverbinden) oder als erster Host (claim) */
  function pair(code: string) {
    pairing = true;
    pairError = '';
    hostTaken = '';
    renderPair();
    const doPair = () =>
      client.emit('regie:pair', { token: cred?.code === code ? cred.token : undefined, claim: true }, (r: { ok: boolean; error?: string; text?: string; token?: string; state?: RoomState }) => {
        pairing = false;
        if (!r.ok) {
          paired = false;
          if (cred?.code === code) {
            cred = null;
            save('bb_regie_cred', null);
          }
          if (r.error === 'HOST') hostTaken = code;
          pairError = r.text ?? r.error ?? 'Koppeln fehlgeschlagen.';
          client.close();
          renderPair();
          return;
        }
        pairNote = '';
        cred = { code, token: r.token! };
        save('bb_regie_cred', cred);
        paired = true;
        st = r.state!;
        map = structuredClone(st.map);
        buildMain();
      });
    pendingPair = doPair;
    if (client.connected) doPair();
    else client.connect(code);
  }
  let pendingPair: (() => void) | null = null;

  client.on('connect', () => pendingPair?.());
  client.on('connect_error', (err: SignalError) => {
    if (paired && err.kind !== 'NOROOM') return;
    pairing = false;
    paired = false;
    pendingPair = null;
    pairError =
      err.kind === 'NOROOM'
        ? 'Raum nicht gefunden. Läuft die Beamer-Seite noch?'
        : `Keine Verbindung zum Beamer. Gleiches WLAN? VPN aus?${err.detail ? ` (${err.detail})` : ''}`;
    renderPair();
  });
  client.on('disconnect', () => {
    if (paired) banner('Verbindung zum Beamer weg – verbinde neu …');
  });
  // Spiel beendet (hier oder an einem anderen Gerät): zurück zum Koppel-Bildschirm
  client.on('ended', () => {
    paired = false; // vor close(): sonst kommt „Verbindung weg“
    client.close();
    cred = null;
    save('bb_regie_cred', null);
    st = null;
    closeTestCtrl();
    closePlay();
    pairNote = 'Spiel beendet. Der Beamer zeigt wieder den Start-Code.';
    renderPair();
  });
  client.on('room', (s: RoomState) => {
    const prevPhase = st?.phase;
    st = s;
    if (prevPhase !== s.phase && (s.phase === 'countdown' || s.phase === 'lobby')) status.clear();
    if (paired) followPhase(prevPhase, s);
    // Die Map gehört der Regie (einziger Editor) – sie wird hier nicht vom Raumzustand überschrieben.
    if (paired) refresh();
  });
  client.on('status', (list: FighterStatus[]) => {
    for (const s of list) status.set(s.id, s);
    if (st && (st.phase === 'game' || st.phase === 'countdown')) renderStage();
  });

  // Automatisch mit gespeichertem Schlüssel koppeln
  const startCode = (opts.code ?? '').toUpperCase().slice(0, 4);
  // Start-QR am Beamer gescannt (#bb-regie/CODE) → sofort als Host melden
  if (cred && (!startCode || startCode === cred.code)) pair(cred.code);
  else if (startCode.length === 4) pair(startCode);
  else renderPair();

  function renderPair() {
    if (!alive) return;
    shell.className = 'rg';
    const code0 = hostTaken || startCode || cred?.code || '';
    shell.innerHTML = `<div class="rg-pair-wrap"><div class="rg-pair">
      <button type="button" class="bb-back px" data-back>${icon('back', 14, '#A0A0C0')}PARTY GAMES</button>
      <div class="rg-logo"><span class="a">BEAMER BRAWLERS</span><span class="b">SPIEL ERSTELLEN</span></div>
      ${pairNote ? `<div class="rg-note">${esc(pairNote)}</div>` : ''}
      <p class="rg-hint" style="font-size:14px">Am Beamer die Seite <b>…/Hitzkopf/#bb-beamer</b> öffnen. Dann den <b>Start-Code</b> am Beamer
        mit der Handy-Kamera scannen – oder den Code hier eingeben. Wer zuerst kommt, ist Host: Map, Regeln, Start. Mitspielen geht danach über „Als Spieler beitreten“.</p>
      <label class="rg-h" for="rg-code-in">CODE VOM BEAMER</label>
      <input id="rg-code-in" class="rg-input rg-big-in" data-code maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code0)}" aria-label="Code vom Beamer">
      ${pairError ? `<div class="rg-err">${esc(pairError)}</div>` : ''}
      ${
        hostTaken
          ? `<button type="button" class="rg-btn main" data-play style="min-height:56px;font-size:20px">${icon('phone', 16, '#0B0B12')}ALS SPIELER BEITRETEN</button>
             <button type="button" class="rg-btn" data-go>NOCHMAL VERSUCHEN</button>`
          : `<button type="button" class="rg-btn main" data-go style="min-height:56px;font-size:22px">${pairing ? 'VERBINDE …' : 'HOST WERDEN'}</button>`
      }
    </div></div>`;
    shell.querySelector('[data-back]')!.addEventListener('click', () => opts.onBack());
    const codeIn = shell.querySelector<HTMLInputElement>('[data-code]')!;
    const go = () => {
      const code = codeIn.value.trim().toUpperCase();
      if (code.length !== 4) return void ((pairError = 'Der Code hat 4 Zeichen.'), renderPair());
      pairNote = '';
      if (client.connected && cred?.code !== code) client.close();
      pair(code);
    };
    shell.querySelector('[data-go]')?.addEventListener('click', go);
    shell.querySelector('[data-play]')?.addEventListener('click', () => {
      const code = codeIn.value.trim().toUpperCase() || hostTaken;
      if (opts.onPlay) opts.onPlay(code);
      else location.hash = '#brawler/' + code;
    });
    codeIn.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    if (!pairing && !hostTaken) codeIn.focus();
  }

  // -------------------------------------------------------------------
  //  Hauptansicht: Kopfzeile, Werkzeugleiste, Zeichenfläche, Kontextbereich
  //  Handy quer = Hauptgerät; ab 1100 px Breite dasselbe Layout großzügiger (CSS).
  // -------------------------------------------------------------------
  let cv: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrap: HTMLElement | null = null;
  let stageEl: HTMLElement | null = null;
  let headEl: HTMLElement | null = null;
  let sideEl: HTMLElement | null = null;
  let railEl: HTMLElement | null = null;
  let mainEl: HTMLElement | null = null;
  let mode: 'editor' | 'stage' = 'editor';

  function buildMain() {
    if (!alive) return;
    shell.className = 'rg rg-app';
    shell.innerHTML = `
      <header class="rg-top" data-head></header>
      <nav class="rg-rail" data-rail aria-label="Werkzeuge"></nav>
      <main class="rg-main" data-main></main>
      <aside class="rg-ctx" data-side></aside>
      <div class="rg-rotate" role="alert">${icon('phone', 48, '#F4F1E8')}<div class="px" style="font-size:28px">HANDY DREHEN</div>
        <div class="rg-txt">Die Regie läuft im Querformat.</div></div>
      <div class="rg-toasts" data-toasts aria-live="polite"></div>`;
    headEl = shell.querySelector('[data-head]');
    sideEl = shell.querySelector('[data-side]');
    railEl = shell.querySelector('[data-rail]');
    mainEl = shell.querySelector('[data-main]');
    railEl!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-tool],[data-act]') as HTMLElement | null;
      if (!b) return;
      if (b.dataset.tool) setTool(b.dataset.tool as Tool);
      else action(b.dataset.act!);
    });
    mode = '' as 'editor';
    setupMobile();
    refresh();
  }

  function refresh() {
    if (!paired || !st || !headEl) return;
    reportMe();
    fixSel();
    followTab();
    const want: 'editor' | 'stage' = st.phase === 'game' || st.phase === 'countdown' || st.phase === 'results' ? 'stage' : 'editor';
    if (want !== mode) {
      mode = want;
      shell.classList.toggle('stage', mode === 'stage');
      if (mode === 'editor') buildEditor(mainEl!);
      else {
        mainEl!.innerHTML = `<div class="rg-center" data-stage></div>`;
        stageEl = mainEl!.querySelector('[data-stage]');
        cv = null;
        ctx = null;
        wrap = null;
      }
      renderRail();
    }
    renderHead();
    if (mode === 'stage') renderStage();
    else draw();
    renderSide();
    syncTestUi();
  }

  function phaseInfo(): { text: string; cls: string } {
    const s = st!;
    if (!s.displayConnected) return { text: '○ KEIN BEAMER', cls: 'off' };
    switch (s.phase) {
      case 'lobby':
        return { text: 'LOBBY', cls: '' };
      case 'editor':
        return { text: '● LIVE AN DER WAND', cls: 'live' };
      case 'test':
        return { text: 'TESTLAUF', cls: 'test' };
      case 'countdown':
        return { text: 'COUNTDOWN', cls: 'live' };
      case 'game':
        return { text: s.paused ? 'PAUSE' : '● SPIEL LÄUFT', cls: 'live' };
      default:
        return { text: 'ERGEBNIS', cls: '' };
    }
  }

  const iconBtn = (attr: string, ic: IconName, label: string, extra = '', size = 16, color = '#F4F1E8') =>
    `<button type="button" class="rg-btn icon" ${attr} aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon(ic, size, color)}</button>`;

  function renderHead() {
    const s = st!;
    const can = canStart();
    const inGame = s.phase === 'game' || s.phase === 'countdown';
    const ph = phaseInfo();
    const view = s.phase === 'lobby' ? 'lobby' : 'editor';
    headEl!.innerHTML = `
      ${iconBtn('data-back', 'back', 'Zur Startseite', '', 14, '#A0A0C0')}
      <div class="rg-title"><span class="rg-mapname" title="${esc(map.name)}">${esc(map.name)}</span>
        <span class="rg-code" title="Raumcode für die Handys">${esc(s.code)}</span></div>
      <span class="rg-grow"></span>
      <span class="rg-pill ${ph.cls}" role="status">${ph.text}</span>
      <span class="rg-grow"></span>
      <button type="button" class="rg-btn rg-play" data-playme title="Zum eigenen Controller (Host spielt mit)">${icon('phone', 14, '#0B0B12')}<span class="rg-play-t">${ownPlayer() ? 'SPIELEN' : 'MITSPIELEN'}</span></button>
      ${mode === 'editor' ? iconBtn('data-act="undo"', 'undo', 'Rückgängig (Strg+Z)', undo.length ? '' : 'disabled') + iconBtn('data-act="redo"', 'redo', 'Wiederholen (Strg+Y)', redo.length ? '' : 'disabled') : ''}
      ${
        inGame
          ? `<button type="button" class="rg-btn" data-cmd="pause">${icon('pause', 14, '#F4F1E8')}${s.paused ? 'WEITER' : 'PAUSE'}</button>
             <button type="button" class="rg-btn" data-cmd="lobby">ABBRECHEN</button>`
          : s.phase === 'results'
            ? `<button type="button" class="rg-btn" data-cmd="lobby">ZUR LOBBY</button>
               <button type="button" class="rg-btn main" data-cmd="again" ${can ? 'disabled' : ''}>${icon('play', 14, '#0B0B12')}NOCHMAL</button>`
            : `<div class="rg-seg" role="group" aria-label="Beamer zeigt">
                 <button type="button" data-view="lobby" class="${view === 'lobby' ? 'on' : ''}" aria-pressed="${view === 'lobby'}" title="Beamer zeigt die Lobby">LOBBY</button>
                 <button type="button" data-view="editor" class="${view === 'editor' ? 'on' : ''}" aria-pressed="${view === 'editor'}" title="Beamer zeigt die Map">MAP</button></div>
               <button type="button" class="rg-btn ${s.phase === 'test' ? 'pink' : ''}" data-cmd="${s.phase === 'test' ? 'testEnd' : 'test'}" title="${s.phase === 'test' ? 'Testlauf beenden (Esc)' : 'Testlauf: eine Testfigur an der Wand'}">${icon(s.phase === 'test' ? 'close' : 'play', 14, s.phase === 'test' ? '#000' : '#F4F1E8')}${s.phase === 'test' ? 'ENDE' : 'TEST'}</button>
               ${
                 ownOnlyWaiting()
                   ? `<button type="button" class="rg-btn main" data-playme title="Erst deine Figur wählen">${icon('phone', 14, '#0B0B12')}FIGUR WÄHLEN</button>`
                   : `<button type="button" class="rg-btn main" data-cmd="start" ${can ? 'disabled' : ''} title="${esc(can || 'Spiel starten')}">${icon('play', 14, '#0B0B12')}START</button>`
               }`
      }
      ${can && !inGame && !ownOnlyWaiting() ? `<span class="rg-why" role="note">${esc(can)}</span>` : ''}`;
    headEl!.querySelectorAll<HTMLElement>('[data-playme]').forEach((b) => b.addEventListener('click', () => void openPlay()));
    headEl!.querySelector('[data-back]')!.addEventListener('click', () => opts.onBack());
    headEl!.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => b.addEventListener('click', () => action(b.dataset.act!)));
    headEl!.querySelectorAll<HTMLElement>('[data-cmd]').forEach((b) =>
      b.addEventListener('click', () => {
        const type = b.dataset.cmd!;
        if (type === 'test') {
          // Ausdrücklich gewünscht: Testlauf zeigt die Map
          if (st!.phase === 'lobby') client.emit('cmd', { type: 'editor', open: true });
          pushLive();
        }
        client.emit('cmd', { type });
      }),
    );
    headEl!.querySelectorAll<HTMLElement>('[data-view]').forEach((b) =>
      b.addEventListener('click', () => showOnBeamer(b.dataset.view === 'editor')),
    );
  }

  /** Beamer-Modus wechseln – nur über die Knöpfe LOBBY/MAP (oder den Hinweis-Toast) */
  function showOnBeamer(mapView: boolean) {
    if (!st) return;
    if (mapView) {
      if (st.phase === 'test') client.emit('cmd', { type: 'testEnd' });
      else if (st.phase === 'lobby' || st.phase === 'results') {
        pushLive();
        client.emit('cmd', { type: 'editor', open: true });
      }
    } else if (st.phase === 'test') {
      client.emit('cmd', { type: 'testEnd' });
      client.emit('cmd', { type: 'editor', open: false });
    } else client.emit('cmd', { type: 'editor', open: false });
  }

  function syncUndo() {
    const u = headEl?.querySelector<HTMLButtonElement>('[data-act="undo"]');
    const r = headEl?.querySelector<HTMLButtonElement>('[data-act="redo"]');
    if (u) u.disabled = !undo.length;
    if (r) r.disabled = !redo.length;
  }

  /** Leerer String = Start möglich, sonst Grund (gleiche Bedingungen wie im Raum) */
  /** Eigener Spieler im Raum (Host spielt mit) */
  function ownPlayer() {
    const mine = playLayer?.myId();
    return mine ? st?.players.find((p) => p.id === mine) : undefined;
  }
  /** Start geht nur deshalb nicht, weil der Host selbst noch seine Figur wählt */
  function ownOnlyWaiting(): boolean {
    const me = ownPlayer();
    if (!st || !me || me.ready || !me.connected || !st.displayConnected) return false;
    return st.players.filter((p) => p.connected && !p.ready).every((p) => p.id === me.id);
  }

  function canStart(): string {
    const s = st!;
    if (!s.displayConnected) return 'Beamer-Seite ist nicht verbunden';
    const act = s.players.filter((p) => p.connected);
    if (!act.length) return 'Noch keine Spieler';
    const nr = act.filter((p) => !p.ready);
    if (nr.length) return `Warte auf ${nr.map((p) => p.name).join(', ')}`;
    return '';
  }

  // -------------------------------------------------------------------
  //  Spielansicht (während des Matches)
  // -------------------------------------------------------------------
  function renderStage() {
    if (!stageEl || !st) return;
    const s = st;
    if (s.phase === 'results') {
      const rows = (s.results ?? [])
        .map((r) => {
          const p = s.players.find((q) => q.id === r.id);
          if (!p) return '';
          const col = PLAYER_COLORS[p.slot].main;
          return `<div class="rg-player" style="min-width:min(420px,100%)"><div class="strip" style="background:${col}"></div>
            <span style="width:36px;color:${r.place === 1 ? '#FFE14D' : '#F4F1E8'}">${r.place}.</span><span style="flex:1">${esc(p.name)}</span>
            <span class="st">${r.wave !== undefined ? `${r.kos} BESIEGT` : `${r.kos} KO · ${r.damage}%`}</span></div>`;
        })
        .join('');
      const r0 = s.results?.[0];
      const invHead = r0?.wave !== undefined ? `<div class="px" style="font-size:22px;color:${r0.won ? '#7CFF6B' : '#FF5A3D'}">${r0.won ? 'GESCHAFFT!' : 'ÜBERRANNT'} · ${r0.wave} WELLEN</div>` : '';
      stageEl.innerHTML = `<div class="px" style="font-size:36px">ERGEBNIS</div>${invHead}<div style="display:flex;flex-direction:column;gap:6px;width:100%;align-items:center">${rows}</div>
        <p class="rg-txt">Oben: Nochmal (gleiche Spieler, gleiche Map) oder Zur Lobby.</p>`;
      return;
    }
    const cards = s.players
      .filter((p) => status.has(p.id) || p.connected)
      .map((p) => {
        const f = status.get(p.id);
        const col = PLAYER_COLORS[p.slot].main;
        const pct = f?.pct ?? 0;
        if (s.settings.mode === 'invasion') {
          const hp = f?.hp ?? 0,
            max = f?.maxHp || 100;
          return `<div class="rg-card" style="box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col}">
          <div class="px" style="color:${col};font-size:15px">P${p.slot + 1} <span style="color:#fff">${esc(p.name)}</span></div>
          <div class="px" style="font-size:40px;line-height:1;color:${f?.down ? '#FF3B3B' : '#7CFF6B'}">${f?.down ? 'AM BODEN' : hp}</div>
          <div style="height:8px;background:#2A2A3D"><div style="height:100%;width:${Math.round((hp / max) * 100)}%;background:#7CFF6B"></div></div>
          <div class="px" style="font-size:13px;color:#A0A0C0">${f?.inv ? 'WELLE ' + f.inv.wave : ''}</div></div>`;
        }
        const state = f?.state === 'out' ? 'RAUS' : f?.state === 'ko' ? `KO · ${f.respawnIn}s` : '';
        const lives = s.settings.mode === 'time' ? `<span class="px" style="font-size:16px">${(f?.score ?? 0) > 0 ? '+' : ''}${f?.score ?? 0} PKT</span>` : Array.from({ length: Math.min(9, f?.stocks ?? s.settings.lives) }, () => icon('heart', 14, '#F4F1E8')).join('');
        return `<div class="rg-card" style="box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col}">
          <div class="px" style="color:${col};font-size:15px">P${p.slot + 1} <span style="color:#fff">${esc(p.name)}</span></div>
          <div class="px" style="font-size:44px;line-height:1;color:${damageColor(pct)}">${pct}%</div>
          <div style="display:flex;gap:4px;align-items:center">${lives}
            <span class="px" style="margin-left:auto;font-size:13px;color:#A0A0C0">${state}</span></div></div>`;
      })
      .join('');
    stageEl.innerHTML = `<div class="px" style="font-size:32px">${s.phase === 'countdown' ? 'GLEICH GEHT’S LOS' : s.paused ? 'PAUSE' : 'SPIEL LÄUFT'}</div>
      <div class="rg-cards">${cards}</div>
      <p class="rg-txt">Pause und Abbrechen oben rechts.</p>`;
  }

  // -------------------------------------------------------------------
  //  Editor: Werkzeugleiste + Zeichenfläche
  // -------------------------------------------------------------------
  const TOOLS: [Tool, IconName, string, string][] = [
    ['select', 'cursor', 'AUSWAHL', 'V'],
    ['draw', 'pencil', 'ZEICHNEN', 'L / K'],
    ['spawn', 'flag', 'SPAWN', 'P'],
    ['haz', 'skull', 'GEFAHR', 'G'],
    ['del', 'trash', 'LÖSCHEN', 'X'],
  ];

  function renderRail() {
    if (!railEl) return;
    railEl.innerHTML =
      mode !== 'editor'
        ? ''
        : TOOLS.map(
            ([t, ic, label, k]) =>
              `<button type="button" class="rg-tool ${t === tool ? 'on' : ''}" data-tool="${t}" aria-pressed="${t === tool}" aria-label="${label} (Taste ${k})" title="${label} (${k})">${icon(ic, 18, 'currentColor')}<span>${label}</span><kbd>${k}</kbd></button>`,
          ).join('') +
          `<span class="rg-grow"></span>
          <div class="rg-zoom">
            ${iconBtn('data-act="zout"', 'minus', 'Verkleinern', '', 14)}
            <span class="px" data-zoom style="min-width:48px;text-align:center">${Math.round(zoom * 100)}%</span>
            ${iconBtn('data-act="zin"', 'plus', 'Vergrößern (Mausrad)', '', 14)}
            <button type="button" class="rg-btn sm" data-act="zreset" aria-label="Ganze Map einpassen" title="Einpassen (Doppeltipp auf leere Fläche)">EINPASSEN</button>
          </div>`;
  }

  function buildEditor(main: HTMLElement) {
    main.innerHTML = `
      <div class="rg-canvas-wrap" data-wrap><canvas aria-label="Map-Zeichenfläche (16:9)"></canvas>
        <div class="rg-testbanner px" data-testbanner hidden>TESTLAUF – SIEHE WAND</div></div>
      <div class="rg-status"><span class="sel" data-selinfo></span><span class="rg-grow"></span>
        ${help('canvas', 'Zeichenfläche')}<span class="rg-dim">16:9 · 1920×1080</span></div>`;
    wrap = main.querySelector('[data-wrap]');
    cv = wrap!.querySelector('canvas');
    ctx = cv!.getContext('2d');
    attachPointer();
    resize();
  }

  function setTool(t: Tool) {
    tool = t;
    hover = null;
    shell.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => {
      b.classList.toggle('on', b.dataset.tool === t);
      b.setAttribute('aria-pressed', String(b.dataset.tool === t));
    });
    if (cv) cv.style.cursor = t === 'draw' ? 'crosshair' : 'default';
    draw();
    renderSide();
  }

  function action(a: string) {
    switch (a) {
      case 'undo':
        if (undo.length) {
          redo.push(JSON.stringify(map));
          map = JSON.parse(undo.pop()!);
          fixSel();
          changed();
          renderSide();
        }
        break;
      case 'redo':
        if (redo.length) {
          undo.push(JSON.stringify(map));
          map = JSON.parse(redo.pop()!);
          fixSel();
          changed();
          renderSide();
        }
        break;
      case 'zin':
        setZoom(zoom * 1.25);
        break;
      case 'zout':
        setZoom(zoom / 1.25);
        break;
      case 'zreset':
        zoom = 1;
        panX = panY = 0;
        setZoom(1);
        break;
    }
    syncUndo();
  }

  /** Auswahl leeren, wenn das ausgewählte Objekt nicht mehr existiert (Rückgängig, Löschen, Leer, Laden) */
  function fixSel() {
    let ok = true;
    if (sel.all) ok = true;
    else if (sel.line) ok = map.lines.some((l) => l.id === sel.line);
    else if (sel.box) ok = map.boxes.some((b) => b.id === sel.box);
    else if (sel.haz) ok = sel.haz === 'lava' ? !!map.lava : [...(map.saws ?? []), ...(map.fans ?? []), ...(map.portals ?? [])].some((q) => q.id === sel.haz);
    else if (sel.spawn !== null) ok = !!map.spawns[sel.spawn];
    if (!ok) sel = noSel();
  }

  function resize() {
    if (!cv || !wrap) return;
    const r = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    draw();
  }

  function view() {
    const r = wrap!.getBoundingClientRect();
    const W = Math.min(r.width, (r.height * 16) / 9);
    const H = (W * 9) / 16;
    return { cw: r.width, ch: r.height, W, H, ox: (r.width - W) / 2 + panX, oy: (r.height - H) / 2 + panY };
  }
  const toScreen = (p: NPoint) => {
    const v = view();
    return { x: v.ox + p.x * v.W * zoom, y: v.oy + p.y * v.H * zoom };
  };
  const toNorm = (sx: number, sy: number): NPoint => {
    const v = view();
    return { x: (sx - v.ox) / (v.W * zoom), y: (sy - v.oy) / (v.H * zoom) };
  };
  function setZoom(z: number, px?: number, py?: number) {
    if (!wrap) return;
    const v = view();
    const cx = px ?? v.cw / 2,
      cy = py ?? v.ch / 2;
    const n = toNorm(cx, cy);
    zoom = Math.max(0.5, Math.min(8, z));
    const v2 = view();
    panX += cx - (v2.ox + n.x * v2.W * zoom);
    panY += cy - (v2.oy + n.y * v2.H * zoom);
    if (zoom <= 1.001) panX = panY = 0;
    const zEl = shell.querySelector('[data-zoom]');
    if (zEl) zEl.textContent = Math.round(zoom * 100) + '%';
    draw();
  }

  /** Spielbarkeits-Analyse der aktuellen Map (nur bei Änderungen neu berechnet) */
  function analysis(): Analysis {
    const k = JSON.stringify([map.lines, map.boxes, map.scale]);
    if (k !== anaKey || !ana) {
      anaKey = k;
      ana = analyzeMap(map);
    }
    return ana;
  }
  const hudNow = (): HudSettings => hudDraft ?? st?.settings.hud ?? DEFAULT_HUD;
  /** HUD-Karten im Bildschirm (Regie-Canvas) */
  function hudBoxes() {
    const rects = hudRects(hudNow(), [0, 1, 2, 3]);
    const v = view();
    return rects.map((r) => {
      const a = toScreen({ x: r.x / 1920, y: r.y / 1080 });
      return { slot: r.slot, x: a.x, y: a.y, w: (r.w / 1920) * v.W * zoom, h: (r.h / 1080) * v.H * zoom };
    });
  }

  let preview: { a: NPoint; b: NPoint } | null = null;
  let hover: { line?: string; point?: 'a' | 'b'; spawn?: number; box?: string; handle?: string; haz?: string } | null = null;

  function draw() {
    if (!ctx || !cv || !wrap || mode !== 'editor') return;
    const dpr = window.devicePixelRatio || 1;
    const v = view();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#15151F';
    ctx.fillRect(0, 0, v.cw, v.ch);
    const W = v.W * zoom,
      H = v.H * zoom;
    ctx.fillStyle = '#000';
    ctx.fillRect(v.ox, v.oy, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 1; i < 32; i++) ctx.fillRect(v.ox + (W * i) / 32, v.oy, 1, H);
    for (let i = 1; i < 18; i++) ctx.fillRect(v.ox, v.oy + (H * i) / 18, W, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(v.ox + W / 2, v.oy, 1, H);
    ctx.fillRect(v.ox, v.oy + H / 2, W, 1);
    ctx.strokeStyle = '#3A3A55';
    ctx.lineWidth = 2;
    ctx.strokeRect(v.ox - 1, v.oy - 1, W + 2, H + 2);

    drawBoxes();
    drawHazardsRegie();
    const segs = toSegments(map);
    map.lines.forEach((l) => {
      const a = toScreen(l.a),
        b = toScreen(l.b);
      const isSel = sel.all || sel.line === l.id;
      const isHover = hover?.line === l.id && !hover.point;
      const wall = segs.find((s) => s.id === l.id)?.kind === 'wall';
      ctx!.strokeStyle = isSel ? '#FF3DA5' : isHover ? '#FFE14D' : '#FFFFFF';
      ctx!.lineWidth = isSel ? 4 : 3;
      ctx!.setLineDash(l.type === 'solid' || wall ? [] : [10, 6]);
      ctx!.beginPath();
      ctx!.moveTo(a.x, a.y);
      ctx!.lineTo(b.x, b.y);
      ctx!.stroke();
      ctx!.setLineDash([]);
      for (const [k, p] of [
        ['a', a],
        ['b', b],
      ] as const) {
        const big = isSel && sel.point === k;
        const hov = hover?.line === l.id && hover.point === k;
        const s = big ? 12 : hov ? 11 : 8;
        ctx!.fillStyle = '#000';
        ctx!.fillRect(p.x - s / 2 - 2, p.y - s / 2 - 2, s + 4, s + 4);
        ctx!.fillStyle = hov ? '#FFE14D' : isSel && !big ? '#FF3DA5' : '#FFFFFF';
        ctx!.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    });
    if (preview) {
      const a = toScreen(preview.a),
        b = toScreen(preview.b);
      ctx.strokeStyle = '#FFE14D';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const len = Math.round(Math.hypot((preview.b.x - preview.a.x) * PX_W, (preview.b.y - preview.a.y) * PX_H));
      ctx.font = "700 12px 'Pixelify Sans', monospace";
      ctx.fillStyle = '#FFE14D';
      ctx.fillText(`${len} px`, b.x + 10, b.y - 8);
    }
    // Nicht erreichbare Plattformen markieren
    const an = analysis();
    for (const sf of an.surfaces) {
      if (an.reachable.has(sf.id)) continue;
      const a = toScreen({ x: sf.x1 / 480, y: sf.y / 270 }),
        b = toScreen({ x: sf.x2 / 480, y: sf.y / 270 });
      ctx.strokeStyle = '#FF2E2E';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(a.x - 5, a.y - 12, b.x - a.x + 10, 22);
      ctx.setLineDash([]);
      ctx.font = "700 11px 'Pixelify Sans', monospace";
      ctx.fillStyle = '#FF2E2E';
      ctx.textAlign = 'center';
      ctx.fillText('NICHT ERREICHBAR', (a.x + b.x) / 2, a.y + 24);
      ctx.textAlign = 'left';
    }
    const auto = !map.spawns.length;
    const pts = auto ? resolveSpawns(map).map((p) => ({ x: p.x / 480, y: p.y / 270 })) : map.spawns;
    pts.forEach((p, i) => {
      const s = toScreen(p);
      ctx!.globalAlpha = auto ? 0.4 : 1;
      if (!auto && (sel.spawn === i || hover?.spawn === i)) {
        ctx!.fillStyle = sel.spawn === i ? '#FF3DA5' : '#FFE14D';
        ctx!.fillRect(s.x - 13, s.y - 31, 26, 28);
      }
      ctx!.fillStyle = PLAYER_COLORS[i % 4].main;
      ctx!.fillRect(s.x - 10, s.y - 28, 20, 20);
      ctx!.beginPath();
      ctx!.moveTo(s.x - 5, s.y - 8);
      ctx!.lineTo(s.x + 5, s.y - 8);
      ctx!.lineTo(s.x, s.y - 2);
      ctx!.fill();
      ctx!.fillStyle = '#000';
      ctx!.font = "700 11px 'Pixelify Sans', monospace";
      ctx!.textAlign = 'center';
      ctx!.fillText('P' + (i + 1), s.x, s.y - 14);
      ctx!.textAlign = 'left';
      ctx!.globalAlpha = 1;
    });
    // HUD-Karten (Position der Prozent-/Leben-Anzeigen)
    const hudLit = !!hudDrag || performance.now() < hudFlashUntil || cv.dataset.hud === 'true';
    for (const hb of hudBoxes()) {
      const col = PLAYER_COLORS[hb.slot].main;
      ctx.globalAlpha = hudLit ? 0.9 : tool === 'select' ? 0.5 : 0.3;
      ctx.strokeStyle = col;
      ctx.lineWidth = hudLit ? 2 : 1;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
      ctx.setLineDash([]);
      if (hudLit) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(hb.x, hb.y, hb.w, hb.h);
        ctx.fillStyle = col;
        ctx.font = `700 ${Math.max(10, Math.min(18, hb.w / 6))}px 'Pixelify Sans', monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`P${hb.slot + 1} · 0%`, hb.x + hb.w / 2, hb.y + hb.h / 2 + 5);
        ctx.textAlign = 'left';
      }
      ctx.globalAlpha = 1;
    }
    updateSelInfo();
  }

  function drawHazardsRegie() {
    const c2 = ctx!;
    const v = view();
    const pxPerWorld = (v.W * zoom) / 480;
    const Hs = unitH(map.scale) * pxPerWorld;
    const pink = '#FF3DA5';
    if (map.lava) {
      const y = toScreen({ x: 0, y: map.lava.y }).y;
      const x0 = toScreen({ x: 0, y: 0 }).x,
        x1 = toScreen({ x: 1, y: 0 }).x;
      const isSel = sel.haz === 'lava';
      c2.fillStyle = 'rgba(255,59,59,0.22)';
      c2.fillRect(x0, y, x1 - x0, Math.max(0, v.oy + v.H * zoom - y));
      c2.strokeStyle = isSel ? pink : '#FF8A1F';
      c2.lineWidth = isSel ? 4 : 3;
      c2.beginPath();
      for (let x = x0; x <= x1; x += 6) {
        const yy = y + Math.sin(x * 0.12) * 2;
        if (x === x0) c2.moveTo(x, yy);
        else c2.lineTo(x, yy);
      }
      c2.stroke();
      c2.font = "700 11px 'Pixelify Sans', monospace";
      c2.fillStyle = '#FF8A1F';
      c2.fillText('LAVA' + (map.lava.rise === 'slow' ? ' · STEIGT LANGSAM' : map.lava.rise === 'sudden' ? ' · STEIGT IM SUDDEN DEATH' : ''), x0 + 8, y + 14);
    }
    for (const f of map.fans ?? []) {
      const a = toScreen({ x: f.x, y: f.y }),
        e = toScreen({ x: f.x + f.w, y: f.y + f.h });
      const isSel = sel.haz === f.id;
      c2.fillStyle = 'rgba(111,242,255,0.12)';
      c2.fillRect(a.x, a.y, e.x - a.x, e.y - a.y);
      c2.strokeStyle = isSel ? pink : '#6FF2FF';
      c2.lineWidth = isSel ? 3 : 2;
      c2.setLineDash([6, 4]);
      c2.strokeRect(a.x, a.y, e.x - a.x, e.y - a.y);
      c2.setLineDash([]);
      const cx = (a.x + e.x) / 2,
        cy = (a.y + e.y) / 2;
      const vec = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[f.dir];
      c2.beginPath();
      c2.moveTo(cx - vec[0] * 14, cy - vec[1] * 14);
      c2.lineTo(cx + vec[0] * 14, cy + vec[1] * 14);
      c2.lineTo(cx + vec[0] * 14 - (vec[0] ? vec[0] * 6 : 6), cy + vec[1] * 14 - (vec[1] ? vec[1] * 6 : 6));
      c2.moveTo(cx + vec[0] * 14, cy + vec[1] * 14);
      c2.lineTo(cx + vec[0] * 14 - (vec[0] ? vec[0] * 6 : -6), cy + vec[1] * 14 - (vec[1] ? vec[1] * 6 : -6));
      c2.stroke();
      c2.font = "700 11px 'Pixelify Sans', monospace";
      c2.fillStyle = isSel ? pink : '#6FF2FF';
      c2.fillText(`TURBINE ${'I'.repeat(f.power)}`, a.x + 4, a.y - 5);
      if (isSel) {
        for (const hd of HANDLES) {
          const p = handlePos(hd, a.x, a.y, e.x - a.x, e.y - a.y);
          const big = sel.handle === hd;
          const sz = big ? 12 : 9;
          c2.fillStyle = '#000';
          c2.fillRect(p.x - sz / 2 - 2, p.y - sz / 2 - 2, sz + 4, sz + 4);
          c2.fillStyle = big ? pink : '#FFFFFF';
          c2.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
        }
      }
    }
    for (const p of map.portals ?? []) {
      const isSel = sel.haz === p.id;
      const pa = toScreen(p.a),
        pb = toScreen(p.b);
      c2.strokeStyle = isSel ? pink : 'rgba(255,255,255,0.35)';
      c2.lineWidth = 1.5;
      c2.setLineDash([5, 6]);
      c2.beginPath();
      c2.moveTo(pa.x, pa.y);
      c2.lineTo(pb.x, pb.y);
      c2.stroke();
      c2.setLineDash([]);
      [[pa, '#6FF2FF', 'A', 'a'], [pb, '#FF7A1A', 'B', 'b']].forEach(([pt, col, label, k]) => {
        const q = pt as { x: number; y: number };
        const r = Math.max(7, Hs * 0.9);
        c2.strokeStyle = isSel && sel.hpt === k ? pink : (col as string);
        c2.lineWidth = isSel ? 3 : 2;
        c2.beginPath();
        c2.arc(q.x, q.y, r, 0, Math.PI * 2);
        c2.stroke();
        c2.font = "700 11px 'Pixelify Sans', monospace";
        c2.fillStyle = col as string;
        c2.textAlign = 'center';
        c2.fillText(label as string, q.x, q.y + 4);
        c2.textAlign = 'left';
      });
    }
    for (const sw of map.saws ?? []) {
      const isSel = sel.haz === sw.id;
      const pa = toScreen(sw.a),
        pb = toScreen(sw.b);
      c2.strokeStyle = isSel ? pink : 'rgba(255,255,255,0.4)';
      c2.lineWidth = 1.5;
      c2.setLineDash([5, 6]);
      c2.beginPath();
      c2.moveTo(pa.x, pa.y);
      c2.lineTo(pb.x, pb.y);
      c2.stroke();
      c2.setLineDash([]);
      const r = Math.max(6, sw.r * Hs * 0.85);
      for (const [q, k, ghost] of [[pa, 'a', false], [pb, 'b', true]] as const) {
        c2.globalAlpha = ghost ? 0.4 : 1;
        c2.strokeStyle = isSel ? pink : '#FF3B3B';
        c2.fillStyle = '#E8E8F0';
        c2.lineWidth = 2;
        c2.beginPath();
        for (let i = 0; i < 24; i++) {
          const ang = (i / 24) * Math.PI * 2;
          const rr = i % 2 ? r * 0.8 : r * 1.1;
          c2.lineTo(q.x + Math.cos(ang) * rr, q.y + Math.sin(ang) * rr);
        }
        c2.closePath();
        c2.fill();
        c2.stroke();
        c2.globalAlpha = 1;
        const big = isSel && sel.hpt === k;
        const sz = big ? 11 : 7;
        c2.fillStyle = '#000';
        c2.fillRect(q.x - sz / 2 - 2, q.y - sz / 2 - 2, sz + 4, sz + 4);
        c2.fillStyle = big ? pink : '#FFFFFF';
        c2.fillRect(q.x - sz / 2, q.y - sz / 2, sz, sz);
      }
    }
  }

  function drawBoxes() {
    const c2 = ctx!;
    for (const b of map.boxes) {
      const a = toScreen({ x: b.x, y: b.y }),
        e = toScreen({ x: b.x + b.w, y: b.y + b.h });
      const w = e.x - a.x,
        h = e.y - a.y;
      const isSel = sel.all || sel.box === b.id;
      const isHover = hover?.box === b.id;
      const col = isSel ? '#FF3DA5' : isHover ? '#FFE14D' : b.virtual ? '#6FF2FF' : '#FFFFFF';
      c2.fillStyle = b.virtual ? 'rgba(111,242,255,0.14)' : 'rgba(255,255,255,0.06)';
      c2.fillRect(a.x, a.y, w, h);
      c2.strokeStyle = col;
      c2.lineWidth = isSel ? 3 : 2;
      c2.setLineDash(b.top === 'solid' ? [] : [8, 5]);
      c2.beginPath();
      c2.moveTo(a.x, a.y);
      c2.lineTo(a.x + w, a.y);
      c2.stroke();
      c2.setLineDash([]);
      c2.lineWidth = b.walls ? 2.5 : 1;
      c2.globalAlpha = b.walls ? 1 : 0.5;
      c2.beginPath();
      c2.moveTo(a.x, a.y);
      c2.lineTo(a.x, a.y + h);
      c2.moveTo(a.x + w, a.y);
      c2.lineTo(a.x + w, a.y + h);
      c2.moveTo(a.x, a.y + h);
      c2.lineTo(a.x + w, a.y + h);
      c2.stroke();
      c2.globalAlpha = 1;
      if (isSel && !sel.all) {
        for (const hd of HANDLES) {
          const p = handlePos(hd, a.x, a.y, w, h);
          const big = sel.handle === hd || hover?.handle === hd;
          const sz = big ? 12 : 9;
          c2.fillStyle = '#000';
          c2.fillRect(p.x - sz / 2 - 2, p.y - sz / 2 - 2, sz + 4, sz + 4);
          c2.fillStyle = sel.handle === hd ? '#FF3DA5' : '#FFFFFF';
          c2.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
        }
      }
    }
    if (boxPreview) {
      const a = toScreen(boxPreview.a),
        e = toScreen(boxPreview.b);
      c2.strokeStyle = '#FFE14D';
      c2.lineWidth = 2;
      c2.strokeRect(Math.min(a.x, e.x), Math.min(a.y, e.y), Math.abs(e.x - a.x), Math.abs(e.y - a.y));
      const Hn = unitH(map.scale);
      const wH = (Math.abs(boxPreview.b.x - boxPreview.a.x) * 480) / Hn,
        hH = (Math.abs(boxPreview.b.y - boxPreview.a.y) * 270) / Hn;
      c2.font = "700 12px 'Pixelify Sans', monospace";
      c2.fillStyle = '#FFE14D';
      c2.fillText(`${fmtH(wH)} × ${fmtH(hH)} H`, Math.max(a.x, e.x) + 8, Math.min(a.y, e.y) - 6);
    }
  }

  function updateSelInfo() {
    const el = shell.querySelector('[data-selinfo]');
    if (!el) return;
    el.textContent = selText();
  }

  function selText(): string {
    if (sel.all) return `GANZE MAP · ${map.lines.length} LINIEN · ${map.boxes.length} KÄSTEN`;
    if (sel.box) {
      const b = map.boxes.find((q) => q.id === sel.box);
      if (!b) return '';
      const Hn = unitH(map.scale);
      const wH = (b.w * 480) / Hn,
        hH = (b.h * 270) / Hn;
      const idx = map.boxes.findIndex((q) => q.id === b.id) + 1;
      return `${b.virtual ? 'PLATTFORM' : 'KASTEN'} ${idx} · ${fmtH(wH)} × ${fmtH(hH)} H (${Math.round(b.w * PX_W)} × ${Math.round(b.h * PX_H)} PX) · ${b.top === 'solid' ? 'FEST' : 'DURCHLÄSSIG'}${b.walls ? ' · WÄNDE' : ''}${sel.handle ? ' · KANTE ' + sel.handle.toUpperCase() : ''}`;
    }
    if (sel.line) {
      const i = map.lines.findIndex((l) => l.id === sel.line);
      const l = map.lines[i];
      if (!l) return '';
      const wall = toSegments(map).find((s) => s.id === l.id)?.kind === 'wall';
      const p = sel.point ? l[sel.point] : { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 };
      const len = Math.round(Math.hypot((l.b.x - l.a.x) * PX_W, (l.b.y - l.a.y) * PX_H));
      const lenH = Math.hypot((l.b.x - l.a.x) * 480, (l.b.y - l.a.y) * 270) / unitH(map.scale);
      return `LINIE ${i + 1}${sel.point ? ' · ENDPUNKT ' + sel.point.toUpperCase() : ''} · ${wall ? 'WAND' : l.type === 'solid' ? 'FEST' : 'DURCHLÄSSIG'} · ${fmtH(lenH)} H (${len} PX) · X ${Math.round(p.x * PX_W)} Y ${Math.round(p.y * PX_H)}`;
    }
    if (sel.haz === 'lava' && map.lava) return `LAVA · Höhe ${Math.round(map.lava.y * PX_H)} PX · ${map.lava.rise === 'off' ? 'STEIGT NICHT' : map.lava.rise === 'slow' ? 'STEIGT LANGSAM' : 'STEIGT IM SUDDEN DEATH'}`;
    if (sel.haz) {
      const sw = (map.saws ?? []).find((q) => q.id === sel.haz);
      if (sw) return `KREISSÄGE · Tempo ${sw.speed} H/s · Radius ${sw.r} H${sel.hpt ? ' · PUNKT ' + sel.hpt.toUpperCase() : ''}`;
      const fn = (map.fans ?? []).find((q) => q.id === sel.haz);
      if (fn) return `TURBINE · ${fn.dir.toUpperCase()} · Stärke ${fn.power} · ${fn.off > 0 ? fn.on + ' s an / ' + fn.off + ' s aus' : 'immer an'}`;
      const pr = (map.portals ?? []).find((q) => q.id === sel.haz);
      if (pr) return `PORTALPAAR${sel.hpt ? ' · ENDE ' + sel.hpt.toUpperCase() : ''}`;
    }
    if (sel.spawn !== null && map.spawns[sel.spawn]) {
      const p = map.spawns[sel.spawn];
      return `SPAWN P${sel.spawn + 1} · X ${Math.round(p.x * PX_W)} Y ${Math.round(p.y * PX_H)}`;
    }
    return `${map.lines.length} LINIEN · ${map.boxes.length} KÄSTEN · 1 H = ${Math.round(unitH(map.scale) * 4)} PX · ${map.spawns.length ? map.spawns.length + ' SPAWNS' : 'SPAWNS AUTOMATISCH'}`;
  }

  // ---------- Änderungen live an den Beamer ----------
  let liveQueued = false;
  function pushLive() {
    if (liveQueued) return;
    liveQueued = true;
    requestAnimationFrame(() => {
      liveQueued = false;
      client.emit('editor:map', { map, sel });
    });
  }
  let commitTimer = 0;
  function changed(commit = true) {
    dirty = true;
    // Bearbeiten wechselt den Beamer-Modus nie selbst – nur ein Hinweis
    if (st?.phase === 'lobby') lobbyHint();
    pushLive();
    draw();
    syncUndo();
    if (commit) {
      clearTimeout(commitTimer);
      commitTimer = window.setTimeout(() => {
        client.emit('editor:commit');
        renderSide();
      }, 300);
    }
  }
  function snapshot() {
    undo.push(JSON.stringify(map));
    if (undo.length > 200) undo.shift();
    redo.length = 0;
  }
  function selChanged() {
    pushLive();
    draw();
    renderSide();
  }

  // ---------- Treffer ----------
  /** Trefferradius: Maus klein, Finger mind. 22 px (= 44 px Fläche) */
  const hitR = (mouse: number, touch: number) => (touchMode ? touch : mouse);
  function hitPoint(sx: number, sy: number) {
    let best: { line: string; point: 'a' | 'b'; d: number } | null = null;
    for (const l of map.lines)
      for (const k of ['a', 'b'] as const) {
        const p = toScreen(l[k]);
        const d = Math.hypot(p.x - sx, p.y - sy) - (l.id === sel.line ? 3 : 0);
        if (d < hitR(10, 22) && (!best || d < best.d)) best = { line: l.id, point: k, d };
      }
    return best;
  }
  function hitLine(sx: number, sy: number) {
    let best: { id: string; d: number } | null = null;
    for (const l of map.lines) {
      const a = toScreen(l.a),
        b = toScreen(l.b);
      const d = distToSeg(sx, sy, a.x, a.y, b.x, b.y);
      if (d < hitR(8, 16) && (!best || d < best.d)) best = { id: l.id, d };
    }
    return best?.id ?? null;
  }
  function hitSpawn(sx: number, sy: number) {
    for (let i = map.spawns.length - 1; i >= 0; i--) {
      const s = toScreen(map.spawns[i]);
      const m = hitR(0, 10);
      if (sx > s.x - 12 - m && sx < s.x + 12 + m && sy > s.y - 31 - m && sy < s.y + 2 + m) return i;
    }
    return null;
  }

  /** Gefahren unter dem Mauszeiger */
  function hitHaz(sx: number, sy: number): { haz: string; hpt?: 'a' | 'b'; handle?: Handle } | null {
    const v = view();
    const Hs = unitH(map.scale) * ((v.W * zoom) / 480);
    const fanSel = sel.haz ? (map.fans ?? []).find((f) => f.id === sel.haz) : null;
    if (fanSel) {
      const a = toScreen({ x: fanSel.x, y: fanSel.y }),
        e = toScreen({ x: fanSel.x + fanSel.w, y: fanSel.y + fanSel.h });
      for (const hd of HANDLES) {
        const p = handlePos(hd, a.x, a.y, e.x - a.x, e.y - a.y);
        if (Math.hypot(p.x - sx, p.y - sy) < hitR(9, 22)) return { haz: fanSel.id, handle: hd };
      }
    }
    for (const sw of map.saws ?? [])
      for (const k of ['a', 'b'] as const) {
        const p = toScreen(sw[k]);
        if (Math.hypot(p.x - sx, p.y - sy) < Math.max(hitR(11, 22), sw.r * Hs * 0.85)) return { haz: sw.id, hpt: k };
      }
    for (const pr of map.portals ?? [])
      for (const k of ['a', 'b'] as const) {
        const p = toScreen(pr[k]);
        if (Math.hypot(p.x - sx, p.y - sy) < Math.max(hitR(10, 22), Hs * 0.9)) return { haz: pr.id, hpt: k };
      }
    for (const sw of map.saws ?? []) {
      const a = toScreen(sw.a),
        b = toScreen(sw.b);
      if (distToSeg(sx, sy, a.x, a.y, b.x, b.y) < hitR(7, 14)) return { haz: sw.id };
    }
    for (const f of map.fans ?? []) {
      const a = toScreen({ x: f.x, y: f.y }),
        e = toScreen({ x: f.x + f.w, y: f.y + f.h });
      if (sx >= a.x && sx <= e.x && sy >= a.y && sy <= e.y) return { haz: f.id };
    }
    if (map.lava) {
      const y = toScreen({ x: 0, y: map.lava.y }).y;
      if (Math.abs(sy - y) < hitR(7, 16)) return { haz: 'lava' };
    }
    return null;
  }

  /** Anfasser des ausgewählten Kastens */
  function hitHandle(sx: number, sy: number): { box: string; handle: Handle } | null {
    const b = sel.box ? map.boxes.find((q) => q.id === sel.box) : null;
    if (!b || sel.all) return null;
    const a = toScreen({ x: b.x, y: b.y }),
      e = toScreen({ x: b.x + b.w, y: b.y + b.h });
    for (const hd of HANDLES) {
      const p = handlePos(hd, a.x, a.y, e.x - a.x, e.y - a.y);
      if (Math.hypot(p.x - sx, p.y - sy) < hitR(9, 22)) return { box: b.id, handle: hd };
    }
    return null;
  }
  /** Kasten unter dem Mauszeiger (der kleinste, wenn sich mehrere überlappen) */
  function hitBox(sx: number, sy: number): string | null {
    let best: { id: string; area: number } | null = null;
    for (const b of map.boxes) {
      const a = toScreen({ x: b.x, y: b.y }),
        e = toScreen({ x: b.x + b.w, y: b.y + b.h });
      if (sx >= a.x - 4 && sx <= e.x + 4 && sy >= a.y - 6 && sy <= e.y + 4) {
        const area = (e.x - a.x) * (e.y - a.y);
        if (!best || area < best.area) best = { id: b.id, area };
      }
    }
    return best?.id ?? null;
  }
  function hitHud(sx: number, sy: number): number | null {
    const list = hudBoxes();
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) return r.slot;
    }
    return null;
  }

  function moveSel(dx: number, dy: number) {
    const mv = (p: NPoint) => {
      p.x = clamp01(p.x + dx);
      p.y = clamp01(p.y + dy);
    };
    if (sel.all) {
      map.lines.forEach((l) => (mv(l.a), mv(l.b)));
      map.spawns.forEach(mv);
      if (map.lava) map.lava.y = Math.max(0.05, Math.min(1.2, map.lava.y + dy));
      (map.saws ?? []).forEach((q) => (mv(q.a), mv(q.b)));
      (map.portals ?? []).forEach((q) => (mv(q.a), mv(q.b)));
      (map.fans ?? []).forEach((q) => {
        q.x = clamp01(q.x + dx);
        q.y = clamp01(q.y + dy);
      });
      map.boxes.forEach((b) => {
        b.x = clamp01(b.x + dx);
        b.y = clamp01(b.y + dy);
        b.w = Math.min(b.w, 1 - b.x);
        b.h = Math.min(b.h, 1 - b.y);
      });
    } else if (sel.haz) {
      if (sel.haz === 'lava' && map.lava) map.lava.y = Math.max(0.05, Math.min(1.2, map.lava.y + dy));
      const sw = (map.saws ?? []).find((q) => q.id === sel.haz);
      if (sw) {
        if (sel.hpt) mv(sw[sel.hpt]);
        else {
          mv(sw.a);
          mv(sw.b);
        }
      }
      const pr = (map.portals ?? []).find((q) => q.id === sel.haz);
      if (pr) {
        if (sel.hpt) mv(pr[sel.hpt]);
        else {
          mv(pr.a);
          mv(pr.b);
        }
      }
      const fn = (map.fans ?? []).find((q) => q.id === sel.haz);
      if (fn) {
        if (sel.handle) resizeBox(fn as unknown as MapBox, sel.handle as Handle, dx, dy);
        else moveBox(fn as unknown as MapBox, dx, dy);
      }
    } else if (sel.box) {
      const b = map.boxes.find((q) => q.id === sel.box);
      if (!b) return;
      if (sel.handle) resizeBox(b, sel.handle as Handle, dx, dy);
      else moveBox(b, dx, dy);
    } else if (sel.line) {
      const l = map.lines.find((q) => q.id === sel.line);
      if (!l) return;
      if (sel.point) mv(l[sel.point]);
      else {
        const ddx = Math.max(-Math.min(l.a.x, l.b.x), Math.min(1 - Math.max(l.a.x, l.b.x), dx));
        const ddy = Math.max(-Math.min(l.a.y, l.b.y), Math.min(1 - Math.max(l.a.y, l.b.y), dy));
        l.a.x += ddx;
        l.b.x += ddx;
        l.a.y += ddy;
        l.b.y += ddy;
      }
    } else if (sel.spawn !== null && map.spawns[sel.spawn]) mv(map.spawns[sel.spawn]);
  }
  const hasSel = () => sel.all || !!sel.line || !!sel.box || !!sel.haz || (sel.spawn !== null && !!map.spawns[sel.spawn]);
  const noSel = (): EditorSelection => ({ line: null, point: null, spawn: null, all: false, box: null, handle: null, haz: null, hpt: null });

  // ---------- Zeiger: Maus, Finger, Stift ----------
  // Ein Finger = Werkzeug, zwei Finger = Zoom + Verschieben, Doppeltipp auf leere Fläche = Einpassen.
  // Maus: Verschieben nur mit Leertaste+Ziehen oder rechter/mittlerer Taste.
  let drag: { kind: 'draw' | 'move' | 'pan'; lx: number; ly: number; moved: boolean; snapped: boolean } | null = null;
  let hudDrag: { slot: number } | null = null;
  let hudSent = 0;
  let spaceDown = false;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { d0: number; z0: number; mx: number; my: number } | null = null;
  let lastTap = { t: 0, x: 0, y: 0 };

  /** Laufende Aktion abbrechen bzw. übernehmen (zweiter Finger kommt dazu) */
  function cancelDrag() {
    if (!drag) return;
    if (drag.kind === 'draw') {
      preview = null;
      boxPreview = null;
    } else if (hudDrag && hudDraft) {
      client.emit('settings', { hud: hudDraft });
      hudDrag = null;
      hudDraft = null;
    } else if (drag.kind === 'move' && drag.moved) changed();
    drag = null;
    draw();
  }

  function deleteAt(x: number, y: number): boolean {
    const hs = hitSpawn(x, y);
    const hz = hs === null ? hitHaz(x, y) : null;
    const hl = hs === null && !hz ? hitLine(x, y) : null;
    const hbx = hs === null && !hz && !hl ? hitBox(x, y) : null;
    if (hs === null && !hz && !hl && !hbx) return false;
    snapshot();
    if (hs !== null) map.spawns.splice(hs, 1);
    else if (hz) {
      if (hz.haz === 'lava') map.lava = null;
      map.saws = (map.saws ?? []).filter((q) => q.id !== hz.haz);
      map.fans = (map.fans ?? []).filter((q) => q.id !== hz.haz);
      map.portals = (map.portals ?? []).filter((q) => q.id !== hz.haz);
    } else if (hl) map.lines = map.lines.filter((l) => l.id !== hl);
    else if (hbx) map.boxes = map.boxes.filter((b) => b.id !== hbx);
    fixSel();
    changed();
    renderSide();
    return true;
  }

  function pointerDown(p: { x: number; y: number }) {
    const base = { lx: p.x, ly: p.y, moved: false, snapped: false };
    if (tool === 'draw') {
      const n = clampN(toNorm(p.x, p.y));
      if (drawKind === 'box') boxPreview = { a: n, b: { ...n } };
      else preview = { a: n, b: { ...n } };
      drag = { kind: 'draw', ...base };
      return;
    }
    if (tool === 'del') {
      deleteAt(p.x, p.y);
      return;
    }
    if (tool === 'spawn') {
      const hs = hitSpawn(p.x, p.y);
      if (hs !== null) sel = { ...noSel(), spawn: hs };
      else {
        snapshot();
        const n = clampN(toNorm(p.x, p.y));
        if (map.spawns.length >= MAX_SPAWNS) {
          let bi = 0,
            bd = Infinity;
          map.spawns.forEach((s, i) => {
            const d = Math.hypot(s.x - n.x, s.y - n.y);
            if (d < bd) (bd = d), (bi = i);
          });
          map.spawns[bi] = n;
          sel = { ...noSel(), spawn: bi };
        } else {
          map.spawns.push(n);
          sel = { ...noSel(), spawn: map.spawns.length - 1 };
        }
        changed();
      }
      drag = { kind: 'move', ...base, snapped: true };
      selChanged();
      return;
    }
    // Auswahl (und Gefahr): Anfasser → Endpunkt → Spawn → Gefahr → Linie → Kasten → HUD-Karte
    const hh = hitHandle(p.x, p.y);
    const hp = hh ? null : hitPoint(p.x, p.y);
    const hs = hh || hp ? null : hitSpawn(p.x, p.y);
    const hz = hh || hp || hs !== null ? null : hitHaz(p.x, p.y);
    const hl = hh || hp || hs !== null || hz ? null : hitLine(p.x, p.y);
    const hbx = hh || hp || hs !== null || hz || hl ? null : hitBox(p.x, p.y);
    if (hh) sel = { ...noSel(), box: hh.box, handle: hh.handle };
    else if (hp) sel = { ...noSel(), line: hp.line, point: hp.point };
    else if (hs !== null) sel = { ...noSel(), spawn: hs };
    else if (hz) sel = { ...noSel(), haz: hz.haz, hpt: hz.hpt ?? null, handle: hz.handle ?? null };
    else if (hl) sel = sel.all ? sel : { ...noSel(), line: hl };
    else if (hbx) sel = sel.all ? sel : { ...noSel(), box: hbx };
    else {
      const slot = hitHud(p.x, p.y);
      if (slot !== null) {
        hudDraft = sanitizeHud(hudNow());
        const r = hudRects(hudDraft, [slot])[0];
        hudDraft.pos[slot] = { x: r.x / 1920, y: r.y / 1080 };
        hudDrag = { slot };
        drag = { kind: 'move', ...base, snapped: true };
        draw();
        return;
      }
      // Leere Fläche: Auswahl aufheben (kein Verschieben); Doppeltipp = Einpassen
      const now = performance.now();
      if (now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
        action('zreset');
        lastTap.t = 0;
      } else lastTap = { t: now, x: p.x, y: p.y };
      if (hasSel()) {
        sel = noSel();
        selChanged();
      }
      return;
    }
    drag = { kind: 'move', ...base };
    selChanged();
  }

  function attachPointer() {
    const c = cv!;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = wrap!.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = local(e);
        setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
      },
      { passive: false },
    );
    c.addEventListener('pointerdown', (e) => {
      touchMode = e.pointerType !== 'mouse';
      const p = local(e);
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* egal */
      }
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        cancelDrag();
        const [a, b] = [...pointers.values()];
        pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: zoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        return;
      }
      if (pointers.size > 2) return;
      if (e.button === 1 || e.button === 2 || spaceDown) {
        drag = { kind: 'pan', lx: p.x, ly: p.y, moved: false, snapped: false };
        return;
      }
      if (e.button !== 0) return;
      pointerDown(p);
    });
    c.addEventListener('pointermove', (e) => {
      const p = local(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
      if (pinch) {
        if (pointers.size < 2) return;
        const [a, b] = [...pointers.values()];
        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2;
        setZoom((pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d0, mx, my);
        if (zoom > 1.001) {
          panX += mx - pinch.mx;
          panY += my - pinch.my;
        }
        pinch.mx = mx;
        pinch.my = my;
        draw();
        return;
      }
      if (!drag) {
        if (e.pointerType !== 'mouse') return;
        // Hover-Hervorhebung (nur Maus)
        const free = tool !== 'draw';
        const sl = tool === 'select' || tool === 'haz';
        const hh = sl ? hitHandle(p.x, p.y) : null;
        const hp = !hh && sl ? hitPoint(p.x, p.y) : null;
        const hs = !hh && !hp && (sl || tool === 'spawn' || tool === 'del') ? hitSpawn(p.x, p.y) : null;
        const hzv = !hh && !hp && hs === null && free ? hitHaz(p.x, p.y) : null;
        const hl = !hh && !hp && hs === null && !hzv && free ? hitLine(p.x, p.y) : null;
        const hbx = !hh && !hp && hs === null && !hzv && !hl && free ? hitBox(p.x, p.y) : null;
        const hud = !hh && !hp && hs === null && !hzv && !hl && !hbx && sl && hitHud(p.x, p.y) !== null;
        const h = hh ? { box: hh.box, handle: hh.handle } : hp ? { line: hp.line, point: hp.point } : hs !== null ? { spawn: hs } : hzv ? { haz: hzv.haz } : hl ? { line: hl } : hbx ? { box: hbx } : null;
        if (JSON.stringify(h) !== JSON.stringify(hover) || c.dataset.hud !== String(hud)) {
          hover = h;
          c.dataset.hud = String(hud);
          c.style.cursor = h ? (tool === 'del' ? 'not-allowed' : 'pointer') : hud ? 'move' : tool === 'draw' ? 'crosshair' : 'default';
          draw();
        }
        return;
      }
      const dx = p.x - drag.lx,
        dy = p.y - drag.ly;
      drag.lx = p.x;
      drag.ly = p.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
      if (drag.kind === 'pan') {
        panX += dx;
        panY += dy;
        draw();
      } else if (drag.kind === 'draw' && preview && !boxPreview) {
        let b = clampN(toNorm(p.x, p.y));
        if (snap && !e.altKey) {
          const ang = Math.abs((Math.atan2((b.y - preview.a.y) * 9, (b.x - preview.a.x) * 16) * 180) / Math.PI);
          if (ang < SNAP_DEG || ang > 180 - SNAP_DEG) b = { x: b.x, y: preview.a.y };
        }
        preview.b = b;
        draw();
      } else if (drag.kind === 'draw' && boxPreview) {
        boxPreview.b = clampN(toNorm(p.x, p.y));
        draw();
      } else if (drag.kind === 'move' && hudDrag && hudDraft) {
        const v = view();
        const f = e.shiftKey ? PRECISE : 1;
        const cur = hudDraft.pos[hudDrag.slot]!;
        hudDraft.pos[hudDrag.slot] = { x: clamp01(cur.x + (dx * f) / (v.W * zoom)), y: clamp01(cur.y + (dy * f) / (v.H * zoom)) };
        draw();
        const now = performance.now();
        if (now - hudSent > 90) {
          hudSent = now;
          client.emit('settings', { hud: hudDraft });
        }
      } else if (drag.kind === 'move' && hasSel()) {
        if (!drag.snapped) {
          snapshot();
          drag.snapped = true;
        }
        const v = view();
        const f = e.shiftKey ? PRECISE : 1;
        moveSel((dx * f) / (v.W * zoom), (dy * f) / (v.H * zoom));
        changed(false);
        updateInspInfo();
      }
    });
    const end = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) pinch = null;
        drag = null;
        return;
      }
      if (!drag) return;
      if (drag.kind === 'draw' && boxPreview) {
        const bp = boxPreview;
        boxPreview = null;
        const x1 = Math.min(bp.a.x, bp.b.x),
          y1 = Math.min(bp.a.y, bp.b.y);
        const w = Math.abs(bp.b.x - bp.a.x),
          h = Math.abs(bp.b.y - bp.a.y);
        if (w * PX_W >= 14 && h * PX_H >= 10 && map.boxes.length < MAX_BOXES) {
          snapshot();
          const id = 'b' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
          map.boxes.push({ id, x: x1, y: y1, w, h, top: 'pass', walls: true, virtual: false });
          sel = { ...noSel(), box: id };
          changed();
          setTool('select');
        } else draw();
      } else if (hudDrag && hudDraft) {
        client.emit('settings', { hud: hudDraft });
        hudDrag = null;
        hudDraft = null;
        setTimeout(renderSide, 150);
      } else if (drag.kind === 'draw' && preview) {
        const len = Math.hypot((preview.b.x - preview.a.x) * PX_W, (preview.b.y - preview.a.y) * PX_H);
        if (len >= 12) {
          snapshot();
          const id = 'l' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
          map.lines.push({ id, a: preview.a, b: preview.b, type: 'pass' });
          sel = { ...noSel(), line: id };
        }
        preview = null;
        changed();
        renderSide();
      } else if (drag.kind === 'move' && drag.moved) {
        changed();
        renderSide();
      }
      drag = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  // ---------- Tastatur (Laptop) ----------
  const keysDown = new Set<string>();
  let lastInput = '';
  function sendTestInput() {
    const x = (keysDown.has('ArrowRight') || keysDown.has('KeyD') ? 100 : 0) - (keysDown.has('ArrowLeft') || keysDown.has('KeyA') ? 100 : 0);
    const y = (keysDown.has('ArrowDown') || keysDown.has('KeyS') ? 100 : 0) - (keysDown.has('ArrowUp') || keysDown.has('KeyW') ? 100 : 0);
    const b = BTN.DPAD | (keysDown.has('Space') ? BTN.JUMP : 0) | (keysDown.has('KeyJ') || keysDown.has('KeyX') ? BTN.ATTACK : 0) | (keysDown.has('KeyK') || keysDown.has('KeyC') ? BTN.SPECIAL : 0) | (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') || keysDown.has('KeyI') ? BTN.SHIELD : 0);
    const p: InputPacket = [x, y, b];
    const k = p.join(',');
    if (k === lastInput) return;
    lastInput = k;
    client.emit('i', p);
  }
  const testBeat = window.setInterval(() => {
    // Mit offenem Handy-Controller sendet der Controller selbst
    if (st?.phase === 'test' && !ctrlLayer) {
      lastInput = '';
      sendTestInput();
    }
  }, 250);

  const isTyping = (t: EventTarget | null) => {
    const el = t as HTMLElement | null;
    if (!el || !el.tagName) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
  };

  function toggleType() {
    const l = sel.line && !sel.all ? map.lines.find((q) => q.id === sel.line) : null;
    const bx = sel.box && !sel.all ? map.boxes.find((q) => q.id === sel.box) : null;
    if (!l && !bx) return toast('T: erst eine Linie oder einen Kasten auswählen', null, 2000);
    if (!l && bx && bx.walls && !bx.move) return toast('Kasten mit Wänden ist immer fest', null, 2000);
    snapshot();
    if (l) l.type = l.type === 'pass' ? 'solid' : 'pass';
    if (bx) bx.top = bx.top === 'pass' ? 'solid' : 'pass';
    changed();
    renderSide();
  }

  function deleteSel() {
    if (!hasSel()) return;
    snapshot();
    if (sel.all) {
      map.lines = [];
      map.spawns = [];
      map.boxes = [];
      map.lava = null;
      map.saws = [];
      map.fans = [];
      map.portals = [];
    } else if (sel.haz) {
      if (sel.haz === 'lava') map.lava = null;
      map.saws = (map.saws ?? []).filter((q) => q.id !== sel.haz);
      map.fans = (map.fans ?? []).filter((q) => q.id !== sel.haz);
      map.portals = (map.portals ?? []).filter((q) => q.id !== sel.haz);
    } else if (sel.box) map.boxes = map.boxes.filter((b) => b.id !== sel.box);
    else if (sel.line) map.lines = map.lines.filter((l) => l.id !== sel.line);
    else if (sel.spawn !== null) map.spawns.splice(sel.spawn, 1);
    sel = noSel();
    changed();
    renderSide();
  }

  const onKeyDown = (e: KeyboardEvent) => {
    // Nur in Eingabefeldern ignorieren – ein fokussierter Knopf blockiert keine Kürzel
    if (isTyping(e.target)) return;
    if (!paired || !st || playOpen() || modalOpen()) return;
    // Testlauf: Tastatur steuert die Testfigur
    if (st.phase === 'test') {
      if (e.code === 'Escape') {
        client.emit('cmd', { type: 'testEnd' });
        return;
      }
      keysDown.add(e.code);
      sendTestInput();
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      return;
    }
    if (mode !== 'editor') return;
    if (e.code === 'Space') {
      spaceDown = true;
      e.preventDefault();
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.code === 'KeyZ') return void (e.preventDefault(), action(e.shiftKey ? 'redo' : 'undo'));
    if (ctrl && e.code === 'KeyY') return void (e.preventDefault(), action('redo'));
    if (ctrl && e.code === 'KeyA') {
      e.preventDefault();
      sel = { ...noSel(), all: true };
      return selChanged();
    }
    if (e.code === 'Escape') {
      closePop();
      sel = noSel();
      return selChanged();
    }
    if ((e.code === 'Delete' || e.code === 'Backspace') && hasSel()) {
      e.preventDefault();
      return deleteSel();
    }
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.code] && hasSel()) {
      e.preventDefault();
      if (!e.repeat) snapshot();
      const step = e.shiftKey ? 10 : e.altKey ? 5 : 1;
      moveSel((arrows[e.code][0] * step) / PX_W, (arrows[e.code][1] * step) / PX_H);
      changed();
      updateInspInfo();
      return;
    }
    if (ctrl || e.altKey) return;
    switch (e.code) {
      case 'KeyV':
        return setTool('select');
      case 'KeyL':
        drawKind = 'line';
        return setTool('draw');
      case 'KeyK':
        drawKind = 'box';
        return setTool('draw');
      case 'KeyP':
        return setTool('spawn');
      case 'KeyG':
        return setTool('haz');
      case 'KeyX':
        return setTool('del');
      case 'KeyT':
        return toggleType();
      case 'KeyH':
        // HUD: Karten im Auswahl-Werkzeug direkt ziehen, Einstellungen im Tab MAP
        hudFlashUntil = performance.now() + 1800;
        if (hasSel()) sel = noSel();
        pickTab('map');
        setTool('select');
        sideEl?.querySelector('[data-hudsec]')?.scrollIntoView({ block: 'nearest' });
        setTimeout(draw, 1900);
        return;
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') spaceDown = false;
    if (keysDown.delete(e.code) && st?.phase === 'test') sendTestInput();
  };
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  const onBlur = () => {
    keysDown.clear();
    spaceDown = false;
    if (st?.phase === 'test') sendTestInput();
  };
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', resize);

  // -------------------------------------------------------------------
  //  Kontextbereich: Inspektor (bei Auswahl) oder Tabs MAP · RUNDE · BEAMER · STEUERUNG
  // -------------------------------------------------------------------
  const TABS: [Tab, string][] = [
    ['map', 'MAP'],
    ['runde', 'RUNDE'],
    ['beamer', 'BEAMER'],
    ['steuer', 'STEUERUNG'],
  ];
  const AUTO_TAB: Record<string, Tab> = { lobby: 'runde', map: 'map', test: 'steuer', game: 'runde' };
  function modeKey(): string {
    const ph = st?.phase;
    if (ph === 'test') return 'test';
    if (ph === 'editor') return 'map';
    if (ph === 'lobby') return 'lobby';
    return 'game';
  }
  /** Der Tab folgt dem Modus – außer man hat in diesem Modus selbst einen gewählt */
  function followTab() {
    const k = modeKey();
    if (k === lastModeKey) return;
    if (!lastModeKey && storedTab) manualTab[k] = storedTab;
    lastModeKey = k;
    tab = manualTab[k] ?? AUTO_TAB[k];
  }
  function pickTab(t: Tab) {
    tab = t;
    manualTab[modeKey()] = t;
    save('bb_regie_tab', t);
    renderSide();
  }

  const uiBusy = () => feelDrag || !!padHold;

  function renderSide() {
    if (!sideEl || !st || !alive || uiBusy()) return;
    fixSel();
    const showInsp = mode === 'editor' && hasSel();
    const oldPanel = sideEl.querySelector<HTMLElement>('[data-panel]');
    const oldInsp = sideEl.querySelector<HTMLElement>('[data-insp]');
    const keep = { tab: oldPanel?.dataset.tab, top: oldPanel?.scrollTop ?? 0, insp: oldInsp?.scrollTop ?? 0 };
    sideEl.classList.toggle('has-sel', showInsp);
    sideEl.innerHTML = `
      ${showInsp ? '<section class="rg-insp" data-insp aria-label="Auswahl"></section>' : ''}
      <div class="rg-tabsbox">
        ${mode === 'editor' ? '<div class="rg-toolctx" data-toolctx></div>' : ''}
        <div class="rg-tabs" role="tablist">${TABS.map(([t, label]) => `<button type="button" role="tab" class="${t === tab ? 'on' : ''}" aria-selected="${t === tab}" data-tab="${t}">${label}</button>`).join('')}</div>
        <div class="rg-panel" role="tabpanel" data-panel data-tab="${tab}"></div>
      </div>`;
    if (showInsp) renderInspector();
    renderToolCtx();
    const panel = sideEl.querySelector<HTMLElement>('[data-panel]')!;
    if (tab === 'map') panelMap(panel);
    else if (tab === 'runde') panelRunde(panel);
    else if (tab === 'beamer') panelBeamer(panel);
    else panelSteuer(panel);
    wireCommon(panel);
    if (keep.tab === tab) panel.scrollTop = keep.top;
    const insp = sideEl.querySelector<HTMLElement>('[data-insp]');
    if (insp) insp.scrollTop = keep.insp;
    sideEl.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.tagName === 'BUTTON' && b.addEventListener('click', () => pickTab(b.dataset.tab as Tab)));
  }

  /** Ein/Aus-Schalter (role="switch"); `disabled` = sichtbarer Kurzgrund */
  function sw(label: string, key: string, on: boolean, o: { disabled?: string; sub?: string } = {}) {
    return `<div class="rg-row rg-swrow ${o.disabled ? 'dis' : ''}"><span class="name">${esc(label)}${o.disabled ? `<small class="why">${esc(o.disabled)}</small>` : o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
      <button type="button" class="rg-switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-toggle="${key}" ${o.disabled ? 'disabled' : ''}><span></span></button></div>`;
  }
  /** Segment-Auswahl */
  function seg(attr: string, items: [string, string][], cur: string, label: string) {
    return `<div class="rg-seg wide" role="group" aria-label="${esc(label)}">${items.map(([v, t]) => `<button type="button" ${attr}="${v}" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  }
  const head = (title: string, helpKey?: string) => `<div class="rg-h">${title}${helpKey ? help(helpKey, title) : ''}</div>`;

  // ---------- Werkzeug-Optionen (über den Tabs) ----------
  function renderToolCtx() {
    const box = sideEl?.querySelector<HTMLElement>('[data-toolctx]');
    if (!box) return;
    if (tool === 'draw') {
      box.innerHTML = `${seg('data-dk', [['line', 'LINIE'], ['box', 'KASTEN']], drawKind, 'Zeichnen')}
        <div class="rg-txt">${drawKind === 'line' ? 'Antippen, ziehen, loslassen. Waagerecht rastet ein.' : 'Kasten aufziehen – z. B. einen ganzen Bilderrahmen.'}</div>`;
      box.querySelectorAll<HTMLElement>('[data-dk]').forEach((b) =>
        b.addEventListener('click', () => {
          drawKind = b.dataset.dk as DrawKind;
          renderSide();
        }),
      );
    } else if (tool === 'haz') {
      box.innerHTML = '<section data-hazsec></section>';
      renderHaz();
    } else if (tool === 'spawn') box.innerHTML = `<div class="rg-txt">Tippen = Spawn setzen (max. ${MAX_SPAWNS}), Spawn ziehen = verschieben. Ohne Spawns verteilt das Spiel selbst.</div>`;
    else if (tool === 'del') box.innerHTML = `<div class="rg-txt">Tippen = Objekt löschen (Rückgängig oben).</div>`;
    else box.remove();
  }

  // ---------- Tab MAP ----------
  function panelMap(panel: HTMLElement) {
    panel.innerHTML = `
      <section class="rg-sec" data-checksec></section>
      <section class="rg-sec">
        ${head('MAP', 'map')}
        <div class="rg-row"><input class="rg-input" data-mapname maxlength="40" value="${esc(map.name)}" aria-label="Map-Name">
          <button type="button" class="rg-btn sm main" data-save>${icon('save', 12, '#0B0B12')}SPEICHERN</button></div>
        <div class="rg-row wrap"><button type="button" class="rg-btn sm" data-load>${icon('load', 12, '#F4F1E8')}LADEN</button>
          <button type="button" class="rg-btn sm" data-demo>BEISPIEL</button>
          <button type="button" class="rg-btn sm" data-new>LEER</button></div>
        <div class="rg-maps" data-maps></div>
      </section>
      <section class="rg-sec" data-hudsec></section>
      ${GENERATOR_ENABLED ? '<section class="rg-sec" data-gensec></section>' : ''}`;
    renderCheck();
    renderHud();
    renderMaps();
    if (GENERATOR_ENABLED) renderGen();
  }

  // ---------- Tab RUNDE ----------
  let botMenu = false;
  function panelRunde(panel: HTMLElement) {
    const s = st!;
    const set = s.settings;
    const time = set.mode === 'time';
    const invMode = set.mode === 'invasion';
    const iv = set.invasion;
    const effLimit = time && !set.timeLimit ? 120 : set.timeLimit; // wie am Beamer: Zeit-Modus ohne Limit = 2 Min.
    const suddenOk = effLimit > RULES.suddenMinLimit;
    const list = s.players.slice().sort((a, b) => a.slot - b.slot);
    const dummies = list.some((p) => p.bot && p.bot !== 'cpu');
    const realCount = list.filter((p) => p.connected).length;
    const rows = list
      .map((p) => {
        const col = PLAYER_COLORS[p.slot].main;
        const team = set.teams ? p.slot % 2 : -1;
        const c = chars.find((x) => x.id === p.figure);
        const badge = p.bot ? `<span class="rg-badge ${p.bot === 'cpu' ? 'cpu' : ''}">${p.bot === 'cpu' ? 'CPU' : p.bot === 'jump' ? 'DUMMY ↕' : 'DUMMY'}</span>` : '';
        const state = p.bot ? '' : !p.connected ? 'OFFLINE' : p.ready ? 'BEREIT' : 'WÄHLT …';
        return `<div class="rg-player"><div class="strip" style="background:${team >= 0 ? TEAM_COLORS[team] : col}" title="${team >= 0 ? 'Team ' + TEAM_NAMES[team] : ''}"></div>
          ${c ? `<img src="${figureImage(c, col, 2, 13)}" width="28" height="23" alt="" style="image-rendering:pixelated">` : ''}
          <span class="rg-nm">P${p.slot + 1} ${esc(p.name)}</span>${badge}
          ${team >= 0 ? `<span class="rg-team" style="color:${TEAM_COLORS[team]}">${TEAM_NAMES[team]}</span>` : ''}
          <span class="st">${state}</span>
          ${iconBtn(`data-kick="${esc(p.id)}" data-bot-row="${p.bot ? 1 : 0}"`, 'close', `${p.name} entfernen`, '', 12, '#FF5A3D')}</div>`;
      })
      .join('');
    const teamInfo = (() => {
      if (!set.teams) return '';
      const teams = new Set(list.filter((p) => p.connected && !(p.bot && p.bot !== 'cpu')).map((p) => p.slot % 2));
      return teams.size < 2 && list.length ? 'Nur ein Team besetzt (P1+P3 Rot, P2+P4 Blau)' : '';
    })();
    const can = canStart();
    const times = (time ? RULES.timeLimits.filter((t) => t > 0) : RULES.timeLimits).map((t) => [String(t), t ? t / 60 + ' MIN' : 'AUS'] as [string, string]);
    panel.innerHTML = `
      <section class="rg-sec">
        ${head(`SPIELER ${realCount}/4`, 'players')}
        ${list.length ? rows : `<div class="rg-txt">0/4 · QR-Code am Beamer scannen (Raum <b class="px">${esc(s.code)}</b>)</div>`}
        <div class="rg-row wrap">
          <button type="button" class="rg-btn sm" data-botmenu aria-expanded="${botMenu}" ${list.length >= 4 ? 'disabled' : ''}>${icon('plus', 12, '#F4F1E8')}BOT</button>
          ${dummies ? '<button type="button" class="rg-btn sm" data-resetpct>PROZENT ZURÜCKSETZEN</button>' : ''}
        </div>
        ${botMenu && list.length < 4 ? botMenuHtml() : ''}
        <button type="button" class="rg-btn sm" data-joinself>${icon('phone', 12, '#F4F1E8')}ALS SPIELER BEITRETEN</button>
      </section>
      <section class="rg-sec">
        ${head('MODUS', 'mode')}
        ${seg('data-mode', [['stock', 'LEBEN'], ['time', 'ZEIT'], ['invasion', 'INVASION']], set.mode, 'Modus')}
        ${
          invMode
            ? `<div class="rg-txt">Koop gegen Wellen von Invasoren. Upgrades nach jeder Welle, Boss alle 5 Wellen. Bots spielen nicht mit.</div>
        <div class="rg-row"><span class="name">Wellen</span></div>
        ${seg('data-invw', INV_WAVES.map((w) => [String(w), w ? String(w) : '∞'] as [string, string]), String(iv.waves), 'Wellen')}
        <div class="rg-row"><span class="name">Schwierigkeit</span></div>
        ${seg('data-invd', [['easy', 'LEICHT'], ['normal', 'NORMAL'], ['hard', 'SCHWER']], iv.diff, 'Schwierigkeit')}
        <div class="rg-row"><span class="name">Gegnermenge<small>Horde braucht einen schnellen Beamer (Test: #bb-check)</small></span></div>
        ${seg('data-invh', [['few', 'WENIGE'], ['many', 'VIELE'], ['horde', 'HORDE']], iv.horde, 'Gegnermenge')}
        ${sw('Kern verteidigen', 'inv:core', iv.core, { sub: iv.core ? 'Gegner wollen den Kern zerstören' : 'Nur überleben' })}
        ${sw('Bau-Karten (echte Gegenstände)', 'inv:build', iv.build, { sub: 'Karton/Bilderrahmen aufstellen und nachzeichnen' })}
        ${iv.build ? `<div class="rg-row"><span class="name">Bauzeit</span></div>${seg('data-invb', INV_BUILD_SECS.map((x) => [String(x), x + ' S'] as [string, string]), String(iv.buildSecs), 'Bauzeit')}` : ''}`
            : time
            ? ''
            : `<div class="rg-row"><span class="name">Leben</span>
          ${iconBtn('data-lives="-1"', 'minus', 'Weniger Leben', '', 12)}<span class="rg-val">${set.lives}</span>${iconBtn('data-lives="1"', 'plus', 'Mehr Leben', '', 12)}</div>`
        }
        ${
          invMode
            ? ''
            : `<div class="rg-row"><span class="name">${time ? 'Spieldauer' : 'Zeitlimit (optional)'}</span></div>
        ${seg('data-time', times, String(time && !set.timeLimit ? '' : set.timeLimit), time ? 'Spieldauer' : 'Zeitlimit')}
        ${time && !set.timeLimit ? '<div class="rg-txt">Noch keine Dauer gewählt – es gelten 2 Minuten.</div>' : ''}`
        }
        <div class="rg-row"><span class="name">Spritzer</span></div>
        ${seg('data-splat', [['blood', 'BLUT'], ['ketchup', 'KETCHUP'], ['off', 'AUS']], set.splatter, 'Spritzer')}
      </section>
      ${
        invMode
          ? ''
          : `<section class="rg-sec">
        ${head('REGELN', 'rules')}
        ${sw('Teams (2 gegen 2: Rot/Blau)', 'teams', set.teams, { sub: teamInfo })}
        ${set.teams ? sw('Treffer im eigenen Team', 'ff', set.friendlyFire) : ''}
        ${sw('Items (Senf, Burger)', 'items', set.items)}
        ${sw('Final Smash (Ketchup-Flut)', 'final', set.finalSmash)}
        ${sw('Sudden Death (letzte Minute)', 'sd', set.suddenDeath, { disabled: suddenOk ? '' : 'braucht Zeitlimit' })}
      </section>`
      }
      ${can && st!.phase !== 'game' ? `<div class="rg-why2" role="note">Start nicht möglich: ${esc(can)}</div>` : ''}
      <section class="rg-sec">
        ${head('SPIEL')}
        <button type="button" class="rg-btn sm rg-danger" data-endgame>${icon('close', 12, '#FF5A3D')}SPIEL BEENDEN</button>
        <div class="rg-txt">Alle werden getrennt, der Beamer zeigt wieder den Start-Code für die nächste Gruppe.</div>
      </section>`;
  }
  function botMenuHtml() {
    const opt = (k: string, t: string, d: string) => `<button type="button" class="rg-botopt" data-bot="${k}"><b class="px">${t}</b><span>${d}</span></button>`;
    return `<div class="rg-botmenu" role="menu">
      ${opt('stand', 'DUMMY (STEHT)', 'Steht still, unendlich Leben – zum Üben')}
      ${opt('jump', 'DUMMY (SPRINGT)', 'Springt ab und zu, unendlich Leben')}
      ${opt('cpu', 'CPU', 'Computer-Gegner, spielt normal mit')}</div>`;
  }

  // ---------- Tab BEAMER ----------
  function panelBeamer(panel: HTMLElement) {
    const s = st!;
    const scaleIdx = Math.max(0, SCALE_STEPS.indexOf(map.scale));
    panel.innerHTML = `
      <section class="rg-sec">
        ${head('BEAMER', 'beamer')}
        ${sw('Rahmen + Gitter am Beamer', 'calib', s.settings.calibration)}
        ${sw('Plattformen im Spiel zeigen', 'plat', s.settings.showPlatforms)}
        ${sw('Waagerecht einrasten', 'snap', snap, { sub: 'Laptop: Alt beim Zeichnen = aus' })}
      </section>
      <section class="rg-sec">
        ${head('WELT', 'world')}
        <div class="rg-row"><span class="name">Weltmaßstab<small>Figurengröße, Sprunghöhe, Tempo</small></span>
          ${iconBtn('data-scale="-1"', 'minus', 'Weltmaßstab kleiner', '', 12)}
          <span class="rg-val">${SCALE_STEPS[scaleIdx].toLocaleString('de-DE')}×</span>
          ${iconBtn('data-scale="1"', 'plus', 'Weltmaßstab größer', '', 12)}</div>
        <div class="rg-row"><span class="name">Ganze Map<small>wenn der Beamer verrutscht ist</small></span>
          <button type="button" class="rg-btn sm" data-all>WÄHLEN</button>
          ${iconBtn('data-mz="-1"', 'minus', 'Ganze Map kleiner', '', 12)}
          ${iconBtn('data-mz="1"', 'plus', 'Ganze Map größer', '', 12)}</div>
      </section>
      <section class="rg-sec">
        ${head('DIESES GERÄT')}
        ${fullscreenSupported ? `<button type="button" class="rg-btn sm" data-fs>${icon('fullscreen', 12, '#F4F1E8')}${document.fullscreenElement ? 'VOLLBILD BEENDEN' : 'VOLLBILD'}</button>` : '<div class="rg-txt">Vollbild: im Browser-Menü „Zum Startbildschirm“ hinzufügen.</div>'}
      </section>`;
  }

  // ---------- Tab STEUERUNG ----------
  let expertOpen = false;
  let feelCustom = false;
  function feelPreset(feel: Feel): FeelPresetId | 'eigene' {
    if (feelCustom) return 'eigene';
    for (const pr of FEEL_PRESETS) if ((Object.keys(pr.values) as (keyof FeelNumbers)[]).every((k) => Math.abs((feel[k] as number) - pr.values[k]) < 1e-6)) return pr.id;
    return 'eigene';
  }
  function panelSteuer(panel: HTMLElement) {
    const s = st!;
    const feel: Feel = { ...FEEL_DEFAULTS, ...s.settings.feel };
    const cur = feelPreset(feel);
    const test = s.phase === 'test';
    const dummies = s.players.some((p) => p.bot && p.bot !== 'cpu');
    panel.innerHTML = `
      ${
        test
          ? `<section class="rg-sec">
              ${head('TESTLAUF', 'test')}
              <div class="rg-txt">Gegner zum Ausprobieren:</div>
              <div class="rg-row wrap">
                <button type="button" class="rg-btn sm" data-bot="stand" ${s.players.length >= 4 ? 'disabled' : ''}>+ DUMMY (STEHT)</button>
                <button type="button" class="rg-btn sm" data-bot="jump" ${s.players.length >= 4 ? 'disabled' : ''}>+ DUMMY (SPRINGT)</button>
                <button type="button" class="rg-btn sm" data-bot="cpu" ${s.players.length >= 4 ? 'disabled' : ''}>+ CPU</button>
                ${dummies ? '<button type="button" class="rg-btn sm" data-resetpct>PROZENT ZURÜCKSETZEN</button>' : ''}
              </div>
              <button type="button" class="rg-btn sm main" data-openctrl>${icon('phone', 12, '#0B0B12')}CONTROLLER ÖFFNEN</button>
            </section>`
          : `<div class="rg-tip">Am besten im Testlauf ausprobieren → <button type="button" class="rg-btn sm" data-cmdtest>${icon('play', 12, '#F4F1E8')}TEST</button></div>`
      }
      <section class="rg-sec">
        ${head('STEUERGEFÜHL', 'feel')}
        ${seg('data-preset', [...FEEL_PRESETS.map((p) => [p.id, p.name] as [string, string]), ['eigene', 'EIGENE']], cur, 'Preset')}
        <div class="rg-txt">${cur === 'eigene' ? 'Eigene Werte (unter „Experte“).' : esc(FEEL_PRESETS.find((p) => p.id === cur)!.text)}</div>
        <details class="rg-expert" data-expert ${expertOpen ? 'open' : ''}>
          <summary class="px">EXPERTE</summary>
          ${FEEL_LIMITS.map((l) => {
            const v = feel[l.key] as number;
            return `<label class="rg-feel"><span class="rg-feel-top"><span class="name">${l.label}</span><span class="rg-feel-v" data-fv="${l.key}">${fmtFeel(l.key, v)}</span></span>
              <input type="range" data-feel="${l.key}" min="${l.min}" max="${l.max}" step="${l.step}" value="${v}" aria-label="${l.label}"><span class="rg-txt">${l.hint}</span></label>`;
          }).join('')}
          ${sw('Kantenbremse beim Gehen', 'f:edgeStop', feel.edgeStop)}
          ${sw('Walljump', 'f:wallJump', feel.wallJump)}
          ${sw('Kantengriff', 'f:ledge', feel.ledge)}
          <div class="rg-row"><button type="button" class="rg-btn sm" data-feel-reset>ALLES STANDARD</button></div>
        </details>
      </section>`;
    panel.querySelector<HTMLDetailsElement>('[data-expert]')?.addEventListener('toggle', (e) => (expertOpen = (e.currentTarget as HTMLDetailsElement).open));
    panel.querySelectorAll<HTMLElement>('[data-preset]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.preset;
        const pr = FEEL_PRESETS.find((p) => p.id === id);
        if (!pr) {
          // EIGENE: Experte aufklappen
          feelCustom = true;
          expertOpen = true;
          return renderSide();
        }
        feelCustom = false;
        const f = st!.settings.feel ?? {};
        client.emit('settings', { feel: { ...pr.values, edgeStop: f.edgeStop ?? FEEL_DEFAULTS.edgeStop, wallJump: f.wallJump ?? FEEL_DEFAULTS.wallJump, ledge: f.ledge ?? FEEL_DEFAULTS.ledge } });
      }),
    );
    panel.querySelector('[data-cmdtest]')?.addEventListener('click', () => {
      if (st!.phase === 'lobby') client.emit('cmd', { type: 'editor', open: true });
      pushLive();
      client.emit('cmd', { type: 'test' });
    });
    panel.querySelector('[data-openctrl]')?.addEventListener('click', () => openTestCtrl());
  }

  /** Alle Knöpfe der Tabs (nur vorhandene werden verdrahtet) */
  function wireCommon(root2: HTMLElement) {
    const s = st!;
    const feel: Feel = { ...FEEL_DEFAULTS, ...s.settings.feel };
    const q = <T extends HTMLElement>(sel2: string) => [...root2.querySelectorAll<T>(sel2)];
    q('[data-kick]').forEach((b) =>
      b.addEventListener('click', () => {
        // Bots sofort entfernen, echte Spieler mit zweitem Tipp
        if (b.dataset.botRow !== '1' && b.dataset.confirm !== '1') {
          b.dataset.confirm = '1';
          b.style.background = '#5a1020';
          b.title = 'Nochmal tippen zum Entfernen';
          b.setAttribute('aria-label', 'Nochmal tippen zum Entfernen');
          return;
        }
        client.emit('cmd', { type: 'kick', id: b.dataset.kick });
        // Eigene Spieler-Ansicht entfernt → schließen, sonst tritt sie gleich wieder bei
        if (playLayer && playLayer.myId() === b.dataset.kick) closePlay();
      }),
    );
    q('[data-endgame]').forEach((b) =>
      b.addEventListener('click', () =>
        confirmBox('Spiel beenden?', 'Alle Spieler werden getrennt, du bist dann nicht mehr Host. Der Beamer zeigt wieder den Start-Code.', 'BEENDEN', () =>
          client.emit('cmd', { type: 'end' }),
        ),
      ),
    );
    q('[data-botmenu]').forEach((b) =>
      b.addEventListener('click', () => {
        botMenu = !botMenu;
        renderSide();
      }),
    );
    q('[data-bot]').forEach((b) =>
      b.addEventListener('click', () => {
        botMenu = false;
        // Bot hinzufügen ändert den Beamer-Modus nicht
        client.emit('cmd', { type: 'bot', kind: b.dataset.bot as 'stand' | 'jump' | 'cpu' });
      }),
    );
    q('[data-resetpct]').forEach((b) => b.addEventListener('click', () => client.emit('cmd', { type: 'resetPct' })));
    q('[data-joinself]').forEach((b) => b.addEventListener('click', () => void openPlay()));
    q('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        const m = b.dataset.mode as 'stock' | 'time' | 'invasion';
        // Zeit-Modus braucht eine Dauer: ohne Auswahl 3 Min. vorschlagen
        client.emit('settings', m === 'time' && !s.settings.timeLimit ? { mode: m, timeLimit: RULES.timeLimits[1] } : { mode: m });
      }),
    );
    q('[data-invw]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { invasion: { ...s.settings.invasion, waves: Number(b.dataset.invw) } })));
    q('[data-invd]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { invasion: { ...s.settings.invasion, diff: b.dataset.invd as InvDiff } })));
    q('[data-invh]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { invasion: { ...s.settings.invasion, horde: b.dataset.invh as InvHorde } })));
    q('[data-invb]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { invasion: { ...s.settings.invasion, buildSecs: Number(b.dataset.invb) } })));
    q('[data-splat]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { splatter: b.dataset.splat as 'blood' | 'ketchup' | 'off' })));
    q('[data-lives]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { lives: s.settings.lives + Number(b.dataset.lives) })));
    q('[data-time]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { timeLimit: Number(b.dataset.time) })));
    q('[data-fs]').forEach((b) =>
      b.addEventListener('click', () => {
        void toggleFullscreen();
        setTimeout(renderSide, 400);
      }),
    );
    q<HTMLInputElement>('[data-feel]').forEach((input) => {
      const key = input.dataset.feel as keyof Feel;
      let last = 0;
      input.addEventListener('pointerdown', () => (feelDrag = true));
      input.addEventListener('input', () => {
        feelDrag = true;
        feelCustom = true;
        const v = Number(input.value);
        const out = root2.querySelector(`[data-fv="${key}"]`);
        if (out) out.textContent = fmtFeel(key, v);
        root2.querySelectorAll<HTMLElement>('[data-preset]').forEach((pb) => {
          pb.classList.toggle('on', pb.dataset.preset === 'eigene');
          pb.setAttribute('aria-pressed', String(pb.dataset.preset === 'eigene'));
        });
        const now = performance.now();
        if (now - last > 80) {
          last = now;
          client.emit('settings', { feel: { ...st!.settings.feel, [key]: v } });
        }
      });
      input.addEventListener('change', () => {
        client.emit('settings', { feel: { ...st!.settings.feel, [key]: Number(input.value) } });
        feelDrag = false;
        setTimeout(renderSide, 150);
      });
      input.addEventListener('pointerup', () => (feelDrag = false));
    });
    root2.querySelector('[data-feel-reset]')?.addEventListener('click', () => {
      feelCustom = false;
      client.emit('settings', { feel: null });
    });
    q('[data-toggle]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.toggle;
        if (k?.startsWith('g:')) return;
        if (k?.startsWith('f:')) {
          const key = k.slice(2) as 'edgeStop' | 'wallJump' | 'ledge';
          client.emit('settings', { feel: { ...s.settings.feel, [key]: !feel[key] } });
          return;
        }
        if (k === 'inv:core') client.emit('settings', { invasion: { ...s.settings.invasion, core: !s.settings.invasion.core } });
        if (k === 'inv:build') client.emit('settings', { invasion: { ...s.settings.invasion, build: !s.settings.invasion.build } });
        if (k === 'calib') client.emit('settings', { calibration: !s.settings.calibration });
        if (k === 'sd') client.emit('settings', { suddenDeath: !s.settings.suddenDeath });
        if (k === 'teams') client.emit('settings', { teams: !s.settings.teams });
        if (k === 'ff') client.emit('settings', { friendlyFire: !s.settings.friendlyFire });
        if (k === 'items') client.emit('settings', { items: !s.settings.items });
        if (k === 'final') client.emit('settings', { finalSmash: !s.settings.finalSmash });
        if (k === 'plat') client.emit('settings', { showPlatforms: !s.settings.showPlatforms });
        if (k === 'snap') {
          snap = !snap;
          renderSide();
        }
      }),
    );
    q('[data-scale]').forEach((b) =>
      b.addEventListener('click', () => {
        const scaleIdx = Math.max(0, SCALE_STEPS.indexOf(map.scale));
        snapshot();
        map.scale = SCALE_STEPS[Math.max(0, Math.min(SCALE_STEPS.length - 1, scaleIdx + Number(b.dataset.scale)))];
        changed();
        renderSide();
      }),
    );
    q('[data-all]').forEach((b) =>
      b.addEventListener('click', () => {
        sel = { ...noSel(), all: true };
        setTool('select');
        selChanged();
      }),
    );
    q('[data-mz]').forEach((b) =>
      b.addEventListener('click', () => {
        snapshot();
        const f = Number(b.dataset.mz) > 0 ? 1.01 : 1 / 1.01;
        const sc = (p: NPoint) => {
          p.x = clamp01(0.5 + (p.x - 0.5) * f);
          p.y = clamp01(0.5 + (p.y - 0.5) * f);
        };
        map.lines.forEach((l) => (sc(l.a), sc(l.b)));
        map.spawns.forEach(sc);
        (map.saws ?? []).forEach((q2) => (sc(q2.a), sc(q2.b)));
        (map.portals ?? []).forEach((q2) => (sc(q2.a), sc(q2.b)));
        if (map.lava) map.lava.y = 0.5 + (map.lava.y - 0.5) * f;
        for (const fq of [...(map.fans ?? []), ...map.boxes]) {
          const tl = { x: fq.x, y: fq.y },
            br = { x: fq.x + fq.w, y: fq.y + fq.h };
          sc(tl);
          sc(br);
          fq.x = tl.x;
          fq.y = tl.y;
          fq.w = Math.max(0.002, br.x - tl.x);
          fq.h = Math.max(0.002, br.y - tl.y);
        }
        changed();
      }),
    );
    const nameIn = root2.querySelector<HTMLInputElement>('[data-mapname]');
    nameIn?.addEventListener('change', () => {
      map.name = nameIn.value.trim() || map.name;
      changed();
      renderHead();
    });
    root2.querySelector('[data-save]')?.addEventListener('click', () => {
      if (nameIn) map.name = nameIn.value.trim() || map.name;
      client.emit('editor:map', { map, sel });
      client.emit('map:save', { name: map.name }, (r: { ok: boolean; cloud?: boolean }) => {
        if (r.ok) dirty = false;
        toast(r.ok ? (r.cloud ? `„${map.name}“ gespeichert` : `„${map.name}“ nur im Beamer-Browser gespeichert`) : 'Speichern fehlgeschlagen', null, 2200);
        mapList = null;
        renderHead();
      });
    });
    root2.querySelector('[data-load]')?.addEventListener('click', () => {
      client.emit('map:list', (list: MapListEntry[]) => {
        mapList = list;
        renderMaps();
      });
    });
    root2.querySelector('[data-demo]')?.addEventListener('click', () =>
      guardDirty('Beispiel-Map laden?', () => replaceMap(demoMap(), 'Beispiel-Map geladen')),
    );
    root2.querySelector('[data-new]')?.addEventListener('click', () =>
      confirmBox('Map leeren?', dirty ? 'Ungespeicherte Änderungen gehen verloren (Rückgängig holt sie zurück).' : 'Alle Linien, Kästen, Spawns und Gefahren werden entfernt. Rückgängig holt sie zurück.', 'LEEREN', () =>
        replaceMap(emptyMap(), 'Map geleert'),
      ),
    );
  }

  /** Map ersetzen (Leer, Beispiel, Laden) – per Rückgängig wiederherstellbar */
  function replaceMap(m: MapData, msg: string) {
    snapshot();
    map = m;
    sel = noSel();
    mapList = null;
    changed();
    dirty = false;
    renderHead();
    renderSide();
    toast(msg, { label: 'RÜCKGÄNGIG', fn: () => action('undo') }, 4000);
  }
  /** Bei ungespeicherten Änderungen erst fragen */
  function guardDirty(title: string, fn: () => void) {
    if (!dirty) return fn();
    confirmBox(title, 'Die aktuelle Map hat ungespeicherte Änderungen. Rückgängig holt sie danach zurück.', 'TROTZDEM', fn);
  }

  function renderMaps() {
    const box = sideEl?.querySelector<HTMLElement>('[data-maps]');
    if (!box) return;
    if (!mapList) {
      box.innerHTML = '';
      return;
    }
    if (!mapList.length) {
      box.innerHTML = '<div class="rg-hint">Noch keine gespeicherten Maps.</div>';
      return;
    }
    box.innerHTML = mapList
      .map(
        (m) => `<div class="rg-map"><button type="button" class="n" data-file="${esc(m.file)}">${esc(m.name)}<small>${m.lines} Linien · ${new Date(m.updated).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</small></button>
        <button type="button" class="rg-btn icon sm" data-delf="${esc(m.file)}" aria-label="Map ${esc(m.name)} löschen" title="Löschen">${icon('trash', 12, '#FF5A3D')}</button></div>`,
      )
      .join('');
    box.querySelectorAll<HTMLElement>('[data-file]').forEach((b) =>
      b.addEventListener('click', () =>
        guardDirty('Map laden?', () =>
          client.emit('map:load', { file: b.dataset.file }, (r: { ok: boolean; map?: MapData }) => {
            if (!r.ok || !r.map) return banner('Laden fehlgeschlagen', 2000);
            replaceMap(r.map, `„${r.map.name}“ geladen`);
          }),
        ),
      ),
    );
    box.querySelectorAll<HTMLElement>('[data-delf]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.confirm !== '1') {
          b.dataset.confirm = '1';
          b.style.background = '#5a1020';
          return;
        }
        client.emit('map:delete', { file: b.dataset.delf }, () =>
          client.emit('map:list', (list: MapListEntry[]) => {
            mapList = list;
            renderMaps();
          }),
        );
      }),
    );
  }

  /** Eigenschaften von Gefahren und bewegten Plattformen ändern („schlüssel:wert“) */
  function hzAction(act: string) {
    const [key, arg] = act.split(':');
    const dir = arg === '+' ? 1 : arg === '-' ? -1 : 0;
    const Hn = unitH(map.scale);
    snapshot();
    const lava = map.lava;
    const sw = (map.saws ?? []).find((q) => q.id === sel.haz);
    const fn = (map.fans ?? []).find((q) => q.id === sel.haz);
    const bx = sel.box ? map.boxes.find((q) => q.id === sel.box) : null;
    const clampV = (v: number, lim: { min: number; max: number }) => Math.max(lim.min, Math.min(lim.max, v));
    if (key === 'rise' && lava && sel.haz === 'lava') lava.rise = arg as LavaRise;
    else if (key === 'speed' && sw) sw.speed = clampV(sw.speed + dir, HAZ_LIMITS.sawSpeed);
    else if (key === 'r' && sw) sw.r = clampV(sw.r + dir * 0.5, HAZ_LIMITS.sawR);
    else if (key === 'dir' && fn) fn.dir = arg as FanDir;
    else if (key === 'power' && fn) fn.power = clampV(fn.power + dir, HAZ_LIMITS.fanPower);
    else if (key === 'on' && fn) fn.on = clampV(fn.on + dir, { min: 1, max: HAZ_LIMITS.fanSecs.max });
    else if (key === 'off' && fn) fn.off = clampV(fn.off + dir, HAZ_LIMITS.fanSecs);
    else if (bx && key === 'bmove') {
      if (arg === 'on') {
        bx.move = { dx: (6 * Hn) / 480, dy: 0, period: 6 };
        bx.walls = false;
      } else delete bx.move;
    } else if (bx?.move && (key === 'bdx' || key === 'bdy' || key === 'bper')) {
      if (key === 'bdx') bx.move.dx += (dir * Hn) / 480;
      if (key === 'bdy') bx.move.dy += (dir * Hn) / 270;
      if (key === 'bper') bx.move.period = clampV(bx.move.period + dir, HAZ_LIMITS.period);
      if (Math.abs(bx.move.dx) < 0.001 && Math.abs(bx.move.dy) < 0.001) delete bx.move;
    }
    changed();
    renderSide();
  }

  /** Gefahren hinzufügen (in der Mitte der Ansicht) */
  function addHazard(kind: string) {
    const c = clampN(toNorm(view().cw / 2, view().ch / 2));
    const id = (p: string) => p + Date.now().toString(36) + Math.floor(Math.random() * 100);
    snapshot();
    if (kind === 'lava') {
      map.lava = { y: 0.9, rise: 'off' };
      sel = { ...noSel(), haz: 'lava' };
    } else if (kind === 'saw' && (map.saws ?? []).length < MAX_SAWS) {
      const sw: Saw = { id: id('saw'), a: { x: Math.max(0, c.x - 0.12), y: c.y }, b: { x: Math.min(1, c.x + 0.12), y: c.y }, speed: 4, r: 1 };
      map.saws = [...(map.saws ?? []), sw];
      sel = { ...noSel(), haz: sw.id };
    } else if (kind === 'fan' && (map.fans ?? []).length < MAX_FANS) {
      const f: Fan = { id: id('fan'), x: Math.max(0, c.x - 0.04), y: Math.max(0, c.y - 0.15), w: 0.08, h: 0.3, dir: 'up', power: 2, on: 3, off: 0 };
      map.fans = [...(map.fans ?? []), f];
      sel = { ...noSel(), haz: f.id };
    } else if (kind === 'portal' && (map.portals ?? []).length < MAX_PORTALS) {
      const pr: Portal = { id: id('por'), a: { x: Math.max(0, c.x - 0.15), y: c.y }, b: { x: Math.min(1, c.x + 0.15), y: c.y } };
      map.portals = [...(map.portals ?? []), pr];
      sel = { ...noSel(), haz: pr.id };
    } else {
      history_pop();
      return;
    }
    setTool('select');
    changed();
    renderSide();
  }
  function history_pop() {
    undo.pop();
  }

  /** Werkzeug GEFAHR: hinzufügen und auswählen */
  function renderHaz() {
    const box = sideEl?.querySelector<HTMLElement>('[data-hazsec]');
    if (!box) return;
    const chips: string[] = [];
    if (map.lava) chips.push(`<button type="button" class="rg-chipsm" data-pickhaz="lava">LAVA</button>`);
    (map.saws ?? []).forEach((q, i) => chips.push(`<button type="button" class="rg-chipsm" data-pickhaz="${esc(q.id)}">SÄGE ${i + 1}</button>`));
    (map.fans ?? []).forEach((q, i) => chips.push(`<button type="button" class="rg-chipsm" data-pickhaz="${esc(q.id)}">TURBINE ${i + 1}</button>`));
    (map.portals ?? []).forEach((q, i) => chips.push(`<button type="button" class="rg-chipsm" data-pickhaz="${esc(q.id)}">PORTAL ${i + 1}</button>`));
    const moving = map.boxes.filter((b) => b.move).length;
    box.innerHTML = `${head('GEFAHREN', 'haz')}
      <div class="rg-row wrap">
        <button type="button" class="rg-btn sm" data-addhaz="lava" ${map.lava ? 'disabled' : ''}>+ LAVA</button>
        <button type="button" class="rg-btn sm" data-addhaz="saw" ${(map.saws ?? []).length >= MAX_SAWS ? 'disabled' : ''}>+ KREISSÄGE</button>
        <button type="button" class="rg-btn sm" data-addhaz="fan" ${(map.fans ?? []).length >= MAX_FANS ? 'disabled' : ''}>+ TURBINE</button>
        <button type="button" class="rg-btn sm" data-addhaz="portal" ${(map.portals ?? []).length >= MAX_PORTALS ? 'disabled' : ''}>+ PORTALE</button></div>
      ${chips.length || moving ? `<div class="rg-chips">${chips.join('')}${moving ? `<span class="rg-chipsm">${moving} BEWEGTE PLATTFORM${moving === 1 ? '' : 'EN'}</span>` : ''}</div>` : ''}`;
    box.querySelectorAll<HTMLElement>('[data-addhaz]').forEach((b2) => b2.addEventListener('click', () => addHazard(b2.dataset.addhaz!)));
    box.querySelectorAll<HTMLElement>('[data-pickhaz]').forEach((el) =>
      el.addEventListener('click', () => {
        sel = { ...noSel(), haz: el.dataset.pickhaz! };
        selChanged();
      }),
    );
  }

  /** Spielbarkeits-Check: Maße in H, Erreichbarkeit */
  function renderCheck() {
    const box = sideEl?.querySelector<HTMLElement>('[data-checksec]');
    if (!box) return;
    const a = analysis();
    const bad = a.issues.filter((i) => i.severity === 'bad');
    const warn = a.issues.filter((i) => i.severity === 'warn');
    const items = a.surfaces
      .map((s) => `<button type="button" class="rg-chipsm ${a.reachable.has(s.id) ? '' : 'bad'}" data-pick="${esc(s.id)}" title="${esc(s.label)}" aria-label="${esc(s.label)} auswählen">${esc(s.label.replace('Plattform ', 'P').replace('Kasten ', 'K').replace('Linie ', 'L'))} ${fmtH(s.wH)}H</button>`)
      .join('');
    box.innerHTML = `${head('SPIELBARKEIT', 'check')}
      <div class="px" style="font-size:14px;color:${bad.length ? '#FF5A3D' : '#6FF2A0'}">${a.surfaces.length ? (bad.length ? bad.length + ' PROBLEM' + (bad.length === 1 ? '' : 'E') : 'ALLES ERREICHBAR') : 'NOCH KEINE PLATTFORMEN'}</div>
      ${a.surfaces.length ? `<div class="rg-chips">${items}</div>` : ''}
      ${[...bad, ...warn].map((i) => `<div class="rg-issue ${i.severity}" ${i.surface ? `data-pick="${esc(i.surface)}" role="button" tabindex="0"` : ''}>${esc(i.text)}</div>`).join('')}`;
    box.querySelectorAll<HTMLElement>('[data-pick]').forEach((el) =>
      el.addEventListener('click', () => {
        const id = el.dataset.pick!;
        if (map.boxes.some((b) => b.id === id)) sel = { ...noSel(), box: id };
        else if (map.lines.some((l) => l.id === id)) sel = { ...noSel(), line: id };
        else return;
        setTool('select');
        selChanged();
      }),
    );
  }

  /** Generator: Rest der Plattformen ergänzen */
  function renderGen() {
    const box = sideEl?.querySelector<HTMLElement>('[data-gensec]');
    if (!box) return;
    const genCount = map.boxes.filter((b) => b.gen).length;
    box.innerHTML = `<div class="rg-h">GENERATOR</div>
      <div class="rg-hint">Zeichne die echten Objekte (Rahmen, Regale), der Rest wird ergänzt: Hauptplattform und weitere Plattformen nach den Maßen, von der Hauptplattform erreichbar.</div>
      <div class="rg-chips">${TEMPLATES.map((t) => `<button type="button" class="rg-btn sm ${gen.template === t.id ? 'on' : ''}" data-gtpl="${t.id}" title="${esc(t.text)}">${esc(t.name.toUpperCase())}</button>`).join('')}</div>
      <div class="rg-row"><span class="name">Plattformen gesamt</span>
        <button type="button" class="rg-btn icon sm" data-gtotal="-1">${icon('minus', 12, '#F4F1E8')}</button><span class="rg-val">${gen.total}</span>
        <button type="button" class="rg-btn icon sm" data-gtotal="1">${icon('plus', 12, '#F4F1E8')}</button></div>
      ${sw('Symmetrisch', 'g:sym', gen.symmetric)}
      <div class="rg-row"><button type="button" class="rg-btn sm main" data-gen="make">${icon('play', 12, '#0B0B12')}ERGÄNZEN</button>
        <button type="button" class="rg-btn sm" data-gen="dice" ${genCount ? '' : 'disabled'}>WÜRFELN</button>
        <button type="button" class="rg-btn sm" data-gen="clear" ${genCount ? '' : 'disabled'}>ENTFERNEN (${genCount})</button></div>
      <div class="rg-hint">Erzeugte Plattformen sind virtuell (im Spiel sichtbar, hier cyan). „Würfeln“ erzeugt eine andere Variante.</div>`;
    box.querySelectorAll<HTMLElement>('[data-gtpl]').forEach((b2) =>
      b2.addEventListener('click', () => {
        gen = { ...gen, template: b2.dataset.gtpl as GenOptions['template'] };
        renderGen();
      }),
    );
    box.querySelectorAll<HTMLElement>('[data-gtotal]').forEach((b2) =>
      b2.addEventListener('click', () => {
        gen = { ...gen, total: Math.max(1, Math.min(8, gen.total + Number(b2.dataset.gtotal))) };
        renderGen();
      }),
    );
    box.querySelector('[data-toggle="g:sym"]')?.addEventListener('click', () => {
      gen = { ...gen, symmetric: !gen.symmetric };
      renderGen();
    });
    box.querySelectorAll<HTMLElement>('[data-gen]').forEach((b2) =>
      b2.addEventListener('click', () => {
        const what = b2.dataset.gen;
        snapshot();
        if (what === 'clear') map = withoutGenerated(map);
        else {
          gen = { ...gen, seed: what === 'dice' ? Math.floor(Math.random() * 1e9) + 1 : gen.seed || 1 };
          map = generate(map, gen);
        }
        sel = noSel();
        changed();
        renderSide();
        banner(what === 'clear' ? 'Erzeugte Plattformen entfernt' : 'Plattformen ergänzt – im Check prüfen', 2200);
      }),
    );
  }

  /** HUD: Größe und Position der Prozent-/Leben-Karten */
  function renderHud() {
    const box = sideEl?.querySelector<HTMLElement>('[data-hudsec]');
    if (!box) return;
    const h = hudNow();
    box.innerHTML = `${head('HUD (PROZENT &amp; LEBEN)', 'hud')}
      <label class="rg-feel"><span class="rg-feel-top"><span class="name">Größe</span><span class="rg-feel-v" data-hv>${Math.round(h.size * 100)} %</span></span>
        <input type="range" data-hscale min="${HUD_SCALE.min}" max="${HUD_SCALE.max}" step="${HUD_SCALE.step}" value="${h.size}" aria-label="HUD-Größe"></label>
      <div class="rg-row wrap">${HUD_PRESETS.map((pr) => `<button type="button" class="rg-btn sm" data-hpreset="${pr.id}">${pr.name}</button>`).join('')}</div>
      <div class="rg-txt">Karte ${Math.round(HUD_BASE.w * h.size)} × ${Math.round(HUD_BASE.h * h.size)} px · einzeln: Karte auf der Zeichenfläche ziehen.</div>`;
    const sc = box.querySelector<HTMLInputElement>('[data-hscale]');
    if (sc) {
      let last = 0;
      sc.addEventListener('pointerdown', () => (feelDrag = true));
      sc.addEventListener('input', () => {
        feelDrag = true;
        const v = Number(sc.value);
        const out = box.querySelector('[data-hv]');
        if (out) out.textContent = Math.round(v * 100) + ' %';
        const now = performance.now();
        if (now - last > 80) {
          last = now;
          hudDraft = { ...hudNow(), size: v };
          client.emit('settings', { hud: hudDraft });
        }
      });
      sc.addEventListener('change', () => {
        client.emit('settings', { hud: { ...hudNow(), size: Number(sc.value) } });
        hudDraft = null;
        feelDrag = false;
        setTimeout(renderSide, 150);
      });
      sc.addEventListener('pointerup', () => (feelDrag = false));
    }
    box.querySelectorAll<HTMLElement>('[data-hpreset]').forEach((b2) =>
      b2.addEventListener('click', () => client.emit('settings', { hud: applyHudPreset(hudNow(), b2.dataset.hpreset as HudPreset) })),
    );
  }

  /** Inspektor: ausgewähltes Objekt, Eigenschaften, Feinjustierung */
  function renderInspector() {
    const box = sideEl?.querySelector<HTMLElement>('[data-insp]');
    if (!box) return;
    const l = sel.line && !sel.all ? map.lines.find((q) => q.id === sel.line) : null;
    const bx = sel.box && !sel.all ? map.boxes.find((q) => q.id === sel.box) : null;
    const stepper = (label: string, key: string, text: string) =>
      `<div class="rg-row"><span class="name">${label}</span>${iconBtn(`data-hz="${key}:-"`, 'minus', label + ' weniger', '', 12)}<span class="rg-val" style="min-width:56px">${text}</span>${iconBtn(`data-hz="${key}:+"`, 'plus', label + ' mehr', '', 12)}</div>`;
    const hid = sel.haz && !sel.all ? sel.haz : null;
    const lava = hid === 'lava' ? map.lava : null;
    const sw2 = hid ? (map.saws ?? []).find((q) => q.id === hid) : null;
    const fn = hid ? (map.fans ?? []).find((q) => q.id === hid) : null;
    const pr = hid ? (map.portals ?? []).find((q) => q.id === hid) : null;
    const set = st!.settings;
    const suddenLive = set.suddenDeath && (set.mode === 'time' ? set.timeLimit || 120 : set.timeLimit) > RULES.suddenMinLimit;
    const rises: [LavaRise, string][] = [
      ['off', 'STEHT'],
      ['sudden', 'SUDDEN D.'],
      ['slow', 'LANGSAM'],
    ];
    const dirs: [FanDir, IconName, string][] = [
      ['left', 'left', 'nach links'],
      ['up', 'up', 'nach oben'],
      ['down', 'down', 'nach unten'],
      ['right', 'right', 'nach rechts'],
    ];
    const hazProps = lava
      ? `<div class="rg-row"><span class="name">Steigt</span></div>${seg('data-hz', rises.map(([k, t]) => ['rise:' + k, t] as [string, string]), 'rise:' + lava.rise, 'Lava steigt')}
         ${lava.rise === 'sudden' && !suddenLive ? '<div class="rg-txt warn">Wirkt nur mit Sudden Death (Tab RUNDE: Zeitlimit + Sudden Death).</div>' : ''}`
      : sw2
        ? `${stepper('Tempo (H/s)', 'speed', String(sw2.speed))}${stepper('Radius (H)', 'r', String(sw2.r))}`
        : fn
          ? `<div class="rg-row"><span class="name">Richtung</span>${dirs.map(([k, ic, t]) => `<button type="button" class="rg-btn icon sm ${fn.dir === k ? 'on' : ''}" data-hz="dir:${k}" aria-label="Turbine bläst ${t}" aria-pressed="${fn.dir === k}" title="${t}">${icon(ic, 12, fn.dir === k ? '#0B0B12' : '#F4F1E8')}</button>`).join('')}</div>
             ${stepper('Stärke', 'power', 'I'.repeat(fn.power))}${stepper('An (Sek.)', 'on', String(fn.on))}${stepper('Aus (Sek.)', 'off', fn.off > 0 ? String(fn.off) : 'nie')}`
          : '';
    const mv = bx?.move;
    const moveProps =
      bx && bx.virtual
        ? mv
          ? `${sw('Bewegt sich', 'bmove', true)}
             ${stepper('Weg →/← (H)', 'bdx', fmtH((mv.dx * 480) / unitH(map.scale)))}${stepper('Weg ↓/↑ (H)', 'bdy', fmtH((mv.dy * 270) / unitH(map.scale)))}${stepper('Hin+zurück (Sek.)', 'bper', String(mv.period))}`
          : sw('Bewegt sich', 'bmove', false)
        : bx
          ? sw('Bewegt sich', 'bmove', false, { disabled: 'nur virtuelle Plattformen' })
          : '';
    // Was die Feinjustierung bewegt
    const target =
      l && !sel.all
        ? seg('data-tgt', [['a', 'PUNKT A'], ['b', 'PUNKT B'], ['all', 'GANZE']], sel.point ?? 'all', 'Feinjustierung bewegt')
        : bx || fn
          ? seg('data-tgt', [['all', bx ? 'GANZER KASTEN' : 'GANZ'], ['size', 'GRÖSSE']], sel.handle ? 'size' : 'all', 'Feinjustierung bewegt')
          : sw2 || pr
            ? seg('data-tgt', [['a', 'A'], ['b', 'B'], ['all', 'BEIDE']], sel.hpt ?? 'all', 'Feinjustierung bewegt')
            : '';
    box.innerHTML = `
      <div class="rg-insp-head">${head('AUSWAHL', inspHelp())}<span class="rg-grow"></span>
        <button type="button" class="rg-btn sm" data-desel aria-label="Auswahl aufheben" title="Auswahl aufheben (Esc)">FERTIG</button>
        ${iconBtn('data-delsel', 'trash', 'Auswahl löschen (Entf)', '', 14, '#FF5A3D')}</div>
      <div class="rg-insp-name px" data-inspinfo>${esc(selText())}</div>
      ${l ? seg('data-ltype', [['pass', 'DURCHLÄSSIG'], ['solid', 'FEST']], l.type, 'Linientyp') : ''}
      ${
        bx
          ? `${
              bx.walls && !bx.move
                ? `<div class="rg-row"><span class="name">Oberseite: FEST<small>Kasten mit Wänden ist rundum fest – durchlässig nur ohne Wände</small></span></div>`
                : seg('data-btop', [['pass', 'DURCHLÄSSIG'], ['solid', 'FEST']], bx.top, 'Oberseite')
            }
             <div class="rg-row"><span class="name">Wand<small>gibt es den Kasten an der Wand?</small></span></div>
             ${seg('data-breal', [['1', 'ECHT'], ['0', 'VIRTUELL']], bx.virtual ? '0' : '1', 'Wand')}
             ${sw('Seitenwände (Walljump)', 'bwalls', bx.walls)}
             ${moveProps}
             <div class="rg-row"><button type="button" class="rg-btn sm" data-bdup>DUPLIZIEREN</button></div>`
          : ''
      }
      ${hazProps}
      ${target}
      <div class="rg-pad" data-pad role="group" aria-label="Feinjustierung">
        <button type="button" class="u" data-nudge="0,-1" aria-label="Hoch">${icon('up', 20, '#F4F1E8')}</button>
        <button type="button" class="l" data-nudge="-1,0" aria-label="Links">${icon('left', 20, '#F4F1E8')}</button>
        <button type="button" class="m px" data-step aria-label="Schrittweite ${nudgeStep} Pixel – tippen zum Wechseln" title="Schrittweite 1 / 5 / 10 px">${nudgeStep}<small>PX</small></button>
        <button type="button" class="r" data-nudge="1,0" aria-label="Rechts">${icon('right', 20, '#F4F1E8')}</button>
        <button type="button" class="d" data-nudge="0,1" aria-label="Runter">${icon('down', 20, '#F4F1E8')}</button>
      </div>`;
    const re = () => {
      changed();
      renderSide();
    };
    box.querySelector('[data-desel]')?.addEventListener('click', () => {
      sel = noSel();
      selChanged();
    });
    box.querySelector('[data-delsel]')?.addEventListener('click', () => deleteSel());
    box.querySelectorAll<HTMLElement>('[data-ltype]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!l) return;
        snapshot();
        l.type = b.dataset.ltype as 'pass' | 'solid';
        re();
      }),
    );
    box.querySelectorAll<HTMLElement>('[data-btop]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!bx) return;
        snapshot();
        bx.top = b.dataset.btop as 'pass' | 'solid';
        re();
      }),
    );
    box.querySelectorAll<HTMLElement>('[data-breal]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!bx) return;
        snapshot();
        bx.virtual = b.dataset.breal === '0';
        if (!bx.virtual) delete bx.move;
        delete bx.gen; // von Hand geändert → bleibt beim Neu-Erzeugen erhalten
        re();
      }),
    );
    box.querySelectorAll<HTMLElement>('[data-toggle]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.toggle === 'bwalls' && bx) {
          snapshot();
          bx.walls = !bx.walls;
          re();
        } else if (b.dataset.toggle === 'bmove' && bx) hzAction(bx.move ? 'bmove:off' : 'bmove:on');
      }),
    );
    box.querySelector('[data-bdup]')?.addEventListener('click', () => {
      if (!bx || map.boxes.length >= MAX_BOXES) return;
      snapshot();
      const copy: MapBox = { ...bx, id: 'b' + Date.now().toString(36) + Math.floor(Math.random() * 1000), x: Math.min(1 - bx.w, bx.x + 0.03), y: Math.min(1 - bx.h, bx.y + 0.03) };
      delete copy.gen;
      map.boxes.push(copy);
      sel = { ...noSel(), box: copy.id };
      re();
    });
    box.querySelectorAll<HTMLElement>('[data-hz]').forEach((b2) => b2.addEventListener('click', () => hzAction(b2.dataset.hz!)));
    box.querySelectorAll<HTMLElement>('[data-tgt]').forEach((b) =>
      b.addEventListener('click', () => {
        const t = b.dataset.tgt!;
        if (l) sel = { ...sel, point: t === 'all' ? null : (t as 'a' | 'b') };
        else if (bx || fn) sel = { ...sel, handle: t === 'size' ? 'br' : null };
        else sel = { ...sel, hpt: t === 'all' ? null : (t as 'a' | 'b') };
        selChanged();
      }),
    );
    box.querySelector('[data-step]')?.addEventListener('click', () => {
      nudgeStep = nudgeStep === 1 ? 5 : nudgeStep === 5 ? 10 : 1;
      renderInspector();
    });
    box.querySelectorAll<HTMLElement>('[data-nudge]').forEach((b) => {
      const [dx, dy] = b.dataset.nudge!.split(',').map(Number);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          /* egal */
        }
        padStart(dx, dy);
      });
      const stop = () => padEnd();
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointercancel', stop);
      b.addEventListener('lostpointercapture', stop);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      // Tastatur (Enter/Leertaste auf dem Knopf): ein Schritt
      b.addEventListener('click', (e) => {
        if ((e as MouseEvent).detail !== 0) return;
        snapshot();
        nudge(dx, dy);
        changed();
      });
    });
  }
  function inspHelp(): string {
    if (sel.box) return 'box';
    if (sel.haz === 'lava') return 'lava';
    if (sel.haz) return (map.saws ?? []).some((q) => q.id === sel.haz) ? 'saw' : (map.fans ?? []).some((q) => q.id === sel.haz) ? 'fan' : 'portal';
    return 'nudge';
  }

  // ---------- Feinjustierung: Halten wiederholt, wird schneller ----------
  let padHold: { dx: number; dy: number; n: number; timer: number } | null = null;
  function nudge(dx: number, dy: number) {
    moveSel((dx * nudgeStep) / PX_W, (dy * nudgeStep) / PX_H);
    changed(false);
    updateInspInfo();
  }
  function padStart(dx: number, dy: number) {
    padEnd(false);
    snapshot();
    nudge(dx, dy);
    padHold = { dx, dy, n: 0, timer: window.setTimeout(padTick, 380) };
  }
  function padTick() {
    if (!padHold) return;
    nudge(padHold.dx, padHold.dy);
    padHold.n++;
    padHold.timer = window.setTimeout(padTick, Math.max(30, 130 - padHold.n * 10));
  }
  function padEnd(commit = true) {
    if (!padHold) return;
    clearTimeout(padHold.timer);
    padHold = null;
    if (commit) {
      changed();
      renderSide();
    }
  }
  /** Nur die Texte aktualisieren (beim Ziehen/Halten nicht neu aufbauen) */
  function updateInspInfo() {
    const el = sideEl?.querySelector('[data-inspinfo]');
    if (el) el.textContent = selText();
    updateSelInfo();
  }

  // -------------------------------------------------------------------
  //  Hinweise, Hilfe, Bestätigungen
  // -------------------------------------------------------------------
  let toastTimer = 0;
  function toast(text: string, act: { label: string; fn: () => void } | null = null, ms = 3000) {
    const box = shell.querySelector<HTMLElement>('[data-toasts]');
    if (!box) return;
    box.innerHTML = `<div class="rg-toast"><span>${esc(text)}</span>${act ? `<button type="button" class="rg-btn sm" data-tact>${esc(act.label)}</button>` : ''}</div>`;
    box.querySelector('[data-tact]')?.addEventListener('click', () => {
      box.innerHTML = '';
      act?.fn();
    });
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (box.innerHTML = ''), ms);
  }
  const banner = (text: string, ms = 3000) => toast(text, null, ms);

  /** Map-Änderung, während der Beamer die Lobby zeigt: nur Hinweis, kein automatischer Wechsel */
  function lobbyHint() {
    const now = performance.now();
    if (now - lobbyHintAt < 15000) return;
    lobbyHintAt = now;
    toast('Beamer zeigt noch die Lobby', { label: 'MAP ZEIGEN', fn: () => showOnBeamer(true) }, 6000);
  }

  const HELP: Record<string, string> = {
    canvas:
      'Ein Finger: Werkzeug benutzen. Zwei Finger: zoomen und verschieben. Doppeltipp auf eine leere Fläche: ganze Map einpassen. Am Laptop: Mausrad = Zoom, Leertaste+Ziehen oder rechte Maustaste = verschieben, Umschalt beim Ziehen = fein (¼), Pfeiltasten = 1 px (Umschalt 10 px). Kürzel: V Auswahl, L Linie, K Kasten, P Spawn, G Gefahr, X Löschen, T Typ wechseln, H HUD.',
    nudge: 'Pfeile tippen = ein Schritt, halten = wiederholt (immer schneller). Die Mitte schaltet die Schrittweite 1 / 5 / 10 px um. Jede Änderung ist sofort an der Wand zu sehen.',
    box: 'ECHT = es gibt das Objekt wirklich an der Wand, im Spiel unsichtbar. VIRTUELL = wird im Spiel als Licht gezeichnet; nur virtuelle Plattformen können sich bewegen (der gestrichelte Kasten ist die Endposition, Figuren fahren mit). „Größe“: Pfeile ändern Breite und Höhe; am Laptop auch Kanten ziehen.',
    lava: 'Lava füllt alles unter der Linie. Ziehen oder Pfeile = Höhe. Treffer: Schaden und Schleudern nach oben. „Sudden D.“ steigt erst im Sudden Death.',
    saw: 'Die Säge fährt zwischen A und B hin und her. Beide Punkte gleich oder Tempo 0 = steht still.',
    fan: 'Das Rechteck ist das Windfeld. „Aus nie“ = bläst immer.',
    portal: 'Wer in ein Ende eintritt, kommt am anderen heraus (kurze Sperre gegen Zurückspringen).',
    haz: 'Neue Gefahren erscheinen in der Mitte der Ansicht und sind gleich ausgewählt. Bewegte Plattformen: Kasten wählen → Wand VIRTUELL → „Bewegt sich“. Gefahren zählen nicht für den Erreichbarkeits-Check.',
    check: `1 H = Figurenhöhe (${Math.round(unitH(1))} Welt-px bei Maßstab 1). Empfohlen: Hauptplattform ${GUIDE.mainMin}–${GUIDE.mainMax} H, kleine ${GUIDE.smallMin}–${GUIDE.smallMax} H, Etagenabstand ${GUIDE.levelMin}–${GUIDE.levelMax} H, Plattformdicke ${GUIDE.thickMin}–${GUIDE.thickMax} H. Geprüft wird mit Sprung + Doppelsprung (ohne Recovery). Antippen springt zur Plattform.`,
    map: 'Speichern legt die Map im Raum ab (mit Internet in der Cloud, sonst im Beamer-Browser). „Leer“ und „Laden“ fragen bei ungespeicherten Änderungen nach; Rückgängig holt die alte Map zurück.',
    hud: 'Die Karten mit Prozent und Leben: Größe hier, Position über die festen Plätze – oder im Auswahl-Werkzeug eine gestrichelte Karte auf der Zeichenfläche antippen und ziehen, damit nichts von der Wand abgeschnitten wird.',
    players:
      'Spieler treten per QR-Code am Beamer bei. „+ Bot“ fügt Dummys oder einen CPU-Gegner hinzu. Dummys haben unendlich Leben und zählen nicht fürs Spielende – sie sind auch im Testlauf dabei. Bots entfernt ✕ sofort, echte Spieler nach einem zweiten Tipp. Teams ergeben sich aus dem Platz: P1+P3 Rot, P2+P4 Blau.',
    mode: 'LEBEN: Wer keine Leben mehr hat, scheidet aus; ein Zeitlimit ist optional. ZEIT: K.O. = +1 Punkt, selbst rausfallen = −1; Leben spielen keine Rolle, es zählt die Spieldauer.',
    rules: `Sudden Death: nur mit Zeitlimit über ${RULES.suddenMinLimit} s – in der letzten Minute alle auf ${RULES.suddenPct} %, Sirene, Lava steigt. Teams: Treffer im eigenen Team nur mit dem Schalter darunter. Final Smash: Leiste füllt sich durch Austeilen und Einstecken. Items: Senf zum Werfen, Burger heilt 25 %.`,
    beamer: 'Rahmen + Gitter hilft beim Ausrichten des Beamers. „Plattformen zeigen“ zeichnet die Linien auch im Spiel.',
    world: 'Weltmaßstab: Figurengröße, Sprunghöhe und Tempo. „Ganze Map“ wählt alles aus (dann mit der Feinjustierung verschieben) oder skaliert alles um 1 %.',
    feel: 'Presets setzen die 8 Werte unter „Experte“. Kantenbremse, Walljump und Kantengriff bleiben, wie sie sind. Wird ein Regler bewegt, steht die Auswahl auf EIGENE. Gespeichert wird für diesen Raum.',
    test: 'Am Laptop: Pfeile/WASD laufen, Leertaste Sprung, J/X Angriff, K/C Spezial, Shift/I Schild, Esc Ende. Am Handy: „Controller öffnen“. Angriff antippen = Schlag je Richtung, halten = Smash; Schild + Angriff = Greifen.',
  };
  function help(key: string, label: string) {
    return `<button type="button" class="rg-q" data-help="${key}" aria-label="Hilfe: ${esc(label)}" title="Hilfe">?</button>`;
  }
  let popEl: HTMLElement | null = null;
  function closePop() {
    popEl?.remove();
    popEl = null;
  }
  function openPop(btn: HTMLElement, text: string) {
    closePop();
    const r = btn.getBoundingClientRect();
    const p = document.createElement('div');
    p.className = 'rg-pop';
    p.setAttribute('role', 'tooltip');
    p.textContent = text;
    shell.appendChild(p);
    const w = Math.min(300, window.innerWidth - 16);
    p.style.width = w + 'px';
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 6 + p.offsetHeight < window.innerHeight - 8;
    p.style.left = left + 'px';
    p.style.top = (below ? r.bottom + 6 : Math.max(8, r.top - 6 - p.offsetHeight)) + 'px';
    popEl = p;
  }
  shell.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const hb = t.closest<HTMLElement>('[data-help]');
    if (hb) {
      const was = popEl && popEl.dataset.for === hb.dataset.help;
      closePop();
      if (!was) {
        openPop(hb, HELP[hb.dataset.help!] ?? '');
        if (popEl) (popEl as HTMLElement).dataset.for = hb.dataset.help!;
      }
      return;
    }
    if (popEl && !t.closest('.rg-pop')) closePop();
    // Fokus nicht auf Knöpfen lassen (sonst löst die Leertaste sie erneut aus)
    const b = t.closest('button');
    if (b && (e as MouseEvent).detail > 0) setTimeout(() => b.blur(), 0);
  });

  const modalOpen = () => !!shell.querySelector('.rg-modal');
  function confirmBox(title: string, text: string, ok: string, fn: () => void) {
    shell.querySelector('.rg-modal')?.remove();
    const d = document.createElement('div');
    d.className = 'rg-modal';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', title);
    d.innerHTML = `<div class="rg-modal-box"><div class="px rg-modal-t">${esc(title)}</div><p class="rg-txt">${esc(text)}</p>
      <div class="rg-row" style="justify-content:flex-end"><button type="button" class="rg-btn" data-no>ABBRECHEN</button><button type="button" class="rg-btn main" data-ok>${esc(ok)}</button></div></div>`;
    shell.appendChild(d);
    const close = () => {
      d.remove();
      document.removeEventListener('keydown', onEsc, true);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('keydown', onEsc, true);
    d.querySelector('[data-no]')!.addEventListener('click', close);
    d.addEventListener('click', (e) => e.target === d && close());
    d.querySelector('[data-ok]')!.addEventListener('click', () => {
      close();
      fn();
    });
    d.querySelector<HTMLElement>('[data-ok]')!.focus();
  }

  // -------------------------------------------------------------------
  //  Handy: wach halten, Vollbild, Zurück-Geste, Zoom aus
  // -------------------------------------------------------------------
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  let mobileSetup = false;
  const vpMeta = document.querySelector('meta[name="viewport"]');
  const oldVp = vpMeta?.getAttribute('content') ?? null;
  const onPop = () => {
    if (!alive) return;
    history.pushState({ bbRegie: 1 }, '');
    confirmBox('Regie verlassen?', 'Die Verbindung zum Beamer wird getrennt. Die Map bleibt im Raum, das Spiel läuft weiter.', 'VERLASSEN', () => opts.onBack());
  };
  function setupMobile() {
    if (mobileSetup) return;
    mobileSetup = true;
    document.body.classList.add('bb-regie-on');
    vpMeta?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    void keepAwake();
    try {
      history.pushState({ bbRegie: 1 }, '');
      window.addEventListener('popstate', onPop);
    } catch {
      /* egal */
    }
    if (coarse && fullscreenSupported && !document.fullscreenElement && !store('bb_regie_fs_offer', false)) {
      save('bb_regie_fs_offer', true);
      setTimeout(() => toast('Regie im Vollbild nutzen?', { label: 'VOLLBILD', fn: () => void toggleFullscreen() }, 9000), 600);
    }
  }

  // -------------------------------------------------------------------
  //  Testlauf: Banner auf der Zeichenfläche, Handy-Controller als Overlay
  // -------------------------------------------------------------------
  let ctrlLayer: { el: HTMLElement; scr: Screen } | null = null;
  let ctrlAuto = false;
  function syncTestUi() {
    const test = st?.phase === 'test';
    const b = shell.querySelector<HTMLElement>('[data-testbanner]');
    if (b) b.hidden = !test;
    if (!test) {
      ctrlAuto = false;
      closeTestCtrl();
    } else if (coarse && !ctrlAuto) {
      ctrlAuto = true;
      openTestCtrl();
    }
    ctrlLayer?.scr.update?.();
  }
  function openTestCtrl() {
    if (ctrlLayer || !st) return;
    const el = document.createElement('div');
    el.className = 'bbx rg-layer';
    const fakePlayer: PlayerInfo = { id: REGIE_FIGHTER, name: 'TEST', slot: 0, figure: chars[0]?.id ?? '', ready: true, connected: true };
    const app: App = {
      socket: client,
      get state() {
        return st;
      },
      me: REGIE_FIGHTER,
      chars,
      status,
      view: 'room',
      player: () => fakePlayer,
      isHost: () => true,
      toast: (m: string) => toast(m),
      render: () => {
        closeTestCtrl();
        openTestCtrl();
      },
      onRegie: () => closeTestCtrl(),
    };
    const scr = controllerScreen(app, true, store<CtrlMode>('bb_ctrl', 'stick') === 'pad' ? 'pad' : 'stick');
    el.appendChild(scr.el);
    root.appendChild(el);
    ctrlLayer = { el, scr };
  }
  function closeTestCtrl() {
    if (!ctrlLayer) return;
    ctrlLayer.scr.destroy?.();
    ctrlLayer.el.remove();
    ctrlLayer = null;
  }

  // -------------------------------------------------------------------
  //  „Als Spieler beitreten“: Controller-Ansicht auf demselben Handy
  //  (Regie läuft im Hintergrund weiter, Zustand bleibt erhalten)
  // -------------------------------------------------------------------
  let playLayer: { el: HTMLElement; stop: () => void; rerender: () => void; myId: () => string | null } | null = null;
  const playOpen = () => !!playLayer && !playLayer.el.hidden;
  async function openPlay() {
    if (!st) return;
    if (playLayer) {
      playLayer.el.hidden = false;
      playLayer.rerender();
      return;
    }
    const m = await import('../play/main');
    if (!alive) return;
    const el = document.createElement('div');
    el.className = 'bbx rg-layer';
    root.appendChild(el);
    const stop = m.start(el, {
      code: st.code,
      onBack: () => hidePlay(),
      onRegie: () => hidePlay(),
      onJoined: () => refresh(),
      hostCmd: (cmd) => {
        if (cmd.type === 'start' && st?.phase === 'lobby') pushLive();
        client.emit('cmd', cmd);
      },
    });
    playLayer = { el, stop, rerender: m.rerender, myId: m.myId };
  }
  /** Eigener Spieler (Host spielt mit) – an den Beamer melden (Krone, „NIKLAS RICHTET EIN …“) */
  let sentMe: string | null | undefined;
  function reportMe() {
    if (!st || !paired) return;
    const mine = playLayer?.myId() ?? null;
    const want = mine && st.players.some((p) => p.id === mine) ? mine : null;
    if (want === (st.hostId ?? null)) {
      sentMe = want;
      return;
    }
    if (want === sentMe) return; // schon gemeldet, Antwort unterwegs
    sentMe = want;
    client.emit('cmd', { type: 'me', id: want });
  }

  /** Spielt der Host mit: Spielstart → Controller, Spielende/Abbruch → zurück zur Regie */
  let backTimer: ReturnType<typeof setTimeout> | undefined;
  function followPhase(prev: string | undefined, s: RoomState) {
    reportMe();
    if (prev === s.phase) return;
    const mine = playLayer?.myId();
    const playing = !!mine && s.players.some((p) => p.id === mine && p.ready);
    clearTimeout(backTimer);
    if (s.phase === 'countdown' && playing) void openPlay();
    else if (s.phase === 'results' && playOpen()) backTimer = setTimeout(() => st?.phase === 'results' && hidePlay(), 4000);
    else if (s.phase === 'lobby' && (prev === 'game' || prev === 'countdown') && playOpen()) hidePlay();
  }

  function closePlay() {
    if (!playLayer) return;
    playLayer.stop();
    playLayer.el.remove();
    playLayer = null;
    reportMe();
    document.body.classList.remove('bb-locked', 'bb-need-landscape', 'bb-play-on');
  }
  function hidePlay() {
    if (!playLayer) return;
    playLayer.el.hidden = true;
    // Die Spieler-Ansicht sperrt sonst Scrollen/Touch für die ganze Seite
    document.body.classList.remove('bb-locked', 'bb-need-landscape');
    vpMeta?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    refresh();
  }

  return () => {
    alive = false;
    client.close();
    closeTestCtrl();
    playLayer?.stop();
    clearInterval(testBeat);
    clearTimeout(commitTimer);
    clearTimeout(toastTimer);
    padEnd(false);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('popstate', onPop);
    document.body.classList.remove('bb-regie-on');
    if (vpMeta && oldVp !== null) vpMeta.setAttribute('content', oldVp);
    root.innerHTML = '';
  };
}

function fmtH(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString('de-DE');
}

function fmtFeel(key: keyof Feel, v: number): string {
  if (key === 'runHold') return `${Math.round(v)} F`;
  if (key === 'walkSpeed' || key === 'runAt') return `${Math.round(v * 100)} %`;
  return v.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}
function clampN(p: NPoint): NPoint {
  return { x: clamp01(p.x), y: clamp01(p.y) };
}
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
