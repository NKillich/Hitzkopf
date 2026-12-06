import { useEffect, useRef, useState } from 'react'
import '@fontsource/pixelify-sans/400.css'
import '@fontsource/pixelify-sans/700.css'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './common/base.css'
import './play/play.css'

// Beamer Brawlers – React-Hülle. Das Spiel selbst ist reines TypeScript (display/ = Beamer, play/ = Handy)
// und wird erst beim Öffnen geladen (eigener Bundle-Teil).
//   #beamer-brawlers        → Beamer-Ansicht (Raum mit QR-Code)
//   #brawler/CODE           → Handy (Beitreten, Controller, Map-Editor)

const isSmallScreen = () => window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px)').matches

export default function BeamerBrawlers({ onBack, onPlay, mode = 'display', code = null }) {
    const ref = useRef(null)
    const backRef = useRef(onBack)
    useEffect(() => {
        backRef.current = onBack
    }, [onBack])
    const [asDisplay, setAsDisplay] = useState(() => mode !== 'display' || !isSmallScreen())

    useEffect(() => {
        if (mode === 'display' && !asDisplay) return undefined
        let stop = null
        let cancelled = false
        const load = mode === 'play' ? import('./play/main') : import('./display/main')
        load.then((m) => {
            if (cancelled || !ref.current) return
            const joinBase = window.location.href.split('#')[0]
            stop = m.start(ref.current, { onBack: () => backRef.current?.(), code, joinBase })
        })
        return () => {
            cancelled = true
            stop?.()
        }
    }, [mode, code, asDisplay])

    if (mode === 'display' && !asDisplay) {
        return (
            <div className="bbx">
                <div className="portrait tx">
                    <button type="button" className="bb-back px" onClick={onBack}>← PARTY GAMES</button>
                    <div className="logo" style={{ paddingTop: 8 }}>
                        <span className="px a">BEAMER</span>
                        <span className="px b">BRAWLERS</span>
                    </div>
                    <p className="hint" style={{ fontSize: 16, marginTop: 12 }}>
                        Platform-Fighter für die Wand: Ein Laptop am Beamer zeigt das Spiel, eure Handys sind die Controller.
                        Alle im selben WLAN.
                    </p>
                    <div className="grow" />
                    <button type="button" className="btn-main" onClick={onPlay}>
                        <span>Mitspielen</span>
                    </button>
                    <button type="button" className="btn-sec" onClick={() => setAsDisplay(true)}>
                        Dieses Gerät ist der Beamer
                    </button>
                </div>
            </div>
        )
    }

    return <div ref={ref} className="bbx" />
}
