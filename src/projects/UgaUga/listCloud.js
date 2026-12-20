// Kurz & Knapp – eigene Listen in Firestore (wird erst bei Bedarf geladen).
// Ohne Konto: Besitzer ist die anonyme Geräte-ID. Jede Liste hat einen Code, mit dem man sie auf
// anderen Handys lädt – fremde Listen erscheinen nie von selbst, damit niemand die Kategorien zumüllt.
// Ändern darf nur das Gerät, das die Liste erstellt hat; löschen außerdem der Admin (Google-Login des Identify Studios).
import { getApps, initializeApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import {
    getFirestore, doc, getDoc, getDocs, collection, query, orderBy, limit, writeBatch, serverTimestamp, arrayUnion, arrayRemove, deleteDoc, updateDoc,
} from 'firebase/firestore'
import { app, firebaseConfig } from '../../firebase.js'
import { CODE_CHARS, CODE_LEN, MAX_OWN_LISTS, cleanCode } from './ugaLogic'

const ADMIN_UID = 'yADmp1vfE4PrPkoAyrr13dSJMoX2'   // steht auch in firestore.rules (isStudioAdmin)
const LISTS = 'ugaLists'
const OWNERS = 'ugaListOwners'

const db = getFirestore(app)
const auth = getAuth(app)

async function uid() {
    await auth.authStateReady()
    if (!auth.currentUser) await signInAnonymously(auth)
    return auth.currentUser.uid
}

// Studio-Instanz nur lesen: ist hier der Admin per Google angemeldet?
let studio = null
function studioApp() {
    if (!studio) studio = getApps().find((a) => a.name === 'studio') ?? initializeApp(firebaseConfig, 'studio')
    return studio
}
export async function isAdmin() {
    try {
        const a = getAuth(studioApp())
        await a.authStateReady()
        return a.currentUser?.uid === ADMIN_UID
    } catch { return false }
}

const fromDoc = (snap, me) => {
    const d = snap.data()
    return {
        code: snap.id, name: String(d.name || ''), creator: String(d.creator || ''),
        words: Array.isArray(d.words) ? d.words.filter((w) => typeof w === 'string') : [],
        mine: !!me && d.owner === me,
    }
}

/** Eigene Listen dieses Geräts (Codes stehen im Besitzer-Dokument; gelöschte werden aufgeräumt) */
export async function myLists() {
    const me = await uid()
    const own = await getDoc(doc(db, OWNERS, me))
    const codes = own.exists() && Array.isArray(own.data().codes) ? own.data().codes : []
    const snaps = await Promise.all(codes.map((c) => getDoc(doc(db, LISTS, c))))
    const gone = codes.filter((_, i) => !snaps[i].exists())
    if (gone.length) {
        const b = writeBatch(db)
        b.set(doc(db, OWNERS, me), { codes: arrayRemove(...gone) }, { merge: true })
        await b.commit().catch(() => {})
    }
    return snaps.filter((s) => s.exists()).map((s) => fromDoc(s, me))
}

/** Liste per Code laden (null = gibt es nicht) */
export async function loadList(code) {
    const me = await uid()
    const c = cleanCode(code)
    if (c.length !== CODE_LEN) return null
    const snap = await getDoc(doc(db, LISTS, c))
    return snap.exists() ? fromDoc(snap, me) : null
}

function newCode() {
    const r = crypto.getRandomValues(new Uint32Array(CODE_LEN))
    return Array.from(r, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('')
}

/** Neue Liste speichern → { code, … } */
export async function createList({ name, creator, words }) {
    const me = await uid()
    const own = await getDoc(doc(db, OWNERS, me))
    const codes = own.exists() && Array.isArray(own.data().codes) ? own.data().codes : []
    if (codes.length >= MAX_OWN_LISTS) {
        const e = new Error('limit'); e.code = 'uga/limit'; throw e
    }
    let code = newCode()
    for (let i = 0; i < 5 && (await getDoc(doc(db, LISTS, code))).exists(); i++) code = newCode()
    const b = writeBatch(db)
    b.set(doc(db, LISTS, code), { name, creator, words, owner: me, createdAt: serverTimestamp() })
    b.set(doc(db, OWNERS, me), { codes: arrayUnion(code) }, { merge: true })
    await b.commit()
    return { code, name, creator, words, mine: true }
}

/** Eigene Liste ändern (Code und Besitzer bleiben) */
export async function updateList(code, { name, creator, words }) {
    await uid()
    await updateDoc(doc(db, LISTS, code), { name, creator, words, updatedAt: serverTimestamp() })
    return { code, name, creator, words, mine: true }
}

/** Eigene Liste löschen (oder als Admin jede) */
export async function deleteList(code, { admin = false } = {}) {
    if (admin) {
        await deleteDoc(doc(getFirestore(studioApp()), LISTS, code))
        return
    }
    const me = await uid()
    const b = writeBatch(db)
    b.delete(doc(db, LISTS, code))
    b.set(doc(db, OWNERS, me), { codes: arrayRemove(code) }, { merge: true })
    await b.commit()
}

/** Admin: alle Listen (neueste zuerst) */
export async function allLists() {
    const snaps = await getDocs(query(collection(getFirestore(studioApp()), LISTS), orderBy('createdAt', 'desc'), limit(300)))
    return snaps.docs.map((s) => fromDoc(s, null))
}
