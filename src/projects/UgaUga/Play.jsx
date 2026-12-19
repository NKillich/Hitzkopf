import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hit, skip, passTurn, currentCard, currentTeam, nextTeamIndex, secondsLeft, formatTime } from './ugaLogic'
import { sfx, buzz, unlockSound } from './sound'
import { IconCheck, IconPause, IconX, ThemeBtn } from './icons'

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
const WORD_PX = 50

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

// Phasen: ready (Team X ist dran) → run → pause / up (Zeit um) / won (Ziel erreicht)
export default function Play({ game, setGame, onWin, onQuit, light, onToggleTheme }) {
    const [phase, setPhase] = useState('ready')
    const [left, setLeft] = useState(game.time)
    const [fx, setFx] = useState(null)          // letzte Aktion fürs Abspielen der Animationen
    const endsAt = useRef(0)
    const pausedLeft = useRef(game.time)
    const fxId = useRef(0)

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

    const startClock = (secs) => {
        unlockSound()
        endsAt.current = Date.now() + secs * 1000
        setLeft(secs)
        setFx(null)
        setPhase('run')
    }

    const act = (kind) => {
        if (phase !== 'run') return
        const word = currentCard(game)?.w
        const next = kind === 'hit' ? hit(game) : skip(game)
        fxId.current += 1
        setFx({ kind, id: fxId.current, word })
        setGame(next)
        if (kind === 'hit') { sfx.hit(); buzz(12) } else sfx.skip()
        if (next.winner != null) setPhase('won')
    }

    const pause = () => {
        if (phase !== 'run') return
        pausedLeft.current = secondsLeft(endsAt.current, Date.now())
        setPhase('pause')
    }

    const nextTurn = () => {
        setGame(passTurn(game))
        startClock(game.time)
    }

    const team = currentTeam(game)
    const card = currentCard(game)
    const hot = phase !== 'ready' && left > 0 && left <= 10
    const timeHot = hot || left === 0
    const hitFx = fx?.kind === 'hit' ? fx : null
    const next = game.teams[nextTeamIndex(game)]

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
                <div className="ug-teamtag">
                    <span className="ug-dot" style={{ background: team.color }} />
                    <span>{team.name}</span>
                </div>
                <div className="ug-topbtns">
                    <ThemeBtn light={light} onToggle={onToggleTheme} />
                    <button type="button" className="ug-b ug-icon" onClick={pause} aria-label="Halt"><IconPause /></button>
                </div>
            </div>

            <div className="ug-hud">
                <div className="ug-stand">
                    <div className="ug-label">STAND</div>
                    <div className="ug-num">
                        <span key={`b${hitFx?.id ?? 0}`} className={hitFx ? 'ug-bump' : ''}>{team.score}</span>
                        <span className="ug-goal"> / {game.goal}</span>
                    </div>
                    {hitFx && <span key={`p${hitFx.id}`} className="ug-pop" aria-hidden="true">+1</span>}
                </div>
                <div className="ug-time">
                    <div className="ug-label">ZEIT</div>
                    <div key={hot ? `t${left}` : 't'} className={`ug-num${hot ? (left <= 3 ? ' ug-tickbig' : ' ug-tick') : ''}`}
                        style={{ color: timeHot ? 'var(--hot)' : 'var(--amber)' }} role="timer" aria-live="off">
                        {formatTime(left)}
                    </div>
                </div>
            </div>
            <div className="ug-bar">
                <div style={{ width: `${(left / game.time) * 100}%`, background: timeHot ? 'var(--hot)' : 'var(--amber)' }} />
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
                        <div className="ug-cardhint">Nur ein Laut pro Wort!</div>
                    </div>
                )}
            </div>

            {phase === 'won' && (
                <button type="button" className="ug-b ug-goalbar" onClick={onWin}>Ziel! Hier geht&apos;s zum Sieg</button>
            )}

            <div className="ug-acts">
                <button type="button" className="ug-b ug-skip ug-press" onClick={() => act('skip')} aria-label="Weg"
                    disabled={phase !== 'run'}><IconX /></button>
                <div className="ug-hitwrap">
                    <div className="ug-rays" aria-hidden="true">
                        {hitFx && RAYS.map((deg) => (
                            <div key={`${hitFx.id}-${deg}`} style={{ transform: `rotate(${deg}deg)` }}><div className="ug-spark" /></div>
                        ))}
                    </div>
                    <button type="button" className="ug-b ug-hit ug-press" onClick={() => act('hit')} aria-label="Punkt"
                        disabled={phase !== 'run'}><IconCheck size={60} width={3.2} /></button>
                </div>
            </div>
            <p className="ug-foot">Es dröhnt? Dann drück links.</p>

            {phase === 'ready' && (
                <div className="ug-over" role="dialog" aria-modal="true" aria-label="Wer ist dran">
                    <div className="ug-label">JETZT DRAN</div>
                    <div className="ug-overname" style={{ color: team.color }}>{team.name}</div>
                    <p className="ug-overp">Der Rest sieht mit zu.</p>
                    <button type="button" className="ug-b ug-main ug-press ug-overbtn" onClick={() => startClock(game.time)}>Los!</button>
                </div>
            )}

            {phase === 'pause' && (
                <div className="ug-over" role="dialog" aria-modal="true" aria-label="Halt">
                    <div className="ug-big">HALT</div>
                    <p className="ug-overp">Die Zeit steht.</p>
                    <button type="button" className="ug-b ug-main ug-press ug-overbtn" onClick={() => startClock(pausedLeft.current)}>Los!</button>
                    <button type="button" className="ug-b ug-sec ug-overbtn2" onClick={onQuit}>Raus</button>
                </div>
            )}

            {phase === 'up' && (
                <div className="ug-over" role="dialog" aria-modal="true" aria-label="Zeit um">
                    <div className="ug-big ug-slam">ZEIT<br />UM!</div>
                    <p className="ug-overp">Gib&apos;s an {next.name}.</p>
                    <p className="ug-overs">{team.name} hat jetzt {team.score}.</p>
                    <button type="button" className="ug-b ug-main ug-press ug-overbtn" onClick={nextTurn}>Los!</button>
                </div>
            )}
        </div>
    )
}
