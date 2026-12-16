// Baut aus einer Modell-Beschreibung (spec) die Netze: Querschnitt → Halterung → Gitter → Surface Nets.
// Läuft im Worker, ist aber reines JS (auch in Tests nutzbar).

import { compileModel } from './field.js'
import { surfaceNets, volumeArea, overhangArea } from './mesher.js'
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

    // Gitter (2 Zellen Rand, damit alles geschlossen ist)
    const m = 2
    const ox = b[0] - m * h, oy = b[1] - m * h, oz = -m * h
    const nx = Math.ceil(size[0] / h) + 2 * m + 1
    const ny = Math.ceil(size[1] / h) + 2 * m + 1
    const nz = Math.ceil(b[5] / h) + 2 * m + 1
    const N = nx * ny * nz
    const L = model.nLayers
    const single = model.groups.length === 1
    const wantAll = quality !== 'preview' && !single
    // Ebene 0 = ganzer Körper, 1.. = Farben. Bei einer Farbe reicht Ebene 0.
    const layerIds = single ? [0] : wantAll ? [...Array(L).keys()] : [...Array(L).keys()].slice(1)
    const vals = layerIds.map(() => new Float32Array(N))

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

    const buf = new Float64Array(L)
    for (let k = 0; k < nz; k++) {
        const Z = oz + k * h
        const ck = Math.round(k / B)
        for (let j = 0; j < ny; j++) {
            const Y = oy + j * h
            const cj = Math.round(j / B)
            for (let i = 0; i < nx; i++) {
                const idx = i + nx * (j + ny * k)
                const cv = coarse[Math.round(i / B) + gx * (cj + gy * ck)]
                if (cv > skipAbove) {
                    for (let l = 0; l < layerIds.length; l++) vals[l][idx] = cv
                    continue
                }
                model.evalLayers(ox + i * h, Y, Z, buf)
                for (let l = 0; l < layerIds.length; l++) vals[l][idx] = buf[layerIds[l]]
            }
        }
        if (onProgress && k % 8 === 0) onProgress(0.7 * (k / nz))
    }

    const grid = { nx, ny, nz, ox, oy, oz, h }
    const meshes = layerIds.map((id, l) => {
        const mesh = surfaceNets(vals[l], grid, model.layerFn(id), { project: 2 })
        // Rückseite exakt plan: Punkte, die die Projektion knapp hinter Z = 0 schiebt, zurück auf 0
        const P = mesh.positions
        for (let i = 2; i < P.length; i += 3) if (P[i] < 0) P[i] = 0
        if (onProgress) onProgress(0.7 + 0.3 * ((l + 1) / layerIds.length))
        return mesh
    })

    const groupMeshes = single ? [meshes[0]] : wantAll ? meshes.slice(1) : meshes
    const all = single ? meshes[0] : wantAll ? meshes[0] : null
    const layers = model.groups.map((g, i) => ({ color: g.color, finish: g.finish, names: g.names, mesh: groupMeshes[i] }))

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
    const outer = model.layerFn(0)
    const keep = (x, y, z) => outer(x, y, z) > -0.6 * h
    const overhang = all
        ? overhangArea(all, up, bed, Math.max(0.4, 1.5 * h), roofMax)
        : layers.reduce((s, l) => s + overhangArea(l.mesh, up, bed, Math.max(0.4, 1.5 * h), roofMax, layers.length > 1 ? keep : null), 0)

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
            triangles: layers.reduce((s, l) => s + l.mesh.indices.length / 3, 0),
        },
    }
}
