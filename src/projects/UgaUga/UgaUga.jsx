// UGA UGA – Partyspiel an einem Handy: Begriffe nur mit Wörtern aus einer Silbe erklären.
// Design nach Design-Canvas „UGA UGA – App-Gestaltung“. Texte der Oberfläche: nur Wörter mit einer Silbe.
import { useEffect, useRef, useState } from 'react'
import '@fontsource/lilita-one/400.css'
import '@fontsource/rubik/400.css'
import '@fontsource/rubik/500.css'
import '@fontsource/rubik/700.css'
import './UgaUga.css'
import Play from './Play'
import { PACKS, PACK_IDS } from './words'
import {
    TEAM_COLORS, TEAM_NAMES, MAX_TEAMS, MIN_TEAMS, GOALS, TIMES, cleanName, sanitizeSetup, cardsOf, buildDeck,
    rememberPlayed, newGame, rematch, ranking, mostBonked,
} from './ugaLogic'
import { IconBack, IconCheck, IconX, ThemeBtn } from './icons'

const LOGO = `${import.meta.env.BASE_URL}uga-uga/logo.webp`
const K_THEME = 'uga-theme'
const K_SETUP = 'uga_setup_v1'
const K_PLAYED = 'uga_played_v1'

const store = {
    get(k) { try { return localStorage.getItem(k) } catch { return null } },
    set(k, v) { try { localStorage.setItem(k, v) } catch { /* Speichern ist optional */ } },
    json(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback } catch { return fallback } },
}

// Startwert: eigene Wahl, sonst Hell/Dunkel der Startseite
const readTheme = () => store.get(K_THEME) || (store.get('app_theme') === 'light' ? 'light' : 'dark')

function freshDeck(packs) {
    const played = store.json(K_PLAYED, [])
    const { deck, cleared } = buildDeck(cardsOf(PACKS, packs), Array.isArray(played) ? played : [])
    const base = rememberPlayed(Array.isArray(played) ? played : [], [], cleared)
    if (cleared.length) store.set(K_PLAYED, JSON.stringify(base))
    return { deck, base }
}


function Rules({ onClose }) {
    return (
        <div className="ug-sheetbg" onClick={onClose}>
            <div className="ug-sheet" role="dialog" aria-modal="true" aria-labelledby="ug-rules-t" onClick={(e) => e.stopPropagation()}>
                <h2 id="ug-rules-t" className="ug-h1 ug-sheet-t">So geht&apos;s</h2>
                <ol className="ug-rules">
                    <li>Teilt euch in Teams auf.</li>
                    <li>Wer dran ist, sieht das Wort und sagt es dem Team.</li>
                    <li><b>Doch nur ein Laut pro Wort!</b> Für »Mammut«: »Groß Tier, viel Haar, lang Zahn, kalt Zeit.«</li>
                    <li>Team rät&apos;s? Drück rechts: Punkt.</li>
                    <li>Sagt wer ein Wort mit mehr Laut? Dann ruft ihr »UGA!« – drück links, und weg ist&apos;s.</li>
                    <li>Ist die Zeit um, gib&apos;s an das Team nach dir.</li>
                    <li>Hat ein Team das Ziel, ist es Chef im Clan.</li>
                </ol>
                <button type="button" className="ug-b ug-main ug-press" onClick={onClose}>Klar!</button>
            </div>
        </div>
    )
}

