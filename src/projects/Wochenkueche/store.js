// Wochenküche – was gespeichert und geteilt wird (ohne React und ohne Firebase, damit testbar)
import { DEFAULTS, PERSON, IDS } from './data.js'

// Geteilte Felder. Schlüssel innerhalb der Felder sind meist „Woche|Zutat“ bzw. „Woche|d0…d6“.
export const SHARED = ['plans', 'okd', 'pins', 'skip', 'done', 'free', 'guests', 'bf', 'portions', 'extras', 'checked', 'empty', 'low', 'stockOk', 'orders', 'cooked', 'cfg', 'snap']
const WHOLE = ['cfg', 'snap']   // immer als Ganzes schreiben
const LOCAL = 'wk_data_v1'
const UI = 'wk_ui_v1'
const CODE = 'wk_code_v1'
export const CODE_CHARS = 'ACDEFGHJKLMNPQRTUVWXY34679'   // ohne leicht verwechselbare Zeichen
export const CODE_LEN = 10

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
export const same = (a, b) => {
    if (a === b) return true
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]))
    if (!isObj(a) || !isObj(b)) return false
    const k = Object.keys(a)
    return k.length === Object.keys(b).length && k.every((x) => x in b && same(a[x], b[x]))
}

/** Startzustand: die Tage vor dem 2.1.2027 stehen als „zuletzt gekocht“ drin (Tag 0 = 2.1.) */
export const fresh = () => ({
    plans: { 0: { brot: 'koerner', d0: 'gnocchi', d2: 'dal' } }, okd: {}, pins: {}, skip: {}, done: {}, free: {}, guests: {}, bf: {}, portions: {}, extras: [],
    checked: {}, empty: {}, low: {}, stockOk: {}, orders: {}, cooked: { gratin: -6, curry: -4, spaetzle: -3 }, cfg: DEFAULTS(), snap: null,
})

/** Zustand → speicherbares Objekt (eigene Artikel als Map, damit zwei Handys gleichzeitig ergänzen können) */
export const pack = (s) => {
    const o = {}
    SHARED.forEach((k) => { o[k] = k === 'extras' ? Object.fromEntries(s.extras.map((x) => [x.w + '|' + x.n, { w: x.w, n: x.n }])) : s[k] ?? null })
    return JSON.parse(JSON.stringify(o))   // wirft undefined raus, Wochen werden zu Text-Schlüsseln
}

/** Gespeichertes Objekt → Zustand; fehlt etwas oder ist es kaputt, gilt der Startwert */
export const unpack = (o) => {
    const f = fresh(), s = {}, d = isObj(o) ? o : {}
    SHARED.forEach((k) => { s[k] = k === 'extras' ? Object.values(isObj(d.extras) ? d.extras : {}).filter((x) => x && typeof x.n === 'string') : isObj(d[k]) ? d[k] : f[k] })
    // Früher „Passt, einkaufen“ (true) sperrte die ganze Woche vor dem Einkauf → wieder offen
    s.okd = Object.fromEntries(Object.entries(s.okd).filter(([, x]) => isObj(x)).map(([w, x]) => [w, { got: x.got || {}, low: x.low || [], pins: x.pins || [] }]))
    const c = s.cfg
    s.cfg = {
        ...f.cfg, ...c, w: { ...f.cfg.w, ...c.w },
        people: Array.isArray(c.people) && c.people.length ? c.people.map((q) => ({ ...PERSON(), ...q })) : f.cfg.people,
        slots: Object.fromEntries(IDS.map((id) => [id, { ...f.cfg.slots[id], ...(c.slots || {})[id] }])),
    }
    return s
}

/** Unterschiede als Liste [Pfad, Wert]; Wert undefined = löschen. So überschreiben sich zwei Handys nur, wenn sie dasselbe ändern. */
export const diff = (a, b) => {
    const out = []
    SHARED.forEach((k) => {
        if (same(a[k], b[k])) return
        if (WHOLE.includes(k) || !isObj(a[k]) || !isObj(b[k])) { out.push([[k], b[k]]); return }
        new Set([...Object.keys(a[k]), ...Object.keys(b[k])]).forEach((x) => { if (!same(a[k][x], b[k][x])) out.push([[k, x], b[k][x]]) })
    })
    return out
}

/** Neue Woche: Vorrat der Vorwoche festhalten und alte Häkchen wegwerfen, damit nichts endlos wächst */
export const rollover = (s, cur, stockAt, counts) => {
    if (cur < 2 || (s.snap && s.snap.w >= cur - 1)) return {}
    const old = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => parseInt(k, 10) >= cur - 3))
    // Ohne „Einkauf erledigt“ vergessene Wochen festschreiben, solange die Häkchen noch da sind
    const okd = { ...s.okd }
    Object.keys(s.plans).map(Number).forEach((w) => { if (w < cur - 1 && !okd[w] && counts(w)) okd[w] = { got: {}, low: [], pins: [] } })
    return { okd, snap: { w: cur - 1, stock: stockAt(cur - 1) }, checked: old(s.checked), empty: old(s.empty), extras: s.extras.filter((x) => x.w >= cur - 3), stockOk: old(s.stockOk) }
}

export const cleanCode = (t) => String(t || '').toUpperCase().replace(/^.*WOCHENKUECHE\//, '').split('').filter((c) => CODE_CHARS.includes(c)).join('').slice(0, CODE_LEN)
export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(CODE_LEN)), (n) => CODE_CHARS[n % CODE_CHARS.length]).join('')

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const write = (k, x) => { try { if (x == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(x)) } catch { /* privates Fenster */ } }
export const loadLocal = () => read(LOCAL)
export const saveLocal = (o) => write(LOCAL, o)
export const loadCode = () => { const c = read(CODE); return typeof c === 'string' && c.length === CODE_LEN ? c : null }
export const saveCode = (c) => write(CODE, c)
/** Bildschirm, Kochschritt und Timer überleben ein Neuladen (Handys werfen Seiten im Hintergrund raus), höchstens 6 Stunden */
export const loadUi = () => { const u = read(UI); return u && Date.now() - u.at < 6 * 36e5 ? u : null }
export const saveUi = (u) => write(UI, { ...u, at: Date.now() })
