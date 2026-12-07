import '../common/base.css';
import './play.css';
import { RULES } from '../shared/config';
import { PLAYER_COLORS, type FighterStatus, type HostCommand, type RoomState } from '../shared/protocol';
import { figureImage, loadCharacters } from '../common/figure';
import { icon, SLOT_SYMBOL } from '../common/icons';
import { esc, newPlayerId, save, store } from '../common/net';
import { PeerClient } from '../net/client';
import type { SignalError } from '../net/signal';
import { controllerScreen, type CtrlMode } from './controller';
import { hitFeedback, keepAwake, koFeedback } from './device';
import { editorScreen } from './editor';
import type { App, Screen } from './types';

let root: HTMLElement;
let initialCode = '';
let goBack: () => void = () => {};
let app: App;
let pid = '';
/** Gesetzt, wenn die Regie diese Ansicht öffnet: der Host spielt mit und steuert über die Regie-Verbindung. */
let hostCmd: ((cmd: HostCommand) => void) | null = null;
let onJoined: ((id: string) => void) | null = null;
let joinError = '';
let joining = false;
let current: Screen | null = null;
let pendingJoin: { code: string; name: string } | null = null;
let joinDetail = '';

export interface PlayOptions {
  code: string | null;
  onBack: () => void;
  /** Regie auf demselben Handy: Knopf „Zur Regie“ */
  onRegie?: () => void;
  /** Host spielt mit: Befehle (Start, Nochmal …) laufen über die Regie-Verbindung; Beitreten passiert sofort */
  hostCmd?: (cmd: HostCommand) => void;
  /** Beigetreten (eigene Spieler-ID steht fest) */
  onJoined?: (id: string) => void;
}

/** Neu zeichnen (z. B. wenn die Regie die Spieler-Ansicht wieder einblendet) */
export function rerender() {
  if (app) render();
}

/** Eigene Spieler-ID (für die Regie: eigene Spieler-Ansicht beim Entfernen schließen) */
export function myId(): string | null {
  return app?.me ?? null;
}

