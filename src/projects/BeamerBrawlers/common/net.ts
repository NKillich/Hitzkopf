/** Zufällige Spieler-ID (wird im Handy gespeichert, damit man nach Abbrüchen wieder im selben Slot landet). */
export function newPlayerId(): string {
  const r = () => Math.random().toString(36).slice(2, 8);
  return (r() + r()).slice(0, 12).padEnd(8, '0');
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
