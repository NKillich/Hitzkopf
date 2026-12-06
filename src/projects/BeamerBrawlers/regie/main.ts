import '../common/base.css';
import './regie.css';
import { FEEL_DEFAULTS, FEEL_LIMITS, RULES, type Feel } from '../shared/config';
import { demoMap, emptyMap, MAX_SPAWNS, resolveSpawns, SCALE_STEPS, toSegments, type MapData, type NPoint } from '../shared/map';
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

type Tool = 'draw' | 'select' | 'spawn' | 'type' | 'del';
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

  // Editor-Zustand
  let map: MapData = emptyMap();
  let sel: EditorSelection = { line: null, point: null, spawn: null, all: false };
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
      ['draw', 'pencil', 'Zeichnen', 'L'],
      ['spawn', 'flag', 'Spawn', 'P'],
      ['type', 'platformType', 'Typ', 'T'],
      ['del', 'trash', 'Löschen', 'X'],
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

  let preview: { a: NPoint; b: NPoint } | null = null;
  let hover: { line?: string; point?: 'a' | 'b'; spawn?: number } | null = null;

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
    updateSelInfo();
  }

  function updateSelInfo() {
    const el = shell.querySelector('[data-selinfo]');
    if (!el) return;
    el.textContent = selText();
  }

  function selText(): string {
    if (sel.all) return `GANZE MAP · ${map.lines.length} LINIEN`;
    if (sel.line) {
      const i = map.lines.findIndex((l) => l.id === sel.line);
      const l = map.lines[i];
      if (!l) return '';
      const wall = toSegments(map).find((s) => s.id === l.id)?.kind === 'wall';
      const p = sel.point ? l[sel.point] : { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 };
      const len = Math.round(Math.hypot((l.b.x - l.a.x) * PX_W, (l.b.y - l.a.y) * PX_H));
      return `LINIE ${i + 1}${sel.point ? ' · ENDPUNKT ' + sel.point.toUpperCase() : ''} · ${wall ? 'WAND' : l.type === 'solid' ? 'FEST' : 'DURCHLÄSSIG'} · ${len} PX · X ${Math.round(p.x * PX_W)} Y ${Math.round(p.y * PX_H)}`;
    }
    if (sel.spawn !== null && map.spawns[sel.spawn]) {
      const p = map.spawns[sel.spawn];
      return `SPAWN P${sel.spawn + 1} · X ${Math.round(p.x * PX_W)} Y ${Math.round(p.y * PX_H)}`;
    }
    return `${map.lines.length} LINIEN · ${map.spawns.length ? map.spawns.length + ' SPAWNS' : 'SPAWNS AUTOMATISCH'}`;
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

  function moveSel(dx: number, dy: number) {
    const mv = (p: NPoint) => {
      p.x = clamp01(p.x + dx);
      p.y = clamp01(p.y + dy);
    };
    if (sel.all) {
      map.lines.forEach((l) => (mv(l.a), mv(l.b)));
      map.spawns.forEach(mv);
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
  const hasSel = () => sel.all || !!sel.line || (sel.spawn !== null && !!map.spawns[sel.spawn]);
  const noSel = (): EditorSelection => ({ line: null, point: null, spawn: null, all: false });

  // ---------- Maus ----------
  let drag: { kind: 'draw' | 'move' | 'pan'; lx: number; ly: number; moved: boolean; snapped: boolean } | null = null;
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
      if (tool === 'type' || tool === 'del') {
        const hs = hitSpawn(p.x, p.y);
        const hl = hitLine(p.x, p.y);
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
      // Auswahl
      const hp = hitPoint(p.x, p.y);
      const hl = hp ? null : hitLine(p.x, p.y);
      const hs = hp || hl ? null : hitSpawn(p.x, p.y);
      if (hp) sel = { ...noSel(), line: hp.line, point: hp.point };
      else if (hl) sel = sel.all ? sel : { ...noSel(), line: hl };
      else if (hs !== null) sel = { ...noSel(), spawn: hs };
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
        const hp = tool === 'select' ? hitPoint(p.x, p.y) : null;
        const hl = !hp && tool !== 'draw' ? hitLine(p.x, p.y) : null;
        const hs = !hp && !hl && (tool === 'select' || tool === 'spawn' || tool === 'del') ? hitSpawn(p.x, p.y) : null;
        const h = hp ? { line: hp.line, point: hp.point } : hl ? { line: hl } : hs !== null ? { spawn: hs } : null;
        if (JSON.stringify(h) !== JSON.stringify(hover)) {
          hover = h;
          c.style.cursor = h ? (tool === 'del' ? 'not-allowed' : 'pointer') : tool === 'draw' ? 'crosshair' : 'default';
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
      } else if (drag.kind === 'draw' && preview) {
        let b = clampN(toNorm(p.x, p.y));
        if (snap && !e.altKey) {
          const ang = Math.abs((Math.atan2((b.y - preview.a.y) * 9, (b.x - preview.a.x) * 16) * 180) / Math.PI);
          if (ang < SNAP_DEG || ang > 180 - SNAP_DEG) b = { x: b.x, y: preview.a.y };
        }
        preview.b = b;
        draw();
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
      if (drag.kind === 'draw' && preview) {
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
      } else if (sel.line) map.lines = map.lines.filter((l) => l.id !== sel.line);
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
    const toolKeys: Record<string, Tool> = { KeyV: 'select', KeyL: 'draw', KeyP: 'spawn', KeyT: 'type', KeyX: 'del' };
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

  /** Auswahl-Bereich oben in der Seitenleiste (Typ, Feinjustierung, Löschen) */
  function renderSelSection() {
    const box = sideEl?.querySelector<HTMLElement>('[data-selsec]');
    if (!box) return;
    const l = sel.line ? map.lines.find((q) => q.id === sel.line) : null;
    const dp = (dir: string, ic: IconName) => `<button type="button" class="rg-btn icon sm" data-nudge="${dir}">${icon(ic, 12, '#F4F1E8')}</button>`;
    box.innerHTML = `<div class="rg-h">AUSWAHL</div>
      <div class="px" style="font-size:13px;color:#FF3DA5;line-height:1.4">${esc(selText())}</div>
      ${
        hasSel()
          ? `<div class="rg-row">
              ${l && !sel.all ? `<button type="button" class="rg-btn sm ${l.type === 'pass' ? 'on' : ''}" data-ltype="pass">DURCHLÄSSIG</button><button type="button" class="rg-btn sm ${l.type === 'solid' ? 'on' : ''}" data-ltype="solid">FEST</button>` : ''}
              <span class="rg-grow"></span>
              <button type="button" class="rg-btn icon sm" data-delsel title="Löschen (Entf)">${icon('trash', 12, '#FF5A3D')}</button></div>
            <div class="rg-row"><span class="name">Feinjustierung</span>${dp('-1,0', 'left')}${dp('0,-1', 'up')}${dp('0,1', 'down')}${dp('1,0', 'right')}</div>
            <div class="rg-hint">Pfeiltasten = 1 px, mit Umschalt 10 px. Ziehen mit Umschalt = fein (¼).</div>`
          : `<div class="rg-hint">Linie oder Punkt anklicken. Neue Linie: Werkzeug „Zeichnen“ (L) und ziehen.</div>`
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