/** Startet die Handy-Seite in `el`. Gibt eine Aufräum-Funktion zurück. */
export function start(el: HTMLElement, opts: PlayOptions): () => void {
  el.innerHTML = `<div id="bb-app"></div>
    <div id="bb-rotate" class="px"><div class="rot-icon"></div><div>HANDY DREHEN</div>
      <div class="tx" style="font-size:15px;color:#a0a0c0;font-weight:600">Controller und Editor laufen im Querformat.</div></div>
    <div id="bb-flash"></div><div id="bb-toast" class="px"></div>
    ${opts.onRegie ? `<button type="button" class="bb-toregie px" aria-label="Zur Regie" title="Zur Regie">${icon('crown', 14, '#0B0B12')}REGIE</button>` : ''}`;
  el.querySelector('.bb-toregie')?.addEventListener('click', () => opts.onRegie?.());
  root = el.querySelector<HTMLElement>('#bb-app')!;
  initialCode = (opts.code ?? '').toUpperCase().slice(0, 4);
  goBack = opts.onBack;
  hostCmd = opts.hostCmd ?? null;
  onJoined = opts.onJoined ?? null;
  joinError = '';
  joining = false;
  current = null;
  pendingJoin = null;
  document.body.classList.add('bb-play-on');
  const vp = document.querySelector('meta[name="viewport"]');
  const oldVp = vp?.getAttribute('content') ?? null;
  vp?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');

  pid = store<string | null>('bb_pid', null) ?? newPlayerId();
  save('bb_pid', pid);
  const client = new PeerClient(pid);
  app = {
    socket: client,
    state: null,
    me: null,
    chars: [],
    status: new Map(),
    view: 'figure',
    player() {
      return this.state?.players.find((p) => p.id === this.me);
    },
    isHost() {
      // Host ist nur die Regie (wer den Start-QR am Beamer zuerst gescannt hat) – Spieler-Handys nie.
      return false;
    },
    toast,
    render,
    onRegie: opts.onRegie,
  };

  client.on('connect', () => {
    if (pendingJoin) emitJoin();
  });
  client.on('connect_error', (err: SignalError) => {
    if (app.me && err.kind !== 'NOROOM') return; // läuft schon: still neu versuchen
    joining = false;
    joinDetail = err.detail ?? '';
    joinError =
      err.kind === 'NOROOM'
        ? 'Raum nicht gefunden. Code prüfen – läuft der Beamer noch?'
        : err.kind === 'NOFIRE'
          ? 'Kein Internet. Für den Verbindungsaufbau braucht das Handy kurz Internet (WLAN).'
          : 'Keine Verbindung zum Beamer. Ist dein Handy im selben WLAN wie der Beamer-Rechner? Mobile Daten ausschalten und nochmal versuchen.';
    app.me = null;
    pendingJoin = null;
    render();
  });
  client.on('disconnect', () => app.me && toast('Verbindung weg – verbinde neu …'));
  // Spiel beendet bzw. vom Host entfernt: nicht automatisch wieder beitreten
  const leave = (text: string) => {
    app.me = null; // vor close(): sonst meldet die Trennung „verbinde neu“
    client.close();
    save('bb_code', '');
    pendingJoin = null;
    joining = false;
    app.state = null;
    app.status.clear();
    joinError = text;
    joinDetail = '';
    render();
  };
  client.on('ended', () => leave('Der Host hat das Spiel beendet.'));
  client.on('kicked', () => leave('Der Host hat dich aus dem Spiel genommen.'));

  client.on('room', (s: RoomState) => {
    const prev = app.state?.phase;
    app.state = s;
    if (prev !== s.phase && (s.phase === 'countdown' || s.phase === 'lobby')) app.status.clear();
    if (app.me && !s.players.some((p) => p.id === app.me)) {
      // aus dem Raum entfernt (z. B. lange offline) → neu beitreten
      app.me = null;
      if (pendingJoin) emitJoin();
    }
    render();
  });

  client.on('status', (list: FighterStatus[]) => {
    for (const s of list) app.status.set(s.id, s);
    // Nach einem Neuladen mitten im Spiel: sobald der eigene Status da ist, zurück zum Controller
    if (current && current.key !== screenKey()) render();
    else current?.update?.();
  });

  client.on('hit', (d: { dmg: number; strong: boolean }) => {
    hitFeedback(d.dmg, d.strong);
    current?.onHit?.(d.dmg);
  });
  client.on('ko', () => koFeedback());

  loadCharacters().then((list) => {
    app.chars = list;
    render();
  });

  // Automatisch wieder beitreten (Seite neu geladen / gleicher Raum)
  const code = initialCode || store('bb_code', '');
  if (code && (hostCmd || store('bb_code', '') === code)) connectAndJoin(code, '');
  else render();

  const onDbl = (e: Event) => e.preventDefault();
  const onCtx = (e: Event) => {
    if (!(e.target as HTMLElement).closest('input')) e.preventDefault();
  };
  document.addEventListener('gesturestart', onDbl);
  document.addEventListener('dblclick', onDbl);
  document.addEventListener('contextmenu', onCtx);

  return () => {
    hostCmd = null;
    onJoined = null;
    client.close();
    current?.destroy?.();
    current = null;
    window.onresize = null;
    document.removeEventListener('gesturestart', onDbl);
    document.removeEventListener('dblclick', onDbl);
    document.removeEventListener('contextmenu', onCtx);
    document.body.classList.remove('bb-play-on', 'bb-locked', 'bb-need-landscape');
    if (vp && oldVp !== null) vp.setAttribute('content', oldVp);
    el.innerHTML = '';
  };
}

// ---------------------------------------------------------------------
//  Verbindung + Beitreten (Spieler-ID im localStorage → Reconnect)
// ---------------------------------------------------------------------
function connectAndJoin(code: string, name: string) {
  if (joining) return;
  joining = true;
  joinError = '';
  joinDetail = '';
  pendingJoin = { code, name };
  render();
  if (app.socket.connected) emitJoin();
  else app.socket.connect(code);
}

function emitJoin() {
  if (!pendingJoin) return;
  const { code, name } = pendingJoin;
  app.socket.emit('join', { playerId: pid, name }, (r: { ok: boolean; error?: string; playerId?: string; state?: RoomState }) => {
    joining = false;
    if (!r.ok) {
      joinError = r.error ?? 'Beitreten fehlgeschlagen.';
      app.me = null;
      pendingJoin = null;
      render();
      return;
    }
    joinError = '';
    const first = !app.me;
    app.me = r.playerId!;
    save('bb_code', code);
    app.state = r.state!;
    if (first) app.view = app.player()?.ready ? 'room' : 'figure';
    render();
    onJoined?.(app.me);
  });
}

