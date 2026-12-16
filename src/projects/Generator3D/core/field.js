// Modell → Abstandsfelder in Druck-Koordinaten (mm).
// Druck-Koordinaten: X rechts, Y oben, Z aus dem Spiegel; Rückseite (liegt am Spiegel) bei Z = 0.
// Mit Spaltausgleich wird das Objekt nicht in der Mitte, sondern um `cut` mm weiter vorne geschnitten.
//
// Farben: Teile stehen nach Rang in der Liste (erstes Formteil = Grundkörper, spätere liegen darüber).
// Jeder Punkt des Körpers gehört genau einem Teil → pro Farbe ein geschlossenes Netz, die zusammen passen.

import { compile, smin, bounds, unionBounds } from './sdf.js'
import { compile2d } from './shape2d.js'

export const colorKey = (p) => `${String(p.color).toLowerCase()}|${p.finish || 'matt'}`

export function compileModel(spec) {
    const grids = spec.grids || []
    const s = spec.scale, f = spec.zScale || 1, cut = spec.cut || 0
    const lip = s * Math.min(1, f)
    const parts = spec.parts
    const fns = parts.map(p => compile(p.node, grids))
    const n = parts.length
    const paint = parts.map(p => !!p.paint)
    const grow = parts.map(p => (p.grow || 0) * s)
    const skin = parts.map(p => (p.skin ? p.skin : 0))
    const blend = (spec.blend || 0) * s
    const baseIdx = paint.indexOf(false)
    if (baseIdx < 0) throw new Error('Das Modell hat keinen Körper.')

    // Farbgruppen
    const groups = []
    const groupOf = new Int32Array(n)
    parts.forEach((p, i) => {
        const key = colorKey(p)
        let g = groups.findIndex(x => x.key === key)
        if (g < 0) { g = groups.length; groups.push({ key, color: p.color, finish: p.finish || 'matt', names: [] }) }
        groups[g].names.push(p.name || p.key)
        groupOf[i] = g
    })

    let mount = null   // (X, Y, Z) → Abstand der Aussparungen (negativ = Hohlraum)

    const evalParts = (X, Y, Z, out) => {
        const x = X / s, y = Y / s, z = (Z + cut) / (s * f)
        for (let i = 0; i < n; i++) out[i] = fns[i](x, y, z) * lip
    }
    const unionOf = (out) => {
        let S = Infinity
        for (let i = 0; i < n; i++) if (!paint[i]) S = S === Infinity ? out[i] : smin(S, out[i], blend)
        return S
    }
    const printOf = (S, X, Y, Z) => {
        let P = S > -Z ? S : -Z
        if (mount) { const m = -mount(X, Y, Z); if (m > P) P = m }
        return P
    }

    const tmp = new Float64Array(n)
    const claim = new Float64Array(n)

    /** Alle Felder an einem Punkt: out[0] = ganzer Körper, out[1 + g] = Farbgruppe g, out[1 + G] (falls Platz) = Körper ohne Spiegelebene. Rückgabe: S */
    const evalLayers = (X, Y, Z, out) => {
        evalParts(X, Y, Z, tmp)
        const S = unionOf(tmp)
        const P = printOf(S, X, Y, Z)
        out[0] = P
        // optional dahinter: Körper ohne Spiegelebene (nur Halterung abgezogen) – für die Grenze nach außen
        if (out.length > 1 + groups.length) {
            let Pn = S
            if (mount) { const m = -mount(X, Y, Z); if (m > Pn) Pn = m }
            out[1 + groups.length] = Pn
        }
        for (let g = 0; g < groups.length; g++) out[1 + g] = Infinity
        for (let i = 0; i < n; i++) {
            let c = tmp[i] - grow[i]
            if (skin[i] > 0) { const sk = -(S + skin[i]); if (sk > c) c = sk }
            claim[i] = c
        }
        let suffix = -Infinity   // max(-claim[j]) über alle späteren Teile
        for (let i = n - 1; i >= 0; i--) {
            if (i >= baseIdx) {
                let r = P > suffix ? P : suffix
                if (i !== baseIdx && claim[i] > r) r = claim[i]
                const g = 1 + groupOf[i]
                if (r < out[g]) out[g] = r
            }
            if (-claim[i] > suffix) suffix = -claim[i]
        }
        return S
    }

    const layerFn = (layer) => {
        const buf = new Float64Array(groups.length + 1)
        return (X, Y, Z) => { evalLayers(X, Y, Z, buf); return buf[layer] }
    }

    /** Ungeschnittener Körper in mm (für Querschnitt und Tiefenprüfung) */
    const bodyAt = (X, Y, Z) => { evalParts(X, Y, Z, tmp); return unionOf(tmp) }

    const solid = parts.filter(p => !p.paint).map(p => bounds(p.node, grids))
    const db = unionBounds(solid)
    const pad = blend * 0.5
    const printBounds = [db[0] * s - pad, db[1] * s - pad, 0, db[3] * s + pad, db[4] * s + pad, db[5] * s * f - cut + pad]

    return {
        groups, evalLayers, layerFn, bodyAt, printBounds, designBounds: db,
        nLayers: groups.length + 1,
        setMount: (fn) => { mount = fn },
    }
}

// ---------- Halterung: Taschen, Vertiefungen, Gravur ----------

/** Zylinder-Tasche entlang Z (Hohlraum), z0..z1 */
export const pocketFn = ({ x, y, r, z0, z1 }) => (X, Y, Z) => {
    const dr = Math.hypot(X - x, Y - y) - r
    const dz = Math.max(z0 - Z, Z - z1)
    return dr > 0 && dz > 0 ? Math.hypot(dr, dz) : Math.max(dr, dz)
}

/** Fügt Hohlraum-Felder zusammen (Vereinigung) */
export function unionFns(fns) {
    if (!fns.length) return null
    return (X, Y, Z) => {
        let d = Infinity
        for (const f of fns) { const v = f(X, Y, Z); if (v < d) d = v }
        return d
    }
}

/** Gravur aus einem 2D-Raster (mm), Tiefe depth ab der Rückseite */
export const engraveFn = (shape, grids, depth) => {
    const f = compile2d(shape, grids)
    return (X, Y, Z) => Math.max(f(X, Y), Z - depth, -1 - Z)
}

/** Flache Vertiefung für Gecko-/Noppenfolie: Querschnitt um margin verkleinert, Tiefe depth */
export const recessFn = (cs, margin, depth) => (X, Y, Z) => Math.max(cs(X, Y) + margin, Z - depth, -1 - Z)
