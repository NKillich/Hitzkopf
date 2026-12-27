// Wochenküche – gemeinsame Küche in Firestore (wird erst geladen, wenn man sie benutzt).
// Ohne Konto: Wer den 10-stelligen Code (oder den Link) hat, sieht und ändert denselben Plan.
// Eigene Firebase-Instanz mit Offline-Speicher: Abhaken klappt auch ohne Netz im Laden und wird später nachgereicht.
import { getApps, initializeApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDocFromServer, setDoc, updateDoc, onSnapshot, deleteField, FieldPath, serverTimestamp } from 'firebase/firestore'
import { firebaseConfig } from '../../firebase.js'

const app = getApps().find((a) => a.name === 'kueche') ?? initializeApp(firebaseConfig, 'kueche')
const auth = getAuth(app)
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
const ref = (code) => doc(db, 'wkHouseholds', code)

async function login() {
    await auth.authStateReady()
    if (!auth.currentUser) await signInAnonymously(auth)
}

export async function create(code, data) {
    await login()
    await setDoc(ref(code), { v: 1, ...data, updatedAt: serverTimestamp() })
}

export async function exists(code) {
    await login()
    return (await getDocFromServer(ref(code))).exists()
}

/** Änderungen aus store.diff schreiben */
export async function push(code, changes) {
    await login()
    const args = changes.flatMap(([path, x]) => [new FieldPath(...path), x === undefined ? deleteField() : x])
    await updateDoc(ref(code), ...args, 'updatedAt', serverTimestamp())
}

/** Abo: onData(daten, vomServer). Gibt sofort eine Abbruch-Funktion zurück. */
export function watch(code, onData, onError) {
    let stop = null, off = false
    login().then(() => {
        if (off) return
        stop = onSnapshot(ref(code), { includeMetadataChanges: true }, (snap) => {
            if (snap.exists()) onData(snap.data(), !snap.metadata.fromCache)
            else if (!snap.metadata.fromCache) onError({ code: 'gone' })
        }, onError)
    }).catch(onError)
    return () => { off = true; stop?.() }
}
