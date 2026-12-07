import QRCode from 'qrcode';
import { HUD_BASE, hudRects, type HudSettings } from '../shared/hud';
import { PLAYER_COLORS, TEAM_COLORS, TEAM_NAMES, damageColor, type PlayerInfo, type RoomState } from '../shared/protocol';
import { FINAL } from '../shared/config';
import { figureImage, type CharacterData } from '../common/figure';
import { icon, SLOT_SYMBOL } from '../common/icons';
import { esc } from '../common/net';
import type { Game } from './game/game';
import { BUILDS, RARITY_COLOR, RARITY_NAME, type BuildKind } from '../shared/invasion';

// =====================================================================
//  Beamer-Screens als DOM über dem Canvas (Koordinaten = 1920 × 1080).
// =====================================================================

const qrCache = new Map<string, string>();
export async function qrSvg(url: string): Promise<string> {
  const hit = qrCache.get(url);
  if (hit) return hit;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#FFFFFF' } });
  const sized = svg.replace('<svg', '<svg width="380" height="380" shape-rendering="crispEdges"');
  qrCache.set(url, sized);
  return sized;
}

function charOf(chars: Map<string, CharacterData>, id: string) {
  return chars.get(id) ?? chars.values().next().value!;
}

export function badge(slot: number, size = 40, withSym = true) {
  const c = PLAYER_COLORS[slot] ?? PLAYER_COLORS[0];
  return `<span class="px badge" style="background:${c.main};font-size:${size}px;padding:${size * 0.15}px ${size * 0.3}px">${
    withSym ? icon(SLOT_SYMBOL[slot] ?? 'circle', Math.round(size * 0.8), '#000') : ''
  }P${slot + 1}</span>`;
}

// ---------------------------------------------------------------------
//  Start: noch kein Host – wer den QR-Code zuerst scannt, wird Host
// ---------------------------------------------------------------------
export function startHtml(_st: RoomState, qr: string, needOk: boolean): string {
  const big = qr.replace(/width="380" height="380"/, 'width="420" height="420"');
  return `
  <div class="abs" style="left:0;top:64px;width:1920px;display:flex;flex-direction:column;align-items:center">
    <div class="px" style="font-size:50px;line-height:1;letter-spacing:12px;margin-left:12px">BEAMER</div>
    <div class="px" style="font-size:128px;line-height:1;margin-top:14px;text-shadow:6px 6px 0 #FF3B3B,12px 12px 0 #8A1020">BRAWLERS</div>
  </div>
  <div class="abs" style="left:735px;top:365px;width:450px;height:450px;background:#fff;display:flex;align-items:center;justify-content:center">${big}</div>
  <div class="abs px" style="left:0;top:868px;width:1920px;display:flex;align-items:center;justify-content:center;gap:20px;font-size:46px">
    ${icon('crown', 44, '#FFE14D')}SCANNEN &amp; HOST WERDEN</div>
  ${needOk ? `<button type="button" id="bb-ok" class="px bb-ok" autofocus>OK = VOLLBILD + TON</button>` : ''}`;
}

// ---------------------------------------------------------------------
//  Lobby
// ---------------------------------------------------------------------
export function lobbyHtml(st: RoomState, chars: Map<string, CharacterData>, qr: string): string {
  const players = st.players;
  const connected = players.filter((p) => p.connected);
  const host = players.find((p) => p.id === st.hostId);
  const allReady = connected.length > 0 && connected.every((p) => p.ready);
  const who = host ? esc(host.name) : 'HOST';
  const status = !st.regie
    ? `<span class="blink" style="color:#FF5A3D">HOST IST WEG …</span>`
    : allReady
      ? `<span>ALLE BEREIT – ${who} STARTET …</span>`
      : `<span>${who} RICHTET EIN …</span>`;
  const slots = [0, 1, 2, 3]
    .map((slot) => {
      const p = players.find((q) => q.slot === slot);
      return slotHtml(slot, p, p ? charOf(chars, p.figure) : undefined, !!p && p.id === st.hostId);
    })
    .join('');
  return `
  <div class="abs" style="left:100px;top:96px">
    <div class="px" style="font-size:40px;line-height:1;letter-spacing:9px">BEAMER</div>
    <div class="px" style="font-size:108px;line-height:1;margin-top:10px;text-shadow:5px 5px 0 #FF3B3B,10px 10px 0 #8A1020">BRAWLERS</div>
  </div>
  <div class="abs px" style="left:100px;top:384px;display:flex;align-items:center;gap:16px;font-size:34px;color:#A0A0C0">
    ${icon('crown', 32, st.regie ? '#FFE14D' : '#FF5A3D')}${status}</div>
  <div class="abs" style="left:1410px;top:70px;width:400px;height:400px;background:#fff;display:flex;align-items:center;justify-content:center">${qr}</div>
  <div class="abs px" style="left:1410px;top:496px;width:400px;display:flex;align-items:baseline;justify-content:flex-end;gap:18px">
    <span style="font-size:22px;color:#A0A0C0;letter-spacing:2px">CODE</span>
    <span style="font-size:64px;line-height:1;letter-spacing:8px">${esc(st.code)}</span></div>
  ${slots}`;
}

