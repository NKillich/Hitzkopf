// UGA UGA – Spiellogik ohne React (ein Handy, Teams wechseln sich ab)
// Ein Zug: das Team am Zug erklärt Begriffe mit Wörtern aus nur einer Silbe.
// Häkchen = +1 Punkt, X = „Der Knopf traf“ (neutral, nur gezählt). Wer zuerst das Ziel hat, gewinnt sofort.

export const TEAM_COLORS = ['#FB682A', '#FCA93D', '#7FC8A9', '#B9A4F0']
export const TEAM_NAMES = ['Team Stein', 'Team Speer', 'Team Wolf', 'Team Bär']
export const MIN_TEAMS = 2
export const MAX_TEAMS = 4
export const GOALS = [15, 25, 40]
export const TIMES = [45, 60, 90]
export const NAME_MAX = 18
/** Weniger neue Begriffe als das → gespielte der gewählten Packs wieder freigeben */
export const MIN_FRESH = 30

export const DEFAULT_SETUP = {
    teams: TEAM_NAMES.slice(0, 2),
    goal: 25,
    time: 60,
    packs: ['haus', 'tier'],
}

export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').slice(0, NAME_MAX)
const teamName = (s, i) => cleanName(s).trim() || TEAM_NAMES[i]

/** Gespeichertes Setup prüfen – alles Unbekannte fällt auf den Standard zurück */
export function sanitizeSetup(raw, packIds) {
    const s = raw && typeof raw === 'object' ? raw : {}
    let teams = Array.isArray(s.teams) ? s.teams.slice(0, MAX_TEAMS).map((t) => cleanName(t)) : DEFAULT_SETUP.teams
    while (teams.length < MIN_TEAMS) teams = [...teams, TEAM_NAMES[teams.length]]
    const packs = Array.isArray(s.packs) ? s.packs.filter((p) => packIds.includes(p)) : DEFAULT_SETUP.packs
    return {
        teams,
        goal: GOALS.includes(s.goal) ? s.goal : DEFAULT_SETUP.goal,
        time: TIMES.includes(s.time) ? s.time : DEFAULT_SETUP.time,
        packs: [...new Set(packs)],
    }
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

/** Alle Karten der gewählten Packs: { w, tag, pack } */
export function cardsOf(packs, packIds) {
    const out = []
    for (const p of packs) {
        if (!packIds.includes(p.id)) continue
        for (const w of p.words) out.push({ w, tag: p.tag, pack: p.id })
    }
    return out
}

/**
 * Stapel bauen: erst die noch nicht gespielten Begriffe (gemischt), dahinter die gespielten.
 * Sind kaum noch neue übrig, gelten die gespielten dieser Packs wieder als neu (`cleared`).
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
export function rememberPlayed(played, words, cleared = [], max = 3000) {
    const drop = new Set([...cleared, ...words])
    const kept = played.filter((w) => !drop.has(w))
    return [...kept, ...words].slice(-max)
}

/** Neues Spiel aus Setup + Stapel */
export function newGame(setup, deck) {
    return {
        teams: setup.teams.map((n, i) => ({ name: teamName(n, i), color: TEAM_COLORS[i], score: 0, bonks: 0 })),
        goal: setup.goal,
        time: setup.time,
        turn: 0,
        deck,
        pos: 0,         // aktuelle Karte im Stapel
        drawn: 1,       // Karten in diesem Spiel (Anzeige „Nr.“)
        winner: null,
        used: [],       // in diesem Spiel erledigte Begriffe (fürs Merken)
    }
}

export const currentCard = (g) => g.deck.length ? g.deck[g.pos % g.deck.length] : null
export const currentTeam = (g) => g.teams[g.turn]
export const nextTeamIndex = (g) => (g.turn + 1) % g.teams.length

function advance(g, teams) {
    const card = currentCard(g)
    return { ...g, teams, pos: g.pos + 1, drawn: g.drawn + 1, used: card ? [...g.used, card.w] : g.used }
}

/** Häkchen: +1 für das Team am Zug, nächste Karte. Erreicht es das Ziel, ist das Spiel sofort aus. */
export function hit(g) {
    if (g.winner != null) return g
    const teams = g.teams.map((t, i) => (i === g.turn ? { ...t, score: Math.min(g.goal, t.score + 1) } : t))
    const next = advance(g, teams)
    return teams[g.turn].score >= g.goal ? { ...next, winner: g.turn } : next
}

/** X: Der Knopf traf – kein Punktabzug, nur gezählt, nächste Karte */
export function skip(g) {
    if (g.winner != null) return g
    const teams = g.teams.map((t, i) => (i === g.turn ? { ...t, bonks: t.bonks + 1 } : t))
    return advance(g, teams)
}

/** Zeit um → das nächste Team ist dran (die offene Karte wird übersprungen, ohne zu zählen) */
export function passTurn(g) {
    if (g.winner != null) return g
    return { ...g, turn: nextTeamIndex(g), pos: g.pos + 1, drawn: g.drawn + 1 }
}

/** Noch mal: gleiche Teams und Regeln, Stand auf 0, weiter im (neuen) Stapel */
export function rematch(g, deck) {
    return {
        ...newGame({ teams: g.teams.map((t) => t.name), goal: g.goal, time: g.time }, deck),
    }
}

/** Rangliste: Punkte absteigend, bei Gleichstand Reihenfolge der Teams */
export const ranking = (g) => g.teams
    .map((t, i) => ({ ...t, i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)

/** Team, das am öftesten vom Knopf getroffen wurde (null, wenn nie) */
export function mostBonked(g) {
    let best = null
    g.teams.forEach((t, i) => { if (t.bonks > 0 && (!best || t.bonks > best.bonks)) best = { ...t, i } })
    return best
}

/** Restzeit in ganzen Sekunden (aufgerundet) aus dem Endzeitpunkt */
export const secondsLeft = (endsAt, now) => Math.max(0, Math.ceil((endsAt - now) / 1000))

/** „1:05“ / „0:09“ */
export const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