export default function UgaUga({ onBack }) {
    const [theme, setTheme] = useState(readTheme)
    const [screen, setScreen] = useState('start')     // start | setup | packs | play | win
    const [setup, setSetup] = useState(() => sanitizeSetup(store.json(K_SETUP, null), PACK_IDS))
    const [game, setGame] = useState(null)
    const [round, setRound] = useState(0)             // neuer Schlüssel für jedes Spiel → Spiel-Screen startet frisch
    const [rules, setRules] = useState(false)
    const basePlayed = useRef([])
    const scrollRef = useRef(null)

    const light = theme === 'light'
    const toggleTheme = () => {
        const t = light ? 'dark' : 'light'
        store.set(K_THEME, t)
        setTheme(t)
    }

    useEffect(() => { store.set(K_SETUP, JSON.stringify(setup)) }, [setup])

    // Gespielte Begriffe laufend merken → auch neue Spiele wiederholen lange nichts
    useEffect(() => {
        if (game?.used.length) store.set(K_PLAYED, JSON.stringify(rememberPlayed(basePlayed.current, game.used)))
    }, [game?.used])

    // Jeder Screen beginnt oben
    useEffect(() => { scrollRef.current?.scrollTo(0, 0) }, [screen])

    const go = (s) => setScreen(s)

    const start = () => {
        const { deck, base } = freshDeck(setup.packs)
        basePlayed.current = base
        setGame(newGame(setup, deck))
        setRound((r) => r + 1)
        go('play')
    }

    const again = () => {
        const { deck, base } = freshDeck(setup.packs)
        basePlayed.current = base
        setGame(rematch(game, deck))
        setRound((r) => r + 1)
        go('play')
    }

    // ── Setup ──
    const setTeam = (i, name) => setSetup((s) => ({ ...s, teams: s.teams.map((t, j) => (j === i ? cleanName(name) : t)) }))
    const addTeam = () => setSetup((s) => (s.teams.length >= MAX_TEAMS ? s : { ...s, teams: [...s.teams, TEAM_NAMES[s.teams.length]] }))
    const dropTeam = (i) => setSetup((s) => (s.teams.length <= MIN_TEAMS ? s : { ...s, teams: s.teams.filter((_, j) => j !== i) }))
    const togglePack = (id) => setSetup((s) => ({ ...s, packs: s.packs.includes(id) ? s.packs.filter((p) => p !== id) : [...s.packs, id] }))

    const chosen = PACKS.filter((p) => setup.packs.includes(p.id))
    const total = chosen.reduce((n, p) => n + p.words.length, 0)

    const top = (step, back) => (
        <div className="ug-top">
            <button type="button" className="ug-b ug-icon" onClick={back} aria-label="Raus"><IconBack /></button>
            <span className="ug-label">SCHRITT {step} / 2</span>
            <ThemeBtn light={light} onToggle={toggleTheme} />
        </div>
    )

    return (
        <div ref={scrollRef} className={`uga${light ? ' light' : ''}${screen === 'win' ? ' ug-onwin' : ''}`}>
            {screen === 'start' && (
                <div className="ug-scr ug-start">
                    <button type="button" className="ug-b ug-icon ug-corner-l" onClick={onBack} aria-label="Raus"><IconBack /></button>
                    <ThemeBtn light={light} onToggle={toggleTheme} className="ug-corner-r" />
                    <div className="ug-logo-wrap">
                        <h1 className="ug-logo-h"><img className="ug-logo" src={LOGO} alt="UGA UGA" width="260" height="255" /></h1>
                    </div>
                    <div className="ug-col">
                        <button type="button" className="ug-b ug-main ug-press" onClick={() => go('setup')}>Los geht&apos;s</button>
                        <button type="button" className="ug-b ug-sec" onClick={() => setRules(true)}>Wie geht&apos;s?</button>
                    </div>
                    <p className="ug-note">Denk dran: Nur ein Wort!</p>
                </div>
            )}

            {screen === 'setup' && (
                <div className="ug-scr">
                    {top(1, () => go('start'))}
                    <h1 className="ug-h1">Wer spielt?</h1>
                    <div className="ug-teams">
                        {setup.teams.map((name, i) => (
                            <label key={i} className="ug-team">
                                <span className="ug-teamnr" style={{ background: TEAM_COLORS[i] }}>{i + 1}</span>
                                <input className="ug-in" value={name} aria-label="Name" placeholder={TEAM_NAMES[i]}
                                    maxLength={18} onChange={(e) => setTeam(i, e.target.value)} />
                                {i >= MIN_TEAMS && (
                                    <button type="button" className="ug-b ug-drop" onClick={() => dropTeam(i)} aria-label="Weg"><IconX size={18} width={2.6} /></button>
                                )}
                            </label>
                        ))}
                        {setup.teams.length < MAX_TEAMS && (
                            <button type="button" className="ug-b ug-add" onClick={addTeam}>+ Noch ein Team</button>
                        )}
                    </div>

                    <h2 className="ug-label ug-sect">ZIEL</h2>
                    <div className="ug-pills">
                        {GOALS.map((v) => (
                            <button key={v} type="button" className={`ug-b ug-pill${setup.goal === v ? ' on' : ''}`} aria-pressed={setup.goal === v}
                                onClick={() => setSetup((s) => ({ ...s, goal: v }))}>{v}</button>
                        ))}
                    </div>
                    <p className="ug-small">15 = kurz · 40 = lang</p>

                    <h2 className="ug-label ug-sect ug-sect2">ZEIT PRO ZUG</h2>
                    <div className="ug-pills">
                        {TIMES.map((v) => (
                            <button key={v} type="button" className={`ug-b ug-pill${setup.time === v ? ' on' : ''}`} aria-pressed={setup.time === v}
                                onClick={() => setSetup((s) => ({ ...s, time: v }))}>{v}<span className="ug-unit"> s</span></button>
                        ))}
                    </div>

                    <div className="ug-grow" />
                    <button type="button" className="ug-b ug-main ug-press ug-main26" onClick={() => go('packs')}>Zu den Packs</button>
                </div>
            )}

            {screen === 'packs' && (
                <div className="ug-scr">
                    {top(2, () => go('setup'))}
                    <h1 className="ug-h1">Was kommt dran?</h1>
                    <p className="ug-sub">Nimm so viel du willst.</p>
                    <div className="ug-packs">
                        {PACKS.map((p) => {
                            const on = setup.packs.includes(p.id)
                            return (
                                <button key={p.id} type="button" className={`ug-b ug-pack${on ? ' on' : ''}`} aria-pressed={on} onClick={() => togglePack(p.id)}>
                                    <span className="ug-packname">{p.name}</span>
                                    <span className="ug-packcount">{p.words.length} Stück</span>
                                    {p.adult && <span className="ug-adult">18+</span>}
                                    {on && <span className="ug-packcheck"><IconCheck /></span>}
                                </button>
                            )
                        })}
                    </div>
                    <div className="ug-grow" />
                    <p className="ug-note ug-summary">
                        {chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'Pack' : 'Packs'} · ${total} Stück` : 'Nimm ein Pack.'}
                    </p>
                    <button type="button" className="ug-b ug-main ug-press" onClick={start} disabled={!chosen.length}>Los geht&apos;s!</button>
                </div>
            )}

            {screen === 'play' && game && (
                <Play key={round} game={game} setGame={setGame} light={light} onToggleTheme={toggleTheme} onWin={() => go('win')} onQuit={() => go('start')} />
            )}

            {screen === 'win' && game && <Win game={game} light={light} onToggle={toggleTheme} onAgain={again} onSetup={() => go('setup')} />}

            {rules && <Rules onClose={() => setRules(false)} />}
        </div>
    )
}

function Win({ game, light, onToggle, onAgain, onSetup }) {
    const rows = ranking(game)
    const champ = game.teams[game.winner] ?? rows[0]
    const bonked = mostBonked(game)
    return (
        <div className="ug-scr ug-win">
            <svg className="ug-winrays" aria-hidden="true" width="560" height="560" viewBox="0 0 560 560" fill="none" stroke="#1E1611" strokeWidth="10" strokeLinecap="round">
                <path d="M280 20v80M280 460v80M20 280h80M460 280h80M96 96l57 57M407 407l57 57M96 464l57-57M407 153l57-57" />
            </svg>
            <ThemeBtn light={light} onToggle={onToggle} className="ug-corner-r ug-onorange" />
            <h1 className="ug-h1 ug-sieg">SIEG!</h1>
            <p className="ug-champ">{champ.name}<br />ist Chef im Clan.</p>
            <div className="ug-board">
                {rows.map((t) => (
                    <div key={t.i} className={`ug-row${t.i === game.winner ? ' top' : ''}`}>
                        <span className="ug-rowname"><span className="ug-dot" style={{ background: t.color }} />{t.name}</span>
                        <span className="ug-rowscore">{t.score}</span>
                    </div>
                ))}
            </div>
            <p className="ug-bonk">{bonked ? `Der Knopf traf ${bonked.name}: ${bonked.bonks} Mal` : 'Der Knopf blieb still.'}</p>
            <div className="ug-grow" />
            <div className="ug-col">
                <button type="button" className="ug-b ug-dark ug-press" onClick={onAgain}>Noch mal!</button>
                <button type="button" className="ug-b ug-outline" onClick={onSetup}>Von vorn</button>
            </div>
        </div>
    )
}