/** Platzhalter der Prozent-/Leben-Karten im Editor, damit man sieht, wo sie landen (und ob etwas abgeschnitten wird). */
export function hudGhost(hud: HudSettings): string {
  const rects = hudRects(hud, [0, 1, 2, 3]);
  return rects
    .map((r) => {
      const col = PLAYER_COLORS[r.slot].main;
      return `<div class="abs" style="left:${Math.round(r.x)}px;top:${Math.round(r.y)}px;width:${Math.round(r.w)}px;height:${Math.round(r.h)}px;border:4px dashed ${col};opacity:.55;display:flex;align-items:center;justify-content:center;box-sizing:border-box">
        <span class="px" style="font-size:${Math.round(38 * hud.size + 14)}px;color:${col}">P${r.slot + 1} · 0%</span></div>`;
    })
    .join('');
}

/** Kleine Lobby unten rechts (während Editor/Test), damit man weiter beitreten kann. */
function miniLobby(st: RoomState, chars: Map<string, CharacterData>, qr: string): string {
  const rows = [0, 1, 2, 3]
    .map((slot) => {
      const p = st.players.find((q) => q.slot === slot);
      const col = PLAYER_COLORS[slot].main;
      if (!p) return `<div class="px" style="display:flex;align-items:center;gap:8px;height:34px;font-size:20px;color:#5A5A78">${icon(SLOT_SYMBOL[slot], 16, '#5A5A78')}P${slot + 1} FREI</div>`;
      const c = charOf(chars, p.figure);
      return `<div class="px" style="display:flex;align-items:center;gap:8px;height:34px;font-size:20px">
        <img src="${figureImage(c, col, 2, 13)}" width="32" height="26" alt="" style="image-rendering:pixelated;background:${col}">
        <span style="color:${col}">P${slot + 1}</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</span>
        ${!p.connected ? `<span style="color:#FF5A3D;font-size:16px">OFFLINE</span>` : p.ready ? icon('check', 18, '#fff') : `<span class="blink" style="color:#A0A0C0;font-size:16px">…</span>`}</div>`;
    })
    .join('');
  const small = qr.replace(/width="380" height="380"/, 'width="132" height="132"');
  return `<div class="abs" style="left:1520px;top:660px;width:370px;padding:14px;background:#000;box-shadow:0 -3px 0 0 #3A3A55,0 3px 0 0 #3A3A55,-3px 0 0 0 #3A3A55,3px 0 0 0 #3A3A55;display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;gap:14px;align-items:center">
      <div style="background:#fff;padding:4px;display:flex">${small}</div>
      <div style="display:flex;flex-direction:column;gap:4px">
        <span class="px" style="font-size:18px;color:#A0A0C0;letter-spacing:2px">MITSPIELEN</span>
        <span class="px" style="font-size:52px;line-height:1;letter-spacing:4px">${esc(st.code)}</span>
        <span class="tx" style="font-size:16px;color:#A0A0C0">${st.players.filter((p) => p.connected).length} / 4 Spieler</span>
      </div>
    </div>
    ${rows}
  </div>`;
}

