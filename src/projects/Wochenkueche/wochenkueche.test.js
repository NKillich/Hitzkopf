import { describe, expect, it } from 'vitest'
import { BF, IDS, INFO, NUT, PACK, PIC, R, TAGS, shelf, todayNo, weekNo } from './data.js'
import { Planner } from './planner.js'
import { CODE_CHARS, cleanCode, diff, fresh, newCode, pack, rollover, unpack } from './store.js'

const DONE = { got: {}, low: [], pins: [] }
const make = (o = {}, cur = 0, upto = cur + 2) => { const s = { ...fresh(), week: cur, ...o }; return { ...s, plans: new Planner(s, cur).fill(upto) } }
const apply = (base, changes) => { const b = structuredClone(base); changes.forEach(([[k, x], v]) => { if (x === undefined) b[k] = v; else if (v === undefined) delete b[k][x]; else b[k][x] = v }); return b }

describe('Rezeptdatenbank', () => {
    it('jedes Gericht ist vollständig', () => {
        Object.entries(R).forEach(([id, r]) => {
            expect(PIC[id], id).toMatch(/^M/)
            expect(r.s.length, id).toBeGreaterThan(2)
            if (r.g !== 'brot') { expect(INFO[id], id).toBeTruthy(); expect(TAGS[id], id).toBeTruthy(); expect(r.kcal, id).toBeGreaterThan(250) }
            r.p.forEach((i) => { expect(i.q, id + ' ' + i.n).toBeGreaterThan(0); expect('gkvtp').toContain(i.a) })
        })
    })
    it('gleiche Zutat hat überall dieselbe Einheit und Abteilung', () => {
        const seen = {}
        Object.values(R).flatMap((r) => r.p).forEach((i) => { const u = i.u.replace('Dosen', 'Dose') + i.a; expect(seen[i.n] ?? u, i.n).toBe(u); seen[i.n] = u })
    })
    it('Packungen haben Inhalt und Haltbarkeit', () => Object.entries(PACK).forEach(([n, p]) => { expect(p[0], n).toBeGreaterThan(0); expect(p[4], n).toBeGreaterThan(0) }))
    it('Hauptzutaten haben Nährwerte', () => expect(NUT['Griechischer Joghurt']).toBeTruthy())
    it('Skyr und Joghurt stehen bei der Milch', () => { expect(shelf('Skyr', 'k')).toBe('m'); expect(shelf('Griechischer Joghurt', 'k')).toBe('m'); expect(Object.keys(BF)).toContain('joghurt') })
})

describe('Kalender', () => {
    it('Woche beginnt am Samstag, vor dem Start gilt Woche 0', () => {
        expect(todayNo(new Date(2027, 0, 2, 0, 5))).toBe(0)
        expect(weekNo(new Date(2026, 11, 27))).toBe(0)
        expect(weekNo(new Date(2027, 0, 8, 23, 59))).toBe(0)
        expect(weekNo(new Date(2027, 0, 9))).toBe(1)
        expect(weekNo(new Date(2027, 6, 3))).toBe(26)   // Sommerzeit verschiebt nichts
    })
})

describe('Wochenplan', () => {
    it('füllt alle Tage ohne Wiederholung, am Wochenende deftig', () => {
        const s = make()
        ;[0, 1, 2].forEach((w) => {
            const ids = IDS.map((d) => s.plans[w][d])
            expect(new Set(ids).size).toBe(7)
            expect([R[ids[0]].g, R[ids[1]].g]).toEqual(['herz', 'herz'])
            expect(R[s.plans[w].brot].g).toBe('brot')
        })
        const all = [0, 1, 2].flatMap((w) => IDS.map((d) => s.plans[w][d]))
        expect(new Set(all).size).toBeGreaterThanOrEqual(19)
    })
    it('Mengen: abends plus nächster Mittag, Sonntag bis Montagmittag, Besuch zählt dazu', () => {
        const s = make({ guests: { '0|d3': 3 } }), k = new Planner(s, 0)
        expect(k.slotList(0).filter((x) => x.id !== 'brot').map((x) => k.porOf(0, x))).toEqual([4, 6, 4, 7, 4, 4, 2])
    })
    it('Sonntag kochfrei: Samstag reicht für beide Tage', () => {
        const s = make(); s.cfg.slots.d1.on = false
        const k = new Planner(s, 0)
        expect(k.porOf(0, k.slotList(0)[0])).toBe(10)
    })
    it('läuft ein ganzes Jahr stabil durch', () => {
        let s = { ...fresh(), week: 0 }
        for (let w = 0; w < 52; w++) {
            const k = () => new Planner({ ...s, week: w }, w)
            Object.assign(s, rollover(s, w, (x) => k().stockAt(x), (x) => k().counts(x)))
            s.plans = k().fill(w)
            const list = k().shopping()
            expect(list.buy.length).toBeGreaterThan(15)
            list.buy.forEach((e) => expect(e.qty, e.n).not.toMatch(/NaN|undefined|^0/))
            Object.assign(s, new Planner({ ...s, week: w }, w).close())
        }
    })
    it('nicht bestätigte vergangene Wochen zählen weder als gekocht noch als gekauft', () => {
        const s = make(), id = s.plans[0].d3
        expect(new Planner(s, 1).last(id, 7).d).toBe(-999)
        expect(new Planner({ ...s, okd: { 0: DONE } }, 1).last(id, 7).d).toBe(3)
        expect(new Planner(s, 1).stockAt(1)).not.toHaveProperty('Reis')
        expect(new Planner({ ...s, okd: { 0: DONE } }, 1).stockAt(1).Reis.q).toBeGreaterThan(0)
    })
    it('ausgefallenes Gericht bleibt als Vorrat', () => {
        const s = make({ okd: { 0: DONE } }), a = new Planner(s, 1).stockAt(1), b = new Planner({ ...s, skip: { '0|d2': true } }, 1).stockAt(1)
        expect(b['Rote Linsen'].q).toBeGreaterThan(a['Rote Linsen']?.q ?? 0)
    })
})

