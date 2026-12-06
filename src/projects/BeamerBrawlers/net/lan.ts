// =====================================================================
//  Bessere Erreichbarkeit im WLAN.
//  Browser verstecken ihre lokale IP-Adresse hinter Namen wie „abc.local“ (mDNS).
//  Viele Router reichen diese Namensauflösung nicht zwischen WLAN-Geräten weiter –
//  dann finden sich Handy und Beamer nicht. Hat die Seite die Freigabe für Mikrofon
//  (oder Kamera), geben die Browser die echte Adresse heraus. Aufgenommen wird nichts:
//  das Gerät wird sofort wieder geschlossen.
// =====================================================================

export type LanState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'nodevice';

let state: LanState = 'prompt';
const listeners = new Set<(s: LanState) => void>();

function set(s: LanState) {
  state = s;
  for (const fn of listeners) fn(s);
}

export function lanState(): LanState {
  return state;
}

export function onLanState(fn: (s: LanState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function openDevice(): Promise<boolean> {
  for (const c of [{ audio: true }, { video: true }] as MediaStreamConstraints[]) {
    try {
      const s = await navigator.mediaDevices.getUserMedia(c);
      s.getTracks().forEach((t) => t.stop());
      return true;
    } catch (e) {
      const name = (e as DOMException).name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        set('denied');
        return false;
      }
      // NotFoundError → nächstes Gerät probieren
    }
  }
  set('nodevice');
  return false;
}

/** Beim Start: Wurde die Freigabe früher schon erteilt, ohne Nachfrage aktivieren. */
export async function initLan(): Promise<LanState> {
  if (!navigator.mediaDevices?.getUserMedia) {
    set('unsupported');
    return state;
  }
  try {
    const perm = await navigator.permissions?.query({ name: 'microphone' as PermissionName });
    if (perm?.state === 'granted') {
      if (await openDevice()) set('granted');
    } else if (perm?.state === 'denied') set('denied');
    else set('prompt');
  } catch {
    set('prompt'); // Firefox/Safari kennen die Abfrage teils nicht
  }
  return state;
}

/** Nach einem Klick: Freigabe anfragen. */
export async function requestLan(): Promise<LanState> {
  if (state === 'granted' || state === 'unsupported') return state;
  if (await openDevice()) set('granted');
  return state;
}

/** Kurzfassung der Verbindungswege in einer SDP (für die Diagnose). */
export function candSummary(sdp?: string | null): string {
  const set = new Set<string>();
  for (const l of (sdp ?? '').split(/\r?\n/)) {
    if (!l.startsWith('a=candidate')) continue;
    const p = l.split(' ');
    const typ = p[7];
    const addr = p[4] ?? '';
    if (typ === 'host') set.add(addr.endsWith('.local') ? 'lokal-versteckt' : addr.includes(':') ? 'lokal-ipv6' : 'lokal-ip');
    else if (typ === 'srflx') set.add('internet');
    else set.add(typ);
  }
  return [...set].join('+') || 'keine';
}