function slotHtml(slot: number, p: PlayerInfo | undefined, c: CharacterData | undefined, isHost: boolean): string {
  const left = 100 + slot * 430;
  const box = (col: string) => `left:${left}px;top:586px;width:390px;height:414px;box-shadow:0 -6px 0 0 ${col},0 6px 0 0 ${col},-6px 0 0 0 ${col},6px 0 0 0 ${col}`;
  if (!p || !c) {
    return `<div class="abs" style="${box('#4A4A66')};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px">
      ${icon('plus', 96, '#5A5A78')}
      <div class="px" style="display:flex;align-items:center;gap:10px;font-size:30px;color:#5A5A78">${icon(SLOT_SYMBOL[slot], 22, '#5A5A78')}P${slot + 1}</div></div>`;
  }
  const col = PLAYER_COLORS[slot].main;
  const off = !p.connected;
  return `<div class="abs" style="${box(col)}">
    <div class="abs px" style="left:22px;top:20px;display:flex;align-items:center;gap:10px;font-size:28px;color:${col}">${icon(SLOT_SYMBOL[slot], 22, col)}P${slot + 1}</div>
    <div class="abs" style="left:0;top:90px;width:390px;display:flex;justify-content:center;${off ? 'opacity:.35' : ''}">
      <img src="${figureImage(c, col, 9)}" width="144" height="180" alt="" style="image-rendering:pixelated"></div>
    <div class="abs px" style="left:0;top:320px;width:390px;display:flex;align-items:center;justify-content:center;gap:12px;font-size:40px">
      ${isHost ? icon('crown', 34, '#FFE14D') : ''}<span ${off ? 'class="blink" style="color:#FF5A3D"' : ''}>${esc(p.name)}</span></div>
  </div>`;
}

// ---------------------------------------------------------------------
//  Editor (live) und Testlauf
// ---------------------------------------------------------------------
export function editorHtml(st: RoomState, test: boolean, chars: Map<string, CharacterData>, qr: string): string {
  const host = st.players.find((p) => p.id === st.hostId);
  const who = st.regie ? 'Die Regie' : (host?.name ?? 'Host');
  const where = st.regie ? 'am Laptop' : 'am Handy';
  return `${miniLobby(st, chars, qr)}${hudGhost(st.settings.hud)}
  <div class="abs" style="left:48px;top:${st.settings.calibration ? 130 : 40}px;display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;align-items:center;gap:16px">
      <span class="px" style="font-size:44px">${test ? 'TESTLAUF' : 'MAP-EDITOR'}</span>
      <span class="px" style="display:flex;align-items:center;gap:10px;font-size:24px;background:#FF3B3B;color:#000;padding:6px 12px"><span class="blink" style="width:12px;height:12px;background:#000"></span>LIVE</span>
    </div>
    <div class="tx" style="font-size:28px;font-weight:600;color:#A0A0C0">${
      test
        ? `${esc(who)} testet die Plattformen · Zurück zum Editor ${where}`
        : `${esc(who)} zeichnet ${where} · Map „${esc(st.map.name)}“`
    }</div>
  </div>
  <div class="abs px" style="right:48px;top:36px;display:flex;flex-direction:column;align-items:flex-start;gap:12px;font-size:22px;color:#A0A0C0">
    <span style="display:flex;align-items:center;gap:14px"><span style="width:80px;height:8px;background:#fff"></span>FEST</span>
    <span style="display:flex;align-items:center;gap:14px"><span style="width:80px;height:8px;background:repeating-linear-gradient(90deg,#fff 0 18px,transparent 18px 28px)"></span>DURCHLÄSSIG</span>
    <span style="display:flex;align-items:center;gap:14px"><span style="width:8px;height:44px;background:#fff;transform:rotate(20deg)"></span>STEIL = WAND</span>
    <span style="display:flex;align-items:center;gap:14px"><span style="width:30px;height:30px;background:#3D7BFF"></span>SPAWN</span>
    <span>WELTMASSSTAB ${st.map.scale.toLocaleString('de-DE')}×</span>
  </div>`;
}

