import { describe, expect, it } from 'vitest'
import { BF, IDS, INFO, NUT, PACK, PIC, R, TAGS, shelf, todayNo, weekNo } from './data.js'
import { Planner } from './planner.js'
import { CODE_CHARS, cleanCode, diff, fresh, newCode, pack, rollover, unpack } from './store.js'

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
            Object.assign(s, rollover(s, w, (x) => k().stockAt(x)))
            s.plans = k().fill(w)
            const list = k().shopping()
            expect(list.buy.length).toBeGreaterThan(15)
            list.buy.forEach((e) => expect(e.qty, e.n).not.toMatch(/NaN|undefined|^0/))
            s.okd = { ...s.okd, [w]: true }
        }
    })
    it('nicht bestätigte vergangene Wochen zählen weder als gekocht noch als gekauft', () => {
        const s = make(), id = s.plans[0].d3
        expect(new Planner(s, 1).last(id, 7).d).toBe(-999)
        expect(new Planner({ ...s, okd: { 0: true } }, 1).last(id, 7).d).toBe(3)
        expect(new Planner(s, 1).stockAt(1)).not.toHaveProperty('Reis')
        expect(new Planner({ ...s, okd: { 0: true } }, 1).stockAt(1).Reis.q).toBeGreaterThan(0)
    })
    it('ausgefallenes Gericht bleibt als Vorrat', () => {
        const s = make({ okd: { 0: true } }), a = new Planner(s, 1).stockAt(1), b = new Planner({ ...s, skip: { '0|d2': true } }, 1).stockAt(1)
        expect(b['Rote Linsen'].q).toBeGreaterThan(a['Rote Linsen']?.q ?? 0)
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
