import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
    hit, skip, endTurn, nextRound, currentCard, currentTeam, nextTeamIndex, isLastTurn, places, shortName,
    isFinalRound, nextIsFinal, secondsLeft, formatTime,
} from './ugaLogic'
import { sfx, buzz, unlockSound } from './sound'
import { IconCheck, IconPause, IconX, ThemeBtn } from './icons'

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
const COUNT = ['3', '2', '1', 'UGA!']
const COUNT_MS = 700
const SHUFFLE_MS = 1500
const WORD_PX = 50
const ROW_H = 76

// Begriff so groß wie im Design (50 px), bei langen Wörtern kleiner, bis das längste Wort in die Karte passt
function FitWord({ text, className }) {
    const ref = useRef(null)
    useLayoutEffect(() => {
        const el = ref.current
        if (!el) return
        const fit = () => {
            el.style.fontSize = `${WORD_PX}px`
            if (el.scrollWidth > el.clientWidth) el.style.fontSize = `${Math.floor(WORD_PX * el.clientWidth / el.scrollWidth)}px`
        }
        fit()
        let alive = true
        document.fonts?.ready.then(() => { if (alive) fit() })   // erst mit Lilita One messen
        return () => { alive = false }
    }, [text])
    return <div ref={ref} className={className}>{text}</div>
}

// Zwischenstand nach der Runde: Plätze rutschen vom alten an den neuen Stand
function RoundBoard({ game, onWin, onNext }) {
    const [moved, setMoved] = useState(false)
    useEffect(() => {
        const id = setTimeout(() => setMoved(true), 700)
        return () => clearTimeout(id)
    }, [])
    const scores = game.teams.map((t) => t.score)
    const oldR = places(game.roundStart)
    const newR = places(scores)
    const won = game.winner != null
    const tied = game.tied.length > 1
    const last = nextIsFinal(game)
    const title = won ? `${game.teams[game.winner].name} gewinnt!` : tied ? 'Gleichstand!' : 'Zwischenstand'
    const first = tied ? game.teams[game.tied[0]].name : game.teams[0].name

    return (
        <div className="ug-over ug-round" role="dialog" aria-modal="true" aria-labelledby="ug-round-t">
            <div className="ug-label">{game.tiebreak ? 'STECHEN VORBEI' : `RUNDE ${game.round} VON ${game.rounds} VORBEI`}</div>
            <h2 id="ug-round-t" className="ug-roundt">{title}</h2>
            <div className="ug-ranks" style={{ height: game.teams.length * ROW_H - 10 }}>
                {game.teams.map((t, i) => {
                    const pos = moved ? newR[i] : oldR[i]
                    const delta = oldR[i] - newR[i]
                    const top = won && game.winner === i
                    return (
                        <div key={i} className={`ug-rk${top ? ' top' : ''}`} style={{ top: pos * ROW_H }}>
                            <span className="ug-rkplace">{pos + 1}</span>
                            <span className="ug-dot ug-dot10" style={{ background: t.color }} />
                            <span className="ug-rkname">{t.name}</span>
                            <span className="ug-rkgain">+{t.score - game.roundStart[i]}</span>
                            <span className="ug-rkscore">{moved ? t.score : game.roundStart[i]}</span>
                            <span className={`ug-rkarrow${delta > 0 ? ' up' : ''}`} style={{ opacity: moved ? 1 : 0 }}>
                                {delta > 0 && <svg role="img" aria-label="aufgestiegen" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 5l8 12H4z" /></svg>}
                                {delta < 0 && <svg role="img" aria-label="abgestiegen" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 19L4 7h16z" /></svg>}
                            </span>
                        </div>
                    )
                })}
            </div>
            <p className="ug-roundnote">
                Nach {game.rounds} Runden gewinnt das Team mit den meisten Punkten. Bei Gleichstand gibt es ein Stechen.
            </p>
            <div className="ug-grow" />
            {won ? (
                <button type="button" className="ug-b ug-main ug-press" onClick={onWin}>Zur Siegerehrung</button>
            ) : (
                <>
                    {last && <div className="ug-lastround ug-gainin">Letzte Runde!</div>}
                    <p className="ug-roundnext">
                        {tied ? 'Stechen: Die punktgleichen Teams bekommen je einen Extra-Zug.' : `Runde ${game.round + 1}: ${first} beginnt.`}
                    </p>
                    <button type="button" className="ug-b ug-main ug-press" onClick={onNext}>
                        {tied ? 'Zum Stechen' : last ? 'Letzte Runde' : 'Nächste Runde'}
                    </button>
                </>
            )}
        </div>
    )
}

// Karten mischen beim Spielstart (Antippen überspringt)
function Shuffle({ onDone }) {
    useEffect(() => {
        sfx.shuffle()
        const id = setTimeout(onDone, SHUFFLE_MS)
        return () => clearTimeout(id)
    }, [onDone])
    return (
        <div className="ug-over ug-shuffle" role="dialog" aria-modal="true" aria-label="Karten werden gemischt" onClick={onDone}>
            <div className="ug-mix" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => <div key={i} className={`ug-mixcard ug-mix${i}`}><span>UGA</span></div>)}
            </div>
            <p className="ug-overp">Karten werden gemischt …</p>
        </div>
    )
}