// ---------------------------------------------------------------------
//  Router
// ---------------------------------------------------------------------
function screenKey(): string {
  const st = app.state;
  if (!app.me || !st || !app.player()) return 'join';
  const inMatch = app.status.has(app.me) || st.phase === 'countdown';
  switch (st.phase) {
    case 'editor':
      return app.isHost() ? 'editor' : app.view;
    case 'test':
      return app.isHost() ? 'test:' + ctrlMode() : app.view;
    case 'countdown':
    case 'game':
      return inMatch || st.phase === 'countdown' ? (app.player()!.connected ? 'ctrl:' + ctrlMode() : 'wait') : 'wait';
    case 'results':
      return 'end';
    default:
      return app.view;
  }
}

/** Umschalter Joystick/Kreuz – steht auf jedem Handy-Bildschirm */
function ctrlSwitchHtml(): string {
  const m = ctrlMode();
  return `<div class="ctrl-sw px" role="group" aria-label="Steuerung"><button data-ctrl="stick" class="${m === 'stick' ? 'on' : ''}">JOYSTICK</button><button data-ctrl="pad" class="${m === 'pad' ? 'on' : ''}">KREUZ</button></div>`;
}
function wireCtrlSwitch(el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('.ctrl-sw [data-ctrl]').forEach((b) =>
    b.addEventListener('click', () => {
      save('bb_ctrl', b.dataset.ctrl);
      app.render();
    }),
  );
}

/** Steuerung dieses Handys: Joystick oder Steuerkreuz (bleibt gespeichert) */
function ctrlMode(): CtrlMode {
  return store<CtrlMode>('bb_ctrl', 'stick') === 'pad' ? 'pad' : 'stick';
}

function render() {
  const key = screenKey();
  if (current && current.key === key && current.update) {
    current.update();
    setOrientation(current);
    return;
  }
  current?.destroy?.();
  let scr: Screen;
  switch (key.split(':')[0]) {
    case 'join':
      scr = joinScreen();
      break;
    case 'figure':
      scr = figureScreen();
      break;
    case 'editor':
      scr = editorScreen(app);
      break;
    case 'test':
      scr = { ...controllerScreen(app, true, ctrlMode()), landscape: true };
      break;
    case 'ctrl':
      scr = { ...controllerScreen(app, false, ctrlMode()), landscape: true };
      keepAwake();
      break;
    case 'end':
      scr = endScreen();
      break;
    case 'wait':
      scr = waitScreen();
      break;
    default:
      scr = roomScreen();
  }
  current = scr;
  root.replaceChildren(scr.el);
  setOrientation(scr);
}

function setOrientation(s: Screen) {
  const land = !!s.landscape;
  document.body.classList.toggle('bb-locked', land);
  const check = () => document.body.classList.toggle('bb-need-landscape', land && window.innerHeight > window.innerWidth);
  check();
  window.onresize = check;
}

/** Einfacher Screen, der bei jeder Änderung neu aufgebaut wird. */
function simple(key: string, build: (el: HTMLElement) => void, landscape = false): Screen {
  const el = document.createElement('div');
  const scr: Screen = { el, key, landscape, update: () => build(el) };
  build(el);
  return scr;
}

