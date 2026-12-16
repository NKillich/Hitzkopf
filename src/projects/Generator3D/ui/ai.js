// KI-Figur über die Firebase-Funktion generator3dShape (Schlüssel bleibt auf dem Server)
import { app } from '../../../firebase.js'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { sanitizeAi } from '../core/aiSpec.js'

export async function askAiShape(prompt) {
    const auth = getAuth(app)
    await auth.authStateReady()
    if (!auth.currentUser) await signInAnonymously(auth)
    try {
        const { data } = await httpsCallable(getFunctions(app), 'generator3dShape', { timeout: 130000 })({ prompt })
        return sanitizeAi(data)
    } catch (e) {
        const code = String(e?.code || '')
        if (code.endsWith('not-found') || code.endsWith('internal') && /not found|404/i.test(e.message)) {
            throw new Error('Die KI-Funktion ist noch nicht veröffentlicht (firebase deploy --only functions:generator3dShape).')
        }
        throw new Error(e?.message || 'Die KI ist gerade nicht erreichbar.')
    }
}
