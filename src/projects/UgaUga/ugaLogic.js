// UGA UGA – Spiellogik ohne React (ein Handy, Teams wechseln sich ab)
// Ein Zug: das Team am Zug erklärt Begriffe nur mit einsilbigen Wörtern.
// Häkchen = +1 Punkt, X = Buzzer (neutral, nur gezählt).
// Vor dem Spiel wird die Zahl der Runden festgelegt. Runde = jedes Team ist einmal dran, immer in derselben Reihenfolge.
// Nach der letzten Runde gewinnt die höchste Punktzahl. Liegen mehrere Erste gleichauf, spielen nur diese
// eine weitere Runde (Stechen: je ein Extra-Zug) – so lange, bis einer vorn liegt.

export const TEAM_COLORS = ['#FB682A', '#FCA93D', '#7FC8A9', '#B9A4F0']
export const TEAM_NAMES = ['Team Stein', 'Team Speer', 'Team Wolf', 'Team Bär']
export const MIN_TEAMS = 2
export const MAX_TEAMS = 4
export const ROUNDS = [3, 5, 8]
export const TIMES = [45, 60, 90]
export const NAME_MAX = 18
export const LIST_NAME_MAX = 24
export const TERM_MAX = 40
export const LIST_MAX = 500
/** Weniger neue Begriffe als das → gespielte der gewählten Kategorien wieder freigeben */
export const MIN_FRESH = 30

export const DEFAULT_SETUP = {
    teams: TEAM_NAMES.slice(0, 2),
    rounds: 5,
    time: 60,
    packs: ['alltag', 'tiere'],
}

export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').slice(0, NAME_MAX)
const teamName = (s, i) => cleanName(s).trim() || TEAM_NAMES[i]
/** Kurzname für die Punkteleiste: „Team Stein“ → „Stein“ */
export const shortName = (name) => String(name).replace(/^team\s+/i, '') || name

/** Gespeichertes Setup prüfen – alles Unbekannte fällt auf den Standard zurück */
export function sanitizeSetup(raw, packIds) {
    const s = raw && typeof raw === 'object' ? raw : {}
    let teams = Array.isArray(s.teams) ? s.teams.slice(0, MAX_TEAMS).map((t) => cleanName(t)) : DEFAULT_SETUP.teams
    while (teams.length < MIN_TEAMS) teams = [...teams, TEAM_NAMES[teams.length]]
    const packs = Array.isArray(s.packs) ? s.packs.filter((p) => packIds.includes(p)) : DEFAULT_SETUP.packs
    return {
        teams,
        rounds: ROUNDS.includes(s.rounds) ? s.rounds : DEFAULT_SETUP.rounds,
        time: TIMES.includes(s.time) ? s.time : DEFAULT_SETUP.time,
        packs: [...new Set(packs)],
    }
}

/**
 * Eingefügte Liste in Begriffe zerlegen: je Zeile oder mit Komma/Semikolon getrennt,
 * Aufzählungszeichen weg, leere und doppelte (ohne Groß-/Kleinschreibung) raus, zu lange Einträge raus.
 */
export function parseList(text) {
    const seen = new Set()
    const out = []
    for (const raw of String(text ?? '').split(/[\n\r,;]+/)) {
        const w = raw.replace(/^\s*(?:[-–•*·]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim()
        if (!w || w.length > TERM_MAX) continue
        const key = w.toLocaleLowerCase('de')
        if (seen.has(key)) continue
        seen.add(key)
        out.push(w)
        if (out.length >= LIST_MAX) break
    }
    return out
}

/** Fisher-Yates mit austauschbarem Zufall (Tests) */
export function shuffle(list, rnd = Math.random) {
    const a = list.slice()
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]]
    }
    return a
}

/** Alle Karten der gewählten Kategorien: { w, tag, pack, custom } – gleiche Begriffe nur einmal */
export function cardsOf(packs, chosenIds) {
    const out = []
    const seen = new Set()
    for (const p of packs) {
        if (!chosenIds.includes(p.id)) continue
        for (const w of p.words) {
            const key = w.toLocaleLowerCase('de')
            if (seen.has(key)) continue
            seen.add(key)
            out.push({ w, tag: p.tag, pack: p.id, custom: !!p.custom })
        }
    }
    return out
}