describe('Einkauf erledigt', () => {
    const tick = (s, list) => ({ ...s, checked: Object.fromEntries(list.map((e) => ['0|' + e.n, true])) })
    it('Abgehaktes ist gekauft, der Rest bleibt auf der Liste, alle Tage sind fest', () => {
        const s = make({ pins: { '0|d2': true } }), buy = new Planner(s, 0).shopping().buy, half = buy.slice(0, 20)
        const t = tick(s, half), d = { ...t, ...new Planner(t, 0).close() }
        expect(new Planner(d, 0).shopping().buy.map((e) => e.n)).toEqual(buy.slice(20).map((e) => e.n))
        expect([...IDS, 'brot'].every((id) => d.pins['0|' + id])).toBe(true)
        const back = { ...d, ...new Planner(d, 0).reopen() }
        expect(back.okd).toEqual({})
        expect(IDS.filter((id) => back.pins['0|' + id])).toEqual(['d2'])
        expect(new Planner(back, 0).shopping().buy).toEqual(buy)
    })
    it('ohne Häkchen gilt alles als gekauft, eigene Artikel und Grundvorrat auch', () => {
        const s = make({ extras: [{ n: 'Kaffee', w: 0 }], low: { Rapsöl: true } }), d = { ...s, ...new Planner(s, 0).close() }
        expect(new Planner(d, 0).shopping().buy).toEqual([])
        expect(d.low.Rapsöl).toBe(false)
        expect(new Planner(d, 0).reopen().low.Rapsöl).toBe(true)
    })
    it('nach dem Einkauf getauscht: nur Fehlendes kommt dazu, Übriges bleibt im Vorrat', () => {
        const s = make(), d = { ...s, ...new Planner(s, 0).close() }, other = Object.keys(R).find((id) => R[id].g === 'huelse' && !Object.values(s.plans[0]).includes(id))
        d.plans = { ...d.plans, 0: { ...d.plans[0], d2: other } }
        const miss = new Planner(d, 0).shopping().buy
        expect(miss.length).toBeGreaterThan(0); expect(miss.length).toBeLessThan(12)
        expect(new Planner(d, 1).stockAt(1)['Rote Linsen'].q).toBeGreaterThanOrEqual(200)
    })
    it('vergessen: ab der halben Liste zählt die Woche trotzdem', () => {
        const s = make(), buy = new Planner(s, 0).shopping().buy, n = buy.length
        expect(new Planner(tick(s, buy.slice(0, Math.floor(n / 2) - 1)), 1).counts(0)).toBe(false)
        const t = tick(s, buy.slice(0, Math.ceil(n / 2)))
        expect(new Planner(t, 1).counts(0)).toBe(true)
        const k = new Planner({ ...t, week: 3 }, 3), r = rollover({ ...t, week: 3 }, 3, (w) => k.stockAt(w), (w) => k.counts(w))
        expect(r.okd[0]).toBeTruthy(); expect(r.okd[1]).toBeUndefined()
    })
    it('alte Wochen-Bestätigung wird wieder geöffnet', () => expect(unpack({ okd: { 0: true, 1: DONE } }).okd).toEqual({ 1: DONE }))
    it('feste Tage bleiben beim Würfeln', () => {
        const s = make(), free = IDS.filter((d) => d !== 'd2' && d !== 'd4'), p = new Planner(s, 0).optimize(0, s.plans[0], free, { avoid: Object.fromEntries(free.map((d) => [d, [s.plans[0][d]]])) })
        expect([p.d2, p.d4]).toEqual([s.plans[0].d2, s.plans[0].d4]); expect(p.d3).not.toBe(s.plans[0].d3)
    })
})

describe('Speichern und Teilen', () => {
    it('pack → unpack verliert nichts', () => {
        const s = make({ extras: [{ n: 'Kaffee', w: 0 }], checked: { '0|Kartoffeln, festkochend': true } }), p = pack(s)
        expect(pack(unpack(p))).toEqual(p)
    })
    it('kaputte Daten geben den Startzustand', () => { expect(pack(unpack('x'))).toEqual(pack(fresh())); expect(unpack({ cfg: { people: [] } }).cfg.people.length).toBe(2) })
    it('zwei Handys haken gleichzeitig verschiedene Artikel ab', () => {
        const base = pack(make()), a = structuredClone(base), b = structuredClone(base)
        a.checked['0|Milch'] = true; b.checked['0|Eier'] = true; b.extras['0|Kaffee'] = { w: 0, n: 'Kaffee' }
        const both = apply(apply(base, diff(base, a)), diff(base, b))
        expect(both.checked).toEqual({ '0|Milch': true, '0|Eier': true })
        expect(both.extras['0|Kaffee'].n).toBe('Kaffee')
        const gone = structuredClone(both); delete gone.extras['0|Kaffee']
        expect(diff(both, gone)).toEqual([[['extras', '0|Kaffee'], undefined]])
        expect(diff(base, structuredClone(base))).toEqual([])
    })
    it('Code aus Link oder Eingabe', () => {
        const c = newCode()
        expect(c).toHaveLength(10); expect([...c].every((x) => CODE_CHARS.includes(x))).toBe(true)
        expect(cleanCode('https://nkillich.github.io/Hitzkopf/#wochenkueche/' + c)).toBe(c)
        expect(cleanCode(c.toLowerCase() + ' ')).toBe(c)
    })
})