// ---------------------------------------------------------------------
//  1 · Beitreten
// ---------------------------------------------------------------------
function joinScreen(): Screen {
  const el = document.createElement('div');
  const code = (initialCode || store('bb_code', '')).toUpperCase().slice(0, 4);
  el.className = 'portrait tx';
  el.innerHTML = `
    <button type="button" class="bb-back px" data-back>${icon('back', 14, '#A0A0C0')}PARTY GAMES</button>
    <div class="logo" style="padding-top:8px"><span class="px a">BEAMER</span><span class="px b">BRAWLERS</span></div>
    <h1 class="px" style="margin:12px 0 0;font-size:32px;line-height:1.1">SPIEL BEITRETEN</h1>
    <p class="hint" style="font-size:16px">Den Raumcode siehst du an der Wand.</p>
    <label style="display:flex;flex-direction:column;gap:10px"><div class="label">RAUMCODE</div>
      <div class="code-row">${[0, 1, 2, 3].map((i) => `<input class="code-in" data-c="${i}" maxlength="1" autocomplete="off" autocapitalize="characters" aria-label="Raumcode Zeichen ${i + 1}" value="${esc(code[i] ?? '')}">`).join('')}</div>
    </label>
    <div class="tx" style="display:flex;align-items:center;gap:10px;font-size:14px;color:#A0A0C0;padding:0 4px">${icon('qr', 16, '#A0A0C0')}Tipp: QR-Code an der Wand mit der Kamera-App scannen – dann ist der Code schon drin.</div>
    <p class="hint">Danach wählst du deine Figur – so heißt du dann auch an der Wand.</p>
    ${joinError ? `<div class="error">${esc(joinError)}${joinDetail ? `<div style="margin-top:6px;font-size:11px;opacity:.75;word-break:break-word">Diagnose: ${esc(joinDetail)}</div>` : ''}</div>` : ''}
    <div class="grow"></div>
    <button class="btn-main" data-go>${icon('play', 28, '#0B0B12')}<span>${joining ? 'Verbinde …' : 'Beitreten'}</span></button>`;
  const ins = [...el.querySelectorAll<HTMLInputElement>('.code-in')];
  ins.forEach((inp, i) => {
    inp.addEventListener('input', () => {
      const v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (v.length > 1) {
        // eingefügter Code
        v.slice(0, 4).split('').forEach((ch, k) => ins[k] && (ins[k].value = ch));
        ins[Math.min(3, v.length - 1)].focus();
        return;
      }
      inp.value = v;
      if (v && i < 3) ins[i + 1].focus();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !inp.value && i > 0) ins[i - 1].focus();
    });
  });
  el.querySelector('[data-back]')!.addEventListener('click', () => goBack());
  el.querySelector('[data-go]')!.addEventListener('click', () => {
    const c = ins.map((i) => i.value).join('').toUpperCase();
    if (c.length !== 4) {
      joinError = 'Der Raumcode hat 4 Zeichen.';
      return render();
    }
    keepAwake();
    connectAndJoin(c, '');
  });
  return { el, key: 'join' };
}

