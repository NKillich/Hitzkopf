import { NET } from '../shared/config';
import { BTN, PLAYER_COLORS, damageColor, type FighterStatus, type InputPacket } from '../shared/protocol';
import { icon, SLOT_SYMBOL } from '../common/icons';
import { esc } from '../common/net';
import { fullscreenSupported, toggleFullscreen } from './device';
import type { App, Screen } from './types';

/**
 * Handy-Controller im Querformat: links ein Floating-Joystick (erscheint, wo der
 * Daumen aufsetzt) oder – als Option – ein Steuerkreuz, rechts SPRUNG / ANGRIFF / SPEZIAL / SCHILD. Inputs gehen nur bei
 * Änderung raus, dazu ein Heartbeat.
 */
export type CtrlMode = 'stick' | 'pad';

export function controllerScreen(app: App, test: boolean, mode: CtrlMode = 'stick'): Screen {
  const me = app.player()!;
  const col = PLAYER_COLORS[me.slot]?.main ?? '#fff';
  const el = document.createElement('div');
  el.className = 'landscape tx';
  el.innerHTML = `
    <div class="topbar">
      <div class="strip" style="background:${col}"></div>
      <span class="px badge" style="background:${col};font-size:16px;padding:4px 10px">${icon(SLOT_SYMBOL[me.slot] ?? 'circle', 12, '#000')}P${me.slot + 1}</span>
      <span class="px" style="font-size:20px">${esc(me.name)}</span>
      <span class="grow"></span>
      <span class="px" data-pct style="font-size:30px">0%</span>
      <span class="grow"></span>
      <div data-lives style="display:flex;gap:4px"></div>
      ${test ? `<button class="px" data-back style="background:#FF3DA5;color:#000;height:34px;padding:0 10px;font-size:14px">ZURÜCK ZUM EDITOR</button>` : ''}
      ${app.isHost() && !test ? `<button class="icon-btn" data-pause aria-label="Pause">${icon('pause', 20, '#F4F1E8')}</button>` : ''}
      <div class="ctrl-sw px" role="group" aria-label="Steuerung"><button data-ctrl="stick" class="${mode === 'stick' ? 'on' : ''}">JOYSTICK</button><button data-ctrl="pad" class="${mode === 'pad' ? 'on' : ''}">KREUZ</button></div>
      ${app.onRegie ? `<button class="px" data-regie aria-label="Zur Regie" title="Zur Regie" style="background:#FFE14D;color:#000;height:34px;padding:0 10px;font-size:14px">REGIE</button>` : ''}
      ${fullscreenSupported ? `<button class="icon-btn" data-fs aria-label="Vollbild">${icon('fullscreen', 20, '#F4F1E8')}</button>` : ''}
    </div>
    ${
      mode === 'stick'
        ? `<div class="stick-zone" data-zone>
      <div class="lbl px">BEWEGEN – DAUMEN IRGENDWO AUFSETZEN</div>
      <div class="stick-idle">${icon('move', 96, '#F4F1E8')}</div>
      <div class="stick-base"></div><div class="stick-knob"></div>
    </div>`
        : `<div class="pad-zone" data-pad aria-label="Steuerkreuz">
      <div class="pad-c" data-d="up" style="grid-area:u">${icon('up', 32, '#F4F1E8')}</div>
      <div class="pad-c" data-d="left" style="grid-area:l">${icon('left', 32, '#F4F1E8')}</div>
      <div class="pad-c mid" style="grid-area:m"></div>
      <div class="pad-c" data-d="right" style="grid-area:r">${icon('right', 32, '#F4F1E8')}</div>
      <div class="pad-c" data-d="down" style="grid-area:d">${icon('down', 32, '#F4F1E8')}</div>
    </div>`
    }
    <button class="cbtn" data-btn="${BTN.JUMP}" aria-label="Sprung" style="background:#F4F1E8;box-shadow:inset 0 -12px 0 0 #9A97A8">${icon('jump', 30, '#0B0B12')}<span>Sprung</span></button>
    <button class="cbtn" data-btn="${BTN.ATTACK}" aria-label="Angriff" style="background:#FF3B3B;box-shadow:inset 0 -12px 0 0 #8A1020">${icon('fist', 26, '#0B0B12')}<span>Angriff</span></button>
    <button class="cbtn" data-btn="${BTN.SPECIAL}" aria-label="Spezial" style="background:#B36BFF;box-shadow:inset 0 -12px 0 0 #5B2A9A">${icon('bolt', 26, '#0B0B12')}<span>Spezial</span></button>
    <button class="cbtn" data-btn="${BTN.SHIELD}" aria-label="Schild" style="background:#3DE0D0;box-shadow:inset 0 -10px 0 0 #1A7A70">${icon('shield', 22, '#0B0B12')}<span>Schild</span></button>
    <div data-pop class="px shake" style="position:absolute;left:0;right:0;top:110px;text-align:center;font-size:80px;color:#fff;text-shadow:4px 4px 0 #FF2E2E,8px 8px 0 #5A0010;display:none;pointer-events:none;z-index:30"></div>
    <div data-inv style="position:absolute;left:50%;top:50px;transform:translateX(-50%);width:360px;pointer-events:none;z-index:25;display:none"></div>
    <div data-over class="overlay" style="display:none"></div>
  `;

  const $ = <T extends HTMLElement>(sel: string) => el.querySelector(sel) as T;
  const zone = el.querySelector<HTMLElement>('[data-zone]');
  const padEl = el.querySelector<HTMLElement>('[data-pad]');
  const base = el.querySelector<HTMLElement>('.stick-base');
  const knob = el.querySelector<HTMLElement>('.stick-knob');
  const idle = el.querySelector<HTMLElement>('.stick-idle');
  const pctEl = $('[data-pct]');
  const livesEl = $('[data-lives]');
  const over = $('[data-over]');
  const invEl = $('[data-inv]');
  const pop = $('[data-pop]');
  const btns = [...el.querySelectorAll<HTMLButtonElement>('.cbtn')];

  // ---------- Layout wie im Design (844 × 390), skaliert ----------
  function layout() {
    const k = Math.min(window.innerWidth / 844, window.innerHeight / 390);
    const place = (b: HTMLElement, right: number, bottom: number, size: number, font: number) => {
      b.style.right = `calc(${right * k}px + env(safe-area-inset-right))`;
      b.style.bottom = `${bottom * k}px`;
      b.style.width = b.style.height = `${size * k}px`;
      b.style.fontSize = `${font * k}px`;
    };
    place(btns[0], 40, 38, 156, 22);
    place(btns[1], 242, 26, 116, 17);
    place(btns[2], 166, 200, 116, 17);
    place(btns[3], 300, 168, 92, 14);
    if (zone) zone.style.width = `${Math.max(240, window.innerWidth - 410 * k - 40)}px`;
    if (padEl) {
      const S = 78 * k;
      padEl.style.setProperty('--ps', `${S}px`);
      padEl.style.left = `calc(${22 * k}px + env(safe-area-inset-left))`;
      padEl.style.bottom = `${18 * k}px`;
    }
  }
  layout();
  window.addEventListener('resize', layout);

  // ---------- Input-Zustand ----------
  let x = 0,
    y = 0,
    bits = 0;
  let lastSent: InputPacket = [0, 0, 0];
  let lastStickSend = 0;
  function send(force = false) {
    const p: InputPacket = [Math.round(x * 100), Math.round(y * 100), bits | (mode === 'pad' ? BTN.DPAD : 0)];
    const changed = p[0] !== lastSent[0] || p[1] !== lastSent[1] || p[2] !== lastSent[2];
    if (!changed && !force) return;
    const now = performance.now();
    // Joystick-Bewegung höchstens alle 8 ms, Buttons sofort
    if (!force && p[2] === lastSent[2] && now - lastStickSend < 8) return;
    lastStickSend = now;
    lastSent = p;
    app.socket.emit('i', p);
  }
  const hb = window.setInterval(() => send(true), NET.heartbeatMs);

  // ---------- Joystick ----------
  let stickId: number | null = null;
  let ox = 0,
    oy = 0;
  const R = 56;
  function stickMove(cx: number, cy: number) {
    let dx = cx - ox,
      dy = cy - oy;
    const d = Math.hypot(dx, dy);
    // Ursprung wandert mit, wenn der Daumen weit rausrutscht
    if (d > R * 1.6) {
      ox = cx - (dx / d) * R * 1.6;
      oy = cy - (dy / d) * R * 1.6;
      dx = cx - ox;
      dy = cy - oy;
    }
    const m = Math.min(1, Math.hypot(dx, dy) / R);
    const ang = Math.atan2(dy, dx);
    x = Math.cos(ang) * m;
    y = Math.sin(ang) * m;
    const r = zone!.getBoundingClientRect();
    base!.style.left = `${ox - r.left}px`;
    base!.style.top = `${oy - r.top}px`;
    knob!.style.left = `${ox - r.left + x * R}px`;
    knob!.style.top = `${oy - r.top + y * R}px`;
    send();
  }
  el.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (mode !== 'stick' || t.closest('button')) return;
    if (stickId !== null) return;
    // Alles links von den Buttons ist Joystick-Fläche
    if (e.clientX > window.innerWidth * 0.55 || e.clientY < 44) return;
    stickId = e.pointerId;
    ox = e.clientX;
    oy = e.clientY;
    base!.style.display = knob!.style.display = 'block';
    idle!.style.display = 'none';
    stickMove(e.clientX, e.clientY);
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) stickMove(e.clientX, e.clientY);
  });
  const stickEnd = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    x = y = 0;
    base!.style.display = knob!.style.display = 'none';
    idle!.style.display = '';
    send();
  };
  el.addEventListener('pointerup', stickEnd);
  el.addEventListener('pointercancel', stickEnd);

  // ---------- Steuerkreuz (eine Fläche: Finger darf von Taste zu Taste gleiten) ----------
  if (padEl) {
    let padId: number | null = null;
    const cells = [...padEl.querySelectorAll<HTMLElement>('[data-d]')];
    const padMove = (e: PointerEvent) => {
      const r = padEl.getBoundingClientRect();
      const S = r.width / 3;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const thr = S * 0.32;
      x = dx > thr ? 1 : dx < -thr ? -1 : 0;
      y = dy > thr ? 1 : dy < -thr ? -1 : 0;
      for (const c of cells) {
        const d = c.dataset.d;
        c.classList.toggle('on', (d === 'right' && x > 0) || (d === 'left' && x < 0) || (d === 'down' && y > 0) || (d === 'up' && y < 0));
      }
      send();
    };
    padEl.addEventListener('pointerdown', (e) => {
      if (padId !== null) return;
      padId = e.pointerId;
      try {
        padEl.setPointerCapture(e.pointerId);
      } catch {
        /* Pointer nicht mehr aktiv */
      }
      padMove(e);
      e.preventDefault();
    });
    padEl.addEventListener('pointermove', (e) => {
      if (e.pointerId === padId) padMove(e);
    });
    const padEnd = (e: PointerEvent) => {
      if (e.pointerId !== padId) return;
      padId = null;
      x = y = 0;
      cells.forEach((c) => c.classList.remove('on'));
      send();
    };
    padEl.addEventListener('pointerup', padEnd);
    padEl.addEventListener('pointercancel', padEnd);
    padEl.addEventListener('lostpointercapture', padEnd);
  }

  // ---------- Buttons ----------
  for (const b of btns) {
    const bit = Number(b.dataset.btn);
    const ids = new Set<number>();
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      ids.add(e.pointerId);
      bits |= bit;
      b.classList.add('down');
      send();
    });
    const up = (e: PointerEvent) => {
      if (!ids.delete(e.pointerId)) return;
      if (ids.size) return;
      bits &= ~bit;
      b.classList.remove('down');
      send();
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  el.querySelector('[data-fs]')?.addEventListener('click', () => void toggleFullscreen());
  el.querySelectorAll<HTMLElement>('[data-ctrl]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.ctrl === mode) return;
      try {
        localStorage.setItem('bb_ctrl', JSON.stringify(b.dataset.ctrl));
      } catch {
        /* privater Modus */
      }
      app.render();
    }),
  );
  el.querySelector('[data-regie]')?.addEventListener('click', () => app.onRegie?.());
  el.querySelector('[data-pause]')?.addEventListener('click', () => app.socket.emit('cmd', { type: 'pause' }));
  el.querySelector('[data-back]')?.addEventListener('click', () => app.socket.emit('cmd', { type: 'testEnd' }));

  const onHide = () => {
    x = y = bits = 0;
    send(true);
  };
  document.addEventListener('visibilitychange', onHide);

  // ---------- Status ----------
  let popTimer = 0;
  let lastOverlay = '';
  let lastHint = '';
  function update() {
    const st = app.state!;
    const s: FighterStatus | undefined = app.status.get(me.id);
    const pct = s?.pct ?? 0;
    const inv = !test && st.settings.mode === 'invasion' && s?.maxHp ? s : null;
    if (inv) {
      const hp = inv.hp ?? 0;
      pctEl.textContent = inv.down ? 'AM BODEN' : `♥ ${hp}`;
      pctEl.style.color = inv.down || hp < (inv.maxHp ?? 100) * 0.3 ? '#FF3B3B' : '#7CFF6B';
      livesEl.innerHTML = inv.inv ? `<span class="px" style="font-size:16px;color:#A0A0C0">WELLE ${inv.inv.wave}</span>` : '';
    } else {
      pctEl.textContent = test ? 'TEST' : `${pct}%`;
      pctEl.style.color = damageColor(pct);
      const lives = s?.stocks ?? st.settings.lives;
      livesEl.innerHTML = test
        ? ''
        : Array.from({ length: Math.max(st.settings.lives, lives) }, (_, i) => icon(i < lives ? 'heart' : 'heartEmpty', 18, i < lives ? '#F4F1E8' : '#5A5A78')).join('');
    }
    const hint = inv ? invHint(inv) : '';
    if (hint !== lastHint) {
      invEl.innerHTML = hint;
      invEl.style.display = hint ? 'block' : 'none';
      lastHint = hint;
    }
    let html = '';
    if (st.paused) {
      html = `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px">
        <div class="px" style="font-size:72px">PAUSE</div>
        ${app.isHost() ? `<button class="btn-main" data-resume style="width:260px">WEITER</button>` : `<div class="tx" style="color:#A0A0C0">Der Host hat pausiert.</div>`}
        ${app.onRegie ? `<button class="btn-sec" data-regie2 style="width:260px">ZUR REGIE</button>` : ''}</div>`;
    } else if (inv?.inv?.pick) {
      html = pickHtml(inv.inv.pick, inv.inv.secs);
    } else if (inv?.down) {
      html = `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(11,11,18,.82)">
        ${icon('skull', 56, '#FF3B3B')}
        <div class="px" style="font-size:48px;line-height:1">AM BODEN</div>
        <p class="hint" style="font-size:17px;text-align:center;max-width:420px">Ein Mitspieler muss sich kurz neben dich stellen, dann stehst du wieder auf. Nach der Welle stehst du sowieso wieder.</p></div>`;
    } else if (s?.state === 'ko') {
      html = `<div style="position:absolute;left:50%;top:16px;width:260px;height:260px;margin-left:-130px" class="burst-red"></div>
        <div style="position:absolute;left:50%;top:61px;width:170px;height:170px;margin-left:-85px" class="burst-yellow"></div>
        <div class="px" style="position:absolute;left:0;right:0;top:92px;text-align:center;font-size:96px;line-height:1;text-shadow:5px 5px 0 #000,10px 10px 0 #8A1020">KO!</div>
        <div class="px" style="position:absolute;left:0;right:0;bottom:48px;text-align:center;font-size:26px">RESPAWN IN <span class="blink">${s.respawnIn}</span></div>
        <div class="tx" style="position:absolute;left:0;right:0;bottom:16px;text-align:center;font-size:15px;color:#A0A0C0">Noch ${s.stocks} ${s.stocks === 1 ? 'Leben' : 'Leben'} – gleich gehts weiter.</div>`;
    } else if (s?.state === 'out') {
      const others = [...app.status.values()]
        .filter((o) => o.state !== 'out' && o.id !== me.id)
        .map((o) => {
          const p = st.players.find((q) => q.id === o.id);
          if (!p) return '';
          const c = PLAYER_COLORS[p.slot].main;
          return `<div class="row-player px"><div style="width:12px;height:44px;background:${c}"></div>
            <span class="badge" style="background:${c};font-size:14px;padding:3px 6px">P${p.slot + 1}</span>${esc(p.name)}<span class="grow"></span>
            <span style="color:${damageColor(o.pct)};font-size:22px">${o.pct}%</span>
            <span style="display:flex;gap:3px">${Array.from({ length: o.stocks }, () => icon('heart', 14, '#F4F1E8')).join('')}</span></div>`;
        })
        .join('');
      html = `<div style="display:flex;gap:24px;height:100%;padding:20px 24px;background:var(--ink)">
        <div style="flex:1;display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;align-items:center;gap:12px">${icon('skull', 40, '#FF3B3B')}<span class="px" style="font-size:40px;line-height:1">AUSGESCHIEDEN</span></div>
          <p class="hint" style="font-size:16px">Du bist raus – schau an der Wand zu. Die nächste Runde startet der Host.</p>
          <div class="px" style="display:flex;align-items:center;gap:8px;font-size:14px;color:#A0A0C0">${icon('eye', 16, '#A0A0C0')}ZUSCHAUER-MODUS</div>
        </div>
        <div style="flex:1;display:flex;flex-direction:column;gap:6px"><div class="label">NOCH IM SPIEL</div>${others}</div></div>`;
    }
    if (html !== lastOverlay) {
      over.innerHTML = html;
      over.style.display = html ? 'block' : 'none';
      over.querySelector('[data-resume]')?.addEventListener('click', () => app.socket.emit('cmd', { type: 'pause' }));
      over.querySelector('[data-regie2]')?.addEventListener('click', () => app.onRegie?.());
      over.querySelectorAll<HTMLElement>('[data-pick]').forEach((b) =>
        b.addEventListener('click', () => {
          app.socket.emit('invPick', Number(b.dataset.pick));
          b.classList.add('chosen');
        }),
      );
      lastOverlay = html;
    }
  }

  /** Kartenwahl nach einer Welle: 3 Karten nebeneinander, Antippen nimmt die Karte */
  function pickHtml(p: NonNullable<NonNullable<FighterStatus['inv']>['pick']>, secs: number): string {
    const rc: Record<string, string> = { common: '#F4F1E8', rare: '#3D7BFF', epic: '#C791FF' };
    const rn: Record<string, string> = { common: 'NORMAL', rare: 'SELTEN', epic: 'EPISCH' };
    const done = p.chosen !== null;
    const cards = p.cards
      .map((c, i) => {
        const col = rc[c.rarity] ?? '#F4F1E8';
        const on = done && p.chosen === i;
        const tag = c.kind === 'build' ? `<span class="px" style="font-size:12px;color:#FFE14D">BAUEN</span>` : c.kind === 'team' ? `<span class="px" style="font-size:12px;color:#6FF2FF">TEAM</span>` : '';
        return `<button type="button" class="inv-card" data-pick="${i}" ${done ? 'disabled' : ''} style="--rc:${col};${done && !on ? 'opacity:.3' : ''}${on ? ';box-shadow:0 0 0 5px ' + col : ''}">
          <span class="px inv-r" style="color:${col}">${rn[c.rarity] ?? ''}${tag ? ' · ' : ''}${tag}</span>
          <span class="px inv-n" style="color:${col}">${esc(c.name)}</span>
          <span class="tx inv-t">${esc(c.text)}</span>
          ${on ? '<span class="px inv-ok">✓ GEWÄHLT</span>' : ''}</button>`;
      })
      .join('');
    return `<div class="inv-pick">
      <div class="inv-head"><span class="px" style="font-size:24px;color:#C791FF">${done ? 'WARTE AUF DIE ANDEREN …' : 'WÄHLE EINE KARTE'}</span><span class="px" style="font-size:20px;color:#A0A0C0">${secs}s</span></div>
      <div class="inv-cards">${cards}</div></div>`;
  }

  /** Kleiner Hinweis oben (blockiert die Steuerung nicht) */
  function invHint(s: FighterStatus): string {
    const v = s.inv;
    if (!v) return '';
    const box = (inner: string) => `<div style="background:rgba(11,11,18,.9);box-shadow:0 0 0 3px #C791FF;padding:10px 12px;display:flex;flex-direction:column;gap:6px">${inner}</div>`;
    if (v.build) {
      const what: Record<string, string> = { wall: 'einen Karton oder Bilderrahmen', turret: 'eine Tasse, Dose oder Figur', trap: 'ein Post-it', heal: 'einen kleinen Gegenstand' };
      return box(`<div class="px" style="font-size:16px;color:#FFE14D">BAUEN · ${v.secs}s</div>
        <div class="tx" style="font-size:14px">Stell ${what[v.build.kind] ?? 'einen Gegenstand'} an die Wand und fahr den Cursor an seine Ecken.</div>
        <div class="tx" style="font-size:12px;color:#A0A0C0">ANGRIFF = ${v.build.corner === 1 ? 'Ecke 1' : 'Ecke 2 (fertig)'} · SPRUNG = neu · SPEZIAL = später · SCHILD = langsam</div>`);
    }
    if (v.pick) return ''; // Kartenwahl läuft als eigene Ansicht
    if (v.phase === 'pick' || v.phase === 'build') return box(`<div class="px" style="font-size:15px;color:#A0A0C0">WARTE AUF DIE ANDEREN …</div>`);
    if (v.phase === 'warn') return box(`<div class="px" style="font-size:18px;color:#FF5A3D;text-align:center">WELLE ${v.wave} IN ${v.secs}</div>`);
    return '';
  }

  function onHit(dmg: number) {
    pop.textContent = app.state?.settings.mode === 'invasion' ? `−${dmg}` : `+${dmg}%`;
    pop.style.display = 'block';
    pctEl.classList.add('wob');
    clearTimeout(popTimer);
    popTimer = window.setTimeout(() => {
      pop.style.display = 'none';
      pctEl.classList.remove('wob');
    }, 450);
  }

  update();
  return {
    el,
    key: (test ? 'test' : 'ctrl') + ':' + mode,
    update,
    onHit,
    destroy() {
      clearInterval(hb);
      window.removeEventListener('resize', layout);
      document.removeEventListener('visibilitychange', onHide);
      x = y = bits = 0;
      app.socket.emit('i', [0, 0, 0]);
    },
  };
}
