import '../common/base.css';
import '../display/display.css';
import './check.css';
import { FPS } from '../shared/config';
import { demoMap } from '../shared/map';
import { PLAYER_COLORS } from '../shared/protocol';
import { loadCharacters, loadSpriteSheet } from '../common/figure';
import { esc } from '../common/net';
import { fire } from '../net/firebase';
import { candSummary, lanState, requestLan } from '../net/lan';
import { hostRoom, roomFree } from '../net/signal';
import { randomCode } from '../host/rooms';
import { audioReady, sfx, unlockAudio } from '../display/audio';
import { Fx } from '../display/fx';
import { Game } from '../display/game/game';
import type { FighterInfo } from '../display/game/fighter';
import { Renderer } from '../display/render';
import { HORDE_MAX, INV_DEFAULTS } from '../shared/invasion';
import type { Marker } from '../display/game/invasion';
import { qrSvg } from '../display/screens';

// =====================================================================
//  Beamer-Test (#bb-check): Läuft das Spiel auf diesem Gerät?
//  Browser, WebRTC, Internet, Verbindung zu einem Handy, Bildrate mit
//  echtem Spiel (4 Computer-Gegner), Ton + Vollbild. Fernbedienung: OK.
// =====================================================================

export interface CheckOptions {
  onBack: () => void;
  joinBase: string;
}

type Mark = 'ok' | 'warn' | 'bad' | 'wait';
interface Row {
  key: string;
  label: string;
  mark: Mark;
  text: string;
}