// ---------------------------------------------------------------------
//  2 · Figurenwahl
// ---------------------------------------------------------------------
function figureScreen(): Screen {
  return simple('figure', (el) => {
    const me = app.player();
    const st = app.state;
    if (!me || !st || !app.chars.length) {
      el.innerHTML = '<div class="portrait px">LADE …</div>';
      return;
    }
    const col = PLAYER_COLORS[me.slot].main;
    const c = app.chars.find((x) => x.id === me.figure) ?? app.chars[0];
    el.className = 'portrait tx';
    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between"><h1 class="px" style="margin:0;font-size:28px">FIGUR WÄHLEN</h1>
        <span class="px" style="font-size:18px;padding:6px 10px;box-shadow:0 -3px 0 0 #F4F1E8,0 3px 0 0 #F4F1E8,-3px 0 0 0 #F4F1E8,3px 0 0 0 #F4F1E8">${st.code}</span></div>
      <div style="display:flex;align-items:center;gap:18px;background:#000;margin:4px;padding:12px 14px;box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col}">
        <img src="${figureImage(c, col, 6)}" width="96" height="120" alt="" style="image-rendering:pixelated">
        <div style="display:flex;flex-direction:column;gap:8px;min-width:0">
          <span class="px badge" style="background:${col};font-size:16px;padding:4px 10px;align-self:flex-start">${icon(SLOT_SYMBOL[me.slot], 12, '#000')}P${me.slot + 1}</span>
          <span class="px" style="font-size:30px;line-height:1">${esc(c.name)}</span>
          <span style="font-size:14px;color:#A0A0C0">${esc(c.archetype ?? '')}</span>
        </div>
      </div>
      <div class="label">FARBE</div>
      <div style="display:flex;gap:12px;padding:6px">${[0, 1, 2, 3]
        .map((s) => {
          const other = st.players.find((p) => p.slot === s && p.id !== me.id);
          const pc = PLAYER_COLORS[s];
          return `<button class="sw ${s === me.slot ? 'on' : ''} ${other ? 'taken' : ''}" data-slot="${s}" style="background:${pc.main}" ${other ? 'disabled' : ''} aria-label="Farbe P${s + 1}">
            ${icon(SLOT_SYMBOL[s], 16, '#000')}<span>P${s + 1}</span>${other ? `<small>${esc(other.name)}</small>` : ''}</button>`;
        })
        .join('')}</div>
      <div class="label">FIGUR</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:4px">${app.chars
        .map(
          (x) => `<button class="fig ${x.id === me.figure ? 'on' : ''}" data-fig="${esc(x.id)}" aria-label="${esc(x.name)}">
            <span class="px">${esc(x.name)}</span><img src="${figureImage(x, col, 3)}" width="48" height="60" alt="" style="image-rendering:pixelated"></button>`,
        )
        .join('')}</div>
      <div class="label">STEUERUNG</div>
      <div style="display:flex;gap:10px;padding:3px">
        <button class="seg ${ctrlMode() === 'stick' ? 'on' : ''}" data-ctrl="stick">${icon('move', 16, 'currentColor')} JOYSTICK</button>
        <button class="seg ${ctrlMode() === 'pad' ? 'on' : ''}" data-ctrl="pad">${icon('plus', 16, 'currentColor')} KREUZ</button>
      </div>
      <div class="grow"></div>
      <button class="btn-main" data-ready>${icon('check', 28, '#0B0B12')}<span>Bereit!</span></button>`;
    el.querySelectorAll<HTMLElement>('[data-slot]').forEach((b) => b.addEventListener('click', () => app.socket.emit('profile', { slot: Number(b.dataset.slot) })));
    el.querySelectorAll<HTMLElement>('[data-fig]').forEach((b) => b.addEventListener('click', () => app.socket.emit('profile', { figure: b.dataset.fig })));
    el.querySelectorAll<HTMLElement>('[data-ctrl]').forEach((b) =>
      b.addEventListener('click', () => {
        save('bb_ctrl', b.dataset.ctrl);
        app.render();
      }),
    );
    el.querySelector('[data-ready]')!.addEventListener('click', () => {
      app.socket.emit('profile', { ready: true });
      app.view = 'room';
      render();
    });
  });
}

// ---------------------------------------------------------------------
//  3 · Warteraum (Host: Einstellungen, Map, Start)
// ---------------------------------------------------------------------
function roomScreen(): Screen {
  return simple('room', (el) => {
    const me = app.player();
    const st = app.state;
    if (!me || !st || !app.chars.length) {
      el.innerHTML = '<div class="portrait px">LADE …</div>';
      return;
    }
    const host = app.isHost();
    const col = PLAYER_COLORS[me.slot].main;
    const c = app.chars.find((x) => x.id === me.figure) ?? app.chars[0];
    const others = [0, 1, 2, 3]
      .filter((s) => s !== me.slot)
      .map((s) => {
        const p = st.players.find((q) => q.slot === s);
        if (!p) return `<div class="row-free px">${icon(SLOT_SYMBOL[s], 16, '#5A5A78')}<span>P${s + 1}</span><span class="grow"></span><span>FREI</span></div>`;
        const pc = PLAYER_COLORS[s].main;
        const pch = app.chars.find((x) => x.id === p.figure) ?? app.chars[0];
        const state = p.bot
          ? `<span style="color:#3DE0D0">${p.bot === 'cpu' ? 'COMPUTER' : 'DUMMY'}</span>`
          : !p.connected
          ? `<span class="blink" style="color:#FF5A3D">OFFLINE</span>`
          : p.ready
            ? `<span style="display:flex;align-items:center;gap:6px">${icon('check', 16, '#F4F1E8')}BEREIT</span>`
            : `<span class="blink" style="color:#A0A0C0">WÄHLT …</span>`;
        return `<div class="row-player px"><div style="width:44px;height:44px;background:${pc};display:flex;align-items:flex-end;justify-content:center;overflow:hidden"><img src="${figureImage(pch, pc, 2.5, 13)}" width="40" height="32.5" alt="" style="image-rendering:pixelated"></div>
          <span class="badge" style="background:${pc};font-size:14px;padding:3px 6px">${icon(SLOT_SYMBOL[s], 11, '#000')}P${s + 1}</span><span>${esc(p.name)}</span>
          <span class="grow"></span><span style="font-size:14px">${state}</span></div>`;
      })
      .join('');
    const canStart = (() => {
      const act = st.players.filter((p) => p.connected);
      if (!st.displayConnected) return 'Beamer-Seite ist nicht offen.';
      const nr = act.filter((p) => !p.ready);
      if (nr.length) return `Warte auf ${nr.map((p) => p.name).join(', ')}`;
      return '';
    })();
    const zeiten = RULES.timeLimits.map((t) => `<button class="seg ${st.settings.timeLimit === t ? 'on' : ''}" data-time="${t}">${t ? t / 60 + ' MIN' : 'AUS'}</button>`).join('');
    el.className = 'portrait tx';
    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between"><h1 class="px" style="margin:0;font-size:28px">WARTERAUM</h1>
        <span class="px" style="font-size:18px;padding:6px 10px;box-shadow:0 -3px 0 0 #F4F1E8,0 3px 0 0 #F4F1E8,-3px 0 0 0 #F4F1E8,3px 0 0 0 #F4F1E8">${st.code}</span></div>
      <button data-edit-fig style="display:flex;align-items:center;gap:16px;background:#000;box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col};margin:4px;padding:10px 14px;text-align:left">
        <img src="${figureImage(c, col, 5)}" width="80" height="100" alt="" style="image-rendering:pixelated">
        <div style="display:flex;flex-direction:column;gap:8px;flex:1">
          <div style="display:flex;gap:8px;align-items:center"><span class="px badge" style="background:${col};font-size:16px;padding:4px 10px">${icon(SLOT_SYMBOL[me.slot], 12, '#000')}P${me.slot + 1}</span>
          ${host ? `<span class="px" style="display:flex;align-items:center;gap:4px;font-size:14px;color:#FFE14D">${icon('crown', 14, '#FFE14D')}HOST</span>` : ''}</div>
          <span class="px" style="font-size:30px">${esc(me.name)}</span>
          <span class="px" style="font-size:15px;display:flex;align-items:center;gap:6px">${me.ready ? icon('check', 16, '#F4F1E8') + 'BEREIT' : 'NICHT BEREIT'} <span style="color:#A0A0C0;font-size:12px;margin-left:auto">${esc(c.name)} · ändern</span></span>
        </div>
      </button>
      <div style="display:flex;align-items:center;gap:10px"><div class="label" style="flex:1">STEUERUNG</div>${ctrlSwitchHtml()}</div>
      <div class="label">SPIELER ${st.players.filter((p) => p.connected).length} / 4</div>
      <div style="display:flex;flex-direction:column;gap:6px">${others}</div>
      ${
        host
          ? `<div style="display:flex;flex-direction:column;gap:10px">
          <div class="label">EINSTELLUNGEN (HOST)</div>
          <div style="display:flex;align-items:center;gap:12px"><span class="px" style="flex:1;font-size:18px;display:flex;align-items:center;gap:8px">${icon('heart', 18, '#F4F1E8')}LEBEN</span>
            <button class="dpad" data-lives="-1" style="width:48px;height:48px" aria-label="Weniger Leben">${icon('minus', 18, '#F4F1E8')}</button>
            <span class="px" style="width:40px;text-align:center;font-size:30px">${st.settings.lives}</span>
            <button class="dpad" data-lives="1" style="width:48px;height:48px" aria-label="Mehr Leben">${icon('plus', 18, '#F4F1E8')}</button></div>
          <div class="px" style="font-size:18px;display:flex;align-items:center;gap:8px;margin-top:2px">${icon('clock', 18, '#F4F1E8')}ZEITLIMIT</div>
          <div style="display:flex;gap:10px;padding:3px">${zeiten}</div>
          <button class="px" data-map style="display:flex;align-items:center;gap:10px;height:48px;padding:0 12px;margin:3px;background:#171725;font-size:16px;box-shadow:0 -3px 0 0 #2A2A3D,0 3px 0 0 #2A2A3D,-3px 0 0 0 #2A2A3D,3px 0 0 0 #2A2A3D">
            ${icon('platformType', 18, '#F4F1E8')}<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">MAP: ${esc(st.map.name.toUpperCase())}</span><span class="grow"></span>
            <span style="color:#FFE14D;display:flex;align-items:center;gap:6px">BEARBEITEN${icon('pencil', 14, '#FFE14D')}</span></button>
          ${canStart ? `<p class="hint" style="text-align:center">${esc(canStart)}</p>` : ''}
          <button class="btn-main" data-start ${canStart ? 'disabled' : ''}>${icon('play', 30, canStart ? '#5A5A78' : '#0B0B12')}<span>Start!</span></button>
        </div>`
          : hostCmd
            ? `<div style="display:flex;flex-direction:column;gap:10px;margin-top:4px">
          <div class="label" style="display:flex;align-items:center;gap:6px">${icon('crown', 14, '#FFE14D')}DU BIST HOST</div>
          ${canStart ? `<p class="hint" style="text-align:center">${esc(canStart)}</p>` : ''}
          <button class="btn-main" data-hoststart ${canStart ? 'disabled' : ''}>${icon('play', 30, canStart ? '#5A5A78' : '#0B0B12')}<span>Spiel starten</span></button>
          <button class="btn-sec" data-toregie style="height:52px;display:flex;align-items:center;justify-content:center;gap:8px">${icon('crown', 16, '#FFE14D')}Regie: Map &amp; Regeln</button>
        </div>`
            : `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;box-shadow:0 -3px 0 0 #2A2A3D,0 3px 0 0 #2A2A3D,-3px 0 0 0 #2A2A3D,3px 0 0 0 #2A2A3D;margin:3px;padding:28px">
          ${icon('crown', 40, '#FFE14D')}<div class="px blink" style="font-size:26px">WARTE AUF HOST …</div>
          <div style="font-size:15px;color:#A0A0C0;text-align:center">${
            !st.regieClaimed
              ? 'Noch kein Host: Wer das Spiel steuern will, scannt den Start-Code am Beamer.'
              : !st.regie
                ? 'Der Host ist gerade nicht verbunden.'
                : st.phase === 'editor' || st.phase === 'test'
                  ? 'Der Host baut gerade die Map – schau an die Wand.'
                  : 'Der Host stellt gerade das Spiel ein.'
          }</div></div>`
      }`;
    wireCtrlSwitch(el);
    el.querySelector('[data-edit-fig]')!.addEventListener('click', () => {
      app.socket.emit('profile', { ready: false });
      app.view = 'figure';
      render();
    });
    el.querySelectorAll<HTMLElement>('[data-lives]').forEach((b) =>
      b.addEventListener('click', () => app.socket.emit('settings', { lives: st.settings.lives + Number(b.dataset.lives) })),
    );
    el.querySelectorAll<HTMLElement>('[data-time]').forEach((b) => b.addEventListener('click', () => app.socket.emit('settings', { timeLimit: Number(b.dataset.time) })));
    el.querySelector('[data-map]')?.addEventListener('click', () => app.socket.emit('cmd', { type: 'editor', open: true }));
    el.querySelector('[data-hoststart]')?.addEventListener('click', () => {
      keepAwake();
      hostCmd?.({ type: 'start' });
    });
    el.querySelector('[data-toregie]')?.addEventListener('click', () => app.onRegie?.());
    el.querySelector('[data-start]')?.addEventListener('click', () => {
      keepAwake();
      app.socket.emit('cmd', { type: 'start' });
    });
  });
}

