import '../common/base.css';
import './display.css';
import { applyFeel, FPS, RULES } from '../shared/config';
import { sanitizeMap, type MapData } from '../shared/map';
import { BTN, PLAYER_COLORS, REGIE_FIGHTER, type EditorSelection, type HostCommand, type InputPacket, type Phase, type RoomState } from '../shared/protocol';
import { loadCharacters, loadSpriteSheet, type CharacterData } from '../common/figure';
import { save } from '../common/net';
import { Hub } from '../host/hub';
import { initLan, onLanState, requestLan } from '../net/lan';
import { announce, sfx, startSiren, stopSiren, unlockAudio, audioReady } from './audio';
import { Fx } from './fx';
import type { FighterInfo, GameEvent } from './game/fighter';
import { Game, type GameOptions } from './game/game';
import { analyzeMap, type Analysis } from '../shared/analyze';
import { Renderer, type RenderOpts } from './render';
import { countdownHtml, editorHtml, Hud, lobbyHtml, qrSvg, startHtml, winnerHtml } from './screens';

export interface DisplayOptions {
  onBack: () => void;
  /** Adresse der Seite ohne Hash – daraus wird der Beitritts-Link */
  joinBase: string;
}

/** Startet die Beamer-Ansicht in `root`. Gibt eine Aufräum-Funktion zurück. */
export function start(root: HTMLElement, opts: DisplayOptions): () => void {
  root.innerHTML = `
    <div class="bb-display-wrap">
      <div id="stage">
        <canvas id="game" width="1920" height="1080"></canvas>
        <div id="ui"></div>
        <div id="overlay"></div>
        <div id="toast"></div>
        <div id="soundhint">Kein Ton? Einmal klicken oder eine Taste drücken.</div>
      </div>
    </div>`;
  document.body.classList.add('bb-display-on');

  const stage = root.querySelector<HTMLElement>('#stage')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#game')!;
  const ui = root.querySelector<HTMLElement>('#ui')!;
  const overlay = root.querySelector<HTMLElement>('#overlay')!;
  const toast = root.querySelector<HTMLElement>('#toast')!;

  // ---------------------------------------------------------------------
  //  Bühne 1920 × 1080, skaliert auf das Fenster (Letterbox, scharfe Pixel)
  // ---------------------------------------------------------------------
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
  let alive = true;

  const hub = new Hub(
    () => [...chars.keys()],
    (id) => chars.get(id)?.name ?? id.toUpperCase(),
  );

  ui.innerHTML = `<div class="abs center" style="left:0;top:0;width:1920px;height:1080px;flex-direction:column;gap:30px">
    <div class="px blink" style="font-size:72px">RAUM WIRD ERÖFFNET …</div>
    <div class="tx" style="font-size:30px;color:#A0A0C0">Verbinde mit dem Internet für den Raumcode</div></div>`;

  // Echte WLAN-Adresse freischalten (Mikrofon-Freigabe), damit Handys den Beamer finden
  void initLan();
  const offLan = onLanState(() => void renderStatic(true));

  loadCharacters().then(async (list) => {
    for (const c of list) {
      chars.set(c.id, c);
      renderer.chars.set(c.id, c);
    }
    try {
      await hub.start(opts.joinBase);
    } catch {
      ui.innerHTML = `<div class="abs center" style="left:0;top:0;width:1920px;height:1080px;flex-direction:column;gap:30px">
        <div class="px" style="font-size:72px;color:#FF3B3B">KEINE VERBINDUNG</div>
        <div class="tx" style="font-size:30px;color:#A0A0C0">Für den Raumcode braucht der Beamer-Laptop kurz Internet. Seite neu laden.</div></div>`;
      return;
    }
    for (const c of list) renderer.customSheets.set(c.id, await loadSpriteSheet(c));
    renderStatic(true);
  });

  hub.on('room', onRoom);

  hub.on('i', (id: string, p: InputPacket) => {
    if (game) game.inputs.get(id)?.apply(p, game.frame);
  });

  hub.on('invPick', (id: string, i: number) => game?.inv?.pickCard(id, i));

  hub.on('cmd', (cmd: HostCommand) => {
    if (cmd?.type === 'resetPct' && game) {
      game.resetBotPct();
      showToast('Prozent der Dummys zurückgesetzt');
    }
  });

  hub.on('editor:map', (data: { map: MapData; sel: EditorSelection | null }) => {
    const m = sanitizeMap(data.map);
    if (!m || !st) return;
    st.map = m;
    editorSel = data.sel;
    save('bb_last_map', m);
    if (game && st.phase === 'test') game.setMap(m);
    renderStatic();
  });

  hub.on('map:saved', (m: MapData, cloud: boolean) => {
    showToast(cloud ? `Map „${m.name}“ gespeichert` : `Map „${m.name}“ nur hier im Browser gespeichert`);
  });

  function onRoom(s: RoomState) {
    if (!alive) return;
    const prev = st?.phase;
    st = s;
    applyFeel(s.settings.feel);
    save('bb_last_map', s.map);
    if (prev !== s.phase) enterPhase(s.phase);
    else if (game && s.phase === 'test') game.setMap(s.map);
    renderStatic();
  }

  function fighterInfos(ids?: string[]): FighterInfo[] {
    if (!st) return [];
    const first = chars.values().next().value!;
    const inv = !ids && st.settings.mode === 'invasion';
    return st.players
      // Invasion ist Koop: Bots spielen nicht mit
      .filter((p) => (ids ? ids.includes(p.id) : p.connected && !(inv && p.bot)))
      .sort((a, b) => a.slot - b.slot)
      .map((p) => ({
        id: p.id,
        name: p.name,
        slot: p.slot,
        color: PLAYER_COLORS[p.slot].main,
        char: chars.get(p.figure) ?? first,
        bot: p.bot,
        team: st!.settings.teams ? p.slot % 2 : -1,
      }));
  }

  /** Spiel-Optionen aus den Regie-Einstellungen */
  function gameOpts(): GameOptions {
    const s = st!.settings;
    const time = s.mode === 'time';
    if (s.mode === 'invasion') return { lives: 99, timeLimit: 0, sudden: false, splatter: s.splatter, mode: 'invasion', items: false, finalSmash: false, invasion: s.invasion };
    return {
      lives: s.lives,
      timeLimit: time && !s.timeLimit ? 120 : s.timeLimit,
      sudden: s.suddenDeath,
      splatter: s.splatter,
      mode: s.mode,
      friendlyFire: s.friendlyFire,
      items: s.items,
      finalSmash: s.finalSmash,
    };
  }

  function enterPhase(phase: Phase) {
    if (!st) return;
    editorSel = phase === 'editor' || phase === 'test' ? editorSel : null;
    switch (phase) {
      case 'lobby':
      case 'editor':
      case 'results':
        if (phase === 'results' && st.results?.[0]?.won !== false) sfx.win();
        stopSiren();
        game = null;
        fx.reset();
        hud.clear();
        countdown.running = false;
        break;
      case 'test': {
        // Regie testet mit der Tastatur am Laptop, sonst der Handy-Host
        const first = chars.values().next().value!;
        const bots = st.players.filter((p) => p.bot).map((p) => p.id);
        const testers: FighterInfo[] = [{ id: REGIE_FIGHTER, name: 'TEST', slot: 0, color: PLAYER_COLORS[0].main, char: first }, ...fighterInfos(bots)];
        game = new Game(st.map, testers, { ...gameOpts(), lives: 99, timeLimit: 0, test: true, mode: 'stock', items: false });
        fx.reset();
        fx.scale = game.scale;
        break;
      }
      case 'countdown':
        game = new Game(st.map, fighterInfos(), gameOpts());
        fx.reset();
        fx.scale = game.scale;
        resultsSent = false;
        slowmo = 0;
        countdown = { n: 3, t: 0, running: true };
        sfx.countdown(false);
        break;
      case 'game':
        if (!game) {
          game = new Game(st.map, fighterInfos(), gameOpts());
          fx.scale = game.scale;
        }
        break;
    }
    staticKey = '';
  }

  /** Statische DOM-Screens (Lobby, Editor-Beschriftung, Countdown, Sieger). */
  async function renderStatic(force = false) {
    if (!st || !chars.size || !alive) return;
    const s = st;
    let html = '';
    let key: string = s.phase;
    switch (s.phase) {
      case 'lobby': {
        if (!s.regieClaimed) {
          // Noch kein Host: Start-QR (führt in die Regie dieses Raums)
          const qr = await qrSvg(`${opts.joinBase}#bb-regie/${s.code}`);
          if (st !== s || !alive) return;
          const ok = needOk();
          html = startHtml(s, qr, ok);
          key += JSON.stringify(['start', s.code, ok]);
          break;
        }
        const qr = await qrSvg(s.joinUrl);
        if (st !== s || !alive) return;
        html = lobbyHtml(s, chars, qr);
        key += JSON.stringify([s.players, s.joinUrl, s.hostId, s.regie]);
        break;
      }
      case 'editor':
      case 'test': {
        const qr = await qrSvg(s.joinUrl);
        if (st !== s || !alive) return;
        html = editorHtml(s, s.phase === 'test', chars, qr);
        key += JSON.stringify([s.map.name, s.map.scale, s.settings.calibration, s.hostId, s.regie, s.players, s.settings.hud]);
        break;
      }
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
    const ok = ui.querySelector<HTMLButtonElement>('#bb-ok');
    if (ok) {
      ok.addEventListener('click', (e) => {
        e.stopPropagation();
        pressOk();
      });
      ok.focus();
    }
  }

  /** Fernbedienung: Vollbild und Ton brauchen einmal eine Eingabe */
  const fsApi = !!document.documentElement.requestFullscreen;
  const needOk = () => !audioReady() || (fsApi && !document.fullscreenElement);
  function pressOk() {
    unlockAudio();
    void requestLan();
    if (fsApi && !document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => {});
    sfx.respawn();
    setTimeout(() => void renderStatic(), 400);
  }
  const onFs = () => void renderStatic();
  document.addEventListener('fullscreenchange', onFs);

  // ---------------------------------------------------------------------
  //  Spielschleife: feste 60 Hz, Rendern mit requestAnimationFrame
  // ---------------------------------------------------------------------
  const STEP = 1000 / FPS;
  let acc = 0;
  let last = performance.now();
  let statusT = 0;
  let raf = 0;
  let lastTickSec = -1;

  function running(): boolean {
    if (!st || !game) return false;
    if (st.phase === 'test') return true;
    if (st.phase === 'game' || (st.phase === 'countdown' && countdown.n === 0)) return !st.paused;
    return false;
  }

  let slowmo = 0;
  function tick() {
    if (st?.phase === 'countdown' && countdown.running) {
      countdown.t += STEP;
      if (countdown.t >= RULES.countdownMs) {
        countdown.t = 0;
        countdown.n--;
        if (countdown.n > 0) sfx.countdown(false);
        else if (countdown.n === 0) {
          sfx.countdown(true);
          hub.phase('game');
        } else countdown.running = false;
        renderStatic();
      }
    }
    if (running() && game) {
      pumpKeyboard();
      // Spielende: „GAME!“ und kurz Zeitlupe (nur jeder 3. Schritt)
      if (game.over && st?.phase === 'game' && slowmo === 0) {
        slowmo = 1;
        if (game.inv) {
          fx.gameOver(game.inv.won ? 'GESCHAFFT!' : 'ÜBERRANNT!', game.inv.won ? '#2E9A3A' : '#FF2E2E');
          announce(game.inv.won ? 'Geschafft!' : 'Überrannt!');
        } else {
          fx.gameOver();
          announce('Game!');
        }
      }
      if (slowmo > 0 && slowmo++ < 120 && slowmo % 3 !== 0) {
        fx.update(game);
        return;
      }
      try {
        game.step();
      } catch (err) {
        // Ein Fehler darf nie das ganze Spiel einfrieren: melden und weiterlaufen
        reportCrash(err);
      }
      const tl = game.timeLeft;
      if (tl >= 0 && tl <= 10 && Math.ceil(tl) !== lastTickSec && game.frame > 1) {
        lastTickSec = Math.ceil(tl);
        if (lastTickSec > 0) sfx.tick(lastTickSec <= 3);
      }
      for (const e of game.drainEvents()) handleEvent(e);
      if (game.over && !resultsSent && game.overTimer > 100) {
        resultsSent = true;
        hub.phase('results', game.results());
      }
    }
    fx.update(running() ? game : null);
  }

  /** Viele Gegner gleichzeitig: Töne drosseln (höchstens einer alle paar Frames je Art) */
  const sndAt = new Map<string, number>();
  function throttled(key: string, frames: number): boolean {
    const f = game?.frame ?? 0;
    if (f - (sndAt.get(key) ?? -999) < frames) return true;
    sndAt.set(key, f);
    return false;
  }

  function handleEvent(e: GameEvent) {
    fx.onEvent(e, game!, (id) => game!.fighters.find((f) => f.id === id)?.color ?? '#fff');
    switch (e.type) {
      case 'invHit':
        if (!throttled('eh', 4)) sfx.eHit();
        return;
      case 'invDie':
        if (e.big) sfx.eBig();
        else if (!throttled('ed', 5)) sfx.eDie();
        return;
      case 'invHurt':
        sfx.hurt();
        hub.hit({ id: e.id, dmg: e.dmg, strong: e.dmg >= 12 });
        return;
      case 'invDown':
        sfx.down();
        hub.ko({ id: e.id });
        return;
      case 'invRevive':
        sfx.heal();
        return;
      case 'invWave':
        sfx.wave();
        announce(e.final ? 'Finale!' : e.boss ? 'Boss-Welle!' : `Welle ${e.n}`);
        return;
      case 'invBoss':
        sfx.suddenStart();
        return;
      case 'invCleared':
        sfx.cleared();
        return;
      case 'invCoreHit':
        if (!throttled('core', 10)) sfx.core();
        return;
      case 'invBuild':
        sfx.build();
        return;
      case 'invBreak':
      case 'invSlam':
      case 'invBoom':
        if (!throttled('boom', 6)) sfx.shieldBreak();
        return;
      case 'invSelect':
        sfx.blip();
        return;
      case 'invChosen':
        sfx.item();
        return;
      case 'invTurret':
        if (!throttled('tur', 8)) sfx.projectile();
        return;
      case 'invOver':
        if (!e.won) sfx.lose();
        return;
    }
    switch (e.type) {
      case 'jump':
        if (e.double) sfx.doubleJump();
        else sfx.jump();
        break;
      case 'walljump':
        sfx.jump();
        break;
      case 'burn':
        sfx.burn();
        break;
      case 'splat':
        sfx.splat();
        break;
      case 'portal':
        sfx.portal();
        break;
      case 'suddenDeath':
        sfx.suddenStart();
        startSiren();
        break;
      case 'ledge':
        sfx.blip();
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
        hub.hit({ id: e.defender, dmg: Math.round(e.dmg), strong: e.strong });
        break;
      case 'ko':
        sfx.ko();
        hub.ko({ id: e.id });
        break;
      case 'block':
        sfx.block();
        break;
      case 'shieldBreak':
        sfx.shieldBreak();
        break;
      case 'dodge':
        sfx.dodge();
        break;
      case 'tech':
        sfx.tech();
        break;
      case 'grab':
        sfx.grab();
        break;
      case 'throw':
        sfx.throwIt();
        break;
      case 'trip':
        sfx.trip();
        break;
      case 'item':
        sfx.item();
        break;
      case 'heal':
        sfx.heal();
        break;
      case 'finalReady':
        sfx.finalReady();
        break;
      case 'final':
        sfx.final();
        break;
    }
  }

  let crashShown = false;
  function reportCrash(err: unknown) {
    console.error('Beamer Brawlers: Fehler im Spiel', err);
    if (crashShown) return;
    crashShown = true;
    showToast('Fehler im Spiel – falls es hängt: Host → Zur Lobby');
  }

  function frameLoop(now: number) {
    if (!alive) return;
    // Nächstes Bild zuerst anfordern: ein Fehler unten stoppt sonst die ganze Schleife (auch den Countdown)
    raf = requestAnimationFrame(frameLoop);
    acc += Math.min(250, now - last);
    last = now;
    while (acc >= STEP) {
      acc -= STEP;
      try {
        tick();
      } catch (err) {
        reportCrash(err);
      }
    }
    try {
      draw();
    } catch (err) {
      reportCrash(err);
    }
    if (game && now - statusT > 1000 / 10 && (st?.phase === 'game' || st?.phase === 'countdown' || st?.phase === 'test')) {
      statusT = now;
      try {
        hub.status(game.status());
        if (st.phase !== 'test') hud.update(game, chars, figureOf, st.paused, st.settings.hud);
      } catch (err) {
        reportCrash(err);
      }
    }
  }
  raf = requestAnimationFrame(frameLoop);

  function figureOf(id: string) {
    return st?.players.find((p) => p.id === id)?.figure ?? '';
  }

  // Analyse nur neu rechnen, wenn sich die Map ändert
  let anaKey = '';
  let anaVal: Analysis | null = null;
  function analysisOf(m: MapData): Analysis {
    const k = JSON.stringify([m.lines, m.boxes, m.scale]);
    if (k !== anaKey || !anaVal) {
      anaKey = k;
      anaVal = analyzeMap(m);
    }
    return anaVal;
  }

  function draw() {
    if (!st) return;
    const map = st.map;
    let ro: RenderOpts = { platforms: 'hidden' };
    let g: Game | null = game;
    switch (st.phase) {
      case 'editor':
      case 'test':
        ro = { platforms: 'editor', spawns: true, sel: editorSel, calibration: st.settings.calibration, analysis: st.phase === 'editor' ? analysisOf(map) : null };
        break;
      case 'countdown':
        ro = { platforms: 'faint', fighterAlpha: countdown.n > 0 ? 0.45 : 1 };
        break;
      case 'game':
        ro = { platforms: st.settings.showPlatforms ? 'line' : 'hidden' };
        break;
      default:
        // Lobby/Ergebnis: ruhiger Hintergrund ohne Map
        g = null;
        ro = { platforms: 'hidden', noMap: true };
    }
    renderer.draw(g, map, fx, ro, (f) => figureOf(f.id));
  }

  // ---------------------------------------------------------------------
  //  Tastatur: Vollbild, Zurück, (optional) Teststeuerung
  // ---------------------------------------------------------------------
  const keys = new Set<string>();
  const kbDebug = /[?&]kb\b/.test(location.search);

  const onKeyDown = (e: KeyboardEvent) => {
    unlockAudio();
    void requestLan();
    keys.add(e.code);
    if (e.code === 'KeyF') toggleFullscreen();
    // Fernbedienung: OK/Enter auf dem Start-Bild (Zurück-Taste verlässt die Seite bewusst nicht)
    if ((e.key === 'Enter' || e.code === 'NumpadEnter' || e.keyCode === 23) && ui.querySelector('#bb-ok') && document.activeElement?.id !== 'bb-ok') pressOk();
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onPointer = (e: PointerEvent) => {
    unlockAudio();
    void requestLan();
    // TV-Browser mit Mauszeiger (z. B. TV Bro): OK der Fernbedienung ist ein Klick irgendwo → zählt als OK
    if (ui.querySelector('#bb-ok') && !(e.target as HTMLElement | null)?.closest?.('#bb-ok')) pressOk();
    else void renderStatic();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onPointer);

  /** Mit ?kb=1 steuert die Tastatur Spieler 1 (Pfeile, Z = Sprung, X = Angriff, C = Spezial, V = Schild). */
  function pumpKeyboard() {
    if (!kbDebug || !game?.fighters.length) return;
    const x = (keys.has('ArrowRight') ? 100 : 0) - (keys.has('ArrowLeft') ? 100 : 0);
    const y = (keys.has('ArrowDown') ? 100 : 0) - (keys.has('ArrowUp') ? 100 : 0);
    const b = BTN.DPAD | (keys.has('KeyZ') ? BTN.JUMP : 0) | (keys.has('KeyX') ? BTN.ATTACK : 0) | (keys.has('KeyC') ? BTN.SPECIAL : 0) | (keys.has('KeyV') ? BTN.SHIELD : 0);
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
  const soundTimer = window.setInterval(() => document.body.classList.toggle('bb-muted', !audioReady()), 1000);

  return () => {
    alive = false;
    offLan();
    cancelAnimationFrame(raf);
    clearInterval(soundTimer);
    stopSiren();
    clearTimeout(toastTimer);
    window.removeEventListener('resize', fit);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pointerdown', onPointer);
    document.removeEventListener('fullscreenchange', onFs);
    document.body.classList.remove('bb-display-on', 'bb-muted');
    hub.stop();
    root.innerHTML = '';
  };
}