export function start(root: HTMLElement, opts: CheckOptions): () => void {
  root.innerHTML = `
    <div class="bb-display-wrap">
      <div id="stage">
        <canvas id="game" width="1920" height="1080"></canvas>
        <div class="ck-shade"></div>
        <div id="ui"></div>
      </div>
    </div>`;
  document.body.classList.add('bb-display-on');
  const stage = root.querySelector<HTMLElement>('#stage')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#game')!;
  const ui = root.querySelector<HTMLElement>('#ui')!;
  let alive = true;

  function fit() {
    const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = `translate(${(window.innerWidth - 1920 * s) / 2}px, ${(window.innerHeight - 1080 * s) / 2}px) scale(${s})`;
  }
  window.addEventListener('resize', fit);
  fit();

  const rows: Row[] = [
    { key: 'browser', label: 'BROWSER', mark: 'wait', text: '…' },
    { key: 'net', label: 'INTERNET', mark: 'wait', text: 'prüfe …' },
    { key: 'rtc', label: 'WEBRTC', mark: 'wait', text: 'prüfe …' },
    { key: 'phone', label: 'HANDY', mark: 'wait', text: 'QR-Code rechts mit dem Handy scannen' },
    { key: 'fps', label: 'BILDRATE', mark: 'wait', text: 'messe … (10 s)' },
    { key: 'horde', label: 'INVASION', mark: 'wait', text: `danach: ${HORDE_MAX.horde} Gegner gleichzeitig (10 s)` },
    { key: 'sound', label: 'TON + VOLLBILD', mark: 'wait', text: 'OK auf der Fernbedienung drücken' },
  ];
  const set = (key: string, mark: Mark, text: string) => {
    const r = rows.find((x) => x.key === key)!;
    r.mark = mark;
    r.text = text;
    paint();
  };
  let qr = '';
  let code = '';

  function paint() {
    if (!alive) return;
    const icon = (m: Mark) => (m === 'ok' ? '✓' : m === 'warn' ? '!' : m === 'bad' ? '✕' : '…');
    const had = document.activeElement?.id === 'ck-ok';
    ui.innerHTML = `
      <div class="abs px" style="left:90px;top:56px;font-size:84px;line-height:1">BEAMER-TEST</div>
      <div class="abs tx" style="left:94px;top:150px;font-size:28px;color:#C8C8E0;font-weight:600">Läuft Beamer Brawlers auf diesem Gerät? Foto von dieser Seite reicht.</div>
      <div class="abs ck-rows">${rows
        .map(
          (r) => `<div class="ck-row ${r.mark}"><span class="ck-mark px">${icon(r.mark)}</span><span class="ck-label px">${r.label}</span>
          <span class="ck-text tx">${esc(r.text)}</span></div>`,
        )
        .join('')}</div>
      ${
        qr
          ? `<div class="abs" style="left:1440px;top:250px;width:400px;height:400px;background:#fff;display:flex;align-items:center;justify-content:center">${qr}</div>
             <div class="abs px" style="left:1440px;top:670px;width:400px;text-align:center;font-size:30px;color:#A0A0C0">TEST-CODE <span style="color:#fff">${esc(code)}</span></div>`
          : ''
      }
      <button type="button" id="ck-ok" class="px bb-ok" style="left:90px;top:950px;animation:none">OK: TON + VOLLBILD TESTEN</button>`;
    const ok = ui.querySelector<HTMLButtonElement>('#ck-ok')!;
    ok.addEventListener('click', (e) => {
      e.stopPropagation();
      pressOk();
    });
    if (had || !document.activeElement || document.activeElement === document.body) ok.focus();
  }
  paint();

  // ---------- Browser ----------
  const ua = navigator.userAgent;
  const chrome = /Chrome\/(\d+)/.exec(ua)?.[1];
  const webview = /; wv\)/.test(ua);
  const puffin = /Puffin/i.test(ua);
  const name = puffin ? 'Puffin' : /TV Bro/i.test(ua) ? 'TV Bro' : webview ? 'Android-WebView' : chrome ? 'Chrome' : /Firefox/.test(ua) ? 'Firefox' : 'unbekannt';
  set(
    'browser',
    puffin ? 'bad' : chrome && Number(chrome) < 90 ? 'warn' : 'ok',
    `${name}${chrome ? ' · Chromium ' + chrome : ''}${puffin ? ' – läuft auf Servern im Internet, Handys finden den Beamer so nicht. Bitte TV Bro nutzen.' : ''}`,
  );

  // ---------- Internet + WebRTC + Test-Raum für ein Handy ----------
  let stopRoom: (() => void) | null = null;
  void (async () => {
    try {
      await fire();
      set('net', 'ok', 'Firestore erreichbar (nur für den Verbindungsaufbau)');
    } catch {
      set('net', 'bad', 'Keine Verbindung zu Firestore – Internet prüfen');
      return;
    }
    if (typeof RTCPeerConnection === 'undefined') {
      set('rtc', 'bad', 'Dieser Browser kann kein WebRTC – Handys können sich nicht verbinden');
      return;
    }
    try {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      pc.createDataChannel('t');
      await pc.setLocalDescription(await pc.createOffer());
      await new Promise<void>((res) => {
        const done = () => pc.iceGatheringState === 'complete' && res();
        pc.addEventListener('icegatheringstatechange', done);
        setTimeout(res, 4000);
      });
      const sum = candSummary(pc.localDescription?.sdp);
      pc.close();
      const local = sum.includes('lokal');
      set('rtc', local ? 'ok' : 'warn', `Verbindungswege: ${sum}${local ? '' : ' – keine lokale Adresse, Handys im WLAN evtl. nicht erreichbar'}`);
    } catch (e) {
      set('rtc', 'bad', 'WebRTC-Fehler: ' + String((e as Error)?.message ?? e));
      return;
    }
    // Test-Raum: Ein Handy scannt den QR-Code und bekommt „Verbindung klappt“ als Antwort
    try {
      code = randomCode();
      for (let i = 0; i < 5 && !(await roomFree(code)); i++) code = randomCode();
      qr = await qrSvg(`${opts.joinBase}#brawler/${code}`);
      paint();
      const stop = await hostRoom(code, (link) => {
        link.on('join', (_d: unknown, ack?: (r: unknown) => void) => {
          set('phone', 'ok', 'Handy verbunden – die WLAN-Verbindung klappt');
          ack?.({ ok: false, error: '✓ Verbindung zum Beamer klappt! Das war nur der Beamer-Test.' });
        });
      });
      if (!alive) stop();
      else stopRoom = stop;
    } catch {
      set('phone', 'bad', 'Test-Raum konnte nicht geöffnet werden');
    }
  })();

  // ---------- Bildrate mit echtem Spiel (4 Computer-Gegner) ----------
  const renderer = new Renderer(canvas);
  const fx = new Fx();
  let game: Game | null = null;
  const map = demoMap();
  void loadCharacters().then(async (list) => {
    if (!alive || !list.length) return;
    for (const c of list) {
      renderer.chars.set(c.id, c);
      renderer.customSheets.set(c.id, await loadSpriteSheet(c));
    }
    const infos: FighterInfo[] = [0, 1, 2, 3].map((slot) => ({
      id: 'cpu' + slot,
      name: 'CPU ' + (slot + 1),
      slot,
      color: PLAYER_COLORS[slot].main,
      char: list[0],
      bot: 'cpu',
      team: -1,
    }));
    game = new Game(map, infos, { lives: 99, timeLimit: 0, test: true, mode: 'stock', items: true, finalSmash: true });
    fx.scale = game.scale;
    measureFrom = performance.now();
    hordeInfos = infos.slice(0, 2);
  });

  // ---------- Danach: Horde (Modus Invasion mit voller Gegnerzahl) ----------
  let phaseK: 'smash' | 'horde' | 'done' = 'smash';
  let hordeInfos: FighterInfo[] = [];
  let smashAvg = 0;
  function startHorde() {
    phaseK = 'horde';
    game = new Game(map, hordeInfos, { lives: 99, timeLimit: 0, mode: 'invasion', invasion: { ...INV_DEFAULTS, horde: 'horde', build: false } });
    fx.reset();
    fx.scale = game.scale;
    const inv = game.inv!;
    inv.phase = 'wave';
    inv.toSpawn = 0;
    inv.bossSpawned = true;
    measureFrom = performance.now();
    frames = 0;
    worst = 0;
    reported = false;
  }
  /** Horde voll halten, niemand verliert (nur Leistung messen) */
  function keepHorde() {
    const inv = game?.inv;
    if (!inv || !game) return;
    if (inv.core) inv.core.hp = inv.core.max;
    for (const f of game.fighters) {
      f.hp = f.maxHp;
      f.down = false;
    }
    const kinds: Marker['kind'][] = ['crawler', 'climber', 'jumper', 'flyer', 'driller'];
    while (inv.enemies.length + inv.markers.length < HORDE_MAX.horde) {
      const k = kinds[(inv.enemies.length + inv.markers.length) % kinds.length];
      inv.markers.push({ x: 20 + game.rand() * 440, y: k === 'flyer' ? 40 + game.rand() * 80 : 6, kind: k, elite: false, t: 1, climbWall: null, fromSide: 0 });
    }
  }

  const STEP = 1000 / FPS;
  let acc = 0;
  let last = performance.now();
  let raf = 0;
  let measureFrom = 0;
  let frames = 0;
  let worst = 0;
  let secFrames = 0;
  let secFrom = performance.now();
  let reported = false;
  function loop(now: number) {
    if (!alive) return;
    const dt = now - last;
    last = now;
    if (game) {
      acc += Math.min(250, dt);
      while (acc >= STEP) {
        if (phaseK !== 'smash') keepHorde();
        game.step();
        for (const e of game.drainEvents()) fx.onEvent(e, game, (id) => game!.fighters.find((f) => f.id === id)?.color ?? '#fff');
        fx.update(game);
        acc -= STEP;
      }
      renderer.draw(game, map, fx, { platforms: 'line' }, () => '');
      if (document.hidden && !reported) {
        // nur sichtbar messen
        measureFrom = now;
        frames = 0;
        worst = 0;
      } else if (measureFrom && now - measureFrom > 1000) {
        frames++;
        secFrames++;
        worst = Math.max(worst, dt);
      }
      if (now - secFrom >= 1000) {
        const live = Math.round((secFrames * 1000) / (now - secFrom));
        secFrames = 0;
        secFrom = now;
        const total = measureFrom ? now - measureFrom - 1000 : 0;
        if (total > 10_000 && !reported) {
          reported = true;
          const avg = Math.round((frames * 1000) / total);
          if (phaseK === 'smash') {
            set('fps', avg >= 55 ? 'ok' : avg >= 40 ? 'warn' : 'bad', `${avg} Bilder/s im Schnitt (Ziel 60), langsamstes Bild ${Math.round(worst)} ms${avg < 40 ? ' – ruckelt, „Einfache Grafik“ nötig' : ''}`);
            smashAvg = avg;
            if (hordeInfos.length) startHorde();
          } else if (phaseK === 'horde') {
            phaseK = 'done';
            // Im Vergleich zum normalen Spiel: Kostet die Horde kaum etwas, ist sie nicht das Problem
            const ratio = smashAvg ? avg / smashAvg : 1;
            const lvl = avg >= 52 || (ratio >= 0.92 && avg >= 40) ? 'ok' : avg >= 40 || ratio >= 0.8 ? 'warn' : 'bad';
            const rec = lvl === 'ok' ? 'HORDE geht' : lvl === 'warn' ? 'besser VIELE' : 'besser WENIGE';
            set('horde', lvl, `${avg} Bilder/s mit ${HORDE_MAX.horde} Gegnern, langsamstes Bild ${Math.round(worst)} ms → Gegnermenge: ${rec}`);
          }
        } else if (!reported) set(phaseK === 'smash' ? 'fps' : 'horde', 'wait', `${live} Bilder/s gerade – messe weiter …`);
      }
    }
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);
  // Im Hintergrund drosselt der Browser – dann neu messen
  const onVis = () => {
    if (document.hidden || reported) return;
    measureFrom = game ? performance.now() : 0;
    frames = 0;
    worst = 0;
  };
  document.addEventListener('visibilitychange', onVis);

  // ---------- Ton + Vollbild (braucht eine Eingabe) ----------
  function pressOk() {
    unlockAudio();
    sfx.respawn();
    const fs = typeof document.documentElement.requestFullscreen === 'function';
    const LAN: Record<string, string> = { granted: 'frei', prompt: 'nicht gefragt', denied: 'abgelehnt', nodevice: 'kein Mikrofon', unsupported: 'nicht möglich' };
    const report = () =>
      set(
        'sound',
        audioReady() ? 'ok' : 'warn',
        `Ton ${audioReady() ? 'an – hast du ihn gehört?' : 'blockiert'} · Vollbild ${document.fullscreenElement ? 'an' : fs ? 'nicht erlaubt' : 'gibt es hier nicht'} · Mikrofon-Freigabe: ${LAN[lanState()] ?? lanState()}`,
      );
    // Vollbild direkt in der Eingabe anfordern (sonst lehnt der Browser ab), Mikrofon-Abfrage parallel
    if (fs && !document.fullscreenElement) void document.documentElement.requestFullscreen().then(report, report);
    else report();
    void requestLan().then(report);
  }
  const onKey = (e: KeyboardEvent) => {
    if ((e.key === 'Enter' || e.keyCode === 23) && document.activeElement?.id !== 'ck-ok') pressOk();
  };
  window.addEventListener('keydown', onKey);
  // TV-Browser mit Mauszeiger: OK der Fernbedienung ist ein Klick irgendwo
  const onPointer = (e: PointerEvent) => {
    if (!(e.target as HTMLElement | null)?.closest?.('#ck-ok')) pressOk();
  };
  window.addEventListener('pointerdown', onPointer);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    stopRoom?.();
    window.removeEventListener('resize', fit);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerdown', onPointer);
    document.removeEventListener('visibilitychange', onVis);
    document.body.classList.remove('bb-display-on');
    root.innerHTML = '';
  };
}
