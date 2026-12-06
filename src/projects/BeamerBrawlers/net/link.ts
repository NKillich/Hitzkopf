/* eslint-disable @typescript-eslint/no-explicit-any */
type Handler = (...args: any[]) => void;

/**
 * Nachrichten über einen WebRTC-DataChannel mit socket.io-ähnlicher API:
 * `emit(event, ...args, ack?)` und `on(event, handler)`. Ist das letzte Argument
 * eine Funktion, bekommt sie die Antwort der Gegenseite.
 */
export class Link {
  private handlers = new Map<string, Set<Handler>>();
  private acks = new Map<number, Handler>();
  private seq = 0;
  private closed = false;

  constructor(
    public ch: RTCDataChannel,
    public pc: RTCPeerConnection,
  ) {
    ch.onmessage = (e) => this.receive(e.data);
    ch.onclose = () => this.down();
    ch.onerror = () => this.down();
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') this.down();
    });
  }

  get open() {
    return !this.closed && this.ch.readyState === 'open';
  }

  on(ev: string, fn: Handler) {
    if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
    this.handlers.get(ev)!.add(fn);
    return this;
  }

  emit(ev: string, ...args: any[]) {
    if (!this.open) return;
    const msg: { e: string; a: any[]; k?: number } = { e: ev, a: args };
    if (typeof args[args.length - 1] === 'function') {
      const ack = args.pop();
      const id = ++this.seq;
      this.acks.set(id, ack);
      msg.k = id;
    }
    try {
      this.ch.send(JSON.stringify(msg));
    } catch {
      this.down();
    }
  }

  close() {
    this.down();
    try {
      this.ch.close();
      this.pc.close();
    } catch {
      /* schon zu */
    }
  }

  /** Wird für jede Nachricht (und 'disconnect') zusätzlich aufgerufen. */
  onAny: ((ev: string, ...args: any[]) => void) | null = null;

  private fire(ev: string, ...args: any[]) {
    this.onAny?.(ev, ...args);
    for (const fn of this.handlers.get(ev) ?? []) {
      try {
        fn(...args);
      } catch (e) {
        console.error(`[Link] Fehler in „${ev}“`, e);
      }
    }
  }

  private down() {
    if (this.closed) return;
    this.closed = true;
    this.fire('disconnect');
  }

  private receive(raw: unknown) {
    let m: { e?: string; a?: any[]; k?: number; r?: number };
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (typeof m.r === 'number') {
      const ack = this.acks.get(m.r);
      this.acks.delete(m.r);
      ack?.(...(m.a ?? []));
      return;
    }
    if (!m.e) return;
    const args = Array.isArray(m.a) ? [...m.a] : [];
    if (typeof m.k === 'number') {
      const k = m.k;
      args.push((...res: any[]) => {
        if (this.open) this.ch.send(JSON.stringify({ r: k, a: res }));
      });
    }
    this.fire(m.e, ...args);
  }
}
