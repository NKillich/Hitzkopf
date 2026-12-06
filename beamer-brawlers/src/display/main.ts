import '../common/base.css';
import './display.css';
import { FPS, RULES } from '../../shared/config';
import { sanitizeMap, type MapData } from '../../shared/map';
import { BTN, PLAYER_COLORS, type EditorSelection, type InputPacket, type Phase, type RoomState } from '../../shared/protocol';
import { loadCharacters, loadSpriteSheet, type CharacterData } from '../common/figure';
import { connect, save, store } from '../common/net';
import { sfx, unlockAudio, audioReady } from './audio';
import { Fx } from './fx';
import type { FighterInfo, GameEvent } from './game/fighter';
import { Game } from './game/game';
import { Renderer, type RenderOpts } from './render';
import { countdownHtml, editorHtml, Hud, lobbyHtml, qrSvg, winnerHtml } from './screens';

// ---------------------------------------------------------------------
//  Bühne 1920 × 1080, skaliert auf das Fenster (Letterbox, scharfe Pixel)
// ---------------------------------------------------------------------
const stage = document.getElementById('stage')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui')!;
const overlay = document.getElementById('overlay')!;
const toast = document.getElementById('toast')!;

function fit() {
  const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  stage.style.transform = `translate(${(window.innerWidth - 1920 * s) / 2}px, ${(window.innerHeight - 1080 * s) / 2}px) scale(${s})`;
}
window.addEventListener('resize', fit);
fit();

const renderer = new Renderer(canvas);
const fx = new Fx();
const hud = new Hud(overlay);
const chars = new Map<string, CharacterData>();

let st: RoomState | null = null;
let game: Game | null = null;
let editorSel: EditorSelection | null = null;
let countdown = { n: -1, t: 0, running: false };
let resultsSent = false;
let staticKey = '';

const socket = connect();

loadCharacters().then(async (list) => {
  for (const c of list) {
    chars.set(c.id, c);
    renderer.chars.set(c.id, c);
  }
  for (const c of list) renderer.customSheets.set(c.id, await loadSpriteSheet(c));
  renderStatic(true);
});

socket.on('connect', () => {
  socket.emit(
    'display:hello',
    { code: store<string | null>('bb_room', null), lastMap: store<MapData | null>('bb_last_map', null), lanIndex: store('bb_lan', 0) },
    (s: RoomState) => {
      save('bb_room', s.code);
      onRoom(s);
    },
  );
});

socket.on('disconnect', () => showToast('Verbindung zum Server verloren …'));
socket.on('room', onRoom);

socket.on('i', (id: string, p: InputPacket) => {
  if (game) game.inputs.get(id)?.apply(p, game.frame);
});

socket.on('editor:map', (data: { map: MapData; sel: EditorSelection | null }) => {
  const m = sanitizeMap(data.map);
  if (!m || !st) return;
  st.map = m;
  editorSel = data.sel;
  save('bb_last_map', m);
  if (game && st.phase === 'test') game.setMap(m);
  renderStatic();
});

socket.on('map:saved', (m: MapData) => {
  const all = store<Record<string, MapData>>('bb_maps', {});
  all[m.name] = m;
  save('bb_maps', all);
  showToast(`Map „${m.name}“ gespeichert`);
});

function onRoom(s: RoomState) {
  const prev = st?.phase;
  st = s;
  save('bb_last_map', s.map);
  if (prev !== s.phase) enterPhase(s.phase);
  else if (game && s.phase === 'test') game.setMap(s.map);
  renderStatic();
}

function fighterInfos(ids?: string[]): FighterInfo[] {
  if (!st) return [];
  const first = chars.values().next().value!;
  return st.players
    .filter((p) => (ids ? ids.includes(p.id) : p.connected))
    .sort((a, b) => a.slot - b.slot)
    .map((p) => ({ id: p.id, name: p.name, slot: p.slot, color: PLAYER_COLORS[p.slot].main, char: chars.get(p.figure) ?? first }));
}

