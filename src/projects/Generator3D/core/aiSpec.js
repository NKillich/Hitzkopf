// KI-Antwort (Firebase-Funktion generator3dShape) → geprüfte Teile im Format der Vorlagen.
// Alles wird begrenzt: Anzahl, Zahlenbereiche, Farben. Unbrauchbares fällt weg.

const num = (v, def, min, max) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const vec = (v, min = -90, max = 90) => [0, 1, 2].map(i => num(Array.isArray(v) ? v[i] : 0, 0, min, max))
const pos = (v, def = 1) => num(v, def, 0.5, 80)
const hex = (c, def) => (/^#[0-9a-f]{6}$/i.test(String(c)) ? String(c) : def)

const PALETTE = ['#FFC93C', '#FF8A3D', '#E8463A', '#5BBF5A', '#4C8DF0', '#8E6CD8', '#F7F5F0', '#2B2B2E']

function solidShape(s) {
    const c = vec(s.center)
    switch (s.type) {
        case 'sphere': return { t: 'sphere', c, r: pos(s.radius, 10) }
        case 'ellipsoid': { const r = vec(s.size, 0.5, 80).map(v => Math.max(0.5, v)); return { t: 'ellipsoid', c, r, rot: num(s.rot, 0, -360, 360) } }
        case 'capsule': return { t: 'capsule', a: c, b: vec(s.end), r: pos(s.radius, 4) }
        case 'cone': return { t: 'cone', a: c, b: vec(s.end), ra: pos(s.radius, 4), rb: pos(s.radius2, 3) }
        case 'box': { const h = vec(s.size, 0.5, 80).map(v => Math.max(0.5, v)); return { t: 'box', c, h, r: num(s.radius, 2, 0, 40), rot: num(s.rot, 0, -360, 360) } }
        case 'cylinder': return { t: 'cyl', c, r: pos(s.radius, 8), h: pos(Array.isArray(s.size) ? s.size[1] : 10, 10), round: num(s.radius2, 1, 0, 30), axis: 'y' }
        case 'torus': {
            const ap = num(Array.isArray(s.size) ? s.size[0] : 180, 180, 10, 180)
            return { t: 'torus', c, R: pos(s.radius, 15), r: pos(s.radius2, 4), ap: ap >= 180 ? null : ap, rot: num(s.rot, 0, -360, 360) }
        }
        default: return null
    }
}

function paintShape(s) {
    const [x, y] = vec(s.center)
    if (s.type === 'box') {
        const h = vec(s.size, 0.5, 80)
        return { t: 'col', s: { k: 'rrect', c: [x, y], h: [Math.max(0.8, h[0]), Math.max(0.8, h[1])], r: num(s.radius, 1, 0, 20) } }
    }
    if (s.type === 'ellipsoid') {
        const r = vec(s.size, 0.5, 80)
        return { t: 'col', s: { k: 'ellipse', c: [x, y], r: [Math.max(1, r[0]), Math.max(1, r[1])] } }
    }
    return { t: 'col', s: { k: 'circle', c: [x, y], r: Math.max(1.5, pos(s.radius, 3)) } }
}

/** Gibt { name, blend, parts } zurück oder wirft einen Fehler mit verständlicher Meldung */
export function sanitizeAi(raw) {
    if (!raw || !Array.isArray(raw.parts)) throw new Error('Die KI hat keine Figur geliefert.')
    let total = 0
    const parts = []
    raw.parts.slice(0, 12).forEach((p, i) => {
        const paint = !!p.paint
        const add = [], cut = []
        for (const s of (Array.isArray(p.shapes) ? p.shapes : []).slice(0, 16)) {
            if (total >= 80) break
            const n = paint ? paintShape(s) : solidShape(s)
            if (!n) continue
            total++
            ;(s.subtract && !paint ? cut : add).push(n)
        }
        if (!add.length) return
        let node = add.length === 1 ? add[0] : { t: 'union', k: paint ? 0 : 3, ch: add }
        if (cut.length) node = { t: 'sub', k: 1.5, a: node, b: cut.length === 1 ? cut[0] : { t: 'union', k: 0, ch: cut } }
        parts.push({
            key: `ai${i}`,
            name: String(p.name || `Teil ${i + 1}`).slice(0, 30),
            color: hex(p.color, PALETTE[i % PALETTE.length]),
            finish: p.finish === 'glanz' ? 'glanz' : 'matt',
            paint,
            ...(paint ? { skin: 1.2 } : { grow: 0.8 }),
            node,
        })
    })
    // Grundkörper zuerst
    const firstSolid = parts.findIndex(p => !p.paint)
    if (firstSolid < 0) throw new Error('Die KI-Figur hat keinen Körper.')
    if (firstSolid > 0) parts.unshift(parts.splice(firstSolid, 1)[0])
    return { name: String(raw.name || 'KI-Figur').slice(0, 40), blend: 2.5, parts }
}