// 3, 2, 1, UGA! – danach startet die Uhr
function Countdown({ onDone }) {
    const [step, setStep] = useState(0)
    useEffect(() => {
        if (step >= COUNT.length) { onDone(); return undefined }
        if (step === COUNT.length - 1) { sfx.go(); buzz(80) } else sfx.count()
        const id = setTimeout(() => setStep((n) => n + 1), COUNT_MS)
        return () => clearTimeout(id)
    }, [step, onDone])
    const txt = COUNT[Math.min(step, COUNT.length - 1)]
    return (
        <div className="ug-over" role="dialog" aria-modal="true" aria-label="Countdown">
            <div key={step} className={`ug-count${step === COUNT.length - 1 ? ' ug-countgo' : ''}`} aria-live="assertive">{txt}</div>
        </div>
    )
}

/** Startphase nach dem Neuladen: mitten im Zug → Pause mit der gespeicherten Restzeit */
function firstPhase(game, resume, fresh) {
    if (resume) {
        if (resume.phase === 'run' || resume.phase === 'pause') return 'pause'
        if (resume.phase === 'up') return 'up'
        if (resume.phase === 'round' && game.roundOver) return 'round'
        return 'ready'
    }
    return fresh ? 'shuffle' : 'ready'
}

// Phasen: shuffle (nur beim Start) → ready (Team X ist dran) → count (3, 2, 1) → run → pause / up (Zeit um) → ready … → round
export default function Play({ game, setGame, onWin, onQuit, onSave, resume, fresh, light, onToggleTheme }) {
    const [phase, setPhase] = useState(() => firstPhase(game, resume, fresh))
    const resumeLeft = resume && Number.isInteger(resume.left) ? Math.min(game.time, Math.max(0, resume.left)) : null
    const [left, setLeft] = useState(resumeLeft ?? game.time)
    const [fx, setFx] = useState(null)          // letzte Aktion fürs Abspielen der Animationen
    const [askQuit, setAskQuit] = useState(false)
    const [resumed, setResumed] = useState(() => !!resume)   // nach dem Neuladen: Hinweis im Pause-Bildschirm
    const endsAt = useRef(0)
    const pausedLeft = useRef(resumeLeft ?? game.time)
    const cardAt = useRef(0)                    // seit wann die aktuelle Karte offen liegt (Statistik)
    const cardSpent = useRef(resume?.spent ?? 0) // Zeit der offenen Karte vor einer Pause
    const fxId = useRef(0)

    // Stand fürs Neuladen merken: Phase + Restzeit (der Spielstand selbst wird im Hauptteil gespeichert)
    const restLeft = () => (phase === 'run' ? secondsLeft(endsAt.current, Date.now()) : phase === 'pause' ? pausedLeft.current : left)
    const spentNow = () => (phase === 'run' ? Date.now() - cardAt.current : cardSpent.current)
    useEffect(() => {
        onSave?.({ phase, left: restLeft(), spent: spentNow() })
    }, [phase, game, left]) // eslint-disable-line react-hooks/exhaustive-deps

    // Uhr: läuft gegen einen festen Endzeitpunkt (bleibt genau, auch wenn das Handy kurz drosselt)
    useEffect(() => {
        if (phase !== 'run') return
        let last = null
        const id = setInterval(() => {
            const s = secondsLeft(endsAt.current, Date.now())
            if (s === last) return
            last = s
            setLeft(s)
            if (s === 0) {
                sfx.gong(); buzz(400)
                setPhase('up')
            } else if (s <= 10) {
                sfx.tick(s <= 3)
                if (s <= 3) buzz(60)
            }
        }, 100)
        return () => clearInterval(id)
    }, [phase])

    // Bildschirm wach halten, solange gespielt wird
    useEffect(() => {
        let lock = null
        let gone = false
        const grab = () => navigator.wakeLock?.request('screen').then((l) => { if (gone) l.release(); else lock = l }).catch(() => {})
        grab()
        const onVis = () => { if (document.visibilityState === 'visible') grab() }
        document.addEventListener('visibilitychange', onVis)
        return () => { gone = true; document.removeEventListener('visibilitychange', onVis); lock?.release().catch(() => {}) }
    }, [])

    const startClock = (secs, spent = 0) => {
        unlockSound()
        endsAt.current = Date.now() + secs * 1000
        cardAt.current = Date.now() - spent
        setLeft(secs)
        setFx(null)
        setPhase('run')
    }
    const startCount = () => { unlockSound(); setPhase('count') }
    const countDone = useCallback(() => startClock(game.time), [game.time])
    const shuffleDone = useCallback(() => setPhase((p) => (p === 'shuffle' ? 'ready' : p)), [])

    const act = (kind) => {
        if (phase !== 'run') return
        const word = currentCard(game)?.w
        const ms = Date.now() - cardAt.current
        cardAt.current = Date.now()
        fxId.current += 1
        setFx({ kind, id: fxId.current, word })
        setGame(kind === 'hit' ? hit(game, ms) : skip(game))
        if (kind === 'hit') { sfx.hit(); buzz(12) } else sfx.skip()
    }

    const pause = () => {
        if (phase !== 'run') return
        pausedLeft.current = secondsLeft(endsAt.current, Date.now())
        cardSpent.current = Date.now() - cardAt.current
        setPhase('pause')
    }
    const resumeClock = () => { setAskQuit(false); setResumed(false); startClock(pausedLeft.current, cardSpent.current) }

    // „Weiter“ nach „Zeit um“: nächstes Team bekommt erst „… ist dran“ (Uhr läuft nicht beim Weitergeben)
    const afterTurn = () => {
        const last = isLastTurn(game)
        setGame(endTurn(game))
        setFx(null)
        setLeft(game.time)
        setPhase(last ? 'round' : 'ready')
    }

    const startNextRound = () => {
        setGame(nextRound(game))
        setLeft(game.time)
        setPhase('ready')
    }

    const team = currentTeam(game)
    const card = currentCard(game)
    const running = phase === 'run'
    const hot = (running || phase === 'pause') && left > 0 && left <= 10
    const timeHot = hot || left === 0
    const hitFx = fx?.kind === 'hit' ? fx : null
    const nextIdx = nextTeamIndex(game)
    const final = isFinalRound(game)
    const roundLabel = game.tiebreak ? 'STECHEN' : `RUNDE ${game.round} VON ${game.rounds}`

    return (
        <div className="ug-scr ug-play">
            <div className="ug-embers" aria-hidden="true">
                <span style={{ left: '12%', animationDelay: '0s' }} />
                <span style={{ left: '38%', animationDelay: '4s', animationDuration: '14s' }} />
                <span style={{ left: '64%', animationDelay: '7s' }} />
                <span style={{ left: '86%', animationDelay: '2s', animationDuration: '13s' }} />
            </div>
            <div className={`ug-vig${hot ? ' on' : ''}`} aria-hidden="true" />

            <div className="ug-top">
                <div className="ug-teamhead">
                    <div className="ug-roundtag">{roundLabel}{final && <span className="ug-lastbadge">LETZTE</span>}</div>
                    <div className="ug-teamtag">
                        <span className="ug-dot" style={{ background: team.color }} />
                        <span className="ug-teamtxt">{team.name} <span className="ug-isup">ist dran</span></span>
                    </div>
                </div>
                <div className="ug-topbtns">
                    <ThemeBtn light={light} onToggle={onToggleTheme} />
                    <button type="button" className="ug-b ug-icon" onClick={pause} aria-label="Pause"><IconPause /></button>
                </div>
            </div>

            <div className="ug-chips" style={{ gridTemplateColumns: `repeat(${game.teams.length}, minmax(0, 1fr))` }}>
                {game.teams.map((t, i) => {
                    const active = i === game.turn
                    return (
                        <div key={i} className={`ug-chip${active ? ' on' : ''}${running && !active ? ' dim' : ''}`}>
                            <div className="ug-chipname"><span className="ug-dot ug-dot8" style={{ background: t.color }} /><span className="ug-chipn">{shortName(t.name)}</span></div>
                            <div className="ug-chipscore">
                                <span key={active && hitFx ? `b${hitFx.id}` : 'b'} className={active && hitFx ? 'ug-bump' : ''}>{t.score}</span>
                            </div>
                            {active && hitFx && <span key={`p${hitFx.id}`} className="ug-pop" aria-hidden="true">+1</span>}
                        </div>
                    )
                })}
            </div>

            <div className="ug-timerow">
                <div key={hot ? `t${left}` : 't'} className={`ug-timenum${hot ? (left <= 3 ? ' ug-tickbig' : ' ug-tick') : ''}`}
                    style={{ color: timeHot ? 'var(--hot)' : 'var(--amber)' }} role="timer" aria-live="off">
                    {formatTime(left)}
                </div>
                <div className="ug-bar">
                    <div style={{ width: `${(left / game.time) * 100}%`, background: timeHot ? 'var(--hot)' : 'var(--amber)' }} />
                </div>
            </div>

            <div className="ug-deck">
                <div className="ug-stack ug-stack2" aria-hidden="true" />
                <div className="ug-stack ug-stack1" aria-hidden="true" />
                {fx && (
                    <div key={`g${fx.id}`} className={`ug-card ug-ghost ${fx.kind === 'hit' ? 'ug-flyR' : 'ug-flyL'}`} aria-hidden="true">
                        <FitWord text={fx.word} className="ug-word" />
                    </div>
                )}
                {card && (
                    <div key={game.pos} className={`ug-card ug-deal${hot ? ' hot' : ''}`}>
                        <span className="ug-cardtag">{card.tag}</span>
                        <span className="ug-cardnr">Nr. {game.drawn}</span>
                        <FitWord text={card.w} className="ug-word" />
                        <div className="ug-cardhint">Nur einsilbige Wörter!</div>
                    </div>
                )}
            </div>

            <div className="ug-acts">
                <button type="button" className="ug-b ug-skip ug-press" onClick={() => act('skip')} aria-label="Überspringen"
                    disabled={!running}><IconX /></button>
                <div className="ug-hitwrap">
                    <div className="ug-rays" aria-hidden="true">
                        {hitFx && RAYS.map((deg) => (
                            <div key={`${hitFx.id}-${deg}`} style={{ transform: `rotate(${deg}deg)` }}><div className="ug-spark" /></div>
                        ))}
                    </div>
                    <button type="button" className="ug-b ug-hit ug-press" onClick={() => act('hit')} aria-label="Erraten"
                        disabled={!running}><IconCheck size={60} width={3.2} /></button>
                </div>
            </div>
            <p className="ug-foot">Buzzer ertönt? Links tippen und weiter.</p>

            {phase === 'ready' && (
                <div className="ug-over" role="dialog" aria-modal="true" aria-label={`${team.name} ist dran`}>
                    <div className="ug-label">{roundLabel}</div>
                    <div className="ug-overname" style={{ color: team.color }}>{team.name}</div>
                    <p className="ug-overp ug-isdran">ist dran.</p>
                    <p className="ug-overs">Dein Team schaut weg. Der Rest schaut mit.</p>
                    <button type="button" className="ug-b ug-main ug-press ug-overbtn" onClick={startCount}>Los geht&apos;s</button>
                </div>
            )}

            {phase === 'shuffle' && <Shuffle onDone={shuffleDone} />}
            {phase === 'count' && <Countdown onDone={countDone} />}

            {phase === 'pause' && !askQuit && (
                <div className="ug-over" role="dialog" aria-modal="true" aria-label="Pause">
                    <div className="ug-big">PAUSE</div>
                    <p className="ug-overp">{resumed ? 'Hier geht es weiter. Die Zeit ist angehalten.' : 'Die Zeit ist angehalten.'}</p>
                    <button type="button" className="ug-b ug-main ug-press ug-overbtn" onClick={resumeClock}>Weiter</button>
                    <button type="button" className="ug-b ug-sec ug-overbtn2" onClick={() => setAskQuit(true)}>Spiel beenden</button>
                </div>
            )}

            {phase === 'pause' && askQuit && (
                <div className="ug-over" role="alertdialog" aria-modal="true" aria-labelledby="ug-quit-t" aria-describedby="ug-quit-d">
                    <div id="ug-quit-t" className="ug-big ug-quitt">Wirklich beenden?</div>
                    <p id="ug-quit-d" className="ug-overp">Der Spielstand geht verloren.</p>
                    <button type="button" className="ug-b ug-main ug-press ug-overbtn" onClick={resumeClock}>Weiterspielen</button>
                    <button type="button" className="ug-b ug-sec ug-overbtn2" onClick={onQuit}>Ja, beenden</button>
                </div>
            )}

            {phase === 'up' && (
                <div className="ug-over" role="dialog" aria-modal="true" aria-label="Zeit um">
                    <div className="ug-big ug-up ug-slam">ZEIT<br />UM!</div>
                    <div className="ug-gain ug-gainin">+{game.turnGain}</div>
                    <p className="ug-upscore">{team.name} hat jetzt {team.score} {team.score === 1 ? 'Punkt' : 'Punkte'}.</p>
                    <p className="ug-upnext">
                        {nextIdx != null
                            ? `Handy an ${game.teams[nextIdx].name} weitergeben.`
                            : game.tiebreak ? 'Das Stechen ist vorbei.' : final ? 'Das war die letzte Runde.' : `Runde ${game.round} ist vorbei.`}
                    </p>
                    <button type="button" className="ug-b ug-main ug-press ug-upbtn" onClick={afterTurn}>
                        {nextIdx != null ? 'Weiter' : final || game.tiebreak ? 'Zum Endstand' : 'Zum Zwischenstand'}
                    </button>
                </div>
            )}

            {phase === 'round' && game.roundOver && <RoundBoard game={game} onWin={onWin} onNext={startNextRound} />}
        </div>
    )
}
