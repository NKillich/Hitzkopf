// Wochenküche (Kachel „Tools“, #wochenkueche, gemeinsame Küche: #wochenkueche/CODE): Wochenplan, Einkaufsliste, Rezepte.
// Die eigentliche App wird erst beim Öffnen geladen.
import { lazy, Suspense } from 'react'

const Kitchen = lazy(() => import('./Kitchen.jsx'))

export default function Wochenkueche({ onBack, joinCode }) {
    return (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#F1F4F2', color: '#16261F', fontFamily: 'system-ui, sans-serif' }}>Wochenküche lädt …</div>}>
            <Kitchen onBack={onBack} joinCode={joinCode} />
        </Suspense>
    )
}