// ---------------------------------------------------------------------
//  Countdown
// ---------------------------------------------------------------------
export function countdownHtml(n: number): string {
  if (n > 0) {
    return `<div class="abs center" style="left:0;top:0;width:1920px;height:900px">
      <div class="rel center" style="width:600px;height:600px">
        <div class="abs" style="left:40px;top:40px;width:520px;height:520px;border:16px solid #fff;transform:rotate(45deg);opacity:.25"></div>
        <span class="px rel" style="font-size:520px;line-height:1;text-shadow:12px 12px 0 #FF3B3B,24px 24px 0 #8A1020">${n}</span>
      </div></div>`;
  }
  return `<div class="abs center" style="left:0;top:0;width:1920px;height:900px">
    <div class="rel center" style="width:1300px;height:760px">
      <div class="abs burst-red" style="left:270px;top:0;width:760px;height:760px"></div>
      <div class="abs burst-yellow" style="left:390px;top:120px;width:520px;height:520px"></div>
      <span class="px rel shake" style="font-size:300px;line-height:1;color:#fff;text-shadow:10px 10px 0 #000,20px 20px 0 #8A1020">LOS!</span>
    </div></div>`;
}

// ---------------------------------------------------------------------
//  HUD im Spiel
// ---------------------------------------------------------------------
export class Hud {
  el: HTMLElement;
  private last = '';
  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'abs fill';
    parent.appendChild(this.el);
  }

  update(game: Game, chars: Map<string, CharacterData>, figureOf: (id: string) => string, paused: boolean, hud: HudSettings) {
    const sudden = game.suddenDeath;
    const rects = hudRects(
      hud,
      game.fighters.map((f) => f.slot),
    );
    const cards = game.fighters
      .map((f, i) => {
        const rc = rects[i];
        const col = PLAYER_COLORS[f.slot].main;
        const pct = Math.round(f.pct);
        const dcol = damageColor(pct);
        const timeMode = game.opts.mode === 'time';
        const hurt = game.frame - f.lastHurt < 18;
        const lives = game.opts.test || f.infinite
          ? `<span class="px" style="font-size:34px;color:#A0A0C0">∞</span>`
          : timeMode
            ? `<span class="px" style="font-size:44px;color:${f.score > 0 ? '#7CFF6B' : f.score < 0 ? '#FF5A3D' : '#fff'}">${f.score > 0 ? '+' : ''}${f.score}</span>`
            : Array.from({ length: Math.max(game.opts.lives, f.stocks) }, (_, k) => icon(k < f.stocks ? 'heart' : 'heartEmpty', 30, k < f.stocks ? '#fff' : '#5A5A78')).join('');
        const out = f.out;
        const c = charOf(chars, figureOf(f.id));
        if (game.inv) {
          const frac = f.maxHp ? Math.max(0, f.hp / f.maxHp) : 0;
          const hcol = f.down ? '#FF3B3B' : frac < 0.3 ? '#FF5A3D' : '#7CFF6B';
          return `<div class="abs ${f.down ? 'blink' : ''}" style="left:${Math.round(rc.x)}px;top:${Math.round(rc.y)}px;transform:scale(${hud.size});transform-origin:0 0;width:${HUD_BASE.w}px;height:${HUD_BASE.h}px;box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col};display:flex;gap:16px;padding:12px 16px 12px 12px">
          <div style="width:112px;height:122px;flex:none;background:${col};display:flex;align-items:flex-end;justify-content:center;overflow:hidden">
            <img src="${figureImage(c, col, 7, 13)}" width="112" height="91" alt="" style="image-rendering:pixelated">
          </div>
          <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;min-width:0">
            <div class="px" style="display:flex;align-items:center;gap:10px;font-size:32px;line-height:1;color:${col}">${icon(SLOT_SYMBOL[f.slot], 26, col)}P${f.slot + 1} <span style="color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span></div>
            <div style="display:flex;align-items:flex-end;justify-content:space-between">
              ${f.down ? `<span class="px" style="font-size:40px;color:#FF3B3B;white-space:nowrap">AM BODEN</span>` : `<div class="${hurt ? 'wob' : ''}" style="display:flex;align-items:baseline;gap:8px"><span class="px" style="font-size:40px;color:${hcol}">♥</span><span class="px" style="font-size:76px;line-height:.85;color:${hcol}">${Math.ceil(f.hp)}</span></div>`}
              <span class="px" style="font-size:30px;color:#A0A0C0;padding-bottom:4px">☠ ${f.stats.kos}</span>
            </div>
          </div>
          <div style="position:absolute;left:12px;right:12px;bottom:-14px;height:8px;background:#2A2A3D"><div style="height:100%;width:${Math.round(frac * 100)}%;background:${hcol}"></div></div>
          </div>`;
        }
        return `<div class="abs ${f.koTimer > 0 ? 'blink' : ''}" style="left:${Math.round(rc.x)}px;top:${Math.round(rc.y)}px;transform:scale(${hud.size});transform-origin:0 0;width:${HUD_BASE.w}px;height:${HUD_BASE.h}px;box-shadow:0 -4px 0 0 ${col},0 4px 0 0 ${col},-4px 0 0 0 ${col},4px 0 0 0 ${col};display:flex;gap:16px;padding:12px 16px 12px 12px;opacity:${out ? 0.35 : 1}">
          <div style="width:112px;height:122px;flex:none;background:${col};display:flex;align-items:flex-end;justify-content:center;overflow:hidden">
            <img src="${figureImage(c, col, 7, 13)}" width="112" height="91" alt="" style="image-rendering:pixelated">
          </div>
          <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;min-width:0">
            <div class="px" style="display:flex;align-items:center;gap:10px;font-size:32px;line-height:1;color:${col}">${icon(SLOT_SYMBOL[f.slot], 26, col)}P${f.slot + 1} <span style="color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span></div>
            <div style="display:flex;align-items:flex-end;justify-content:space-between">
              ${
                out
                  ? `<span class="px" style="font-size:56px;color:#A0A0C0">RAUS</span>`
                  : `<div class="${pct >= 120 || hurt ? 'wob' : ''}" style="display:flex;align-items:baseline"><span class="px" style="font-size:84px;line-height:.85;color:${dcol}">${pct}</span><span class="px" style="font-size:40px;color:${dcol}">%</span></div>`
              }
              <div style="display:flex;gap:6px;padding-bottom:4px">${lives}</div>
            </div>
          </div>
          ${f.finalEnabled ? `<div style="position:absolute;left:12px;right:12px;bottom:-14px;height:8px;background:#2A2A3D"><div style="height:100%;width:${Math.round((f.fs / FINAL.max) * 100)}%;background:${f.finalReady ? '#FFE14D' : col}"></div></div>` : ''}
          ${f.team >= 0 ? `<div class="px" style="position:absolute;right:10px;top:-22px;font-size:20px;color:${TEAM_COLORS[f.team]}">TEAM ${TEAM_NAMES[f.team]}</div>` : ''}
          </div>`;
      })
      .join('');
    const tl = game.timeLeft;
    const timer =
      tl >= 0
        ? `<div class="abs px" style="left:0;top:24px;width:1920px;text-align:center;font-size:56px;color:${tl < 10 || sudden ? '#FF3B3B' : '#fff'}">${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, '0')}</div>`
        : '';
    const pause = paused
      ? `<div class="abs center" style="left:0;top:0;width:1920px;height:880px;background:rgba(0,0,0,.6)"><span class="px" style="font-size:200px;text-shadow:10px 10px 0 #FF3B3B">PAUSE</span></div>`
      : '';
    const suddenHtml = sudden
      ? `<div class="abs sd-border" style="inset:0;box-shadow:inset 0 0 0 14px #FF2E2E,inset 0 0 120px 30px rgba(255,46,46,.55)"></div>
         <div class="abs px blink" style="left:0;top:96px;width:1920px;text-align:center;font-size:44px;color:#FF2E2E;letter-spacing:8px">SUDDEN DEATH</div>`
      : '';
    const html = suddenHtml + cards + (game.inv ? invHud(game) : timer) + pause;
    if (html !== this.last) {
      this.el.innerHTML = html;
      this.last = html;
    }
  }

  clear() {
    this.el.innerHTML = '';
    this.last = '';
  }
}

