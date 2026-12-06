/* eslint-disable @typescript-eslint/no-explicit-any */
import { joinRoom, SignalError } from './signal';
import type { Link } from './link';

type Handler = (...args: any[]) => void;

/**
 * Verbindung des Handys zum Beamer. Hält die Handler über Neuverbindungen hinweg
 * (gleiche API wie vorher socket.io: on/emit/connected).
 * Events: 'connect', 'disconnect', 'connect_error' (SignalError) + alle Nachrichten vom Beamer.
 */
export class PeerClient {
  private handlers = new Map<string, Set<Handler>>();
  private link: Link | null = null;
  private code: string | null = null;
  private retryTimer = 0;
  private attempt = 0;
  private stopped = false;
  connecting = false;

  constructor(public pid: string) {}

  get connected() {
    return !!this.link?.open;
  }

  on(ev: string, fn: Handler) {
    if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
    this.handlers.get(ev)!.add(fn);
    return this;
  }

  emit(ev: string, ...args: any[]) {
    this.link?.emit(ev, ...args);
  }

  /** Mit einem Raum verbinden (bricht eine bestehende Verbindung ab). */
  connect(code: string) {
    this.stopped = false;
    if (this.code === code && (this.connected || this.connecting)) return;
    this.code = code;
    this.link?.close();
    this.link = null;
    this.attempt = 0;
    void this.tryConnect();
  }

  close() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.link?.close();
    this.link = null;
  }

  private fire(ev: string, ...args: any[]) {
    for (const fn of this.handlers.get(ev) ?? []) fn(...args);
  }

  private async tryConnect() {
    const code = this.code;
    if (!code || this.stopped) return;
    this.connecting = true;
    try {
      const link = await joinRoom(code, this.pid);
      if (this.stopped || code !== this.code) {
        link.close();
        return;
      }
      this.link = link;
      this.attempt = 0;
      this.connecting = false;
      // Alle Nachrichten an die registrierten Handler weiterreichen
      link.onAny = (ev: string, ...a: any[]) => {
        if (ev === 'disconnect') this.onDown(link);
        else this.fire(ev, ...a);
      };
      this.fire('connect');
    } catch (e) {
      this.connecting = false;
      const err = e instanceof SignalError ? e : new SignalError('NOCONN', 'Verbindung fehlgeschlagen.');
      this.fire('connect_error', err);
      // Nur bei Neuverbindungen still weiterprobieren
      if (err.kind !== 'NOROOM' && this.attempt > 0) this.scheduleRetry();
    }
  }

  private onDown(link: Link) {
    if (this.link !== link) return;
    this.link = null;
    this.fire('disconnect');
    this.attempt = 1;
    this.scheduleRetry();
  }

  private scheduleRetry() {
    if (this.stopped) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      this.attempt++;
      void this.tryConnect();
    }, Math.min(5000, 800 + this.attempt * 700));
  }
}
