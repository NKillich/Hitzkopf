/* eslint-disable @typescript-eslint/no-explicit-any */
import { sanitizeMap } from '../shared/map';
import { REGIE_FIGHTER, type FighterStatus, type HostCommand, type InputPacket, type Phase, type ResultRow, type RoomState } from '../shared/protocol';
import { save, store } from '../common/net';
import { hostRoom, roomFree } from '../net/signal';
import type { Link } from '../net/link';
import { mapStore } from './maps';
import { randomCode, Room } from './rooms';

type Handler = (...args: any[]) => void;

/**
 * Der Beamer ist der „Server“: Er hält den Raum (Spieler, Einstellungen, Map),
 * nimmt die Handys per WebRTC an und verteilt den Raumzustand.
 * Für die Beamer-Oberfläche bietet der Hub dieselben Events wie vorher der Socket-Server:
 *   room · i · editor:map · map:saved · connect · error
 */
export class Hub {
  room!: Room;
  private peers = new Map<string, Link>(); // playerId → Verbindung
  private handlers = new Map<string, Set<Handler>>();
  private stopSignal: (() => void) | null = null;
  private stopped = false;
  /** PIN zum Koppeln der Regie (steht am Beamer, solange keine Regie verbunden ist) */
  pin = String(Math.floor(1000 + Math.random() * 9000));
  private regieLink: Link | null = null;

  constructor(
    private figures: () => string[],
    private nameOf?: (figureId: string) => string,
  ) {}

  on(ev: string, fn: Handler) {
    if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
    this.handlers.get(ev)!.add(fn);
  }

  private toDisplay(ev: string, ...args: any[]) {
    for (const fn of this.handlers.get(ev) ?? []) fn(...args);
  }

  /** Raum öffnen (gleicher Code wie zuletzt, falls noch frei) und auf Handys warten. */
  async start(joinBase: string) {
    let code = store<string | null>('bb_room', null);
    try {
      if (!code || !(await roomFree(code))) {
        code = randomCode();
        for (let i = 0; i < 5 && !(await roomFree(code)); i++) code = randomCode();
      }
    } catch (e) {
      this.toDisplay('error', 'Keine Verbindung zu Firestore – Internet prüfen.', e);
      throw e;
    }
    this.room = new Room(code, () => this.broadcast(), this.figures, this.nameOf);
    this.room.joinUrl = `${joinBase}#brawler/${code}`;
    this.room.displayConnected = true;
    // Raum nach Neuladen des Beamers wiederherstellen (Spieler verbinden sich neu)
    const saved = store<Partial<RoomState> | null>('bb_room_state', null);
    if (saved && saved.code === code) {
      this.room.players = (saved.players ?? []).map((p) => ({ ...p, connected: false }));
      this.room.hostId = saved.hostId ?? null;
      if (saved.settings) this.room.settings = { ...this.room.settings, ...saved.settings };
      if (saved.map) this.room.setMap(saved.map, false);
      for (const p of this.room.players) this.room.disconnect(p.id);
    } else {
      const last = store<unknown>('bb_last_map', null);
      if (last) this.room.setMap(last, false);
    }
    save('bb_room', code);
    if (this.stopped) return;
    this.stopSignal = await hostRoom(code, (link, pid) => this.attach(link, pid));
    this.toDisplay('connect');
    this.broadcast();
  }

  stop() {
    this.stopped = true;
    this.stopSignal?.();
    for (const l of this.peers.values()) l.close();
    this.peers.clear();
    this.room?.dispose();
  }

  private broadcast() {
    if (!this.room) return;
    const st = this.room.state();
    save('bb_room_state', { code: st.code, players: st.players, hostId: st.hostId, settings: st.settings, map: st.map });
    for (const l of this.peers.values()) l.emit('room', st);
    this.toDisplay('room', st);
  }

  private toPlayer(id: string, ev: string, ...args: any[]) {
    this.peers.get(id)?.emit(ev, ...args);
  }