// ---------------------------------------------------------------------
//  Invasion: Welle, Kern, Kartenwahl, Bauphase (DOM über dem Spielbild)
// ---------------------------------------------------------------------
const BUILD_HINT: Record<BuildKind, string> = {
  wall: 'Einen Karton oder Bilderrahmen',
  turret: 'Eine Tasse, Dose oder Figur',
  trap: 'Ein Post-it',
  heal: 'Einen kleinen Gegenstand',
};

function invHud(game: Game): string {
  const inv = game.inv!;
  const total = inv.s.waves;
  const waveTxt = `WELLE ${inv.wave}${total ? ' / ' + total : ''}`;
  const core = inv.core;
  const coreBar = core
    ? `<div style="display:flex;align-items:center;gap:14px"><span class="px" style="font-size:26px;color:#6FF2FF">KERN</span>
        <div style="width:360px;height:16px;background:#2A2A3D"><div style="height:100%;width:${Math.round((core.hp / core.max) * 100)}%;background:${core.hp / core.max > 0.5 ? '#6FF2FF' : core.hp / core.max > 0.25 ? '#FFE14D' : '#FF3B3B'}"></div></div></div>`
    : '';
  const top = `<div class="abs" style="left:0;top:18px;width:1920px;display:flex;justify-content:center;align-items:center;gap:40px">
    <span class="px" style="font-size:44px;color:#fff">${waveTxt}</span>
    ${inv.phase === 'wave' ? `<span class="px" style="font-size:30px;color:#FF5A3D">☠ ${inv.remaining}</span>` : ''}
    ${coreBar}</div>`;
  let mid = '';
  if (inv.phase === 'warn') {
    const p = inv.plan;
    const title = p.final ? 'FINALE!' : p.boss ? 'BOSS-WELLE' : `WELLE ${inv.wave}`;
    mid = `<div class="abs center" style="left:0;top:300px;width:1920px;flex-direction:column;gap:10px">
      <div class="px" style="font-size:150px;line-height:1;color:#fff;text-shadow:8px 8px 0 #FF3B3B,16px 16px 0 #8A1020">${title}</div>
      <div class="px blink" style="font-size:48px;color:#FF5A3D">SIE KOMMEN IN ${inv.secsLeft} …</div></div>`;
  } else if (inv.phase === 'pick') {
    const cols = game.fighters
      .map((f) => {
        const pk = inv.picks.get(f.id);
        if (!pk) return '';
        const col = PLAYER_COLORS[f.slot].main;
        const cards = pk.cards
          .map((c, i) => {
            const on = pk.done ? pk.chosen === c.id : i === pk.sel;
            const rc = RARITY_COLOR[c.rarity];
            return `<div style="height:150px;padding:14px 18px;background:${on ? '#2A2140' : '#14141F'};box-shadow:0 0 0 ${on ? 6 : 3}px ${on ? rc : '#2A2A3D'};opacity:${pk.done && !on ? 0.3 : 1};display:flex;flex-direction:column;gap:6px">
              <div style="display:flex;justify-content:space-between;align-items:center"><span class="px" style="font-size:30px;color:${rc}">${esc(c.name)}</span>${c.kind === 'build' ? `<span class="px" style="font-size:18px;color:#FFE14D">BAUEN</span>` : c.kind === 'team' ? `<span class="px" style="font-size:18px;color:#6FF2FF">TEAM</span>` : ''}</div>
              <div class="tx" style="font-size:22px;line-height:1.2;color:#F4F1E8">${esc(c.text)}</div>
              <div class="px" style="margin-top:auto;font-size:16px;color:${rc};opacity:.8">${RARITY_NAME[c.rarity]}</div></div>`;
          })
          .join('');
        return `<div style="width:420px;display:flex;flex-direction:column;gap:18px">
          <div class="px" style="font-size:34px;color:${col};display:flex;gap:10px;align-items:center">${icon(SLOT_SYMBOL[f.slot], 26, col)}P${f.slot + 1} ${esc(f.name)}${pk.done ? ' <span style="color:#7CFF6B">✓</span>' : ''}</div>${cards}</div>`;
      })
      .join('');
    mid = `<div class="abs" style="left:0;top:0;width:1920px;height:1080px;background:rgba(0,0,0,.72)"></div>
      <div class="abs center" style="left:0;top:96px;width:1920px;flex-direction:column;gap:12px">
        <div class="px" style="font-size:64px;color:#fff;text-shadow:5px 5px 0 #8A1020">WÄHLT EURE KARTE · ${inv.secsLeft}</div>
        <div class="tx" style="font-size:26px;color:#A0A0C0">Stick hoch/runter wechselt · ANGRIFF nimmt die Karte</div>
        <div style="display:flex;gap:40px;margin-top:20px">${cols}</div></div>`;
  } else if (inv.phase === 'build') {
    const rows = [...inv.cursors.values()]
      .map((c) => {
        const f = game.fighters.find((q) => q.id === c.id);
        if (!f) return '';
        const col = PLAYER_COLORS[f.slot].main;
        const kind = inv.players.get(c.id)?.builds[0];
        return `<div class="px" style="font-size:28px;color:${col}">P${f.slot + 1} ${c.done ? '<span style="color:#7CFF6B">FERTIG ✓</span>' : `${BUILDS[kind ?? 'wall'].name}: <span class="tx" style="color:#F4F1E8;font-size:24px">${BUILD_HINT[kind ?? 'wall']} an die Wand stellen, Cursor an die Ecken – ANGRIFF setzt die Ecke</span>`}</div>`;
      })
      .join('');
    mid = `<div class="abs" style="left:0;top:90px;width:1920px;display:flex;flex-direction:column;align-items:center;gap:8px">
      <div class="px" style="font-size:54px;color:#FFE14D;text-shadow:4px 4px 0 #000">BAUPHASE · ${inv.secsLeft}</div>
      <div style="background:rgba(0,0,0,.75);padding:12px 24px;display:flex;flex-direction:column;gap:6px">${rows}
      <div class="tx" style="font-size:20px;color:#A0A0C0">SPRUNG = Ecke neu · SPEZIAL = später bauen · SCHILD halten = feiner</div></div></div>`;
  }
  return top + mid;
}

