// UGA UGA – Partyspiel an einem Handy: Begriffe nur mit einsilbigen Wörtern erklären.
// Design nach Design-Canvas „UGA UGA – App-Gestaltung“. Die Oberfläche spricht normales Deutsch –
// einsilbig ist nur die Spielregel für die Erklärer.
import { useCallback, useEffect, useRef, useState } from 'react'
import '@fontsource/lilita-one/400.css'
import '@fontsource/rubik/400.css'
import '@fontsource/rubik/500.css'
import '@fontsource/rubik/700.css'
import './UgaUga.css'
import Play from './Play'
import {
    TEAM_COLORS, TEAM_NAMES, MAX_TEAMS, MIN_TEAMS, ROUNDS, TIMES, cleanName, sanitizeSetup, cardsOf,
    buildDeck, rememberPlayed, newGame, rematch, ranking, estimateCards, estimateMinutes, funStats, restoreGame, shortName, cloudId, dropKind,
} from './ugaLogic'
import { ListSheet, CodeSheet, EditSheet, DeleteSheet, AdminSheet } from './Lists'
import { unlockSound } from './sound'
import { IconBack, IconCheck, IconPen, IconX, ThemeBtn } from './icons'

const LOGO = `${import.meta.env.BASE_URL}uga-uga/logo.webp`           // für Hell
const LOGO_DARK = `${import.meta.env.BASE_URL}uga-uga/logo-dark.webp` // für Dunkel (heller Rand)
const K_THEME = 'uga-theme'
const K_SETUP = 'uga_setup_v1'
const K_PLAYED = 'uga_played_v1'
const K_CODES = 'uga_listcodes_v1'     // Codes fremder Listen, die auf diesem Handy geladen wurden
const K_GAME = 'uga_game_v1'          // laufendes Spiel (nach jeder Aktion), damit Neuladen nichts kaputt macht
const K_GAME_META = 'uga_game_meta_v1' // Phase + Restzeit des Zugs (klein, wird jede Sekunde geschrieben)

const store = {
    get(k) { try { return localStorage.getItem(k) } catch { return null } },
    set(k, v) { try { localStorage.setItem(k, v) } catch { /* Speichern ist optional */ } },
    json(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback } catch { return fallback } },
    del(k) { try { localStorage.removeItem(k) } catch { /* egal */ } },
}

const clearSaved = () => { store.del(K_GAME); store.del(K_GAME_META) }
/** Gespeichertes Spiel (oder null) */
const readSaved = () => {
    const game = restoreGame(store.json(K_GAME, null))
    if (!game) return null
    const meta = store.json(K_GAME_META, null)
    return { game, meta: meta && typeof meta === 'object' ? meta : { phase: 'ready' } }
}

// Startwert: eigene Wahl (wird nur beim Umschalten gespeichert), sonst Hell
const readTheme = () => (store.get(K_THEME) === 'dark' ? 'dark' : 'light')

function freshDeck(packs, chosen) {
    const played = store.json(K_PLAYED, [])
    const list = Array.isArray(played) ? played : []
    const { deck, cleared } = buildDeck(cardsOf(packs, chosen), list)
    const base = rememberPlayed(list, [], cleared)
    if (cleared.length) store.set(K_PLAYED, JSON.stringify(base))
    return { deck, base }
}

/** Gespeicherte Liste als Kategorie */
const toPack = (l) => ({
    id: cloudId(l.code), name: l.name, tag: l.name.toLocaleUpperCase('de'), custom: true, cloud: true,
    words: l.words, code: l.code, creator: l.creator, mine: l.mine,
})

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
                    <li>Vor dem Spiel legt ihr die Zahl der Runden fest. Nach der letzten Runde gewinnt das Team mit den meisten Punkten. Liegen die Ersten gleichauf, bekommen nur sie je einen Extra-Zug (Stechen).</li>
                </ol>
                <h3 className="ug-label ug-rulesh">IM ZWEIFEL</h3>
                <ul className="ug-rules ug-rules2">
                    <li><b>Teile vom Begriff sind tabu</b> – auch Übersetzungen. Bei »Windrad« also weder »Wind« noch »Rad«, und kein »Car« für Auto.</li>
                    <li><b>Nur reden:</b> keine Gesten, kein Zeigen, keine Geräusche, nicht buchstabieren.</li>
                    <li><b>Zahlen und Namen</b> nur, wenn sie einsilbig sind: »zwei« ja, »sieben« nein, »Tom« ja, »Anna« nein.</li>
                    <li><b>Wer entscheidet?</b> Die Mehrheit der Gegner. Bei Gleichstand zählt der Buzzer.</li>
                </ul>
                <button type="button" className="ug-b ug-main ug-press" onClick={onClose}>Alles klar</button>
            </div>
        </div>
    )
}

