import { describe, it, expect } from 'vitest'
import {
    newGame, hit, skip, endTurn, nextRound, rematch, ranking, places, mostBonked, buildDeck, cardsOf, rememberPlayed,
    sanitizeSetup, secondsLeft, formatTime, currentCard, parseList, estimateCards, shortName, nextTeamIndex,
    estimateMinutes, isFinalRound, nextIsFinal, funStats, restoreGame, cleanCode, cloudId, dropKind, DEFAULT_SETUP, MIN_FRESH, TERM_MAX,
} from './ugaLogic'
import { PACKS, PACK_IDS } from './words'

// fester Zufall für Tests
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

const deckOf = (n) => Array.from({ length: n }, (_, i) => ({ w: `W${i}`, tag: 'T', pack: 'x' }))
const setup = { teams: ['A', 'B', 'C'], rounds: 2, time: 60 }
const hits = (g, n) => { for (let i = 0; i < n; i++) g = hit(g); return g }

describe('Spaß-Statistik', () => {
    it('bester Zug, schnellster Treffer, längste Serie, meiste Buzzer', () => {
        let g = newGame({ ...setup, rounds: 1 }, deckOf(40))
        g = hit(g, 4000); g = hit(g, 2500); g = skip(g); g = hit(g, 3000)   // A: 3 Punkte, Serie 2, schnellst 2,5 s
        g = endTurn(g)
        g = hit(g, 1200); g = skip(g); g = skip(g)                         // B: 1 Punkt, schnellst 1,2 s, 2 Buzzer
        g = endTurn(g)
        g = endTurn(g)                                                     // C: nichts
        expect(g.log.map((t) => [t.team, t.gain, t.best, t.bonks])).toEqual([[0, 3, 2, 1], [1, 1, 1, 2], [2, 0, 0, 0]])
        const st = Object.fromEntries(funStats(g).map((x) => [x.key, x]))
        expect([st.turn.value, st.turn.sub, st.turn.team]).toEqual(['3 Wörter', 'in Runde 1', 0])
        expect([st.fast.value, st.fast.sub, st.fast.team]).toEqual(['1,2 s', 'W5', 1])
        expect([st.streak.value, st.streak.team]).toEqual(['2 in Folge', 0])
        expect([st.bonk.value, st.bonk.team]).toEqual(['2×', 1])
    })

    it('ohne Treffer und Buzzer gibt es Ersatztexte', () => {
        let g = newGame(setup, deckOf(5))
        g = endTurn(endTurn(endTurn(g)))
        const st = Object.fromEntries(funStats(g).map((x) => [x.key, x]))
        expect([st.turn.value, st.fast.value, st.bonk.value, st.bonk.sub]).toEqual(['–', '–', '0×', 'Alle sauber!'])
    })
})

describe('Spielstand speichern', () => {
    it('übersteht JSON hin und zurück', () => {
        let g = hit(skip(newGame(setup, deckOf(10))), 900)
        g = endTurn(g)
        const back = restoreGame(JSON.parse(JSON.stringify(g)))
        expect(back).toEqual(g)
        expect(hit(back).teams[1].score).toBe(1)
    })

    it('kaputte oder fertige Stände werden verworfen', () => {
        expect(restoreGame(null)).toBe(null)
        expect(restoreGame({ teams: [] })).toBe(null)
        const g = newGame(setup, deckOf(5))
        expect(restoreGame({ ...g, deck: [] })).toBe(null)
        expect(restoreGame({ ...g, rounds: 0 })).toBe(null)
        expect(restoreGame({ ...g, turn: 2 })).toBe(null)
        expect(restoreGame({ ...g, winner: 1 })).toBe(null)
    })
})