/**
 * Stapel bauen: erst die noch nicht gespielten Begriffe (gemischt), dahinter die gespielten.
 * Gezogen wird ohne Zurücklegen → innerhalb eines Spiels kommt kein Begriff doppelt, solange der Stapel reicht.
 * Sind kaum noch neue übrig, gelten die gespielten dieser Kategorien wieder als neu (`cleared`).
 */
export function buildDeck(cards, played, rnd = Math.random) {
    const seen = new Set(played)
    const fresh = cards.filter((c) => !seen.has(c.w))
    if (fresh.length < Math.min(MIN_FRESH, cards.length)) {
        return { deck: shuffle(cards, rnd), cleared: cards.map((c) => c.w) }
    }
    const old = cards.filter((c) => seen.has(c.w))
    return { deck: [...shuffle(fresh, rnd), ...shuffle(old, rnd)], cleared: [] }
}

/** Gespielte Begriffe merken (Reihenfolge = alt → neu, begrenzt) */
export function rememberPlayed(played, words, cleared = [], max = 4000) {
    const drop = new Set([...cleared, ...words])
    const kept = played.filter((w) => !drop.has(w))
    return [...kept, ...words].slice(-max)
}

const teamCount = (teams) => (Array.isArray(teams) ? teams.length : teams)

/** Grobe Schätzung, wie viele Karten ein Spiel braucht (Erratene + Übersprungene): ca. 9 Karten pro Minute Spielzeit */
export function estimateCards({ teams, rounds, time }) {
    return Math.round(teamCount(teams) * rounds * (time / 60) * 9)
}

/** Ungefähre Spieldauer in Minuten (je Zug ca. 20 s für Übergabe und Zwischenstand) */
export function estimateMinutes({ teams, rounds, time }) {
    return Math.max(1, Math.round((rounds * teamCount(teams) * (time + 20)) / 60))
}

const allTeams = (n) => Array.from({ length: n }, (_, i) => i)

/** Neues Spiel aus Setup + Stapel */
export function newGame(setup, deck) {
    const teams = setup.teams.map((n, i) => ({ name: teamName(n, i), color: TEAM_COLORS[i], score: 0, bonks: 0 }))
    return {
        teams,
        rounds: setup.rounds,
        time: setup.time,
        round: 1,
        order: allTeams(teams.length), // wer in dieser Runde spielt (Stechen: nur die Gleichauf-Ersten)
        slot: 0,                       // Stelle in `order`
        turn: 0,                       // Team am Zug (= order[slot])
        tiebreak: false,               // läuft gerade ein Stechen?
        hadTiebreak: false,
        roundStart: teams.map(() => 0), // Punkte zu Rundenbeginn (für „+X“ im Zwischenstand)
        turnGain: 0,
        deck,
        pos: 0,         // aktuelle Karte im Stapel
        drawn: 1,       // Karten in diesem Spiel (Anzeige „Nr.“)
        roundOver: false,
        tied: [],       // Gleichauf-Erste nach der Runde → Stechen
        winner: null,
        used: [],       // in diesem Spiel erledigte Begriffe aus festen Kategorien (fürs Merken)
    }
}

export const currentCard = (g) => g.deck.length ? g.deck[g.pos % g.deck.length] : null
export const currentTeam = (g) => g.teams[g.turn]
export const isLastTurn = (g) => g.slot >= g.order.length - 1
/** Team nach dem aktuellen in dieser Runde (null am Rundenende) */
export const nextTeamIndex = (g) => (isLastTurn(g) ? null : g.order[g.slot + 1])
const locked = (g) => g.roundOver || g.winner != null

function advance(g, teams, gain) {
    const card = currentCard(g)
    return {
        ...g, teams, pos: g.pos + 1, drawn: g.drawn + 1, turnGain: g.turnGain + gain,
        used: card && !card.custom ? [...g.used, card.w] : g.used,
    }
}