// ---------------------------------------------------------------------
//  Warten (Spiel läuft ohne mich)
// ---------------------------------------------------------------------
function waitScreen(): Screen {
  return simple('wait', (el) => {
    el.className = 'portrait tx';
    el.innerHTML = `<div class="grow"></div><div style="display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center">
      ${icon('eye', 48, '#A0A0C0')}<div class="px" style="font-size:30px">SPIEL LÄUFT</div>
      <p class="hint" style="font-size:16px">Du bist in der nächsten Runde dabei. Schau solange an die Wand!</p>
      <div class="label">STEUERUNG</div>${ctrlSwitchHtml()}</div><div class="grow"></div>`;
    wireCtrlSwitch(el);
  });
}

// ---------------------------------------------------------------------
//  6 · Spielende
// ---------------------------------------------------------------------
function endScreen(): Screen {
  return simple(
    'end',
    (el) => {
      const st = app.state!;
      const me = app.player();
      const rows = st.results ?? [];
      const mine = rows.find((r) => r.id === app.me);
      const host = app.isHost() || !!hostCmd;
      el.className = 'landscape tx';
      el.innerHTML = `<div style="position:absolute;inset:0;display:flex;gap:28px;padding:20px calc(24px + env(safe-area-inset-right)) 16px calc(24px + env(safe-area-inset-left))">
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:10px">
          ${
            mine && mine.wave !== undefined
              ? `<div class="px" style="font-size:64px;line-height:1;color:${mine.won ? '#7CFF6B' : '#FF5A3D'};text-shadow:4px 4px 0 #000">${mine.won ? 'GESCHAFFT!' : 'ÜBERRANNT'}</div>
                 <div class="px" style="font-size:20px;color:#A0A0C0">${mine.wave} ${mine.wave === 1 ? 'Welle' : 'Wellen'} · ${mine.kos} Gegner besiegt</div>`
              : mine
              ? `<div class="px" style="font-size:72px;line-height:1;${mine.place === 1 ? 'color:#FFE14D;text-shadow:4px 4px 0 #FF3B3B' : ''}">${mine.place === 1 ? 'SIEG!' : mine.place + '. PLATZ'}</div>
                 <div class="px" style="font-size:20px;color:#A0A0C0">${mine.kos} KOs · ${mine.damage} % Schaden</div>`
              : `<div class="px" style="font-size:48px">SPIELENDE</div>`
          }
          <div style="margin-top:6px">${ctrlSwitchHtml()}</div>
          ${me ? `<div style="display:flex;align-items:center;gap:10px;margin-top:8px"><span class="px badge" style="background:${PLAYER_COLORS[me.slot].main};font-size:16px;padding:4px 10px">P${me.slot + 1}</span><span class="px" style="font-size:20px">${esc(me.name)}</span></div>` : ''}
        </div>
        <div style="flex:1.2;display:flex;flex-direction:column;gap:6px;min-width:0">
          <div class="label">${rows[0]?.wave !== undefined ? 'INVASION · TEAM' : `SPIELENDE · ${st.settings.lives} LEBEN`}</div>
          ${rows
            .map((r) => {
              const p = st.players.find((q) => q.id === r.id);
              if (!p) return '';
              const pc = PLAYER_COLORS[p.slot].main;
              return `<div class="row-player px" style="${r.id === app.me ? 'background:#24243A' : ''}"><div style="width:12px;height:44px;background:${pc}"></div>
                <span style="width:28px;color:${r.place === 1 ? '#FFE14D' : '#F4F1E8'}">${r.place}.</span>
                <span class="badge" style="background:${pc};font-size:13px;padding:3px 6px">P${p.slot + 1}</span><span>${esc(p.name)}</span><span class="grow"></span><span style="font-size:15px">${r.kos} ${r.wave !== undefined ? 'BESIEGT' : 'KO'}</span></div>`;
            })
            .join('')}
          <div class="grow"></div>
          ${
            host
              ? `<div style="display:flex;gap:12px"><button class="btn-main grow" data-again style="height:58px;font-size:24px;margin-bottom:10px">${icon('play', 20, '#0B0B12')}Nochmal</button>
                 <button class="btn-sec grow" data-lobby style="height:58px">Zur Lobby</button></div>`
              : `<div class="px blink" style="text-align:center;font-size:20px;color:#A0A0C0;padding:10px">WARTE AUF HOST …</div>`
          }
        </div></div>`;
      wireCtrlSwitch(el);
      const send = (cmd: HostCommand) => (hostCmd ? hostCmd(cmd) : app.socket.emit('cmd', cmd));
      el.querySelector('[data-again]')?.addEventListener('click', () => send({ type: 'again' }));
      el.querySelector('[data-lobby]')?.addEventListener('click', () => send({ type: 'lobby' }));
    },
    true,
  );
}

// ---------------------------------------------------------------------
let toastTimer = 0;
function toast(msg: string) {
  const t = document.getElementById('bb-toast')!;
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('on'), 2400);
}
