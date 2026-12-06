import '../common/base.css';
import './regie.css';
import { FEEL_DEFAULTS, FEEL_LIMITS, RULES, type Feel } from '../shared/config';
import { analyzeMap, GUIDE, unitH, type Analysis } from '../shared/analyze';
import { handlePos, HANDLES, moveBox, resizeBox, type Handle } from '../shared/boxes';
import { DEFAULT_GEN, generate, TEMPLATES, withoutGenerated, type GenOptions } from '../shared/generate';
import { DEFAULT_HUD, HUD_BASE, HUD_SIZE_NAMES, HUD_SIZES, hudRects, sanitizeHud, type HudSettings } from '../shared/hud';
import { demoMap, emptyMap, MAX_BOXES, MAX_SPAWNS, resolveSpawns, SCALE_STEPS, toSegments, type MapBox, type MapData, type NPoint } from '../shared/map';
import { BTN, PLAYER_COLORS, damageColor, type EditorSelection, type FighterStatus, type InputPacket, type MapListEntry, type RoomState } from '../shared/protocol';
import { figureImage, loadCharacters, type CharacterData } from '../common/figure';
import { icon, SLOT_SYMBOL, type IconName } from '../common/icons';
import { esc, newPlayerId, save, store } from '../common/net';
import { PeerClient } from '../net/client';
import type { SignalError } from '../net/signal';

// =====================================================================
//  Regie (Host-Laptop): Map-Editor mit Maus und Tastatur, Einstellungen,
//  Spielerliste, Start/Pause. Verbindet sich wie ein Handy per WebRTC mit
//  dem Beamer und koppelt sich per PIN (oder gespeichertem Schlüssel).
// =====================================================================

type Tool = 'draw' | 'select' | 'spawn' | 'type' | 'del' | 'box' | 'hud';
const PX_W = 1920,
  PX_H = 1080;
const SNAP_DEG = 6;
const PRECISE = 0.25; // Shift beim Ziehen = Feinziehen

export interface RegieOptions {
  onBack: () => void;
  code: string | null;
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
  let sel: EditorSelection = { line: null, point: null, spawn: null, all: false, box: null, handle: null };
  let tool: Tool = 'select';
  let snap = true;
  let zoom = 1,
    panX = 0,
    panY = 0;
  const undo: string[] = [];
  const redo: string[] = [];

  document.body.classList.add('bb-regie-on');
  root.innerHTML = `<div class="rg"></div>`;
  const shell = root.querySelector<HTMLElement>('.rg')!;

  loadCharacters().then((l) => {
    chars = l;
    renderSide();
  });

