// Halterung an der Rückseite: Magnet-Taschen (mit Filzgleiter darüber oder eingeschlossen), Vertiefung für
// Gecko-/Noppenfolie oder flach. Alle Maße in mm, Rückseite bei Z = 0.

import { pocketFn, recessFn, engraveFn, unionFns } from './field.js'
import { sampleGrid } from './shape2d.js'

export const MOUNT_DEFAULTS = {
    mode: 'felt',        // felt = Magnet + Filzgleiter darüber · enclosed = Magnet eingeschlossen · gecko = Folie · flat = nichts
    count: 0,            // 0 = automatisch
    magD: 8, magH: 2,    // Magnet Ø × Höhe
    feltD: 12, feltT: 2, feltOver: 0.5,   // Filzgleiter Ø, Dicke, Überstand (steht so weit über die Rückseite)
    foilT: 1.5, foilOver: 0.3, margin: 3, // Folie: Dicke, Überstand, Rand rundum
}

const LAYER = 0.2
const FLOOR = 0.6     // Boden unter eingeschlossenen Magneten (3 Schichten)
const COVER = 1.0     // Material über der Tasche
const TOL = 0.15      // Spiel für Magnete (Radius)

/** Wie weit steht die Halterung über die Rückseite? (zählt zum Spalt am Spiegel) */
export function mountProtrusion(m) {
    if (m.mode === 'felt') return Math.max(0, Math.min(m.feltOver, m.feltT))
    if (m.mode === 'gecko') return Math.max(0, Math.min(m.foilOver, m.foilT))
    return 0
}

/** Taschen-Maße je Modus */
function pocketPlan(m) {
    const magR = m.magD / 2 + TOL
    if (m.mode === 'felt') {
        const feltDepth = Math.max(0, m.feltT - Math.max(0, m.feltOver))
        const feltR = m.feltD / 2 + 0.3
        const magTop = feltDepth + m.magH + 0.2
        return { clearR: Math.max(magR, feltR), need: magTop + COVER, magR, feltR, feltDepth, magTop }
    }
    if (m.mode === 'enclosed') {
        const magTop = FLOOR + m.magH + 0.2
        return { clearR: magR, need: magTop + COVER, magR, magTop }
    }
    return null
}

/**
 * Plant die Halterung. cs = Querschnitt an der Rückseite (2D-Raster in mm, negativ = Material),
 * bodyAt = Körper-Abstand in mm (ohne Aussparungen). avoid = Rechtecke [x0,y0,x1,y1], die frei bleiben (Name).
 */
export function planMount(m, cs, bodyAt, avoid = []) {
    const out = { fns: [], magnets: [], warnings: [], pauseZ: null }
    const csAt = (x, y) => sampleGrid(cs, x, y)
    let area = 0
    for (let i = 0; i < cs.data.length; i++) if (cs.data[i] < 0) area += cs.cell * cs.cell
    out.backArea = area

    if (m.mode === 'gecko') {
        const depth = Math.max(LAYER, m.foilT - Math.max(0, m.foilOver))
        out.fns.push(recessFn(csAt, m.margin, depth))
        out.recessDepth = depth
        return out
    }
    const plan = pocketPlan(m)
    if (!plan) return out

    // Kandidaten: genug Rand rundum und genug Material in der Tiefe
    const wall = 1.6
    const cand = []
    const step = Math.max(1, Math.round(1 / cs.cell))
    for (let j = 0; j < cs.h; j += step) {
        for (let i = 0; i < cs.w; i += step) {
            const v = cs.data[j * cs.w + i]
            if (v >= -(plan.clearR + wall)) continue
            const x = cs.x0 + i * cs.cell, y = cs.y0 + j * cs.cell
            if (avoid.some(r => x > r[0] - plan.clearR && x < r[2] + plan.clearR && y > r[1] - plan.clearR && y < r[3] + plan.clearR)) continue
            const deepEnough = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => bodyAt(x + dx * plan.clearR, y + dy * plan.clearR, plan.need) < -0.2)
            if (deepEnough) cand.push([x, y, v])
        }
    }

    const want = m.count > 0 ? m.count : Math.max(1, Math.min(6, Math.round(area / 2200)))
    const minGap = plan.clearR * 2 + 3
    const picked = []
    if (cand.length) {
        if (want === 1) {
            // ein Magnet: möglichst nah an der Flächenmitte
            let cx = 0, cy = 0, c = 0
            for (const [x, y] of cand) { cx += x; cy += y; c++ }
            cx /= c; cy /= c
            picked.push(cand.reduce((b, p) => (Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(b[0] - cx, b[1] - cy) ? p : b)))
        } else {
            picked.push(cand.reduce((b, p) => (p[2] < b[2] ? p : b)))
            while (picked.length < want) {
                let best = null, bestD = -1
                for (const p of cand) {
                    const d = Math.min(...picked.map(q => Math.hypot(p[0] - q[0], p[1] - q[1])))
                    if (d > bestD) { bestD = d; best = p }
                }
                if (!best || bestD < minGap) break
                picked.push(best)
            }
        }
    }

    for (const [x, y] of picked) {
        out.magnets.push({ x, y, top: plan.magTop })
        if (m.mode === 'felt') {
            if (plan.feltDepth > 0) out.fns.push(pocketFn({ x, y, r: plan.feltR, z0: -1, z1: plan.feltDepth }))
            out.fns.push(pocketFn({ x, y, r: plan.magR, z0: -1, z1: plan.magTop }))
        } else {
            out.fns.push(pocketFn({ x, y, r: plan.magR, z0: FLOOR, z1: plan.magTop }))
        }
    }
    if (m.mode === 'enclosed' && picked.length) out.pauseZ = Math.ceil(plan.magTop / LAYER - 1e-6) * LAYER
    if (!picked.length) out.warnings.push('Kein Platz für Magnete: Rückseite zu klein oder zu dünn. Objekt größer/tiefer machen oder kleinere Magnete wählen.')
    else if (picked.length < want) out.warnings.push(`Nur ${picked.length} von ${want} Magneten passen auf die Rückseite.`)
    return out
}

/** Gravur (Name) an der Rückseite; prüft, ob sie auf die Fläche passt */
export function planText(text, grids, cs, csCenter) {
    if (!text) return null
    const g = grids[text.g]
    const off = [csCenter[0] + (text.dx || 0), csCenter[1] + (text.dy || 0)]
    const shape = { k: 'grid', g: text.g, off }
    const r = g.inner
    const rect = [r[0] + off[0], r[1] + off[1], r[2] + off[0], r[3] + off[1]]
    const fits = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[0], rect[3]], [rect[2], rect[3]]].every(([x, y]) => sampleGrid(cs, x, y) < -0.8)
    return { fn: engraveFn(shape, grids, text.depth || 0.6), rect, fits }
}

export { unionFns }