function enterPhase(phase: Phase) {
  if (!st) return;
  editorSel = phase === 'editor' || phase === 'test' ? editorSel : null;
  switch (phase) {
    case 'lobby':
    case 'editor':
    case 'results':
      if (phase === 'results') sfx.win();
      game = null;
      fx.reset();
      hud.clear();
      countdown.running = false;
      break;
    case 'test': {
      const host = st.hostId ? [st.hostId] : [];
      game = new Game(st.map, fighterInfos(host), { lives: 99, timeLimit: 0, test: true });
      fx.reset();
      fx.scale = game.scale;
      break;
    }
    case 'countdown':
      game = new Game(st.map, fighterInfos(), { lives: st.settings.lives, timeLimit: st.settings.timeLimit });
      fx.reset();
      fx.scale = game.scale;
      resultsSent = false;
      countdown = { n: 3, t: 0, running: true };
      sfx.countdown(false);
      break;
    case 'game':
      if (!game) {
        game = new Game(st.map, fighterInfos(), { lives: st.settings.lives, timeLimit: st.settings.timeLimit });
        fx.scale = game.scale;
      }
      break;
  }
  staticKey = '';
}

/** Statische DOM-Screens (Lobby, Editor-Beschriftung, Countdown, Sieger). */
async function renderStatic(force = false) {
  if (!st || !chars.size) return;
  const s = st;
  let html = '';
  let key = s.phase;
  switch (s.phase) {
    case 'lobby': {
      const qr = await qrSvg(s.joinUrl);
      if (st !== s) return;
      html = lobbyHtml(s, chars, qr);
      key += JSON.stringify([s.players, s.joinUrl, s.hostId]);
      break;
    }
    case 'editor':
    case 'test':
      html = editorHtml(s, s.phase === 'test');
      key += JSON.stringify([s.map.name, s.map.scale, s.settings.calibration, s.hostId]);
      break;
    case 'countdown':
      html = countdownHtml(countdown.n);
      key += countdown.n;
      break;
    case 'results':
      html = winnerHtml(s, chars);
      key += JSON.stringify([s.results, s.players]);
      break;
  }
  if (!force && key === staticKey) return;
  staticKey = key;
  ui.innerHTML = html;
}

// ---------------------------------------------------------------------
//  Spielschleife: feste 60 Hz, Rendern mit requestAnimationFrame
// ---------------------------------------------------------------------
const STEP = 1000 / FPS;
let acc = 0;
let last = performance.now();
let statusT = 0;

function running(): boolean {
  if (!st || !game) return false;
  if (st.phase === 'test') return true;
  if (st.phase === 'game' || (st.phase === 'countdown' && countdown.n === 0)) return !st.paused;
  return false;
}

function tick() {
  if (st?.phase === 'countdown' && countdown.running) {
    countdown.t += STEP;
    if (countdown.t >= RULES.countdownMs) {
      countdown.t = 0;
      countdown.n--;
      if (countdown.n > 0) sfx.countdown(false);
      else if (countdown.n === 0) {
        sfx.countdown(true);
        socket.emit('display:phase', { phase: 'game' });
      } else countdown.running = false;
      renderStatic();
    }
  }
  if (running() && game) {
    pumpKeyboard();
    game.step();
    for (const e of game.drainEvents()) handleEvent(e);
    if (game.over && !resultsSent && game.overTimer > 100) {
      resultsSent = true;
      socket.emit('display:phase', { phase: 'results', results: game.results() });
    }
  }
  fx.update(running() ? game : null);
}

