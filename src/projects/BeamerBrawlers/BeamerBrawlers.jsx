import { useEffect, useRef } from 'react'
import '@fontsource/pixelify-sans/400.css'
import '@fontsource/pixelify-sans/700.css'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './common/base.css'
import './play/play.css'

// Beamer Brawlers – React-Hülle. Das Spiel selbst ist reines TypeScript und wird erst beim Öffnen geladen.
//   #beamer-brawlers   → Auswahl: Beamer / Regie / Mitspielen
//   #bb-beamer         → Beamer (Raum, Spiel, QR-Code)
//   #bb-regie          → Regie am Laptop (Host: Map, Einstellungen, Start)
//   #brawler/CODE      → Handy-Controller

const LOADERS = {
    display: () => import('./display/main'),
    regie: () => import('./regie/main'),
    play: () => import('./play/main'),
}

export default function BeamerBrawlers({ onBack, onNavigate, mode = 'menu', code = null }) {
    const ref = useRef(null)
    const backRef = useRef(onBack)
    useEffect(() => {
        backRef.current = onBack
    }, [onBack])

    useEffect(() => {
        const load = LOADERS[mode]
        if (!load) return undefined
        let stop = null
        let cancelled = false
        load().then((m) => {
            if (cancelled || !ref.current) return
            const joinBase = window.location.href.split('#')[0]
            stop = m.start(ref.current, { onBack: () => backRef.current?.(), code, joinBase })
        })
        return () => {
            cancelled = true
            stop?.()
        }
    }, [mode, code])

    if (mode === 'menu') {
        const choice = (id, title, text) => (
            <button type="button" className="bb-choice" onClick={() => onNavigate?.(id)}>
                <span className="px bb-choice-t">{title}</span>
                <span className="tx bb-choice-d">{text}</span>
            </button>
        )
        return (
            <div className="bbx">
                <div className="portrait tx" style={{ maxWidth: 560 }}>
                    <button type="button" className="bb-back px" onClick={onBack}>← PARTY GAMES</button>
                    <div className="logo" style={{ paddingTop: 8 }}>
                        <span className="px a">BEAMER</span>
                        <span className="px b">BRAWLERS</span>
                    </div>
                    <p className="hint" style={{ fontSize: 16, marginTop: 10 }}>
                        Platform-Fighter für die Wand. Ein Rechner am Beamer zeigt das Spiel, ein Laptop führt Regie,
                        die Handys sind die Controller. Alle im selben WLAN (VPN aus).
                    </p>
                    <div className="bb-choices">
                        {choice('brawler', 'MITSPIELEN', 'Am Handy: Raumcode eingeben oder QR-Code an der Wand scannen.')}
                        {choice('bbbeamer', 'BEAMER', 'Am Rechner, der am Beamer hängt. Zeigt Spiel, QR-Code und Regie-PIN.')}
                        {choice('bbregie', 'REGIE', 'Am Laptop: Map bauen, Einstellungen, Start. Mit der PIN vom Beamer koppeln.')}
                    </div>
                </div>
            </div>
        )
    }

    return <div ref={ref} className="bbx" />
}