// ---------------------------------------------------------------------
//  Siegerbildschirm
// ---------------------------------------------------------------------
export function winnerHtml(st: RoomState, chars: Map<string, CharacterData>): string {
  const rows = st.results ?? [];
  if (rows[0]?.wave !== undefined) return invResultHtml(st, chars);
  const winner = st.players.find((p) => p.id === rows[0]?.id);
  const tie = rows.length > 1 && rows[1].place === 1;
  const col = winner ? PLAYER_COLORS[winner.slot].main : '#fff';
  const confetti = Array.from({ length: 40 }, (_, i) => {
    const c = PLAYER_COLORS[i % 4].main;
    const s = [12, 16, 20][i % 3];
    const x = (i * 467) % 1880,
      y = (i * 283) % 860;
    return `<div class="abs" style="left:${x}px;top:${y}px;width:${s}px;height:${s}px;background:${c};transform:rotate(${[0, 20, 45, -30][i % 4]}deg);opacity:.9"></div>`;
  }).join('');
  const table = rows
    .map((r) => {
      const p = st.players.find((q) => q.id === r.id);
      if (!p) return '';
      return `<div class="px" style="display:grid;grid-template-columns:90px 1fr 120px 160px;align-items:center;height:84px;font-size:44px;border-bottom:4px solid #2A2A3D">
        <span style="color:${r.place === 1 ? '#FFE14D' : '#fff'}">${r.place}.</span>
        <span style="display:flex;align-items:center;gap:16px">${badge(p.slot, 30)} ${esc(p.name)}</span>
        <span style="text-align:right">${r.kos}</span>
        <span style="text-align:right">${r.damage}%</span></div>`;
    })
    .join('');
  const wc = winner ? charOf(chars, winner.figure) : undefined;
  return `
  <div class="abs" style="left:-200px;top:-300px;width:1600px;height:1600px;background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,122,26,.22) 0deg 9deg,transparent 9deg 22deg)"></div>
  ${confetti}
  ${
    wc && winner
      ? `<div class="abs" style="left:250px;top:300px;width:300px;height:420px;display:flex;align-items:flex-end;justify-content:center">
          <img src="${figureImage(wc, col, 18)}" width="288" height="360" alt="" style="image-rendering:pixelated"></div>
         <div class="abs" style="left:230px;top:730px;width:340px;height:12px;background:${col}"></div>`
      : ''
  }
  <div class="abs px" style="left:96px;top:60px;font-size:150px;line-height:1;color:#fff;text-shadow:8px 8px 0 #FF3B3B,16px 16px 0 #8A1020">${
    tie ? 'UNENTSCHIEDEN!' : winner ? esc(winner.name) + ' GEWINNT!' : 'SPIELENDE'
  }</div>
  <div class="abs" style="left:820px;top:300px;width:1000px">
    <div class="px" style="display:grid;grid-template-columns:90px 1fr 120px 160px;font-size:28px;color:#A0A0C0;letter-spacing:2px;padding-bottom:10px;border-bottom:4px solid #2A2A3D">
      <span>#</span><span>SPIELER</span><span style="text-align:right">KOs</span><span style="text-align:right">SCHADEN</span></div>
    ${table}
  </div>
  <div class="abs tx" style="left:820px;top:${320 + 84 * rows.length + 60}px;font-size:32px;font-weight:600;color:#A0A0C0;display:flex;align-items:center;gap:14px">${icon('phone', 32, '#A0A0C0')}Host entscheidet am Handy: Nochmal oder Zur Lobby</div>`;
}