function handleEvent(e: GameEvent) {
  fx.onEvent(e, game!, (id) => game!.fighters.find((f) => f.id === id)?.color ?? '#fff');
  switch (e.type) {
    case 'jump':
      e.double ? sfx.doubleJump() : sfx.jump();
      break;
    case 'land':
      if (e.hard) sfx.land();
      break;
    case 'swing':
      sfx.swing();
      break;
    case 'chargeStart':
      sfx.charge();
      break;
    case 'smash':
      sfx.smash(e.charge);
      break;
    case 'projectile':
      sfx.projectile();
      break;
    case 'recovery':
      sfx.recovery();
      break;
    case 'respawn':
      sfx.respawn();
      break;
    case 'hit':
      sfx.hit(e.dmg, e.strong);
      socket.emit('display:hit', { id: e.defender, dmg: Math.round(e.dmg), strong: e.strong });
      break;
    case 'ko':
      sfx.ko();
      socket.emit('display:ko', { id: e.id });
      break;
  }
}

function frameLoop(now: number) {
  acc += Math.min(250, now - last);
  last = now;
  while (acc >= STEP) {
    tick();
    acc -= STEP;
  }
  draw();
  if (game && now - statusT > 1000 / 10 && (st?.phase === 'game' || st?.phase === 'countdown' || st?.phase === 'test')) {
    statusT = now;
    socket.emit('display:status', game.status());
    if (st.phase !== 'test') hud.update(game, chars, figureOf, st.paused);
  }
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);

function figureOf(id: string) {
  return st?.players.find((p) => p.id === id)?.figure ?? '';
}

function draw() {
  if (!st) return;
  const map = st.map;
  let opts: RenderOpts = { platforms: 'hidden' };
  let g: Game | null = game;
  switch (st.phase) {
    case 'editor':
      opts = { platforms: 'editor', spawns: true, sel: editorSel, calibration: st.settings.calibration };
      break;
    case 'test':
      opts = { platforms: 'editor', spawns: true, sel: editorSel, calibration: st.settings.calibration };
      break;
    case 'countdown':
      opts = { platforms: 'faint', fighterAlpha: countdown.n > 0 ? 0.45 : 1 };
      break;
    case 'game':
      opts = { platforms: st.settings.showPlatforms ? 'line' : 'hidden' };
      break;
    default:
      g = null;
  }
  renderer.draw(g, map, fx, opts, (f) => figureOf(f.id));
}

// ---------------------------------------------------------------------
//  Tastatur: Vollbild, Netzwerk-Adresse, (optional) Teststeuerung
// ---------------------------------------------------------------------
const keys = new Set<string>();
const kbDebug = new URLSearchParams(location.search).has('kb');

window.addEventListener('keydown', (e) => {
  unlockAudio();
  keys.add(e.code);
  if (e.code === 'KeyF') toggleFullscreen();
  if (e.code === 'KeyN' && st && st.lanUrls.length > 1) {
    const i = (store('bb_lan', 0) + 1) % st.lanUrls.length;
    save('bb_lan', i);
    socket.emit('display:lan', i);
    showToast('Adresse: ' + st.lanUrls[i]);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('pointerdown', () => {
  unlockAudio();
  renderStatic();
});

/** Mit ?kb=1 steuert die Tastatur Spieler 1 (Pfeile, Z = Sprung, X = Angriff, C = Spezial). */
function pumpKeyboard() {
  if (!kbDebug || !game?.fighters.length) return;
  const x = (keys.has('ArrowRight') ? 100 : 0) - (keys.has('ArrowLeft') ? 100 : 0);
  const y = (keys.has('ArrowDown') ? 100 : 0) - (keys.has('ArrowUp') ? 100 : 0);
  const b = (keys.has('KeyZ') ? BTN.JUMP : 0) | (keys.has('KeyX') ? BTN.ATTACK : 0) | (keys.has('KeyC') ? BTN.SPECIAL : 0);
  game.inputs.get(game.fighters[0].id)?.apply([x, y, b], game.frame);
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

let toastTimer = 0;
function showToast(text: string) {
  toast.textContent = text;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('on'), 2600);
}

// Ton-Hinweis, solange der Browser noch keinen Ton erlaubt
setInterval(() => document.body.classList.toggle('muted', !audioReady()), 1000);
