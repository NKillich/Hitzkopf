// Diagnose: listet die Signal-Dokumente von Beamer Brawlers (bbSignal) – nur lesen.
import { initializeApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { getFirestore, collection, getDocs } from 'firebase/firestore'
const firebaseConfig = {
    apiKey: 'AIzaSyBQ7c9JkZ3zWlyIjZLl1O1sJJOrKfYJbmA', authDomain: 'hitzkopf-f0ea6.firebaseapp.com',
    projectId: 'hitzkopf-f0ea6', appId: '1:828164655874:web:1cab759bdb03bfb736101b'
}

const app = initializeApp(firebaseConfig)
await signInAnonymously(getAuth(app))
const snap = await getDocs(collection(getFirestore(app), 'bbSignal'))
for (const d of snap.docs) {
  const x = d.data()
  const cands = (sdp) => (sdp ?? '').split('\n').filter(l => l.startsWith('a=candidate')).map(l => { const p = l.split(' '); return `${p[7]}:${p[4]}` })
  console.log(d.id, JSON.stringify({ kind: x.kind, updated: x.updated && new Date(x.updated).toLocaleString('de-DE'), t: x.t && new Date(x.t).toLocaleString('de-DE'), hasAnswer: !!x.answer, hostCands: x.hostCands, fail: x.fail, offerCands: cands(x.offer), answerCands: cands(x.answer) }))
}
// Mit --clean werden alle Signal-Dokumente gelöscht (nur wenn kein Spiel läuft!)
if (process.argv.includes('--clean')) {
  const { deleteDoc } = await import('firebase/firestore')
  for (const d of snap.docs) await deleteDoc(d.ref)
  console.log(`${snap.size} Dokumente gelöscht.`)
}
process.exit(0)
