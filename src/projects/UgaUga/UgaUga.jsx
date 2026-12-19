// UGA UGA – Partyspiel an einem Handy: Begriffe nur mit einsilbigen Wörtern erklären.
// Design nach Design-Canvas „UGA UGA – App-Gestaltung“. Die Oberfläche spricht normales Deutsch –
// einsilbig ist nur die Spielregel für die Erklärer.
import { useEffect, useRef, useState } from 'react'
import '@fontsource/lilita-one/400.css'
import '@fontsource/rubik/400.css'
import '@fontsource/rubik/500.css'
import '@fontsource/rubik/700.css'
import './UgaUga.css'
import Play from './Play'
import {
    TEAM_COLORS, TEAM_NAMES, MAX_TEAMS, MIN_TEAMS, GOALS, TIMES, LIST_NAME_MAX, cleanName, sanitizeSetup, cardsOf,
    buildDeck, rememberPlayed, newGame, rematch, ranking, mostBonked, parseList, estimateCards,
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

function freshDeck(packs, chosen) {
    const played = store.json(K_PLAYED, [])
    const list = Array.isArray(played) ? played : []
    const { deck, cleared } = buildDeck(cardsOf(packs, chosen), list)
    const base = rememberPlayed(list, [], cleared)
    if (cleared.length) store.set(K_PLAYED, JSON.stringify(base))
    return { deck, base }
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

function Rules({ onClose }) {
    return (
        <div className="ug-sheetbg" onClick={onClose}>
            <div className="ug-sheet" role="dialog" aria-modal="true" aria-labelledby="ug-rules-t" onClick={(e) => e.stopPropagation()}>
                <h2 id="ug-rules-t" className="ug-h1 ug-sheet-t">So geht&apos;s</h2>
                <ol className="ug-rules">
                    <li>Teilt euch in 2 bis 4 Teams auf. Ein Handy reicht.</li>
                    <li>Wer dran ist, erklärt dem eigenen Team den Begriff auf der Karte.</li>
                    <li><b>Erlaubt sind nur einsilbige Wörter!</b> Für »Mammut«: »Groß, Tier, Fell, kalt, Zahn.«</li>
                    <li>Erraten? Rechts auf das Häkchen tippen – ein Punkt.</li>
                    <li>Die anderen Teams passen auf: Fällt ein Wort mit mehr als einer Silbe, ruft »UGA!«. Dann links tippen, die Karte ist weg.</li>
                    <li>Ist die Zeit um, geht das Handy an das nächste Team. Eine Runde ist vorbei, wenn jedes Team einmal dran war.</li>
                    <li>Erreicht ein Team das Ziel, wird die Runde zu Ende gespielt. Dann gewinnt die höchste Punktzahl. Liegen die Ersten gleichauf, spielen nur sie noch eine Runde (Stechen).</li>
                </ol>
                <button type="button" className="ug-b ug-main ug-press" onClick={onClose}>Alles klar</button>
            </div>
        </div>
    )
}

// Eigene Liste einfügen: gilt nur, solange UGA UGA offen ist (wird nicht gespeichert)
function ListSheet({ onAdd, onClose }) {
    const [name, setName] = useState('')
    const [text, setText] = useState('')
    const words = parseList(text)
    const add = () => {
        if (!words.length) return
        onAdd(name.replace(/\s+/g, ' ').trim() || 'Eigene Liste', words)
    }
    return (
        <div className="ug-sheetbg" onClick={onClose}>
            <div className="ug-sheet" role="dialog" aria-modal="true" aria-labelledby="ug-list-t" onClick={(e) => e.stopPropagation()}>
                <h2 id="ug-list-t" className="ug-h1 ug-sheet-t">Eigene Liste</h2>
                <p className="ug-sub">Ein Begriff pro Zeile oder mit Komma getrennt. Die Liste gilt nur für diese Sitzung und wird nicht gespeichert.</p>
                <label className="ug-field">
                    <span className="ug-label">NAME DER KATEGORIE</span>
                    <input className="ug-in ug-box" value={name} maxLength={LIST_NAME_MAX} placeholder="z. B. Unsere Firma"
                        onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="ug-field">
                    <span className="ug-label">BEGRIFFE</span>
                    <textarea className="ug-in ug-box ug-area" value={text} rows={7} placeholder={'Kaffeeküche\nChef\nBetriebsausflug'}
                        onChange={(e) => setText(e.target.value)} />
                </label>
                <p className="ug-small">{words.length ? `${count(words.length, 'Begriff', 'Begriffe')} erkannt` : 'Noch keine Begriffe erkannt.'}</p>
                <div className="ug-col ug-sheetbtns">
                    <button type="button" className="ug-b ug-main ug-press" onClick={add} disabled={!words.length}>Hinzufügen</button>
                    <button type="button" className="ug-b ug-sec" onClick={onClose}>Abbrechen</button>
                </div>
            </div>
        </div>
    )
}

export default function UgaUga({ onBack }) {
    const [theme, setTheme] = useState(readTheme)
    const [screen, setScreen] = useState('start')     // start | setup | packs | play | win
    const [packs, setPacks] = useState(null)          // feste Kategorien (werden erst beim Öffnen geladen)
    const [custom, setCustom] = useState([])          // eigene Listen dieser Sitzung
    const [setup, setSetup] = useState(() => store.json(K_SETUP, null))
    const [game, setGame] = useState(null)
    const [round, setRound] = useState(0)             // neuer Schlüssel für jedes Spiel → Spiel-Screen startet frisch
    const [sheet, setSheet] = useState(null)          // rules | list
    const basePlayed = useRef([])
    const scrollRef = useRef(null)
    const customId = useRef(0)

    const light = theme === 'light'
    const toggleTheme = () => {
        const t = light ? 'dark' : 'light'
        store.set(K_THEME, t)
        setTheme(t)
    }

    // Begriffe nachladen; danach das gespeicherte Setup gegen die echten Kategorien prüfen
    useEffect(() => {
        let alive = true
        import('./words').then(({ PACKS, PACK_IDS }) => {
            if (!alive) return
            setPacks(PACKS)
            setSetup((s) => sanitizeSetup(s, PACK_IDS))
        })
        return () => { alive = false }
    }, [])

    // Nur feste Kategorien merken – eigene Listen gibt es nach dem Neuladen nicht mehr
    useEffect(() => {
        if (packs) store.set(K_SETUP, JSON.stringify({ ...setup, packs: setup.packs.filter((id) => packs.some((p) => p.id === id)) }))
    }, [setup, packs])

    // Gespielte Begriffe laufend merken → auch neue Spiele wiederholen lange nichts
    useEffect(() => {
        if (game?.used.length) store.set(K_PLAYED, JSON.stringify(rememberPlayed(basePlayed.current, game.used)))
    }, [game?.used])

    // Jeder Screen beginnt oben
    useEffect(() => { scrollRef.current?.scrollTo(0, 0) }, [screen])

    const go = (s) => setScreen(s)
    const allPacks = [...(packs || []), ...custom]

    const start = () => {
        const { deck, base } = freshDeck(allPacks, setup.packs)
        basePlayed.current = base
        setGame(newGame(setup, deck))
        setRound((r) => r + 1)
        go('play')
    }

    const again = () => {
        const { deck, base } = freshDeck(allPacks, setup.packs)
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

    const addList = (name, words) => {
        customId.current += 1
        const id = `eigen${customId.current}`
        setCustom((c) => [...c, { id, name, tag: name.toLocaleUpperCase('de'), custom: true, words }])
        setSetup((s) => ({ ...s, packs: [...s.packs, id] }))
        setSheet(null)
    }
    const dropList = (id) => {
        setCustom((c) => c.filter((p) => p.id !== id))
        setSetup((s) => ({ ...s, packs: s.packs.filter((p) => p !== id) }))
    }

    if (!setup || !packs) return <div className={`uga${light ? ' light' : ''}`} />

    const chosen = allPacks.filter((p) => setup.packs.includes(p.id))
    const total = cardsOf(allPacks, setup.packs).length
    const need = estimateCards(setup)

    const top = (step, back) => (
        <div className="ug-top">
            <button type="button" className="ug-b ug-icon" onClick={back} aria-label="Zurück"><IconBack /></button>
            <span className="ug-label">SCHRITT {step} / 2</span>
            <ThemeBtn light={light} onToggle={toggleTheme} />
        </div>
    )

    return (
        <div ref={scrollRef} className={`uga${light ? ' light' : ''}${screen === 'win' ? ' ug-onwin' : ''}`}>
            {screen === 'start' && (
                <div className="ug-scr ug-start">
                    <button type="button" className="ug-b ug-icon ug-corner-l" onClick={onBack} aria-label="Zurück"><IconBack /></button>
                    <ThemeBtn light={light} onToggle={toggleTheme} className="ug-corner-r" />
                    <div className="ug-logo-wrap">
                        <h1 className="ug-logo-h"><img className="ug-logo" src={LOGO} alt="UGA UGA" width="260" height="255" /></h1>
                    </div>
                    <div className="ug-col">
                        <button type="button" className="ug-b ug-main ug-press" onClick={() => go('setup')}>Los geht&apos;s</button>
                        <button type="button" className="ug-b ug-sec" onClick={() => setSheet('rules')}>Wie geht&apos;s?</button>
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
                                <input className="ug-in" value={name} aria-label="Teamname" placeholder={TEAM_NAMES[i]}
                                    maxLength={18} onChange={(e) => setTeam(i, e.target.value)} />
                                {i >= MIN_TEAMS && (
                                    <button type="button" className="ug-b ug-drop" onClick={() => dropTeam(i)} aria-label="Team entfernen"><IconX size={18} width={2.6} /></button>
                                )}
                            </label>
                        ))}
                        {setup.teams.length < MAX_TEAMS && (
                            <button type="button" className="ug-b ug-add" onClick={addTeam}>+ Team hinzufügen</button>
                        )}
                    </div>

                    <h2 className="ug-label ug-sect">ZIELPUNKTE</h2>
                    <div className="ug-pills">
                        {GOALS.map((v) => (
                            <button key={v} type="button" className={`ug-b ug-pill${setup.goal === v ? ' on' : ''}`} aria-pressed={setup.goal === v}
                                onClick={() => setSetup((s) => ({ ...s, goal: v }))}>{v}</button>
                        ))}
                    </div>
                    <p className="ug-small">15 = kurze Runde · 40 = ganzer Abend</p>

                    <h2 className="ug-label ug-sect ug-sect2">ZEIT PRO TEAM-ZUG</h2>
                    <div className="ug-pills">
                        {TIMES.map((v) => (
                            <button key={v} type="button" className={`ug-b ug-pill${setup.time === v ? ' on' : ''}`} aria-pressed={setup.time === v}
                                onClick={() => setSetup((s) => ({ ...s, time: v }))}>{v}<span className="ug-unit"> s</span></button>
                        ))}
                    </div>

                    <div className="ug-grow" />
                    <button type="button" className="ug-b ug-main ug-press ug-main26" onClick={() => go('packs')}>Los geht&apos;s!</button>
                </div>
            )}

            {screen === 'packs' && (
                <div className="ug-scr ug-packscr">
                    {top(2, () => go('setup'))}
                    <h1 className="ug-h1">Welche Kategorien?</h1>
                    <p className="ug-sub">Du kannst mehrere kombinieren.</p>
                    <div className="ug-packs">
                        {allPacks.map((p) => {
                            const on = setup.packs.includes(p.id)
                            return (
                                <div key={p.id} className="ug-packwrap">
                                    <button type="button" className={`ug-b ug-pack${on ? ' on' : ''}`} aria-pressed={on} onClick={() => togglePack(p.id)}>
                                        <span className="ug-packname">{p.name}</span>
                                        <span className="ug-packcount">{count(p.words.length, 'Begriff', 'Begriffe')}</span>
                                        {on && <span className="ug-packcheck"><IconCheck /></span>}
                                    </button>
                                    {p.custom && (
                                        <>
                                            <span className="ug-ownbadge">Eigene</span>
                                            <button type="button" className="ug-b ug-packdrop" onClick={() => dropList(p.id)} aria-label={`${p.name} entfernen`}>
                                                <IconX size={14} width={3} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            )
                        })}
                        <button type="button" className="ug-b ug-pack ug-packadd" onClick={() => setSheet('list')}>
                            <span className="ug-packname">+ Eigene Liste</span>
                            <span className="ug-packcount">Begriffe einfügen</span>
                        </button>
                    </div>
                    <div className="ug-grow" />
                    <div className="ug-packfoot">
                        {chosen.length > 0 && total < need && (
                            <p className="ug-warn">Für dieses Spiel könnten die Begriffe knapp werden – nimm noch eine Kategorie dazu.</p>
                        )}
                        <p className="ug-note ug-summary">
                            {chosen.length ? `${count(chosen.length, 'Pack', 'Packs')} · ${total} Begriffe im Stapel` : 'Wähle mindestens eine Kategorie.'}
                        </p>
                        <button type="button" className="ug-b ug-main ug-press" onClick={start} disabled={!chosen.length}>Los geht&apos;s!</button>
                    </div>
                </div>
            )}

            {screen === 'play' && game && (
                <Play key={round} game={game} setGame={setGame} light={light} onToggleTheme={toggleTheme} onWin={() => go('win')} onQuit={() => go('start')} />
            )}

            {screen === 'win' && game && <Win game={game} light={light} onToggle={toggleTheme} onAgain={again} onSetup={() => go('setup')} />}

            {sheet === 'rules' && <Rules onClose={() => setSheet(null)} />}
            {sheet === 'list' && <ListSheet onAdd={addList} onClose={() => setSheet(null)} />}
        </div>
    )
}

function winLine(game, champ) {
    if (game.hadTiebreak) return `${champ.name} hat das Stechen gewonnen.`
    const others = game.teams.filter((t, i) => i !== game.winner && t.score >= game.goal).map((t) => t.name)
    if (others.length) {
        const names = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} und ${others.at(-1)}`
        return `${names} ${others.length === 1 ? 'hat' : 'haben'} das Ziel auch erreicht – ${champ.name} hat mehr Punkte.`
    }
    const bonked = mostBonked(game)
    if (!bonked) return 'Niemand hat den Buzzer ausgelöst.'
    return `${bonked.name} hat den Buzzer ${bonked.bonks === 1 ? 'einmal' : `${bonked.bonks}-mal`} ausgelöst.`
}

function Win({ game, light, onToggle, onAgain, onSetup }) {
    const rows = ranking(game)
    const champ = game.teams[game.winner] ?? rows[0]
    return (
        <div className="ug-scr ug-win">
            <svg className="ug-winrays" aria-hidden="true" width="560" height="560" viewBox="0 0 560 560" fill="none" stroke="#1E1611" strokeWidth="10" strokeLinecap="round">
                <path d="M280 20v80M280 460v80M20 280h80M460 280h80M96 96l57 57M407 407l57 57M96 464l57-57M407 153l57-57" />
            </svg>
            <ThemeBtn light={light} onToggle={onToggle} className="ug-corner-r ug-onorange" />
            <h1 className="ug-h1 ug-sieg">SIEG!</h1>
            <p className="ug-champ">{champ.name}<br />ist Chef im Clan.</p>
            <div className="ug-board">
                {rows.map((t, k) => (
                    <div key={t.i} className={`ug-row${t.i === game.winner ? ' top' : ''}`}>
                        <span className="ug-rowname">
                            <span className="ug-rowplace">{k + 1}</span>
                            <span className="ug-dot" style={{ background: t.color }} />{t.name}
                        </span>
                        <span className="ug-rowright">
                            {t.score >= game.goal && <span className="ug-goalbadge ug-static">Ziel</span>}
                            <span className="ug-rowscore">{t.score}</span>
                        </span>
                    </div>
                ))}
            </div>
            <p className="ug-bonk">{winLine(game, champ)}</p>
            <div className="ug-grow" />
            <div className="ug-col">
                <button type="button" className="ug-b ug-dark ug-press" onClick={onAgain}>Revanche</button>
                <button type="button" className="ug-b ug-outline" onClick={onSetup}>Neues Spiel</button>
            </div>
        </div>
    )
}
