import { useEffect, useRef, useState } from 'react'
import '@fontsource/pixelify-sans/400.css'
import '@fontsource/pixelify-sans/700.css'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './common/base.css'
import './play/play.css'

// Beamer Brawlers – React-Hülle. Das Spiel selbst ist reines TypeScript und wird erst beim Öffnen geladen.
//   #beamer-brawlers   → Auswahl: Spiel erstellen / Spiel beitreten
//   #bb-beamer         → Beamer (Raum, Spiel, Start-QR für den Host, QR zum Mitspielen)
//   #bb-regie/CODE     → Regie = Host (wer den Start-QR zuerst scannt): Map, Einstellungen, Start
//   #bb-check          → Beamer-Test (Browser, WebRTC, Bildrate, Ton)
//   #brawler/CODE      → Handy-Controller

const LOADERS = {
    display: () => import('./display/main'),
    regie: () => import('./regie/main'),
    play: () => import('./play/main'),
    check: () => import('./check/main'),
}

export default function BeamerBrawlers({ onBack, onNavigate, onJoinCode, mode = 'menu', code = null }) {
    const ref = useRef(null)
    const backRef = useRef(onBack)
    const joinRef = useRef(onJoinCode)
    const [step, setStep] = useState('start')
    useEffect(() => {
        backRef.current = onBack
        joinRef.current = onJoinCode
    }, [onBack, onJoinCode])

    useEffect(() => {
        const load = LOADERS[mode]
        if (!load) return undefined
        let stop = null
        let cancelled = false
        load().then((m) => {
            if (cancelled || !ref.current) return
            const joinBase = window.location.href.split('#')[0]
            stop = m.start(ref.current, {
                onBack: () => backRef.current?.(),
                code,
                joinBase,
                // Regie: Host-Platz schon vergeben → als Spieler mit diesem Code beitreten
                onPlay: (c) => joinRef.current?.(c, 'brawler'),
            })
        })
        return () => {
            cancelled = true
            stop?.()
        }
    }, [mode, code])

    if (mode === 'menu') {
        const choice = (id, title, text, onClick = null) => (
            <button type="button" className="bb-choice" onClick={onClick ?? (() => onNavigate?.(id))}>
                <span className="px bb-choice-t">{title}</span>
                <span className="tx bb-choice-d">{text}</span>
            </button>
        )
        const create = step === 'create'
        return (
            <div className="bbx">
                <div className="portrait tx" style={{ maxWidth: 560 }}>
                    {create ? (
                        <button type="button" className="bb-back px" onClick={() => setStep('start')}>← ZURÜCK</button>
                    ) : (
                        <button type="button" className="bb-back px" onClick={onBack}>← PARTY GAMES</button>
                    )}
                    <div className="logo" style={{ paddingTop: 8 }}>
                        <span className="px a">BEAMER</span>
                        <span className="px b">BRAWLERS</span>
                    </div>
                    {create ? (
                        <>
                            <h1 className="px" style={{ margin: '12px 0 0', fontSize: 30, lineHeight: 1.1 }}>SPIEL ERSTELLEN</h1>
                            <p className="hint" style={{ fontSize: 16 }}>
                                Der Beamer zeigt einen Start-Code. Wer ihn zuerst scannt, ist Host und steuert das Spiel am Handy.
                            </p>
                            <div className="bb-choices">
                                {choice('bbregie', 'ICH BIN HOST', 'Am Handy: Start-Code am Beamer mit der Kamera scannen – oder hier den Code vom Beamer eingeben.')}
                                {choice('bbbeamer', 'DAS IST DER BEAMER', 'Nur auf dem Beamer/Fernseher öffnen (Smart-Beamer-Browser). Zeigt Spiel und Start-Code – bedienbar mit der Fernbedienung.')}
                            </div>
                        </>
                    ) : (
                        <>
                            <p className="hint" style={{ fontSize: 16, marginTop: 10 }}>
                                Platform-Fighter für die Wand. Der Beamer zeigt das Spiel, die Handys sind die Controller.
                                Alle im selben WLAN (VPN aus).
                            </p>
                            <div className="bb-choices">
                                {choice('', 'SPIEL ERSTELLEN', 'Du bist Host: Map, Regeln und Start am Handy.', () => setStep('create'))}
                                {choice('brawler', 'SPIEL BEITRETEN', 'Code eingeben oder den QR-Code an der Wand scannen.')}
                            </div>
                            <button type="button" className="bb-link tx" onClick={() => onNavigate?.('bbcheck')}>
                                Beamer-Test: läuft das Spiel auf diesem Gerät?
                            </button>
                        </>
                    )}
                </div>
            </div>
        )
    }
    return <div ref={ref} className="bbx" />
}
