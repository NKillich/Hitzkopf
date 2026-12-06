import { useEffect, useMemo, useState } from 'react'
import '@fontsource/pixelify-sans/700.css'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/600.css'
import './BeamerBrawlers.css'

// Beamer Brawlers – Infoseite mit Anleitung. Das Spiel selbst braucht einen lokalen Node-Server
// (Ordner beamer-brawlers/) und läuft deshalb nicht direkt auf GitHub Pages.

const REPO = 'https://github.com/NKillich/Hitzkopf'
const CODE_URL = `${REPO}/tree/main/beamer-brawlers`
const README_URL = `${REPO}/blob/main/beamer-brawlers/README.md`
const ZIP_URL = `${REPO}/archive/refs/heads/main.zip`

const PLAYER_COLORS = ['#3D7BFF', '#FF7A1A', '#FFE14D', '#6FF2FF']

// Figuren direkt aus dem Spielordner – neue Figuren erscheinen hier automatisch.
const CHAR_FILES = import.meta.glob('../../../beamer-brawlers/public/assets/characters/*/character.json', { eager: true, import: 'default' })
const ORDER = ['niklas', 'marie', 'tobi', 'jonas', 'lea', 'kai', 'rudi', 'sophie']
const CHARACTERS = Object.values(CHAR_FILES).sort((a, b) => {
    const ia = ORDER.indexOf(a.id), ib = ORDER.indexOf(b.id)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
})

const STEPS = [
    { n: '1', title: 'Laptop an den Beamer', text: 'Spiel auf dem Laptop starten, Beamer-Seite im Vollbild an die Wand werfen. Schwarz = kein Licht.' },
    { n: '2', title: 'Wand nachzeichnen', text: 'Der Host zeichnet am Handy Bilderrahmen und Regale als Plattformen nach – live an der Wand.' },
    { n: '3', title: 'Prügeln!', text: 'Alle scannen den QR-Code, wählen eine Figur und kämpfen. Wer zuletzt noch Leben hat, gewinnt.' }
]

const COMMANDS = [
    { label: 'Code holen (einmalig)', cmd: `git clone ${REPO}.git` },
    { label: 'In den Spielordner', cmd: 'cd Hitzkopf/beamer-brawlers' },
    { label: 'Pakete installieren (einmalig)', cmd: 'npm install' },
    { label: 'Spiel starten', cmd: 'npm run dev' }
]

const MOVES = [
    ['ANGRIFF', 'Schneller Schlag'],
    ['ANGRIFF + hoch', 'Uppercut'],
    ['ANGRIFF + runter', 'Feger am Boden, Stampfer in der Luft'],
    ['ANGRIFF halten', 'Smash-Schlag aufladen'],
    ['SPEZIAL', 'Projektil – je Figur anders'],
    ['SPEZIAL + hoch', 'Recovery nach oben (einmal pro Sprung)'],
    ['Joystick runter', 'Schneller fallen / durch Plattformen fallen']
]

const TIPS = [
    'Trapezkorrektur aus oder vor dem Mappen fertig einstellen – sonst passen die Plattformen nicht mehr.',
    'Am Beamer den Spielmodus (Low Latency) einschalten.',
    'Beamer hoch oder seitlich aufstellen, damit niemand Schatten wirft.',
    'Alle Handys ins selbe WLAN wie der Laptop – Gast-WLANs blockieren oft.',
    'Windows-Firewall beim ersten Start für private Netzwerke erlauben.'
]

function figureUrl(c, color, px) {
    const rows = c?.placeholder?.pixels
    if (!rows || rows.length !== 20) return null
    const pal = c.placeholder.palette ?? {}
    const cv = document.createElement('canvas')
    cv.width = 16 * px
    cv.height = 20 * px
    const ctx = cv.getContext('2d')
    rows.forEach((row, y) => {
        for (let x = 0; x < 16; x++) {
            const ch = row[x]
            if (!ch || ch === '.') continue
            ctx.fillStyle = ch === 'T' ? color : (pal[ch] ?? '#FF00FF')
            ctx.fillRect(x * px, y * px, px, px)
        }
    })
    return cv.toDataURL()
}

function Cmd({ label, cmd }) {
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(cmd)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
        } catch { /* Zwischenablage nicht erlaubt */ }
    }
    return (
        <div className="bbw-cmd">
            <div className="bbw-cmd-label">{label}</div>
            <div className="bbw-cmd-row">
                <code>{cmd}</code>
                <button type="button" className="bbw-copy" onClick={copy} aria-label={`„${cmd}“ kopieren`}>
                    {copied ? 'KOPIERT' : 'KOPIEREN'}
                </button>
            </div>
        </div>
    )
}

