import { getApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

/**
 * Firestore wird nur für den Verbindungsaufbau (WebRTC-Signale) und die Maps gebraucht.
 * Zum Testen vor dem Veröffentlichen der Regeln: localStorage.bb_dev_col = 'lobbies'
 * → alles landet in der offenen Hitzkopf-Sammlung (danach wieder löschen).
 */
function devCol(): string | null {
  try {
    return localStorage.getItem('bb_dev_col');
  } catch {
    return null;
  }
}

export const SIGNAL_COL = () => devCol() ?? 'bbSignal';
export const MAP_COL = () => devCol() ?? 'bbMaps';

let ready: Promise<{ db: Firestore; uid: string }> | null = null;

/** Firestore mit anonymem Login (wie bei den anderen Hitzkopf-Spielen). */
export function fire(): Promise<{ db: Firestore; uid: string }> {
  if (!ready) {
    ready = (async () => {
      const app = getApp();
      const auth = getAuth(app);
      await auth.authStateReady();
      if (!auth.currentUser) await signInAnonymously(auth);
      return { db: getFirestore(app), uid: auth.currentUser!.uid };
    })();
    ready.catch(() => (ready = null));
  }
  return ready;
}
