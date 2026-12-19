import { describe, it, expect } from 'vitest'
import {
    newGame, hit, skip, passTurn, rematch, ranking, mostBonked, buildDeck, cardsOf, rememberPlayed,
    sanitizeSetup, secondsLeft, formatTime, currentCard, DEFAULT_SETUP, MIN_FRESH,
} from './ugaLogic'
import { PACKS, PACK_IDS } from './words'

// fester Zufall für Tests
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

const deckOf = (n) => Array.from({ length: n }, (_, i) => ({ w: `W${i}`, tag: 'T', pack: 'x' }))
const setup = { teams: ['A', 'B', 'C'], goal: 3, time: 60 }

describe('Begriffe', () => {
    it('kein Begriff doppelt, jedes Pack hat genug', () => {
        const all = PACKS.flatMap((p) => p.words)
        expect(new Set(all).size).toBe(all.length)
        for (const p of PACKS) expect(p.words.length).toBeGreaterThanOrEqual(60)
    })
})

describe('Spielablauf', () => {
    it('Häkchen gibt dem Team am Zug einen Punkt und zieht die nächste Karte', () => {
        let g = newGame(setup, deckOf(10))
        expect(currentCard(g).w).toBe('W0')
        g = hit(g)
        expect(g.teams[0].score).toBe(1)
        expect(currentCard(g).w).toBe('W1')
        expect(g.drawn).toBe(2)
        expect(g.used).toEqual(['W0'])
    })

    it('X zählt nur den Knopf, keine Strafe', () => {
        let g = skip(newGame(setup, deckOf(10)))
        expect(g.teams[0].score).toBe(0)
        expect(g.teams[0].bonks).toBe(1)
        expect(currentCard(g).w).toBe('W1')
    })

    it('Zug weitergeben geht reihum und überspringt die offene Karte', () => {
        let g = newGame(setup, deckOf(10))
        g = passTurn(g); expect(g.turn).toBe(1)
        g = passTurn(g); expect(g.turn).toBe(2)
        g = passTurn(g); expect(g.turn).toBe(0)
        expect(currentCard(g).w).toBe('W3')
        expect(g.used).toEqual([])
    })

    it('Ziel erreicht → sofort Sieg, danach zählt nichts mehr', () => {
        let g = newGame(setup, deckOf(10))
        g = hit(hit(hit(g)))
        expect(g.winner).toBe(0)
        const after = skip(hit(g))
        expect(after).toBe(g)
        expect(passTurn(g)).toBe(g)
    })

    it('Stapel läuft im Kreis, wenn er leer ist', () => {
        let g = newGame(setup, deckOf(2))
        g = skip(skip(g))
        expect(currentCard(g).w).toBe('W0')
    })

    it('Noch mal: gleiche Teams, alles auf 0', () => {
        let g = hit(skip(newGame(setup, deckOf(5))))
        g = rematch(g, deckOf(5))
        expect(g.teams.map((t) => [t.name, t.score, t.bonks])).toEqual([['A', 0, 0], ['B', 0, 0], ['C', 0, 0]])
        expect(g.goal).toBe(3)
        expect(g.winner).toBe(null)
    })

    it('Rangliste und meist getroffenes Team', () => {
        let g = newGame(setup, deckOf(20))
        g = hit(g); g = passTurn(g)
        g = hit(hit(g)); g = skip(skip(g)); g = passTurn(g)
        g = skip(g)
        expect(ranking(g).map((t) => t.name)).toEqual(['B', 'A', 'C'])
        expect(mostBonked(g).name).toBe('B')
        expect(mostBonked(newGame(setup, deckOf(3)))).toBe(null)
    })

    it('leere Namen bekommen den Standardnamen', () => {
        const g = newGame({ ...setup, teams: ['  ', 'B'] }, deckOf(3))
        expect(g.teams[0].name).toBe('Team Stein')
    })
})

describe('Stapel', () => {
    const cards = cardsOf(PACKS, ['haus', 'tier'])

    it('nur gewählte Packs', () => {
        expect(cards.every((c) => c.pack === 'haus' || c.pack === 'tier')).toBe(true)
        expect(cards.length).toBe(PACKS[0].words.length + PACKS[1].words.length)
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
})

describe('Setup und Zeit', () => {
    it('kaputtes Setup → Standard', () => {
        expect(sanitizeSetup(null, PACK_IDS)).toEqual(DEFAULT_SETUP)
        const s = sanitizeSetup({ teams: ['X'], goal: 7, time: 60, packs: ['tier', 'gibtsnicht', 'tier'] }, PACK_IDS)
        expect(s.teams).toEqual(['X', 'Team Speer'])
        expect(s.goal).toBe(25)
        expect(s.packs).toEqual(['tier'])
    })

    it('Restzeit rundet auf, nie unter 0', () => {
        expect(secondsLeft(10_000, 0)).toBe(10)
        expect(secondsLeft(10_000, 9_001)).toBe(1)
        expect(secondsLeft(10_000, 12_000)).toBe(0)
        expect(formatTime(65)).toBe('1:05')
        expect(formatTime(9)).toBe('0:09')
    })
})