export default function BeamerBrawlers({ onBack }) {
    useEffect(() => {
        window.scrollTo(0, 0)
    }, [])

    const figures = useMemo(
        () => CHARACTERS.map((c, i) => ({ id: c.id, name: c.name, archetype: c.archetype, color: PLAYER_COLORS[i % 4], url: figureUrl(c, PLAYER_COLORS[i % 4], 5) })),
        []
    )

    return (
        <div className="bbw">
            <div className="bbw-top">
                <button type="button" className="bbw-back" onClick={onBack} aria-label="Zurück zur Startseite">
                    <svg width="16" height="16" viewBox="0 0 8 8" aria-hidden="true" shapeRendering="crispEdges"><path fill="currentColor" d="M3 0h1v1h-1zM2 1h2v1h-2zM1 2h7v1h-7zM0 3h8v1h-8zM1 4h7v1h-7zM2 5h2v1h-2zM3 6h1v1h-1z" /></svg>
                    PARTY GAMES
                </button>
            </div>

            <header className="bbw-hero">
                <div className="bbw-burst bbw-burst-red" aria-hidden="true" />
                <div className="bbw-burst bbw-burst-yellow" aria-hidden="true" />
                <h1 className="bbw-logo">
                    <span className="bbw-logo-a">BEAMER</span>
                    <span className="bbw-logo-b">BRAWLERS</span>
                </h1>
                <p className="bbw-lead">Platform-Fighter für die Wand: Der Beamer wirft das Spiel an die Wand, echte Bilderrahmen und Regale sind die Plattformen, die Handys sind die Controller.</p>
                <div className="bbw-tags">
                    <span className="bbw-tag bbw-tag-red">2–4 SPIELER</span>
                    <span className="bbw-tag">BEAMER + LAPTOP</span>
                    <span className="bbw-tag">HANDY = CONTROLLER</span>
                </div>
                <div className="bbw-note">
                    <strong>Läuft lokal.</strong> Das Spiel braucht einen Laptop als Server im WLAN – es startet nicht direkt hier auf der Seite.
                    Die Anleitung steht unten.
                </div>
            </header>

            <section className="bbw-section" aria-labelledby="bbw-figs">
                <h2 id="bbw-figs" className="bbw-h2">FIGUREN</h2>
                <div className="bbw-figs">
                    {figures.map(f => (
                        <div key={f.id} className="bbw-fig" style={{ '--c': f.color }}>
                            {f.url && <img src={f.url} width="80" height="100" alt="" />}
                            <span className="bbw-fig-name">{f.name}</span>
                            {f.archetype && <span className="bbw-fig-type">{f.archetype}</span>}
                        </div>
                    ))}
                </div>
            </section>

            <section className="bbw-section" aria-labelledby="bbw-how">
                <h2 id="bbw-how" className="bbw-h2">SO GEHT&apos;S</h2>
                <ol className="bbw-steps">
                    {STEPS.map(s => (
                        <li key={s.n} className="bbw-step">
                            <span className="bbw-step-n">{s.n}</span>
                            <div>
                                <div className="bbw-step-title">{s.title}</div>
                                <p>{s.text}</p>
                            </div>
                        </li>
                    ))}
                </ol>
            </section>

            <section className="bbw-section" aria-labelledby="bbw-start">
                <h2 id="bbw-start" className="bbw-h2">STARTEN</h2>
                <p className="bbw-p">Du brauchst einen Laptop mit <a href="https://nodejs.org" target="_blank" rel="noreferrer">Node.js</a> (Version 20 oder neuer) und Git, einen Beamer und für jeden ein Handy im selben WLAN.</p>
                {COMMANDS.map(c => <Cmd key={c.cmd} {...c} />)}
                <div className="bbw-after">
                    <p className="bbw-p"><span className="bbw-px">BEAMER:</span> Im Laptop-Browser <code>http://localhost:5190/display</code> öffnen, Fenster auf den Beamer ziehen, <b>F</b> = Vollbild, einmal klicken für Ton.</p>
                    <p className="bbw-p"><span className="bbw-px">HANDYS:</span> QR-Code an der Wand mit der Kamera-App scannen. Das erste Handy ist Host: Map zeichnen, Leben einstellen, Start drücken.</p>
                </div>
                <div className="bbw-links">
                    <a className="bbw-btn bbw-btn-main" href={README_URL} target="_blank" rel="noreferrer">ANLEITUNG LESEN</a>
                    <a className="bbw-btn" href={CODE_URL} target="_blank" rel="noreferrer">CODE AUF GITHUB</a>
                    <a className="bbw-btn" href={ZIP_URL}>ALS ZIP LADEN</a>
                </div>
                <p className="bbw-small">Ohne Git: ZIP laden, entpacken, im Ordner <code>beamer-brawlers</code> die letzten beiden Befehle ausführen.</p>
            </section>

            <section className="bbw-section" aria-labelledby="bbw-ctrl">
                <h2 id="bbw-ctrl" className="bbw-h2">STEUERUNG</h2>
                <p className="bbw-p">Links ein Joystick, der dort erscheint, wo der Daumen aufsetzt. Rechts <b>SPRUNG</b>, <b>ANGRIFF</b> und <b>SPEZIAL</b>.</p>
                <dl className="bbw-moves">
                    {MOVES.map(([k, v]) => (
                        <div key={k} className="bbw-move">
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                        </div>
                    ))}
                </dl>
                <p className="bbw-small">Prozent statt Lebensbalken: Je höher die Prozente, desto weiter fliegt man. Wer aus dem Bild fliegt, verliert ein Leben.</p>
            </section>

            <section className="bbw-section" aria-labelledby="bbw-tips">
                <h2 id="bbw-tips" className="bbw-h2">BEAMER-TIPPS</h2>
                <ul className="bbw-tips">
                    {TIPS.map(t => <li key={t}>{t}</li>)}
                </ul>
            </section>

            <footer className="bbw-foot">Eigene Figuren und Grafiken – nur die Spielmechanik ist von klassischen Platform-Fightern inspiriert.</footer>
        </div>
    )
}
