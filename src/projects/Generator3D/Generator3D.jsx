// 3D-Generator (Kachel „Tools“, #3d-generator): halbe Objekte für den Spiegel gestalten und als Druckdatei exportieren.
// Die eigentliche App (three.js, Geometrie) wird erst beim Öffnen geladen.
import { lazy, Suspense } from 'react'

const Studio = lazy(() => import('./ui/Studio.jsx'))

export default function Generator3D({ onBack }) {
    return (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0B0C0F', color: '#A0A6B0', fontFamily: 'Figtree, system-ui, sans-serif' }}>3D-Generator lädt …</div>}>
            <Studio onBack={onBack} />
        </Suspense>
    )
}
