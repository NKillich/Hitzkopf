import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { fire, SIGNAL_COL } from './firebase';
import { Link } from './link';
import { candSummary } from './lan';

// =====================================================================
//  Verbindungsaufbau Handy ↔ Beamer per WebRTC.
//  Firestore dient nur zum Austausch von Angebot/Antwort (ein Dokument pro Handy).
//  Danach laufen alle Daten direkt im WLAN über einen DataChannel.
//  Dokumente (flach, eine Sammlung):  room_CODE  ·  peer_CODE_SPIELERID
// =====================================================================

// STUN hilft beim Finden der eigenen Adressen; Daten laufen trotzdem direkt (kein Relay).
const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const roomId = (code: string) => `room_${code}`;
const peerId = (code: string, pid: string) => `peer_${code}_${pid}`;

/** Wartet, bis alle Adressen gesammelt sind (oder höchstens `ms`). */
function gathered(pc: RTCPeerConnection, ms = 2500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((res) => {
    const t = setTimeout(res, ms);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(t);
        res();
      }
    });
  });
}

export class SignalError extends Error {
  constructor(
    public kind: 'NOROOM' | 'NOCONN' | 'NOFIRE',
    msg: string,
    /** Kurze Diagnose für die Fehlermeldung (wie weit kam der Verbindungsaufbau?) */
    public detail = '',
  ) {
    super(msg);
  }
}

// ---------------------------------------------------------------------
//  Beamer: Raum anlegen und auf Handys warten
// ---------------------------------------------------------------------
export async function hostRoom(code: string, onLink: (link: Link, pid: string) => void): Promise<() => void> {
  const { db, uid } = await fire();
  const col = SIGNAL_COL();
  const started = Date.now();
  await setDoc(doc(db, col, roomId(code)), { kind: 'bbroom', room: code, hostUid: uid, updated: Date.now() });
  const beat = setInterval(() => {
    void updateDoc(doc(db, col, roomId(code)), { updated: Date.now() }).catch(() => {});
  }, 60_000);

  const handled = new Map<string, number>();
  const pcs = new Set<RTCPeerConnection>();

  const unsub = onSnapshot(query(collection(db, col), where('room', '==', code), where('kind', '==', 'bbpeer')), (snap) => {
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') continue;
      const d = ch.doc.data() as { pid?: string; offer?: string; t?: number; answer?: string };
      if (!d.offer || !d.pid || typeof d.t !== 'number') continue;
      if (d.answer || handled.get(d.pid) === d.t) continue;
      if (d.t < started - 120_000) continue; // uralte Angebote ignorieren
      handled.set(d.pid, d.t);
      void answer(d.pid, d.offer, d.t);
    }
  });

  async function answer(pid: string, offer: string, t: number) {
    const pc = new RTCPeerConnection(ICE);
    pcs.add(pc);
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'closed' || pc.connectionState === 'failed') pcs.delete(pc);
    });
    pc.ondatachannel = (e) => {
      const ch = e.channel;
      const ready = () => onLink(new Link(ch, pc), pid);
      if (ch.readyState === 'open') ready();
      else ch.onopen = ready;
    };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: offer });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      await updateDoc(doc(db, col, peerId(code, pid)), { answer: pc.localDescription!.sdp, answeredT: t, hostCands: candSummary(pc.localDescription!.sdp) });
    } catch (e) {
      console.warn('[Beamer Brawlers] Antwort an Handy fehlgeschlagen', e);
      pc.close();
    }
  }

  return () => {
    unsub();
    clearInterval(beat);
    for (const pc of pcs) pc.close();
  };
}

/** Prüft, ob ein Raumcode frei ist (kein aktiver Beamer in den letzten 6 Stunden). */
export async function roomFree(code: string): Promise<boolean> {
  const { db, uid } = await fire();
  const snap = await getDoc(doc(db, SIGNAL_COL(), roomId(code)));
  if (!snap.exists()) return true;
  const d = snap.data() as { hostUid?: string; updated?: number };
  return d.hostUid === uid || Date.now() - (d.updated ?? 0) > 6 * 3600_000;
}

// ---------------------------------------------------------------------
//  Handy: mit dem Beamer verbinden
// ---------------------------------------------------------------------
export async function joinRoom(code: string, pid: string, timeoutMs = 12_000): Promise<Link> {
  let db, uid;
  try {
    ({ db, uid } = await fire());
  } catch {
    throw new SignalError('NOFIRE', 'Keine Internetverbindung zum Verbindungsaufbau.');
  }
  const col = SIGNAL_COL();
  const room = await getDoc(doc(db, col, roomId(code)));
  const rd = room.data() as { updated?: number } | undefined;
  if (!room.exists() || Date.now() - (rd?.updated ?? 0) > 6 * 3600_000) {
    throw new SignalError('NOROOM', 'Raum nicht gefunden. Code prüfen!');
  }

  const pc = new RTCPeerConnection(ICE);
  const ch = pc.createDataChannel('bb', { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  const t = Date.now();
  const ref = doc(db, col, peerId(code, pid));
  await setDoc(ref, { kind: 'bbpeer', room: code, pid, uid, offer: pc.localDescription!.sdp, t });

  return await new Promise<Link>((resolve, reject) => {
    let done = false;
    const fail = (why: string) => {
      if (done) return;
      done = true;
      unsub();
      const answered = !!pc.remoteDescription;
      const stage = answered ? `wlan-${why === 'timeout' ? pc.iceConnectionState : why}` : 'beamer-antwortet-nicht';
      const phone = candSummary(pc.localDescription?.sdp);
      const beamer = answered ? candSummary(pc.remoteDescription?.sdp) : '–';
      // Diagnose im Signal-Dokument stehen lassen (statt löschen), damit man sie später auslesen kann
      void updateDoc(ref, { fail: { stage, ice: pc.iceConnectionState, phone, beamer, ua: navigator.userAgent.slice(0, 160), at: Date.now() } }).catch(() => {});
      pc.close();
      reject(new SignalError('NOCONN', 'Keine Verbindung zum Beamer im WLAN.', `${stage} · Handy: ${phone} · Beamer: ${beamer}`));
    };
    const timer = setTimeout(() => fail('timeout'), timeoutMs);
    const unsub = onSnapshot(ref, (snap) => {
      const d = snap.data() as { answer?: string; answeredT?: number } | undefined;
      if (!d?.answer || d.answeredT !== t || pc.remoteDescription) return;
      pc.setRemoteDescription({ type: 'answer', sdp: d.answer }).catch(() => fail('sdp'));
    });
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') fail('failed');
    });
    ch.onopen = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsub();
      void deleteDoc(ref).catch(() => {});
      resolve(new Link(ch, pc));
    };
  });
}