/** Ergebnis im Modus Invasion: gemeinsam gewonnen oder überrannt */
function invResultHtml(st: RoomState, chars: Map<string, CharacterData>): string {
  const rows = st.results ?? [];
  const won = !!rows[0]?.won;
  const waves = rows[0]?.wave ?? 0;
  const figs = rows
    .map((r, i) => {
      const p = st.players.find((q) => q.id === r.id);
      if (!p) return '';
      const col = PLAYER_COLORS[p.slot].main;
      const c = charOf(chars, p.figure);
      return `<div class="abs" style="left:${200 + i * 180}px;top:${won ? 470 : 560}px;width:160px;display:flex;flex-direction:column;align-items:center;gap:8px;${won ? '' : 'opacity:.55;filter:grayscale(.6)'}">
        <img src="${figureImage(c, col, 10)}" width="160" height="200" alt="" style="image-rendering:pixelated${won ? '' : ';transform:rotate(90deg) translateX(60px)'}">
        <div style="width:150px;height:10px;background:${col}"></div></div>`;
    })
    .join('');
  const table = rows
    .map((r) => {
      const p = st.players.find((q) => q.id === r.id);
      if (!p) return '';
      return `<div class="px" style="display:grid;grid-template-columns:1fr 200px 160px;align-items:center;height:84px;font-size:44px;border-bottom:4px solid #2A2A3D">
        <span style="display:flex;align-items:center;gap:16px">${badge(p.slot, 30)} ${esc(p.name)}</span>
        <span style="text-align:right">${r.kos}</span>
        <span style="text-align:right">${r.falls}</span></div>`;
    })
    .join('');
  return `
  <div class="abs" style="left:-200px;top:-300px;width:1600px;height:1600px;background:repeating-conic-gradient(from 0deg at 50% 50%,${won ? 'rgba(124,255,107,.16)' : 'rgba(255,59,59,.16)'} 0deg 9deg,transparent 9deg 22deg)"></div>
  ${figs}
  <div class="abs px" style="left:96px;top:60px;font-size:150px;line-height:1;color:#fff;text-shadow:8px 8px 0 ${won ? '#2E9A3A' : '#FF3B3B'},16px 16px 0 ${won ? '#145A1E' : '#8A1020'}">${won ? 'GESCHAFFT!' : 'ÜBERRANNT!'}</div>
  <div class="abs px" style="left:100px;top:240px;font-size:52px;color:${won ? '#7CFF6B' : '#FF5A3D'}">${waves} ${waves === 1 ? 'WELLE' : 'WELLEN'} ÜBERSTANDEN</div>
  <div class="abs" style="left:980px;top:300px;width:840px">
    <div class="px" style="display:grid;grid-template-columns:1fr 200px 160px;font-size:28px;color:#A0A0C0;letter-spacing:2px;padding-bottom:10px;border-bottom:4px solid #2A2A3D">
      <span>TEAM</span><span style="text-align:right">BESIEGT</span><span style="text-align:right">AM BODEN</span></div>
    ${table}
  </div>
  <div class="abs tx" style="left:980px;top:${320 + 84 * rows.length + 60}px;font-size:32px;font-weight:600;color:#A0A0C0;display:flex;align-items:center;gap:14px">${icon('phone', 32, '#A0A0C0')}Host entscheidet am Handy: Nochmal oder Zur Lobby</div>`;
}
