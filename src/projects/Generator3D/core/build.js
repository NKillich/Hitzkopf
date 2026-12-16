// Baut aus einer Modell-Beschreibung (spec) die Netze: Querschnitt → Halterung → Gitter → gemeinsames Netz
// aller Farben (multinets.js: geteilte Grenzpunkte, Kanten am Spiegel und Farbgrenzen exakt).
// Läuft im Worker, ist aber reines JS (auch in Tests nutzbar).

import { compileModel } from './field.js'
import { volumeArea, overhangArea } from './mesher.js'
import { multiNets, splitSharp } from './multinets.js'
import { planMount, planText, unionFns } from './mount.js'
import { signedDistance } from './shape2d.js'

export const QUALITY = {
    preview: { target: 160000, minH: 0.5 },
    export: { target: 2600000, minH: 0.3 },
    fine: { target: 4500000, minH: 0.2 },
}

/** Querschnitt des Körpers an der Rückseite als 2D-Raster (mm) */
function crossSection(model, b, cell) {
    const pad = 2 * cell
    const x0 = b[0] - pad, y0 = b[1] - pad
    const w = Math.ceil((b[3] - b[0] + 2 * pad) / cell) + 1
    const h = Math.ceil((b[4] - b[1] + 2 * pad) / cell) + 1
    const inside = new Uint8Array(w * h)
    let sx = 0, sy = 0, c = 0
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const x = x0 + i * cell, y = y0 + j * cell
            if (model.bodyAt(x, y, 0) < 0) { inside[j * w + i] = 1; sx += x; sy += y; c++ }
        }
    }
    // echter 2D-Abstand in der Ebene der Rückseite (der 3D-Abstand wäre bei dünnen Teilen zu klein)
    const data = signedDistance(inside, w, h)
    for (let i = 0; i < data.length; i++) data[i] *= cell
    return { grid: { x0, y0, cell, w, h, data }, center: c ? [sx / c, sy / c] : [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2], filled: c }
}

/**
 * @param spec Modell (siehe spec.js)
 * @param quality 'preview' | 'export' | 'fine'
 * @returns {{layers, all, info}} layers = Netze je Farbe, all = ganzer Körper (nur Export)
 */