export default function UgaUga({ onBack }) {
    const [theme, setTheme] = useState(readTheme)
    const [screen, setScreen] = useState('start')     // start | setup | packs | play | win
    const [packs, setPacks] = useState(null)          // feste Kategorien (werden erst beim Öffnen geladen)
    const [custom, setCustom] = useState([])          // Listen nur für diese Sitzung (wenn Speichern nicht klappt)
    const [cloud, setCloud] = useState([])            // gespeicherte Listen (eigene + per Code geladene)
    const [admin, setAdmin] = useState(false)         // Google-Login des Identify Studios im selben Browser
    const [editing, setEditing] = useState(null)      // Liste im Bearbeiten-Blatt
    const [toDelete, setToDelete] = useState(null)    // { list, kind } – wird nach Nachfrage gelöscht/entfernt
    const [adminVersion, setAdminVersion] = useState(0)
    const cloudApi = useRef(null)
    const [setup, setSetup] = useState(() => store.json(K_SETUP, null))
    const [game, setGame] = useState(null)
    const [round, setRound] = useState(0)             // neuer Schlüssel für jedes Spiel → Spiel-Screen startet frisch
    const [sheet, setSheet] = useState(null)          // rules | list | code | admin | resume
    const [saved, setSaved] = useState(readSaved)     // Spiel von vorhin (nach Neuladen)
    const [resumeMeta, setResumeMeta] = useState(null)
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

    // Feste Kategorien und gespeicherte Listen merken – Listen nur für diese Sitzung nicht
    useEffect(() => {
        if (packs) store.set(K_SETUP, JSON.stringify({ ...setup, packs: setup.packs.filter((id) => !id.startsWith('eigen')) }))
    }, [setup, packs])

    // Gespeicherte Listen laden (Firestore wird erst hier nachgeladen)
    useEffect(() => {
        let alive = true
        import('./listCloud').then(async (api) => {
            cloudApi.current = api
            api.isAdmin().then((v) => { if (alive) setAdmin(v) })
            const mine = await api.myLists()
            const codes = store.json(K_CODES, [])
            const others = (await Promise.all((Array.isArray(codes) ? codes : [])
                .filter((c) => !mine.some((m) => m.code === c))
                .map((c) => api.loadList(c).catch(() => null)))).filter(Boolean)
            if (!alive) return
            store.set(K_CODES, JSON.stringify(others.map((l) => l.code)))
            setCloud([...mine, ...others].map(toPack))
        }).catch(() => { /* offline oder Regeln fehlen: dann gibt es nur Listen für diese Sitzung */ })
        return () => { alive = false }
    }, [])

    // Gespielte Begriffe laufend merken → auch neue Spiele wiederholen lange nichts
    useEffect(() => {
        if (game?.used.length) store.set(K_PLAYED, JSON.stringify(rememberPlayed(basePlayed.current, game.used)))
    }, [game?.used])

    // Laufendes Spiel nach jeder Aktion speichern (Neuladen, iOS wirft den Tab aus dem Speicher …)
    useEffect(() => {
        if (screen === 'play' && game) store.set(K_GAME, JSON.stringify(game))
    }, [screen, game])
    const saveMeta = (meta) => { if (screen === 'play') store.set(K_GAME_META, JSON.stringify(meta)) }

    // Beim Öffnen: gespeichertes Spiel anbieten
    useEffect(() => { if (saved) setSheet('resume') }, []) // eslint-disable-line react-hooks/exhaustive-deps

    // Jeder Screen beginnt oben
    useEffect(() => { scrollRef.current?.scrollTo(0, 0) }, [screen])

    const go = (s) => {
        if (s === 'win' || s === 'start') clearSaved()   // Spiel vorbei oder beendet → nichts mehr fortzusetzen
        setScreen(s)
    }
    const allPacks = [...(packs || []), ...cloud, ...custom]

    const start = () => {
        unlockSound()
        const { deck, base } = freshDeck(allPacks, setup.packs)
        basePlayed.current = base
        setGame(newGame(setup, deck))
        setResumeMeta(null)
        setRound((r) => r + 1)
        go('play')
    }

    const again = () => {
        unlockSound()
        const { deck, base } = freshDeck(allPacks, setup.packs)
        basePlayed.current = base
        setGame(rematch(game, deck))
        setResumeMeta(null)
        setRound((r) => r + 1)
        go('play')
    }

    const resumeGame = () => {
        const used = new Set(saved.game.used)
        const played = store.json(K_PLAYED, [])
        basePlayed.current = (Array.isArray(played) ? played : []).filter((w) => !used.has(w))
        setGame(saved.game)
        setResumeMeta(saved.meta)
        setSaved(null)
        setSheet(null)
        setRound((r) => r + 1)
        setScreen('play')
    }
    const dropSaved = () => { clearSaved(); setSaved(null); setSheet(null) }

    // ── Setup ──
    const setTeam = (i, name) => setSetup((s) => ({ ...s, teams: s.teams.map((t, j) => (j === i ? cleanName(name) : t)) }))
    const addTeam = () => setSetup((s) => (s.teams.length >= MAX_TEAMS ? s : { ...s, teams: [...s.teams, TEAM_NAMES[s.teams.length]] }))
    const dropTeam = (i) => setSetup((s) => (s.teams.length <= MIN_TEAMS ? s : { ...s, teams: s.teams.filter((_, j) => j !== i) }))
    const togglePack = (id) => setSetup((s) => ({ ...s, packs: s.packs.includes(id) ? s.packs.filter((p) => p !== id) : [...s.packs, id] }))

    const select = (id) => setSetup((s) => ({ ...s, packs: s.packs.includes(id) ? s.packs : [...s.packs, id] }))
    const unselect = (id) => setSetup((s) => ({ ...s, packs: s.packs.filter((p) => p !== id) }))

    // Nur für diese Sitzung (Notlösung, wenn Speichern nicht klappt)
    const addSessionList = (name, words) => {
        customId.current += 1
        const id = `eigen${customId.current}`
        setCustom((c) => [...c, { id, name, tag: name.toLocaleUpperCase('de'), custom: true, words }])
        select(id)
        setSheet(null)
    }
    const api = async () => cloudApi.current || (cloudApi.current = await import('./listCloud'))
    const saveList = async (list) => {
        const saved = await (await api()).createList(list)
        setCloud((c) => [...c.filter((p) => p.code !== saved.code), toPack(saved)])
        select(cloudId(saved.code))
        return saved
    }
    const loadByCode = async (code) => {
        const found = await (await api()).loadList(code)
        if (!found) return null
        if (!found.mine) {
            const codes = store.json(K_CODES, [])
            store.set(K_CODES, JSON.stringify([...new Set([...(Array.isArray(codes) ? codes : []), found.code])]))
        }
        setCloud((c) => [...c.filter((p) => p.code !== found.code), toPack(found)])
        select(cloudId(found.code))
        setSheet(null)
        return found
    }
    // Liste speichern (gespeicherte in Firestore, „Nur für heute“ nur hier)
    const editList = async (p, data) => {
        if (p.cloud) {
            const saved = await (await api()).updateList(p.code, data)
            setCloud((c) => c.map((x) => (x.code === p.code ? toPack(saved) : x)))
        } else {
            setCustom((c) => c.map((x) => (x.id === p.id ? { ...x, name: data.name, tag: data.name.toLocaleUpperCase('de'), words: data.words } : x)))
        }
        setEditing(null)
    }
    const askDrop = (p, kind = dropKind(p, admin)) => setToDelete({ list: p, kind })
    // Nach der Nachfrage: für alle löschen, nur vom Handy entfernen oder Sitzungsliste entfernen
    const dropList = async (p, kind) => {
        if (kind === 'delete') {
            await (await api()).deleteList(p.code, { admin: admin && !p.mine })
            setAdminVersion((v) => v + 1)
        }
        if (p.cloud) {
            const codes = store.json(K_CODES, [])
            store.set(K_CODES, JSON.stringify((Array.isArray(codes) ? codes : []).filter((c) => c !== p.code)))
            setCloud((c) => c.filter((x) => x.code !== p.code))
        } else {
            setCustom((c) => c.filter((x) => x.id !== p.id))
        }
        unselect(p.id)
        setToDelete(null)
        setEditing(null)
    }
    const loadAll = useCallback(async () => (cloudApi.current || (cloudApi.current = await import('./listCloud'))).allLists(), [])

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
                        <h1 className="ug-logo-h"><img className="ug-logo" src={light ? LOGO : LOGO_DARK} alt="UGA UGA" width="260" height="255" /></h1>
                    </div>
                    <div className="ug-col">
                        <button type="button" className="ug-b ug-main ug-press" onClick={() => go('setup')}>Spiel starten</button>
                        <button type="button" className="ug-b ug-sec" onClick={() => setSheet('rules')}>Anleitung</button>
                    </div>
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

                    <h2 className="ug-label ug-sect">RUNDEN</h2>
                    <div className="ug-pills">
                        {ROUNDS.map((v) => (
                            <button key={v} type="button" className={`ug-b ug-pill${setup.rounds === v ? ' on' : ''}`} aria-pressed={setup.rounds === v}
                                onClick={() => setSetup((s) => ({ ...s, rounds: v }))}>{v}</button>
                        ))}
                    </div>

                    <h2 className="ug-label ug-sect ug-sect2">ZEIT PRO TEAM-ZUG</h2>
                    <div className="ug-pills">
                        {TIMES.map((v) => (
                            <button key={v} type="button" className={`ug-b ug-pill${setup.time === v ? ' on' : ''}`} aria-pressed={setup.time === v}
                                onClick={() => setSetup((s) => ({ ...s, time: v }))}>{v}<span className="ug-unit"> s</span></button>
                        ))}
                    </div>
                    <p className="ug-duration">
                        Jedes Team ist pro Runde einmal dran. Spieldauer: <strong>ca. {estimateMinutes(setup)} Minuten</strong>
                    </p>

                    <div className="ug-grow" />
                    <button type="button" className="ug-b ug-main ug-press ug-main26" onClick={() => go('packs')}>Weiter</button>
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
                                        {p.custom && <span className="ug-packby">{!p.cloud ? 'Nur für heute' : p.mine ? `Eigene · ${p.code}` : `von ${p.creator} · ${p.code}`}</span>}
                                        <span className="ug-packcount">{count(p.words.length, 'Begriff', 'Begriffe')}</span>
                                        {on && <span className="ug-packcheck"><IconCheck /></span>}
                                    </button>
                                    {p.custom && (
                                        <>
                                            <button type="button" className="ug-b ug-packdrop" onClick={() => setEditing(p)}
                                                aria-label={!p.cloud || p.mine ? `${p.name} bearbeiten` : `${p.name} ansehen`}>
                                                <IconPen />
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
                        <button type="button" className="ug-b ug-pack ug-packadd" onClick={() => setSheet('code')}>
                            <span className="ug-packname">Liste laden</span>
                            <span className="ug-packcount">mit Code</span>
                        </button>
                    </div>
                    {admin && <button type="button" className="ug-b ug-sec ug-adminbtn" onClick={() => setSheet('admin')}>Admin: alle Listen</button>}
                    <div className="ug-grow" />
                    <div className="ug-packfoot">
                        {chosen.length > 0 && total < need && (
                            <p className="ug-warn">Für dieses Spiel könnten die Begriffe knapp werden – nimm noch eine Kategorie dazu.</p>
                        )}
                        <p className="ug-note ug-summary">
                            {chosen.length ? `${count(chosen.length, 'Kategorie', 'Kategorien')} · ${total} Begriffe im Stapel` : 'Wähle mindestens eine Kategorie.'}
                        </p>
                        <button type="button" className="ug-b ug-main ug-press" onClick={start} disabled={!chosen.length}>Los geht&apos;s!</button>
                    </div>
                </div>
            )}

            {screen === 'play' && game && (
                <Play key={round} game={game} setGame={setGame} onSave={saveMeta} resume={resumeMeta} fresh={!resumeMeta} light={light} onToggleTheme={toggleTheme} onWin={() => go('win')} onQuit={() => go('start')} />
            )}

            {screen === 'win' && game && <Win game={game} light={light} onToggle={toggleTheme} onAgain={again} onSetup={() => go('setup')} />}

            {sheet === 'rules' && <Rules onClose={() => setSheet(null)} />}
            {sheet === 'resume' && saved && <ResumeSheet saved={saved} onResume={resumeGame} onDrop={dropSaved} />}
            {sheet === 'list' && <ListSheet onSave={saveList} onSession={addSessionList} onClose={() => setSheet(null)} />}
            {sheet === 'code' && <CodeSheet onLoad={loadByCode} onClose={() => setSheet(null)} />}
            {sheet === 'admin' && <AdminSheet loadAll={loadAll} version={adminVersion} onAsk={(l) => setToDelete({ list: { ...l, cloud: true, id: cloudId(l.code) }, kind: 'delete' })} onClose={() => setSheet(null)} />}
            {editing && !toDelete && <EditSheet list={editing} admin={admin} onSave={editList} onAskDrop={askDrop} onClose={() => setEditing(null)} />}
            {toDelete && <DeleteSheet list={toDelete.list} kind={toDelete.kind} onDelete={dropList} onClose={() => setToDelete(null)} />}
        </div>
    )
}