describe('Begriffe', () => {
    it('kein Begriff doppelt (auch nicht in anderer Schreibweise), jede Kategorie hat 150', () => {
        const all = PACKS.flatMap((p) => p.words.map((w) => w.toLocaleLowerCase('de')))
        const dup = all.filter((w, i) => all.indexOf(w) !== i)
        expect(dup).toEqual([])
        for (const p of PACKS) expect([p.id, p.words.length]).toEqual([p.id, 150])
    })

    it('keine 18+-Kategorie, Begriffe sauber', () => {
        expect(PACKS.some((p) => p.adult)).toBe(false)
        for (const w of PACKS.flatMap((p) => p.words)) {
            expect(w).toBe(w.trim())
            expect(w.length).toBeLessThanOrEqual(TERM_MAX)
            expect(w).not.toMatch(/[,;\n]/)
        }
    })
})

describe('Spielablauf', () => {
    it('Häkchen gibt dem Team am Zug einen Punkt und zieht die nächste Karte', () => {
        let g = newGame(setup, deckOf(10))
        expect(currentCard(g).w).toBe('W0')
        g = hit(g)
        expect(g.teams[0].score).toBe(1)
        expect(g.turnGain).toBe(1)
        expect(currentCard(g).w).toBe('W1')
        expect(g.drawn).toBe(2)
        expect(g.used).toEqual(['W0'])
    })

    it('X zählt nur den Buzzer, keine Strafe', () => {
        let g = skip(newGame(setup, deckOf(10)))
        expect(g.teams[0].score).toBe(0)
        expect(g.teams[0].bonks).toBe(1)
        expect(currentCard(g).w).toBe('W1')
    })

    it('Zug weitergeben geht reihum, die offene Karte fällt weg, am Ende ist die Runde vorbei', () => {
        let g = newGame(setup, deckOf(10))
        expect(nextTeamIndex(g)).toBe(1)
        g = endTurn(g); expect(g.turn).toBe(1)
        g = endTurn(g); expect(g.turn).toBe(2)
        expect(nextTeamIndex(g)).toBe(null)
        g = endTurn(g)
        expect(g.roundOver).toBe(true)
        expect(g.winner).toBe(null)
        expect(currentCard(g).w).toBe('W3')
        expect(g.used).toEqual([])
        g = nextRound(g)
        expect([g.round, g.turn, g.roundOver]).toEqual([2, 0, false])
    })

    it('vor der letzten Runde kein Sieger, egal wie viele Punkte', () => {
        let g = newGame(setup, deckOf(40))
        expect([isFinalRound(g), nextIsFinal(g)]).toEqual([false, true])
        g = endTurn(hits(g, 9)); g = endTurn(hits(g, 1)); g = endTurn(g)
        expect([g.roundOver, g.winner, g.tied]).toEqual([true, null, []])
        expect(hit(g)).toBe(g)
        g = nextRound(g)
        expect(g.order).toEqual([0, 1, 2])
        expect(g.roundStart).toEqual([9, 1, 0])
        expect(g.tiebreak).toBe(false)
        expect([isFinalRound(g), nextIsFinal(g)]).toEqual([true, false])
    })

    it('nach der letzten Runde gewinnt die höchste Gesamtpunktzahl', () => {
        let g = newGame(setup, deckOf(40))
        g = endTurn(hits(g, 3)); g = endTurn(hits(g, 1)); g = endTurn(hits(g, 2))
        g = nextRound(g)
        g = endTurn(hits(g, 1)); g = endTurn(hits(g, 6)); g = endTurn(g)
        expect([g.roundOver, g.winner]).toEqual([true, 1])
        expect(nextRound(g)).toBe(g)
    })

    it('Gleichstand zählt nur, wenn die Ersten gleichauf sind', () => {
        let g = newGame({ ...setup, rounds: 1 }, deckOf(40))
        g = endTurn(hits(g, 4)); g = endTurn(hits(g, 3)); g = endTurn(hits(g, 3))
        expect(g.winner).toBe(0)    // B und C gleichauf, aber nicht vorn → kein Stechen
    })

    it('Stechen: nur die Gleichauf-Ersten bekommen je einen Extra-Zug, bis einer vorn liegt', () => {
        let g = newGame({ ...setup, rounds: 1 }, deckOf(60))
        g = endTurn(hits(g, 4)); g = endTurn(hits(g, 2)); g = endTurn(hits(g, 4))
        expect(g.winner).toBe(null)
        expect(g.tied).toEqual([0, 2])
        g = nextRound(g)
        expect([g.tiebreak, g.order, g.turn, g.round]).toEqual([true, [0, 2], 0, 2])
        expect([isFinalRound(g), nextIsFinal(g)]).toEqual([false, false])
        g = endTurn(hits(g, 1))
        expect(g.turn).toBe(2)
        g = endTurn(hits(g, 1))     // wieder gleichauf → noch ein Stechen
        expect(g.tied).toEqual([0, 2])
        g = nextRound(g)
        g = endTurn(g); g = endTurn(hits(g, 2))
        expect(g.winner).toBe(2)
        expect(g.hadTiebreak).toBe(true)
    })

    it('Stapel läuft im Kreis, wenn er leer ist', () => {
        let g = newGame(setup, deckOf(2))
        g = skip(skip(g))
        expect(currentCard(g).w).toBe('W0')
    })

    it('Revanche: gleiche Teams, alles auf 0', () => {
        let g = hit(skip(newGame(setup, deckOf(5))))
        g = rematch(g, deckOf(5))
        expect(g.teams.map((t) => [t.name, t.score, t.bonks])).toEqual([['A', 0, 0], ['B', 0, 0], ['C', 0, 0]])
        expect([g.rounds, g.winner, g.round]).toEqual([2, null, 1])
    })

    it('Rangliste, Plätze und meiste Buzzer', () => {
        let g = newGame(setup, deckOf(20))
        g = endTurn(hit(g))
        g = skip(skip(hits(g, 2))); g = endTurn(g)
        g = skip(g)
        expect(ranking(g).map((t) => t.name)).toEqual(['B', 'A', 'C'])
        expect(ranking(g, [0, 0, 5]).map((t) => t.name)).toEqual(['C', 'A', 'B'])
        expect(places([1, 2, 0])).toEqual([1, 0, 2])
        expect(mostBonked(g).name).toBe('B')
        expect(mostBonked(newGame(setup, deckOf(3)))).toBe(null)
    })

    it('leere Namen bekommen den Standardnamen, Kurzname ohne „Team“', () => {
        const g = newGame({ ...setup, teams: ['  ', 'B'] }, deckOf(3))
        expect(g.teams[0].name).toBe('Team Blitz')
        expect(shortName('Team Blitz')).toBe('Blitz')
        expect(shortName('Die Füchse')).toBe('Die Füchse')
    })
})