  // -------------------------------------------------------------------
  //  Verbindung + Koppeln
  // -------------------------------------------------------------------
  function pair(code: string, pin: string | null) {
    pairing = true;
    pairError = '';
    renderPair();
    const doPair = () =>
      client.emit('regie:pair', pin ? { pin } : { token: cred?.token }, (r: { ok: boolean; error?: string; token?: string; state?: RoomState }) => {
        pairing = false;
        if (!r.ok) {
          pairError = r.error ?? 'Koppeln fehlgeschlagen.';
          paired = false;
          if (!pin) cred = null;
          renderPair();
          return;
        }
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
    banner('Verbindung zum Beamer weg – verbinde neu …');
  });
  client.on('room', (s: RoomState) => {
    const prevPhase = st?.phase;
    st = s;
    if (prevPhase !== s.phase && (s.phase === 'countdown' || s.phase === 'lobby')) status.clear();
    // Die Map gehört der Regie (einziger Editor) – sie wird hier nicht vom Raumzustand überschrieben.
    if (paired) refresh();
  });
  client.on('status', (list: FighterStatus[]) => {
    for (const s of list) status.set(s.id, s);
    if (st && (st.phase === 'game' || st.phase === 'countdown')) renderStage();
  });

  // Automatisch mit gespeichertem Schlüssel koppeln
  const startCode = (opts.code ?? '').toUpperCase().slice(0, 4);
  if (cred && (!startCode || startCode === cred.code)) pair(cred.code, null);
  else renderPair();

  function renderPair() {
    if (!alive) return;
    shell.innerHTML = `<div class="rg-pair-wrap"><div class="rg-pair">
      <button type="button" class="bb-back px" data-back>${icon('back', 14, '#A0A0C0')}PARTY GAMES</button>
      <div class="rg-logo"><span class="a">BEAMER BRAWLERS</span><span class="b">REGIE</span></div>
      <p class="rg-hint" style="font-size:14px">Erst die Beamer-Seite öffnen. Dort stehen Raumcode und Regie-PIN.
        Der Laptop wird dann Host: Map, Einstellungen, Start. Spielen kannst du selbst per QR-Code am Handy.</p>
      <label class="rg-h">RAUMCODE</label>
      <input class="rg-input rg-big-in" data-code maxlength="4" autocomplete="off" value="${esc(startCode || cred?.code || '')}" aria-label="Raumcode">
      <label class="rg-h">REGIE-PIN</label>
      <input class="rg-input rg-big-in" data-pin maxlength="4" inputmode="numeric" autocomplete="off" aria-label="Regie-PIN">
      ${pairError ? `<div class="rg-err">${esc(pairError)}</div>` : ''}
      <button type="button" class="rg-btn main" data-go style="min-height:56px;font-size:22px">${pairing ? 'VERBINDE …' : 'KOPPELN'}</button>
    </div></div>`;
    shell.querySelector('[data-back]')!.addEventListener('click', () => opts.onBack());
    const codeIn = shell.querySelector<HTMLInputElement>('[data-code]')!;
    const pinIn = shell.querySelector<HTMLInputElement>('[data-pin]')!;
    const go = () => {
      const code = codeIn.value.trim().toUpperCase();
      const pin = pinIn.value.trim();
      if (code.length !== 4) return void ((pairError = 'Der Raumcode hat 4 Zeichen.'), renderPair());
      if (!/^\d{4}$/.test(pin)) return void ((pairError = 'Die PIN hat 4 Ziffern.'), renderPair());
      if (client.connected && cred?.code !== code) client.close();
      pair(code, pin);
    };
    shell.querySelector('[data-go]')!.addEventListener('click', go);
    pinIn.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    (codeIn.value ? pinIn : codeIn).focus();
  }

  // -------------------------------------------------------------------
  //  Hauptansicht
  // -------------------------------------------------------------------
  let cv: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrap: HTMLElement | null = null;
  let stageEl: HTMLElement | null = null;
  let headEl: HTMLElement | null = null;
  let sideEl: HTMLElement | null = null;
  let mode: 'editor' | 'stage' = 'editor';

  function buildMain() {
    if (!alive) return;
    shell.innerHTML = `
      <header class="rg-head" data-head></header>
      <main class="rg-main" data-main></main>
      <aside class="rg-side" data-side></aside>`;
    headEl = shell.querySelector('[data-head]');
    sideEl = shell.querySelector('[data-side]');
    mode = '' as 'editor';
    refresh();
  }

  function refresh() {
    if (!paired || !st || !headEl) return;
    renderHead();
    const want: 'editor' | 'stage' = st.phase === 'game' || st.phase === 'countdown' || st.phase === 'results' ? 'stage' : 'editor';
    if (want !== mode) {
      mode = want;
      const main = shell.querySelector<HTMLElement>('[data-main]')!;
      if (mode === 'editor') buildEditor(main);
      else {
        main.innerHTML = `<div class="rg-center" data-stage></div>`;
        stageEl = main.querySelector('[data-stage]');
        cv = null;
      }
    }
    if (mode === 'stage') renderStage();
    else draw();
    renderSide();
  }

  function renderHead() {
    const s = st!;
    const phaseName: Record<string, string> = {
      lobby: 'LOBBY',
      editor: 'EDITOR',
      test: 'TESTLAUF',
      countdown: 'COUNTDOWN',
      game: s.paused ? 'PAUSE' : 'SPIEL LÄUFT',
      results: 'ERGEBNIS',
    };
    const can = canStart();
    const inGame = s.phase === 'game' || s.phase === 'countdown';
    headEl!.innerHTML = `
      <button type="button" class="bb-back px" data-back title="Zur Startseite">${icon('back', 14, '#A0A0C0')}</button>
      <div class="rg-logo"><span class="a">BEAMER BRAWLERS</span><span class="b">REGIE</span></div>
      <span class="rg-chip code" title="Raumcode für die Handys">${esc(s.code)}</span>
      <span class="rg-chip ${s.phase === 'game' ? 'live' : ''}">${phaseName[s.phase] ?? s.phase}</span>
      <span class="rg-chip">${icon('phone', 14, '#F4F1E8')}${s.players.filter((p) => p.connected).length} / 4</span>
      <span class="rg-grow"></span>
      ${
        inGame
          ? `<button type="button" class="rg-btn" data-cmd="pause">${icon('pause', 14, '#F4F1E8')}${s.paused ? 'WEITER' : 'PAUSE'}</button>
             <button type="button" class="rg-btn" data-cmd="lobby">ABBRECHEN</button>`
          : s.phase === 'results'
            ? `<button type="button" class="rg-btn" data-cmd="lobby">ZUR LOBBY</button>
               <button type="button" class="rg-btn main" data-cmd="again" ${can ? 'disabled' : ''}>${icon('play', 14, '#0B0B12')}NOCHMAL</button>`
            : `<button type="button" class="rg-btn ${s.phase === 'lobby' ? 'on' : ''}" data-view="lobby" title="Beamer zeigt die Lobby groß">BEAMER: LOBBY</button>
               <button type="button" class="rg-btn ${s.phase === 'editor' ? 'on' : ''}" data-view="editor" title="Beamer zeigt die Map">BEAMER: MAP</button>
               <button type="button" class="rg-btn ${s.phase === 'test' ? 'pink' : ''}" data-cmd="${s.phase === 'test' ? 'testEnd' : 'test'}">${icon('play', 14, s.phase === 'test' ? '#000' : '#F4F1E8')}${s.phase === 'test' ? 'TEST BEENDEN' : 'TESTEN'}</button>
               <button type="button" class="rg-btn main" data-cmd="start" ${can ? 'disabled' : ''} title="${esc(can)}">${icon('play', 14, '#0B0B12')}START</button>`
      }`;
    headEl!.querySelector('[data-back]')!.addEventListener('click', () => opts.onBack());
    headEl!.querySelectorAll<HTMLElement>('[data-cmd]').forEach((b) =>
      b.addEventListener('click', () => {
        const type = b.dataset.cmd!;
        if (type === 'test') {
          if (st!.phase === 'lobby') client.emit('cmd', { type: 'editor', open: true });
          pushLive();
        }
        client.emit('cmd', { type });
      }),
    );
    headEl!.querySelectorAll<HTMLElement>('[data-view]').forEach((b) =>
      b.addEventListener('click', () => {
        const open = b.dataset.view === 'editor';
        if (open && st!.phase === 'test') client.emit('cmd', { type: 'testEnd' });
        else if (!open && st!.phase === 'test') {
          client.emit('cmd', { type: 'testEnd' });
          client.emit('cmd', { type: 'editor', open: false });
        } else client.emit('cmd', { type: 'editor', open });
      }),
    );
  }

  /** Leerer String = Start möglich, sonst Grund */
  function canStart(): string {
    const s = st!;
    const act = s.players.filter((p) => p.connected);
    if (!act.length) return 'Noch keine Spieler – QR-Code am Beamer scannen.';
    const nr = act.filter((p) => !p.ready);
    if (nr.length) return `Warte auf ${nr.map((p) => p.name).join(', ')} (noch nicht bereit)`;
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
          return `<div class="rg-player" style="min-width:420px"><div class="strip" style="background:${col}"></div>
            <span style="width:36px;color:${r.place === 1 ? '#FFE14D' : '#F4F1E8'}">${r.place}.</span><span style="flex:1">${esc(p.name)}</span>
            <span class="st">${r.kos} KO · ${r.damage}%</span></div>`;
        })
        .join('');
      stageEl.innerHTML = `<div class="px" style="font-size:44px">ERGEBNIS</div><div style="display:flex;flex-direction:column;gap:6px">${rows}</div>
        <p class="rg-hint">Oben: Nochmal (gleiche Spieler, gleiche Map) oder Zur Lobby.</p>`;
      return;
    }
    const cards = s.players
      .filter((p) => status.has(p.id) || p.connected)
      .map((p) => {
        const f = status.get(p.id);
        const col = PLAYER_COLORS[p.slot].main;
        const pct = f?.pct ?? 0;
        const state = f?.state === 'out' ? 'RAUS' : f?.state === 'ko' ? `KO · ${f.respawnIn}s` : '';
        return `<div class="rg-card" style="box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col}">
          <div class="px" style="color:${col};font-size:18px">P${p.slot + 1} <span style="color:#fff">${esc(p.name)}</span></div>
          <div class="px" style="font-size:56px;line-height:1;color:${damageColor(pct)}">${pct}%</div>
          <div style="display:flex;gap:4px;align-items:center">${Array.from({ length: f?.stocks ?? s.settings.lives }, () => icon('heart', 16, '#F4F1E8')).join('')}
            <span class="px" style="margin-left:auto;font-size:14px;color:#A0A0C0">${state}</span></div></div>`;
      })
      .join('');
    stageEl.innerHTML = `<div class="px" style="font-size:40px">${s.phase === 'countdown' ? 'GLEICH GEHT’S LOS' : s.paused ? 'PAUSE' : 'SPIEL LÄUFT'}</div>
      <div class="rg-cards">${cards}</div>
      <p class="rg-hint">Pause und Abbrechen oben rechts.</p>`;
  }

  // -------------------------------------------------------------------
  //  Editor
  // -------------------------------------------------------------------
  function buildEditor(main: HTMLElement) {
    const tools: [Tool, IconName, string, string][] = [
      ['select', 'cursor', 'Auswahl', 'V'],
      ['box', 'grid', 'Kasten', 'K'],
      ['draw', 'pencil', 'Linie', 'L'],
      ['spawn', 'flag', 'Spawn', 'P'],
      ['type', 'platformType', 'Typ', 'T'],
      ['del', 'trash', 'Löschen', 'X'],
      ['hud', 'heart', 'HUD', 'H'],
    ];
    main.innerHTML = `
      <div class="rg-tools" data-tools>
        ${tools.map(([t, ic, label, k]) => `<button type="button" class="rg-tool ${t === tool ? 'on' : ''}" data-tool="${t}" title="${label} (${k})">${icon(ic, 14, 'currentColor')}${label}<kbd>${k}</kbd></button>`).join('')}
        <span class="rg-sep"></span>
        <button type="button" class="rg-btn icon" data-act="undo" title="Rückgängig (Strg+Z)">${icon('undo', 16, '#F4F1E8')}</button>
        <button type="button" class="rg-btn icon" data-act="redo" title="Wiederholen (Strg+Y)">${icon('redo', 16, '#F4F1E8')}</button>
        <span class="rg-sep"></span>
        <button type="button" class="rg-btn icon" data-act="zout" title="Verkleinern">${icon('minus', 14, '#F4F1E8')}</button>
        <span class="px" data-zoom style="min-width:52px;text-align:center">100%</span>
        <button type="button" class="rg-btn icon" data-act="zin" title="Vergrößern (Mausrad)">${icon('plus', 14, '#F4F1E8')}</button>
        <button type="button" class="rg-btn sm" data-act="zreset">EINPASSEN</button>
      </div>
      <div class="rg-canvas-wrap" data-wrap><canvas></canvas></div>
      <div class="rg-info"><span class="sel" data-selinfo></span><span>Ziehen = 1:1 · mit Umschalt = fein (¼) · Pfeile = 1 px, Umschalt+Pfeile = 10 px · Leertaste+Ziehen / rechte Maustaste = verschieben</span></div>`;
    wrap = main.querySelector('[data-wrap]');
    cv = wrap!.querySelector('canvas');
    ctx = cv!.getContext('2d');
    main.querySelector('[data-tools]')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-tool],[data-act]') as HTMLElement | null;
      if (!b) return;
      if (b.dataset.tool) setTool(b.dataset.tool as Tool);
      else action(b.dataset.act!);
    });
    attachPointer();
    resize();
  }

  function setTool(t: Tool) {
    tool = t;
    shell.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    draw();
  }

  function action(a: string) {
    switch (a) {
      case 'undo':
        if (undo.length) {
          redo.push(JSON.stringify(map));
          map = JSON.parse(undo.pop()!);
          changed();
        }
        break;
      case 'redo':
        if (redo.length) {
          undo.push(JSON.stringify(map));
          map = JSON.parse(redo.pop()!);
          changed();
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
  let hover: { line?: string; point?: 'a' | 'b'; spawn?: number; box?: string; handle?: string } | null = null;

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
    for (const hb of hudBoxes()) {
      const col = PLAYER_COLORS[hb.slot].main;
      ctx.globalAlpha = tool === 'hud' ? 0.9 : 0.35;
      ctx.strokeStyle = col;
      ctx.lineWidth = tool === 'hud' ? 2 : 1;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
      ctx.setLineDash([]);
      if (tool === 'hud') {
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
    // Map-Änderungen in der Lobby → Beamer zeigt die Map
    if (st?.phase === 'lobby') client.emit('cmd', { type: 'editor', open: true });
    pushLive();
    draw();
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
    renderSelSection();
  }

  // ---------- Treffer ----------
  const HIT_P = 10,
    HIT_L = 8;
  function hitPoint(sx: number, sy: number) {
    let best: { line: string; point: 'a' | 'b'; d: number } | null = null;
    for (const l of map.lines)
      for (const k of ['a', 'b'] as const) {
        const p = toScreen(l[k]);
        const d = Math.hypot(p.x - sx, p.y - sy) - (l.id === sel.line ? 3 : 0);
        if (d < HIT_P && (!best || d < best.d)) best = { line: l.id, point: k, d };
      }
    return best;
  }
  function hitLine(sx: number, sy: number) {
    let best: { id: string; d: number } | null = null;
    for (const l of map.lines) {
      const a = toScreen(l.a),
        b = toScreen(l.b);
      const d = distToSeg(sx, sy, a.x, a.y, b.x, b.y);
      if (d < HIT_L && (!best || d < best.d)) best = { id: l.id, d };
    }
    return best?.id ?? null;
  }
  function hitSpawn(sx: number, sy: number) {
    for (let i = map.spawns.length - 1; i >= 0; i--) {
      const s = toScreen(map.spawns[i]);
      if (sx > s.x - 12 && sx < s.x + 12 && sy > s.y - 31 && sy < s.y + 2) return i;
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
      if (Math.hypot(p.x - sx, p.y - sy) < 9) return { box: b.id, handle: hd };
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
      map.boxes.forEach((b) => {
        b.x = clamp01(b.x + dx);
        b.y = clamp01(b.y + dy);
        b.w = Math.min(b.w, 1 - b.x);
        b.h = Math.min(b.h, 1 - b.y);
      });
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
  const hasSel = () => sel.all || !!sel.line || !!sel.box || (sel.spawn !== null && !!map.spawns[sel.spawn]);
  const noSel = (): EditorSelection => ({ line: null, point: null, spawn: null, all: false, box: null, handle: null });

  // ---------- Maus ----------
  let drag: { kind: 'draw' | 'move' | 'pan'; lx: number; ly: number; moved: boolean; snapped: boolean } | null = null;
  let hudDrag: { slot: number } | null = null;
  let hudSent = 0;
  let spaceDown = false;

  function attachPointer() {
    const c = cv!;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = wrap!.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = local(e);
      setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      const p = local(e);
      c.setPointerCapture(e.pointerId);
      if (e.button === 1 || e.button === 2 || spaceDown) {
        drag = { kind: 'pan', lx: p.x, ly: p.y, moved: false, snapped: false };
        return;
      }
      if (e.button !== 0) return;
      const base = { lx: p.x, ly: p.y, moved: false, snapped: false };
      if (tool === 'draw') {
        const n = clampN(toNorm(p.x, p.y));
        preview = { a: n, b: { ...n } };
        drag = { kind: 'draw', ...base };
        return;
      }
      if (tool === 'box') {
        const n = clampN(toNorm(p.x, p.y));
        boxPreview = { a: n, b: { ...n } };
        drag = { kind: 'draw', ...base };
        return;
      }
      if (tool === 'hud') {
        const slot = hitHud(p.x, p.y);
        if (slot === null) return;
        hudDraft = sanitizeHud(hudNow());
        const r = hudRects(hudDraft, [slot])[0];
        hudDraft.pos[slot] = { x: r.x / 1920, y: r.y / 1080 };
        hudDrag = { slot };
        drag = { kind: 'move', ...base, snapped: true };
        return;
      }
      if (tool === 'type' || tool === 'del') {
        const hs = hitSpawn(p.x, p.y);
        const hl = hitLine(p.x, p.y);
        const hbx = hs === null && !hl ? hitBox(p.x, p.y) : null;
        if (hbx) {
          snapshot();
          if (tool === 'del') {
            map.boxes = map.boxes.filter((b) => b.id !== hbx);
            sel = noSel();
          } else {
            const b = map.boxes.find((q) => q.id === hbx)!;
            b.top = b.top === 'pass' ? 'solid' : 'pass';
            sel = { ...noSel(), box: hbx };
          }
          changed();
          renderSelSection();
          return;
        }
        if (tool === 'del' && hs !== null) {
          snapshot();
          map.spawns.splice(hs, 1);
          sel = noSel();
          changed();
        } else if (hl) {
          snapshot();
          if (tool === 'del') {
            map.lines = map.lines.filter((l) => l.id !== hl);
            sel = noSel();
          } else {
            const l = map.lines.find((q) => q.id === hl)!;
            l.type = l.type === 'pass' ? 'solid' : 'pass';
            sel = { ...noSel(), line: hl };
          }
          changed();
          renderSelSection();
        }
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
      // Auswahl: Anfasser des gewählten Kastens → Linienpunkt → Spawn → Linie → Kasten
      const hh = hitHandle(p.x, p.y);
      const hp = hh ? null : hitPoint(p.x, p.y);
      const hs = hh || hp ? null : hitSpawn(p.x, p.y);
      const hl = hh || hp || hs !== null ? null : hitLine(p.x, p.y);
      const hbx = hh || hp || hs !== null || hl ? null : hitBox(p.x, p.y);
      if (hh) sel = { ...noSel(), box: hh.box, handle: hh.handle };
      else if (hp) sel = { ...noSel(), line: hp.line, point: hp.point };
      else if (hs !== null) sel = { ...noSel(), spawn: hs };
      else if (hl) sel = sel.all ? sel : { ...noSel(), line: hl };
      else if (hbx) sel = sel.all ? sel : { ...noSel(), box: hbx };
      else {
        sel = noSel();
        drag = { kind: 'pan', ...base };
        selChanged();
        return;
      }
      drag = { kind: 'move', ...base };
      selChanged();
    });
    c.addEventListener('pointermove', (e) => {
      const p = local(e);
      if (!drag) {
        // Hover-Hervorhebung
        const free = tool !== 'draw' && tool !== 'box' && tool !== 'hud';
        const hh = tool === 'select' ? hitHandle(p.x, p.y) : null;
        const hp = !hh && tool === 'select' ? hitPoint(p.x, p.y) : null;
        const hs = !hh && !hp && (tool === 'select' || tool === 'spawn' || tool === 'del') ? hitSpawn(p.x, p.y) : null;
        const hl = !hh && !hp && hs === null && free ? hitLine(p.x, p.y) : null;
        const hbx = !hh && !hp && hs === null && !hl && free ? hitBox(p.x, p.y) : null;
        const h = hh
          ? { box: hh.box, handle: hh.handle }
          : hp
            ? { line: hp.line, point: hp.point }
            : hs !== null
              ? { spawn: hs }
              : hl
                ? { line: hl }
                : hbx
                  ? { box: hbx }
                  : tool === 'hud' && hitHud(p.x, p.y) !== null
                    ? { spawn: -1 }
                    : null;
        if (JSON.stringify(h) !== JSON.stringify(hover)) {
          hover = h;
          c.style.cursor = h ? (tool === 'del' ? 'not-allowed' : tool === 'hud' ? 'move' : 'pointer') : tool === 'draw' || tool === 'box' ? 'crosshair' : 'default';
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
      }
    });
    const end = () => {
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
          setTool('select');
          changed();
          renderSelSection();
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
        renderSelSection();
      } else if (drag.kind === 'move' && drag.moved) changed();
      drag = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  // ---------- Tastatur ----------
  const keysDown = new Set<string>();
  let lastInput = '';
  function sendTestInput() {
    const x = (keysDown.has('ArrowRight') || keysDown.has('KeyD') ? 100 : 0) - (keysDown.has('ArrowLeft') || keysDown.has('KeyA') ? 100 : 0);
    const y = (keysDown.has('ArrowDown') || keysDown.has('KeyS') ? 100 : 0) - (keysDown.has('ArrowUp') || keysDown.has('KeyW') ? 100 : 0);
    const b = BTN.DPAD | (keysDown.has('Space') ? BTN.JUMP : 0) | (keysDown.has('KeyJ') || keysDown.has('KeyX') ? BTN.ATTACK : 0) | (keysDown.has('KeyK') || keysDown.has('KeyC') ? BTN.SPECIAL : 0);
    const p: InputPacket = [x, y, b];
    const k = p.join(',');
    if (k === lastInput) return;
    lastInput = k;
    client.emit('i', p);
  }
  const testBeat = window.setInterval(() => {
    if (st?.phase === 'test') {
      lastInput = '';
      sendTestInput();
    }
  }, 250);

  const onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.tagName === 'INPUT') return;
    if (!paired || !st) return;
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
      sel = noSel();
      return selChanged();
    }
    if ((e.code === 'Delete' || e.code === 'Backspace') && hasSel()) {
      e.preventDefault();
      snapshot();
      if (sel.all) {
        map.lines = [];
        map.spawns = [];
        map.boxes = [];
      } else if (sel.box) map.boxes = map.boxes.filter((b) => b.id !== sel.box);
      else if (sel.line) map.lines = map.lines.filter((l) => l.id !== sel.line);
      else if (sel.spawn !== null) map.spawns.splice(sel.spawn, 1);
      sel = noSel();
      changed();
      return renderSelSection();
    }
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.code] && hasSel()) {
      e.preventDefault();
      if (!e.repeat) snapshot();
      const step = e.shiftKey ? 10 : e.altKey ? 5 : 1;
      moveSel((arrows[e.code][0] * step) / PX_W, (arrows[e.code][1] * step) / PX_H);
      changed();
      return renderSelSection();
    }
    const toolKeys: Record<string, Tool> = { KeyV: 'select', KeyK: 'box', KeyL: 'draw', KeyP: 'spawn', KeyT: 'type', KeyX: 'del', KeyH: 'hud' };
    if (!ctrl && toolKeys[e.code]) setTool(toolKeys[e.code]);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') spaceDown = false;
    if (keysDown.delete(e.code) && st?.phase === 'test') sendTestInput();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  const onBlur = () => {
    keysDown.clear();
    if (st?.phase === 'test') sendTestInput();
  };
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', resize);

  // -------------------------------------------------------------------
  //  Seitenleiste
  // -------------------------------------------------------------------
  function renderSide() {
    if (!sideEl || !st || !alive || feelDrag) return; // während des Ziehens an einem Regler nicht neu aufbauen
    const s = st;
    const scaleIdx = Math.max(0, SCALE_STEPS.indexOf(map.scale));
    const players = [0, 1, 2, 3]
      .map((slot) => {
        const p = s.players.find((q) => q.slot === slot);
        const col = PLAYER_COLORS[slot].main;
        if (!p) return `<div class="rg-player" style="opacity:.45"><div class="strip" style="background:#3A3A55"></div>${icon(SLOT_SYMBOL[slot], 14, '#5A5A78')}<span>P${slot + 1} FREI</span></div>`;
        const c = chars.find((x) => x.id === p.figure);
        return `<div class="rg-player"><div class="strip" style="background:${col}"></div>
          ${c ? `<img src="${figureImage(c, col, 2, 13)}" width="32" height="26" alt="" style="image-rendering:pixelated">` : ''}
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</span>
          <span class="st">${!p.connected ? 'OFFLINE' : p.ready ? 'BEREIT' : 'WÄHLT …'}</span>
          <button type="button" class="rg-btn icon sm" data-kick="${esc(p.id)}" title="${esc(p.name)} entfernen">${icon('close', 12, '#FF5A3D')}</button></div>`;
      })
      .join('');
    const times = RULES.timeLimits
      .map((t) => `<button type="button" class="rg-btn sm ${s.settings.timeLimit === t ? 'on' : ''}" data-time="${t}">${t ? t / 60 + ' MIN' : 'AUS'}</button>`)
      .join('');
    const can = canStart();
    const feel: Feel = { ...FEEL_DEFAULTS, ...s.settings.feel };
    sideEl.innerHTML = `
      <section class="rg-sec" data-selsec></section>
      <section class="rg-sec" data-checksec></section>
      <section class="rg-sec" data-gensec></section>
      <section class="rg-sec">
        <div class="rg-h">SPIELER</div>
        ${players}
        <div class="rg-hint">Spieler treten per QR-Code am Beamer bei (Raum ${esc(s.code)}).</div>
      </section>
      <section class="rg-sec">
        <div class="rg-h">SPIEL</div>
        <div class="rg-row"><span class="name">Leben</span>
          <button type="button" class="rg-btn icon sm" data-lives="-1">${icon('minus', 12, '#F4F1E8')}</button>
          <span class="rg-val">${s.settings.lives}</span>
          <button type="button" class="rg-btn icon sm" data-lives="1">${icon('plus', 12, '#F4F1E8')}</button></div>
        <div class="rg-row"><span class="name">Zeitlimit</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">${times}</div>
        ${can ? `<div class="rg-hint">${esc(can)}</div>` : ''}
      </section>
      <section class="rg-sec">
        <div class="rg-h">MAP</div>
        <div class="rg-row"><input class="rg-input" data-mapname maxlength="40" value="${esc(map.name)}" aria-label="Map-Name">
          <button type="button" class="rg-btn sm main" data-save>${icon('save', 12, '#0B0B12')}SPEICHERN</button></div>
        <div class="rg-row"><button type="button" class="rg-btn sm" data-load>${icon('load', 12, '#F4F1E8')}MAPS LADEN</button>
          <button type="button" class="rg-btn sm" data-demo>BEISPIEL</button>
          <button type="button" class="rg-btn sm" data-new>LEER</button></div>
        <div class="rg-maps" data-maps></div>
      </section>
      <section class="rg-sec" data-hudsec></section>
      <section class="rg-sec">
        <div class="rg-h">BEAMER &amp; WELT</div>
        ${toggleRow('Rahmen + Gitter am Beamer', 'calib', s.settings.calibration)}
        ${toggleRow('Plattformen im Spiel zeigen', 'plat', s.settings.showPlatforms)}
        ${toggleRow('Waagerecht einrasten (Alt = aus)', 'snap', snap)}
        <div class="rg-row"><span class="name">Weltmaßstab<br><span class="rg-hint">Figurengröße, Sprunghöhe, Tempo</span></span>
          <button type="button" class="rg-btn icon sm" data-scale="-1">${icon('minus', 12, '#F4F1E8')}</button>
          <span class="rg-val">${SCALE_STEPS[scaleIdx].toLocaleString('de-DE')}×</span>
          <button type="button" class="rg-btn icon sm" data-scale="1">${icon('plus', 12, '#F4F1E8')}</button></div>
        <div class="rg-row"><span class="name">Ganze Map (Beamer verrutscht)</span>
          <button type="button" class="rg-btn sm" data-all>WÄHLEN</button>
          <button type="button" class="rg-btn icon sm" data-mz="-1" title="kleiner">${icon('minus', 12, '#F4F1E8')}</button>
          <button type="button" class="rg-btn icon sm" data-mz="1" title="größer">${icon('plus', 12, '#F4F1E8')}</button></div>
      </section>
      <section class="rg-sec" data-feelsec>
        <div class="rg-h">STEUERGEFÜHL (LIVE)</div>
        ${FEEL_LIMITS.map((l) => {
          const v = feel[l.key] as number;
          return `<label class="rg-feel"><span class="rg-feel-top"><span class="name">${l.label}</span><span class="rg-feel-v" data-fv="${l.key}">${fmtFeel(l.key, v)}</span></span>
            <input type="range" data-feel="${l.key}" min="${l.min}" max="${l.max}" step="${l.step}" value="${v}" aria-label="${l.label}"><span class="rg-hint">${l.hint}</span></label>`;
        }).join('')}
        ${toggleRow('Kantenbremse beim Gehen', 'f:edgeStop', feel.edgeStop)}
        ${toggleRow('Walljump', 'f:wallJump', feel.wallJump)}
        ${toggleRow('Kantengriff', 'f:ledge', feel.ledge)}
        <div class="rg-row"><button type="button" class="rg-btn sm" data-feel-reset>STANDARD</button></div>
        <div class="rg-hint">Wirkt sofort – am besten im Testlauf ausprobieren. Gespeichert wird für diesen Raum.</div>
      </section>
      <section class="rg-sec">
        <div class="rg-h">TESTLAUF</div>
        <div class="rg-hint">„Testen“ oben: Eine Testfigur erscheint am Beamer. Steuerung hier am Laptop:
          Pfeile/WASD = laufen, Leertaste = Sprung, J/X = Angriff, K/C = Spezial, Esc = Ende.</div>
      </section>`;
    renderSelSection();
    renderCheck();
    renderGen();
    renderHud();
    renderMaps();
    const q = <T extends HTMLElement>(sel2: string) => [...sideEl!.querySelectorAll<T>(sel2)];
    q('[data-kick]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.confirm !== '1') {
          b.dataset.confirm = '1';
          b.style.background = '#5a1020';
          b.title = 'Nochmal klicken zum Entfernen';
          return;
        }
        client.emit('cmd', { type: 'kick', id: b.dataset.kick });
      }),
    );
    q('[data-lives]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { lives: s.settings.lives + Number(b.dataset.lives) })));
    q('[data-time]').forEach((b) => b.addEventListener('click', () => client.emit('settings', { timeLimit: Number(b.dataset.time) })));
    q('[data-feel]').forEach((inp) => {
      const input = inp as unknown as HTMLInputElement;
      const key = input.dataset.feel as keyof Feel;
      let last = 0;
      input.addEventListener('pointerdown', () => (feelDrag = true));
      input.addEventListener('input', () => {
        feelDrag = true;
        const v = Number(input.value);
        const out = sideEl!.querySelector(`[data-fv="${key}"]`);
        if (out) out.textContent = fmtFeel(key, v);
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
      input.addEventListener('pointerup', () => {
        feelDrag = false;
      });
    });
    sideEl.querySelector('[data-feel-reset]')?.addEventListener('click', () => client.emit('settings', { feel: null }));
    q('[data-toggle]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.toggle;
        if (k?.startsWith('g:')) return;
        if (k?.startsWith('f:')) {
          const key = k.slice(2) as 'edgeStop' | 'wallJump' | 'ledge';
          client.emit('settings', { feel: { ...s.settings.feel, [key]: !feel[key] } });
          return;
        }
        if (k === 'calib') client.emit('settings', { calibration: !s.settings.calibration });
        if (k === 'plat') client.emit('settings', { showPlatforms: !s.settings.showPlatforms });
        if (k === 'snap') {
          snap = !snap;
          renderSide();
        }
      }),
    );
    q('[data-scale]').forEach((b) =>
      b.addEventListener('click', () => {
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
        for (const bx of map.boxes) {
          const tl = { x: bx.x, y: bx.y },
            br = { x: bx.x + bx.w, y: bx.y + bx.h };
          sc(tl);
          sc(br);
          bx.x = tl.x;
          bx.y = tl.y;
          bx.w = Math.max(0.002, br.x - tl.x);
          bx.h = Math.max(0.002, br.y - tl.y);
        }
        changed();
      }),
    );
    const nameIn = sideEl.querySelector<HTMLInputElement>('[data-mapname]')!;
    nameIn.addEventListener('change', () => {
      map.name = nameIn.value.trim() || map.name;
      changed();
    });
    sideEl.querySelector('[data-save]')!.addEventListener('click', () => {
      map.name = nameIn.value.trim() || map.name;
      client.emit('editor:map', { map, sel });
      client.emit('map:save', { name: map.name }, (r: { ok: boolean; cloud?: boolean }) => {
        banner(r.ok ? (r.cloud ? `„${map.name}“ gespeichert` : `„${map.name}“ nur im Beamer-Browser gespeichert`) : 'Speichern fehlgeschlagen', 2200);
        mapList = null;
      });
    });
    sideEl.querySelector('[data-load]')!.addEventListener('click', () => {
      client.emit('map:list', (list: MapListEntry[]) => {
        mapList = list;
        renderMaps();
      });
    });
    sideEl.querySelector('[data-demo]')!.addEventListener('click', () => {
      snapshot();
      map = demoMap();
      sel = noSel();
      changed();
      renderSide();
    });
    sideEl.querySelector('[data-new]')!.addEventListener('click', (e) => {
      const b = e.currentTarget as HTMLElement;
      if (b.dataset.confirm !== '1') {
        b.dataset.confirm = '1';
        b.textContent = 'SICHER?';
        return;
      }
      snapshot();
      map = emptyMap();
      sel = noSel();
      changed();
      renderSide();
    });
  }

  function toggleRow(label: string, key: string, on: boolean) {
    return `<div class="rg-row"><span class="name">${label}</span><button type="button" class="rg-btn sm ${on ? 'on' : ''}" data-toggle="${key}">${on ? 'AN' : 'AUS'}</button></div>`;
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
        <button type="button" class="rg-btn icon sm" data-delf="${esc(m.file)}" title="Löschen">${icon('trash', 12, '#FF5A3D')}</button></div>`,
      )
      .join('');
    box.querySelectorAll<HTMLElement>('[data-file]').forEach((b) =>
      b.addEventListener('click', () =>
        client.emit('map:load', { file: b.dataset.file }, (r: { ok: boolean; map?: MapData }) => {
          if (!r.ok || !r.map) return banner('Laden fehlgeschlagen', 2000);
          snapshot();
          map = r.map;
          sel = noSel();
          mapList = null;
          changed();
          renderSide();
          banner(`„${map.name}“ geladen`, 1600);
        }),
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

  /** Spielbarkeits-Check: Maße in H, Erreichbarkeit */
  function renderCheck() {
    const box = sideEl?.querySelector<HTMLElement>('[data-checksec]');
    if (!box) return;
    const a = analysis();
    const bad = a.issues.filter((i) => i.severity === 'bad');
    const warn = a.issues.filter((i) => i.severity === 'warn');
    const items = a.surfaces
      .map((s) => `<span class="rg-chipsm ${a.reachable.has(s.id) ? '' : 'bad'}" data-pick="${esc(s.id)}" title="${esc(s.label)}">${esc(s.label.replace('Plattform ', 'P').replace('Kasten ', 'K').replace('Linie ', 'L'))} ${fmtH(s.wH)}H</span>`)
      .join('');
    box.innerHTML = `<div class="rg-h">SPIELBARKEIT</div>
      <div class="px" style="font-size:14px;color:${bad.length ? '#FF5A3D' : '#6FF2A0'}">${a.surfaces.length ? (bad.length ? bad.length + ' PROBLEM' + (bad.length === 1 ? '' : 'E') : 'ALLES ERREICHBAR') : 'NOCH KEINE PLATTFORMEN'}</div>
      ${a.surfaces.length ? `<div class="rg-chips">${items}</div>` : ''}
      ${[...bad, ...warn].map((i) => `<div class="rg-issue ${i.severity}" ${i.surface ? `data-pick="${esc(i.surface)}"` : ''}>${esc(i.text)}</div>`).join('')}
      <div class="rg-hint">1 H = Figurenhöhe (${Math.round(unitH(map.scale))} Welt-px). Empfohlen: Hauptplattform ${GUIDE.mainMin}–${GUIDE.mainMax} H, kleine ${GUIDE.smallMin}–${GUIDE.smallMax} H, Etagenabstand ${GUIDE.levelMin}–${GUIDE.levelMax} H, Plattformdicke ${GUIDE.thickMin}–${GUIDE.thickMax} H. Geprüft wird mit Sprung + Doppelsprung (ohne Recovery).</div>`;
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
      ${toggleRow('Symmetrisch', 'g:sym', gen.symmetric)}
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
    box.innerHTML = `<div class="rg-h">HUD (PROZENT &amp; LEBEN)</div>
      <div style="display:flex;gap:4px;flex-wrap:wrap">${HUD_SIZES.map((sz, i) => `<button type="button" class="rg-btn sm ${Math.abs(h.size - sz) < 0.01 ? 'on' : ''}" data-hsize="${sz}">${HUD_SIZE_NAMES[i]}</button>`).join('')}
        <button type="button" class="rg-btn sm" data-hreset ${h.pos.some(Boolean) ? '' : 'disabled'}>STANDARD</button></div>
      <div class="rg-hint">Werkzeug „HUD“ (H): Karten auf der Karte ziehen, damit nichts von der Wand abgeschnitten wird. Standard: unten in einer Reihe. Am Beamer sind die Plätze im Editor gestrichelt zu sehen (Karte ${Math.round(HUD_BASE.w * h.size)} × ${Math.round(HUD_BASE.h * h.size)} px).</div>`;
    box.querySelectorAll<HTMLElement>('[data-hsize]').forEach((b2) =>
      b2.addEventListener('click', () => client.emit('settings', { hud: { ...hudNow(), size: Number(b2.dataset.hsize) } })),
    );
    box.querySelector('[data-hreset]')?.addEventListener('click', () => client.emit('settings', { hud: { ...hudNow(), pos: [null, null, null, null] } }));
  }

  /** Auswahl-Bereich oben in der Seitenleiste (Typ, Feinjustierung, Löschen) */
  function renderSelSection() {
    const box = sideEl?.querySelector<HTMLElement>('[data-selsec]');
    if (!box) return;
    const l = sel.line ? map.lines.find((q) => q.id === sel.line) : null;
    const bx = sel.box && !sel.all ? map.boxes.find((q) => q.id === sel.box) : null;
    const dp = (dir: string, ic: IconName) => `<button type="button" class="rg-btn icon sm" data-nudge="${dir}">${icon(ic, 12, '#F4F1E8')}</button>`;
    box.innerHTML = `<div class="rg-h">AUSWAHL</div>
      <div class="px" style="font-size:13px;color:#FF3DA5;line-height:1.4">${esc(selText())}</div>
      ${
        hasSel()
          ? `<div class="rg-row">
              ${l && !sel.all ? `<button type="button" class="rg-btn sm ${l.type === 'pass' ? 'on' : ''}" data-ltype="pass">DURCHLÄSSIG</button><button type="button" class="rg-btn sm ${l.type === 'solid' ? 'on' : ''}" data-ltype="solid">FEST</button>` : ''}
              ${bx ? `<button type="button" class="rg-btn sm ${bx.top === 'pass' ? 'on' : ''}" data-btop="pass">DURCHLÄSSIG</button><button type="button" class="rg-btn sm ${bx.top === 'solid' ? 'on' : ''}" data-btop="solid">FEST</button>` : ''}
              <span class="rg-grow"></span>
              <button type="button" class="rg-btn icon sm" data-delsel title="Löschen (Entf)">${icon('trash', 12, '#FF5A3D')}</button></div>
            ${
              bx
                ? `<div class="rg-row"><span class="name">Seitenwände (Walljump)</span><button type="button" class="rg-btn sm ${bx.walls ? 'on' : ''}" data-bwalls>${bx.walls ? 'AN' : 'AUS'}</button></div>
                   <div class="rg-row"><span class="name">Gibt es an der Wand?</span><button type="button" class="rg-btn sm ${!bx.virtual ? 'on' : ''}" data-breal="1">ECHT</button><button type="button" class="rg-btn sm ${bx.virtual ? 'on' : ''}" data-breal="0">VIRTUELL</button></div>
                   <div class="rg-hint">Echt = unsichtbar im Spiel (die Wand ist die Plattform). Virtuell = wird im Spiel als Licht gezeichnet.</div>
                   <div class="rg-row"><button type="button" class="rg-btn sm" data-bdup>DUPLIZIEREN</button></div>
                   <div class="rg-hint">Kante ziehen = Größe ändern, Anfasser anklicken + Pfeiltasten = pixelgenau.</div>`
                : ''
            }
            <div class="rg-row"><span class="name">Feinjustierung</span>${dp('-1,0', 'left')}${dp('0,-1', 'up')}${dp('0,1', 'down')}${dp('1,0', 'right')}</div>
            <div class="rg-hint">Pfeiltasten = 1 px, mit Umschalt 10 px. Ziehen mit Umschalt = fein (¼).</div>`
          : `<div class="rg-hint">Kasten, Linie oder Punkt anklicken. Neuer Kasten (ganzer Bilderrahmen): Werkzeug „Kasten“ (K) und aufziehen. Neue Linie: „Linie“ (L).</div>`
      }`;
    box.querySelectorAll<HTMLElement>('[data-ltype]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!l) return;
        snapshot();
        l.type = b.dataset.ltype as 'pass' | 'solid';
        changed();
        renderSelSection();
      }),
    );
    box.querySelectorAll<HTMLElement>('[data-btop]').forEach((b2) =>
      b2.addEventListener('click', () => {
        if (!bx) return;
        snapshot();
        bx.top = b2.dataset.btop as 'pass' | 'solid';
        changed();
        renderSelSection();
      }),
    );
    box.querySelector('[data-bwalls]')?.addEventListener('click', () => {
      if (!bx) return;
      snapshot();
      bx.walls = !bx.walls;
      changed();
      renderSelSection();
    });
    box.querySelectorAll<HTMLElement>('[data-breal]').forEach((b2) =>
      b2.addEventListener('click', () => {
        if (!bx) return;
        snapshot();
        bx.virtual = b2.dataset.breal === '0';
        delete bx.gen; // von Hand geändert → bleibt beim Neu-Erzeugen erhalten
        changed();
        renderSelSection();
      }),
    );
    box.querySelector('[data-bdup]')?.addEventListener('click', () => {
      if (!bx || map.boxes.length >= MAX_BOXES) return;
      snapshot();
      const copy: MapBox = { ...bx, id: 'b' + Date.now().toString(36) + Math.floor(Math.random() * 1000), x: Math.min(1 - bx.w, bx.x + 0.03), y: Math.min(1 - bx.h, bx.y + 0.03) };
      delete copy.gen;
      map.boxes.push(copy);
      sel = { ...noSel(), box: copy.id };
      changed();
      renderSelSection();
    });
    box.querySelector('[data-delsel]')?.addEventListener('click', () => {
      onKeyDown(new KeyboardEvent('keydown', { code: 'Delete' }));
    });
    box.querySelectorAll<HTMLElement>('[data-nudge]').forEach((b) =>
      b.addEventListener('click', (e) => {
        const [dx, dy] = b.dataset.nudge!.split(',').map(Number);
        snapshot();
        const step = (e as MouseEvent).shiftKey ? 10 : 1;
        moveSel((dx * step) / PX_W, (dy * step) / PX_H);
        changed();
        renderSelSection();
      }),
    );
  }

  // -------------------------------------------------------------------
  let bannerTimer = 0;
  function banner(text: string, ms = 3000) {
    const main = shell.querySelector<HTMLElement>('[data-main]');
    if (!main) return;
    let b = main.querySelector<HTMLElement>('.rg-banner');
    if (!b) {
      b = document.createElement('div');
      b.className = 'rg-banner';
      main.appendChild(b);
    }
    b.textContent = text;
    clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => b?.remove(), ms);
  }

  return () => {
    alive = false;
    client.close();
    clearInterval(testBeat);
    clearTimeout(commitTimer);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    window.removeEventListener('blur', onBlur);
    document.body.classList.remove('bb-regie-on');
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
