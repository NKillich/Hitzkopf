import { io, type Socket } from 'socket.io-client';

/** Eine Socket-Verbindung zum Spiele-Server (nur WebSocket, automatischer Reconnect). */
export function connect(): Socket {
  return io({
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 300,
    reconnectionDelayMax: 2000,
  });
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function store<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* privater Modus o. ä. */
  }
}