describe('Stapel', () => {
    const cards = cardsOf(PACKS, ['alltag', 'tiere'])

    it('nur gewählte Kategorien', () => {
        expect(cards.every((c) => c.pack === 'alltag' || c.pack === 'tiere')).toBe(true)
        expect(cards.length).toBe(300)
    })

    it('eigene Listen: gleiche Begriffe nur einmal, werden nicht gemerkt', () => {
        const own = { id: 'eigen1', name: 'Firma', tag: 'FIRMA', custom: true, words: ['Chef', 'Kühlschrank', 'kühlschrank'] }
        const c = cardsOf([...PACKS, own], ['alltag', 'eigen1'])
        expect(c.filter((x) => x.w.toLowerCase() === 'kühlschrank').length).toBe(1)
        const chef = c.find((x) => x.w === 'Chef')
        expect(chef.custom).toBe(true)
        const g = hit(newGame(setup, [chef, ...deckOf(3)]))
        expect(g.used).toEqual([])
    })

    it('neue Begriffe zuerst', () => {
        const played = cards.slice(0, 40).map((c) => c.w)
        const { deck, cleared } = buildDeck(cards, played, seeded(3))
        expect(cleared).toEqual([])
        expect(deck.length).toBe(cards.length)
        const firstFresh = deck.slice(0, cards.length - 40)
        expect(firstFresh.some((c) => played.includes(c.w))).toBe(false)
    })

    it('kaum noch neue → alles wieder frei', () => {
        const played = cards.slice(0, cards.length - (MIN_FRESH - 1)).map((c) => c.w)
        const { deck, cleared } = buildDeck(cards, played, seeded(5))
        expect(cleared.length).toBe(cards.length)
        expect(deck.length).toBe(cards.length)
    })

    it('Gemerktes wird begrenzt und ohne Doppelte fortgeschrieben', () => {
        expect(rememberPlayed(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c'])
        expect(rememberPlayed(['a', 'b', 'x'], ['c'], ['a', 'b'])).toEqual(['x', 'c'])
        expect(rememberPlayed(['a', 'b', 'c'], ['d'], [], 2)).toEqual(['c', 'd'])
    })

    it('Schätzung: eine Kategorie reicht fürs Standardspiel, das größte Spiel braucht mehr', () => {
        expect(estimateCards(DEFAULT_SETUP)).toBeLessThanOrEqual(150)
        expect(estimateCards({ teams: 4, rounds: 8, time: 90 })).toBeGreaterThan(300)
    })

    it('Spieldauer wie im Design: Runden × Teams × (Zeit + 20 s)', () => {
        expect(estimateMinutes(DEFAULT_SETUP)).toBe(13)
        expect(estimateMinutes({ teams: 1, rounds: 1, time: 1 })).toBe(1)
    })
})

describe('Eigene Liste einfügen', () => {
    it('Zeilen, Kommas, Aufzählungen, Doppelte, zu lange', () => {
        const long = 'x'.repeat(TERM_MAX + 1)
        expect(parseList('Chef\n- Kaffee, Drucker;  \n\n1. Meeting\n• chef\n' + long)).toEqual(['Chef', 'Kaffee', 'Drucker', 'Meeting'])
        expect(parseList('')).toEqual([])
        expect(parseList(null)).toEqual([])
    })
})

describe('Setup und Zeit', () => {
    it('kaputtes Setup → Standard', () => {
        expect(sanitizeSetup(null, PACK_IDS)).toEqual(DEFAULT_SETUP)
        const s = sanitizeSetup({ teams: ['X'], rounds: 7, time: 60, packs: ['tiere', 'gibtsnicht', 'tiere'] }, PACK_IDS)
        expect(s.teams).toEqual(['X', 'Team Turbo'])
        expect(s.rounds).toBe(5)
        expect(s.packs).toEqual(['tiere'])
        expect(sanitizeSetup({ packs: ['tiere', cloudId('K7QMX'), 'code:abc', 'code:B8S5O'] }, PACK_IDS).packs).toEqual(['tiere', 'code:K7QMX'])
    })

    it('alte Standardnamen (UGA UGA) werden zu den neuen, eigene bleiben', () => {
        const s = sanitizeSetup({ teams: ['Team Stein', 'Die Profis', 'Team Wolf'] }, PACK_IDS)
        expect(s.teams).toEqual(['Team Blitz', 'Die Profis', 'Team Rakete'])
    })

    it('Liste entfernen: löschen, nur vom Handy oder nur heute', () => {
        expect(dropKind({ cloud: true, mine: true }, false)).toBe('delete')
        expect(dropKind({ cloud: true, mine: false }, false)).toBe('remove')
        expect(dropKind({ cloud: true, mine: false }, true)).toBe('delete')
        expect(dropKind({ cloud: false }, true)).toBe('session')
    })

    it('Listen-Code säubern', () => {
        expect(cleanCode(' k7q-mx9 ')).toBe('K7QMX')
        expect(cleanCode('b8s5o')).toBe('')
        expect(cleanCode(null)).toBe('')
    })

    it('Restzeit rundet auf, nie unter 0', () => {
        expect(secondsLeft(10_000, 0)).toBe(10)
        expect(secondsLeft(10_000, 9_001)).toBe(1)
        expect(secondsLeft(10_000, 12_000)).toBe(0)
        expect(formatTime(65)).toBe('1:05')
        expect(formatTime(9)).toBe('0:09')
    })
})