function winLine(game, champ) {
    if (game.hadTiebreak) return `${champ.name} hat das Stechen gewonnen.`
    return `Endstand nach ${game.rounds} Runden.`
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
            <h1 className="ug-h1 ug-sieg">UGA!</h1>
            <p className="ug-champ">{champ.name}<br />hat gewonnen.</p>
            <div className="ug-board">
                {rows.map((t, k) => (
                    <div key={t.i} className={`ug-row${t.i === game.winner ? ' top' : ''}`}>
                        <span className="ug-rowname">
                            <span className="ug-rowplace">{k + 1}</span>
                            <span className="ug-dot" style={{ background: t.color }} />{t.name}
                        </span>
                        <span className="ug-rowscore">{t.score}</span>
                    </div>
                ))}
            </div>
            <p className="ug-bonk">{winLine(game, champ)}</p>
            <div className="ug-stats">
                {funStats(game).map((st) => (
                    <div key={st.key} className="ug-stat">
                        <div className="ug-statl">{st.label}</div>
                        <div className="ug-statv">{st.value}</div>
                        <div className="ug-stats2">
                            {st.team != null && <span className="ug-dot ug-dot8" style={{ background: game.teams[st.team].color }} />}
                            <span className="ug-statsub">{st.team != null ? `${shortName(game.teams[st.team].name)} · ${st.sub}` : st.sub}</span>
                        </div>
                    </div>
                ))}
            </div>
            <div className="ug-grow" />
            <div className="ug-col">
                <button type="button" className="ug-b ug-dark ug-press" onClick={onAgain}>Revanche</button>
                <button type="button" className="ug-b ug-outline" onClick={onSetup}>Neues Spiel</button>
            </div>
        </div>
    )
}