/** Häkchen: +1 für das Team am Zug, nächste Karte */
export function hit(g) {
    if (locked(g)) return g
    const teams = g.teams.map((t, i) => (i === g.turn ? { ...t, score: t.score + 1 } : t))
    return advance(g, teams, 1)
}

/** X: Buzzer – kein Punktabzug, nur gezählt, nächste Karte */
export function skip(g) {
    if (locked(g)) return g
    const teams = g.teams.map((t, i) => (i === g.turn ? { ...t, bonks: t.bonks + 1 } : t))
    return advance(g, teams, 0)
}

/** Letzte reguläre Runde (nicht im Stechen)? */
export const isFinalRound = (g) => !g.tiebreak && g.round >= g.rounds
/** Kommt nach dieser die letzte reguläre Runde? */
export const nextIsFinal = (g) => !g.tiebreak && g.round + 1 === g.rounds

/** Ergebnis am Rundenende: Sieger oder Gleichauf-Erste (Stechen) oder weiter */
export function roundOutcome(g) {
    if (!g.tiebreak && g.round < g.rounds) return { winner: null, tied: [] }
    const pool = g.tiebreak ? g.order : allTeams(g.teams.length)
    const best = Math.max(...pool.map((i) => g.teams[i].score))
    const top = pool.filter((i) => g.teams[i].score === best)
    return top.length === 1 ? { winner: top[0], tied: [] } : { winner: null, tied: top }
}

/**
 * Zeit um: nächstes Team dieser Runde ist dran (die offene Karte fällt weg, ohne zu zählen).
 * Nach dem letzten Zug ist die Runde vorbei → Ergebnis steht in winner / tied.
 */
export function endTurn(g) {
    if (locked(g)) return g
    const base = { ...g, pos: g.pos + 1, drawn: g.drawn + 1 }
    if (!isLastTurn(g)) {
        const slot = g.slot + 1
        return { ...base, slot, turn: g.order[slot], turnGain: 0 }
    }
    const { winner, tied } = roundOutcome(g)
    return { ...base, roundOver: true, winner, tied }
}

/** Nächste Runde (oder Stechen der Gleichauf-Ersten) beginnen */
export function nextRound(g) {
    if (!g.roundOver || g.winner != null) return g
    const tiebreak = g.tied.length > 1
    const order = tiebreak ? g.tied.slice() : allTeams(g.teams.length)
    return {
        ...g,
        round: g.round + 1,
        order, slot: 0, turn: order[0],
        tiebreak, hadTiebreak: g.hadTiebreak || tiebreak,
        roundStart: g.teams.map((t) => t.score),
        turnGain: 0, roundOver: false, tied: [],
    }
}

/** Revanche: gleiche Teams und Regeln, Stand auf 0, neuer Stapel */
export function rematch(g, deck) {
    return newGame({ teams: g.teams.map((t) => t.name), rounds: g.rounds, time: g.time }, deck)
}

/** Rangliste nach Punkten (bei Gleichstand Reihenfolge der Teams); `scores` erlaubt einen älteren Stand */
export function ranking(g, scores = g.teams.map((t) => t.score)) {
    return g.teams
        .map((t, i) => ({ ...t, i, score: scores[i] }))
        .sort((a, b) => b.score - a.score || a.i - b.i)
}

/** Platz je Team (0 = Erster) für einen Punktestand */
export function places(scores) {
    const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b)
    const out = []
    order.forEach((t, pos) => { out[t] = pos })
    return out
}

/** Team, das den Buzzer am öftesten ausgelöst hat (null, wenn nie) */
export function mostBonked(g) {
    let best = null
    g.teams.forEach((t, i) => { if (t.bonks > 0 && (!best || t.bonks > best.bonks)) best = { ...t, i } })
    return best
}

/** Restzeit in ganzen Sekunden (aufgerundet) aus dem Endzeitpunkt */
export const secondsLeft = (endsAt, now) => Math.max(0, Math.ceil((endsAt - now) / 1000))

/** „1:05“ / „0:09“ */
export const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