export function buildMeshes(spec, quality = 'preview', onProgress = null) {
    const q = QUALITY[quality] || QUALITY.preview
    const model = compileModel(spec)
    const b = model.printBounds
    const warnings = []
    if (!(b[5] > 0.5)) throw new Error('Das Objekt ist zu flach: nach dem Schnitt am Spiegel bleibt nichts übrig.')

    const size = [b[3] - b[0], b[4] - b[1], b[5]]
    const vol = size[0] * size[1] * size[2]
    const h = Math.max(q.minH, Math.cbrt(vol / q.target))

    // Querschnitt + Halterung + Name
    const cs = crossSection(model, b, Math.min(h, 0.8))
    if (!cs.filled) throw new Error('Das Objekt berührt den Spiegel nicht.')
    const text = spec.text ? planText(spec.text, spec.grids, cs.grid, cs.center) : null
    if (text && !text.fits) warnings.push('Der Name passt nicht ganz auf die Rückseite – kleiner schreiben oder verschieben.')
    const mount = planMount(spec.mount || { mode: 'flat' }, cs.grid, model.bodyAt, text ? [text.rect] : [])
    warnings.push(...mount.warnings)
    model.setMount(unionFns([...mount.fns, ...(text ? [text.fn] : [])]))

    // Gitter (2 Zellen Rand, damit alles geschlossen ist). Um eine halbe Zelle versetzt, damit kein
    // Gitterpunkt genau auf der Spiegelebene Z = 0 liegt (sonst wäre der Bereich dort nicht eindeutig).
    const m = 2
    const ox = b[0] - m * h, oy = b[1] - m * h, oz = -(m + 0.5) * h
    const nx = Math.ceil(size[0] / h) + 2 * m + 1
    const ny = Math.ceil(size[1] / h) + 2 * m + 1
    const nz = Math.ceil(b[5] / h) + 2 * m + 2
    const N = nx * ny * nz
    const G = model.groups.length
    const NL = 2 + G   // 0 = außen, 1 = hinter dem Spiegel, 2.. = Farbgruppen

    // φ je Bereich: negativ = drin. „Außen“ nutzt den Körper OHNE Spiegelebene (sonst wäre die Grenze nach außen
    // knapp über der Rückseite verbogen); hinter dem Spiegel (Z < 0) ist immer Bereich 1 – siehe labelOf.
    const buf = new Float64Array(G + 2)
    const phiAt = (X, Y, Z, out) => {
        model.evalLayers(X, Y, Z, buf)
        out[0] = -buf[1 + G]
        out[1] = Z
        for (let gi = 0; gi < G; gi++) out[2 + gi] = buf[1 + gi]
    }
    const labelOf = (Z, ph) => {
        if (Z < 0) return 1
        let best = 0
        for (let l = 2; l < NL; l++) if (ph[l] < ph[best]) best = l
        return best
    }

    // grobes Vorgitter: weit außerhalb liegende Blöcke überspringen
    const B = 4
    const gx = Math.ceil((nx - 1) / B) + 1, gy = Math.ceil((ny - 1) / B) + 1, gz = Math.ceil((nz - 1) / B) + 1
    const coarse = new Float32Array(gx * gy * gz)
    for (let k = 0; k < gz; k++) for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
        const X = ox + i * B * h, Y = oy + j * B * h, Z = oz + k * B * h
        const S = model.bodyAt(X, Y, Z)
        coarse[i + gx * (j + gy * k)] = S > -Z ? S : -Z
    }
    const skipAbove = B * 0.5 * Math.sqrt(3) * h * 1.6 + h

    const labels = new Uint8Array(N)
    const phis = new Float32Array(N * NL)
    const ph = new Float64Array(NL)
    for (let k = 0; k < nz; k++) {
        const Z = oz + k * h
        const ck = Math.round(k / B)
        for (let j = 0; j < ny; j++) {
            const Y = oy + j * h
            const cj = Math.round(j / B)
            for (let i = 0; i < nx; i++) {
                const idx = i + nx * (j + ny * k)
                const cv = coarse[Math.round(i / B) + gx * (cj + gy * ck)]
                const o = idx * NL
                if (cv > skipAbove) {
                    // sicher außerhalb: vor oder hinter dem Spiegel
                    labels[idx] = Z < 0 ? 1 : 0
                    phis[o] = -cv
                    phis[o + 1] = Z
                    for (let l = 2; l < NL; l++) phis[o + l] = cv
                    continue
                }
                phiAt(ox + i * h, Y, Z, ph)
                for (let l = 0; l < NL; l++) phis[o + l] = ph[l]
                labels[idx] = labelOf(Z, ph)
            }
        }
        if (onProgress && k % 8 === 0) onProgress(0.6 * (k / nz))
    }

    const grid = { nx, ny, nz, ox, oy, oz, h }
    const net = multiNets(grid, labels, phis, NL, phiAt)
    if (onProgress) onProgress(0.95)
    // Rückseite exakt plan
    for (const mesh of [...net.mats, net.all]) {
        const P = mesh.positions
        for (let i = 2; i < P.length; i += 3) if (P[i] < 0) P[i] = 0
    }
    const all = net.all
    const layers = model.groups.map((g, i) => ({ color: g.color, finish: g.finish, names: g.names, mesh: net.mats[i] }))
    // Ansicht: scharfe Kanten getrennt schattieren (nur Vorschau – Export braucht nur Punkte + Dreiecke)
    if (quality === 'preview') for (const l of layers) l.mesh.display = splitSharp(l.mesh)
    for (const l of layers) delete l.mesh.sharp
    delete all.sharp

    // Kennzahlen
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    let volume = 0
    for (const l of layers) {
        const P = l.mesh.positions
        for (let i = 0; i < P.length; i += 3) {
            for (let a = 0; a < 3; a++) {
                if (P[i + a] < bb[a]) bb[a] = P[i + a]
                if (P[i + a] > bb[a + 3]) bb[a + 3] = P[i + a]
            }
        }
        volume += volumeArea(l.mesh).volume
    }
    const orientation = spec.orientation === 'upright' ? 'upright' : 'back'
    const up = orientation === 'upright' ? [0, 1, 0] : [0, 0, 1]
    const bed = orientation === 'upright' ? bb[1] : 0
    const roofMax = orientation === 'back' ? Math.max(0, mount.recessDepth || 0, ...mount.magnets.map(mg => mg.top)) : 0
    // Überhänge an der Außenhaut (innere Grenzen zwischen Farben zählen nicht)
    const overhang = overhangArea(all, up, bed, Math.max(0.4, 1.5 * h), roofMax)

    let pauseZ = mount.pauseZ
    if (pauseZ != null && orientation === 'upright') {
        // stehend gedruckt: Pause, wenn die Tasche oben offen ist (obere Kante der Magnete)
        const tops = mount.magnets.map(mg => mg.y + (spec.mount.magD / 2 + 0.15) - bed)
        pauseZ = Math.ceil(Math.max(...tops) / 0.2 - 1e-6) * 0.2
        warnings.push('Stehend gedruckt liegen die Magnet-Taschen seitlich – vor dem Einlegen prüfen, ob sie oben noch offen sind.')
    }

    return {
        layers,
        all,
        info: {
            dims: [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]],
            bounds: bb,
            volume,
            overhang,
            orientation,
            magnets: mount.magnets,
            pauseZ,
            recessDepth: mount.recessDepth || null,
            backArea: mount.backArea,
            textFits: text ? text.fits : null,
            cell: h,
            warnings,
            triangles: all.indices.length / 3,
        },
    }
}