// Nach dem Neuladen: Spiel von vorhin fortsetzen?
function ResumeSheet({ saved, onResume, onDrop }) {
    const g = saved.game
    const where = g.tiebreak ? 'Stechen' : `Runde ${g.round} von ${g.rounds}`
    return (
        <div className="ug-sheetbg">
            <div className="ug-sheet" role="dialog" aria-modal="true" aria-labelledby="ug-resume-t">
                <h2 id="ug-resume-t" className="ug-h1 ug-sheet-t">Spiel fortsetzen?</h2>
                <p className="ug-sub">Da läuft noch ein Spiel: {where}, {g.teams[g.turn].name} ist dran.</p>
                <div className="ug-resumelist">
                    {ranking(g).map((t) => (
                        <div key={t.i} className="ug-resumerow">
                            <span className="ug-dot" style={{ background: t.color }} />
                            <span className="ug-resumename">{t.name}</span>
                            <span className="ug-resumescore">{t.score}</span>
                        </div>
                    ))}
                </div>
                <div className="ug-col ug-sheetbtns">
                    <button type="button" className="ug-b ug-main ug-press" onClick={onResume}>Fortsetzen</button>
                    <button type="button" className="ug-b ug-sec" onClick={onDrop}>Neues Spiel</button>
                </div>
            </div>
        </div>
    )
}