  // -------------------------------------------------------------------
  //  Ein Handy ist verbunden
  // -------------------------------------------------------------------
  private attach(link: Link, pid: string) {
    const room = this.room;
    let playerId: string | null = null;
    let regieId: string | null = null;
    const isHost = () => (regieId ? room.isHost(regieId) : !!playerId && room.isHost(playerId));

    // Regie (Host-Laptop) koppeln: per PIN vom Beamer oder mit gespeichertem Schlüssel
    link.on('regie:pair', (data: { pin?: string; token?: string }, ack?: Handler) => {
      const saved = store<{ id: string; token: string } | null>('bb_regie', null);
      const byToken = !!data?.token && !!saved && data.token === saved.token;
      const byPin = !!data?.pin && String(data.pin).trim() === this.pin;
      if (!byToken && !byPin) return ack?.({ ok: false, error: 'Falsche PIN. Sie steht am Beamer.' });
      const cred = byToken && saved ? saved : { id: pid, token: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) };
      save('bb_regie', cred);
      if (this.regieLink && this.regieLink !== link) this.regieLink.close();
      this.regieLink = link;
      regieId = cred.id;
      this.peers.set('regie:' + cred.id, link);
      room.setRegie(cred.id, true);
      ack?.({ ok: true, token: cred.token, state: room.state() });
    });

    link.on('join', (data: { playerId?: string; name: string }, ack?: Handler) => {
      // Die Spieler-ID kommt aus dem Verbindungsaufbau (pid) – dieselbe wie im localStorage des Handys.
      const res = room.join(playerId ?? pid ?? data?.playerId, data?.name);
      if (!res.ok) return ack?.(res);
      playerId = res.player.id;
      const old = this.peers.get(playerId);
      if (old && old !== link) old.close();
      this.peers.set(playerId, link);
      ack?.({ ok: true, playerId, state: room.state() });
    });

    link.on('profile', (data) => playerId && room.profile(playerId, data ?? {}));
    link.on('settings', (data) => isHost() && room.updateSettings(data ?? {}));
    link.on('i', (p: InputPacket) => {
      if (!Array.isArray(p)) return;
      if (regieId) this.toDisplay('i', REGIE_FIGHTER, p);
      else if (playerId) this.toDisplay('i', playerId, p);
    });
    link.on('cmd', (cmd: HostCommand) => {
      if (!isHost() || !cmd) return;
      if (cmd.type === 'kick') this.peers.get(cmd.id)?.close();
      if (room.command(cmd)) this.toDisplay('cmd', cmd);
    });
    link.on('editor:map', (data: { map: unknown; sel: unknown }) => {
      if (!isHost()) return;
      if (room.setMap(data?.map, false)) this.toDisplay('editor:map', { map: room.map, sel: data.sel });
    });
    link.on('editor:commit', () => isHost() && this.broadcast());

    link.on('map:list', async (ack?: Handler) => ack?.(await mapStore.list()));
    link.on('map:save', async (data: { name: string }, ack?: Handler) => {
      if (!isHost()) return ack?.({ ok: false });
      room.map.name = String(data?.name ?? '').trim().slice(0, 40) || room.map.name;
      const r = await mapStore.save(room.map);
      this.broadcast();
      this.toDisplay('map:saved', room.map, r.cloud);
      ack?.({ ok: true, entry: r.entry, cloud: r.cloud });
    });
    link.on('map:load', async (data: { file: string }, ack?: Handler) => {
      if (!isHost()) return ack?.({ ok: false });
      const m = await mapStore.load(String(data?.file ?? ''));
      if (!m) return ack?.({ ok: false });
      room.setMap(m);
      this.toDisplay('editor:map', { map: room.map, sel: null });
      ack?.({ ok: true, map: m });
    });
    link.on('map:delete', async (data: { file: string }, ack?: Handler) => {
      if (!isHost()) return ack?.({ ok: false });
      ack?.({ ok: await mapStore.remove(String(data?.file ?? '')) });
    });
    link.on('ping:rt', (t: number, ack?: Handler) => ack?.(t));

    link.on('disconnect', () => {
      if (regieId && this.regieLink === link) {
        this.regieLink = null;
        this.peers.delete('regie:' + regieId);
        room.setRegie(regieId, false);
      }
      if (playerId && this.peers.get(playerId) === link) {
        this.peers.delete(playerId);
        room.disconnect(playerId);
      }
    });
  }

  // -------------------------------------------------------------------
  //  Meldungen der Beamer-Oberfläche
  // -------------------------------------------------------------------
  phase(phase: Phase, results?: ResultRow[]) {
    this.room?.displayPhase(phase, results);
  }

  status(list: FighterStatus[]) {
    for (const l of this.peers.values()) l.emit('status', list);
  }

  hit(data: { id: string; dmg: number; strong: boolean }) {
    this.toPlayer(data.id, 'hit', data);
  }

  ko(data: { id: string }) {
    this.toPlayer(data.id, 'ko', data);
  }

  /** Editor-Map vom Beamer übernehmen (z. B. nach Laden) */
  setMap(raw: unknown) {
    const m = sanitizeMap(raw);
    if (m) this.room.setMap(m);
  }
}
