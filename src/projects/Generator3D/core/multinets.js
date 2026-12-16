// Ein gemeinsames Netz für alle Farben (Multi-Material Surface Nets).
//
// Jeder Gitterpunkt bekommt einen Bereich: 0 = außen, 1 = hinter dem Spiegel (Z < 0), 2.. = Farbgruppe.
// Zwischen zwei Bereichen liegt eine Grenzfläche (Nullstelle von φa − φb). Ein Punkt pro Zelle, ein Viereck
// pro Gitterkante mit Bereichswechsel – benachbarte Farben teilen sich dieselben Punkte (keine Lücken).
//
// Punkte setzen:
//  - 2 Bereiche, glatt: Newton-Schritt genau auf die Grenzfläche (Normale aus dem Gradienten)
//  - 2 Bereiche, scharfe Kante (z. B. Tasche): QEF wie beim Dual Contouring
//  - 3+ Bereiche = Linie, an der Flächen zusammentreffen (Kante am Spiegel = außen/hinten/Farbe,
//    Farbgrenze auf der Oberfläche = außen/Farbe A/Farbe B): QEF + Gauß-Newton genau auf diese Linie.
//    Diese Punkte sind „scharf“ – in der Ansicht werden ihre Normalen je Fläche getrennt.

import { qef } from './mesher.js'

const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
const ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]

export const OUT = 0, BED = 1
export const isMat = (l) => l >= 2

// Trennfunktion zweier Bereiche (negativ = Seite a). Die Grenze zum Spiegel ist immer genau Z = 0
// (φ[BED] = Z), unabhängig davon, wie tief man im Körper steckt.
const sep = (F, o, a, b) => (a === BED ? F[o + BED] : b === BED ? -F[o + BED] : F[o + a] - F[o + b])

/** kleines lineares Gleichungssystem (n ≤ 3) per Gauß-Elimination; A wird überschrieben */
function solve(A, b, n) {
    for (let c = 0; c < n; c++) {
        let p = c
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r * 3 + c]) > Math.abs(A[p * 3 + c])) p = r
        if (Math.abs(A[p * 3 + c]) < 1e-14) return false
        if (p !== c) {
            for (let k = 0; k < n; k++) { const t = A[c * 3 + k]; A[c * 3 + k] = A[p * 3 + k]; A[p * 3 + k] = t }
            const t = b[c]; b[c] = b[p]; b[p] = t
        }
        for (let r = c + 1; r < n; r++) {
            const f = A[r * 3 + c] / A[c * 3 + c]
            for (let k = c; k < n; k++) A[r * 3 + k] -= f * A[c * 3 + k]
            b[r] -= f * b[c]
        }
    }
    for (let c = n - 1; c >= 0; c--) {
        let s = b[c]
        for (let k = c + 1; k < n; k++) s -= A[c * 3 + k] * b[k]
        b[c] = s / A[c * 3 + c]
    }
    return true
}

/**
 * @param g Gitter { nx, ny, nz, ox, oy, oz, h }
 * @param labels Uint8Array Bereich je Gitterpunkt
 * @param phis Float32Array Werte φ je Gitterpunkt und Bereich (Index p * NL + l)
 * @param NL Anzahl Bereiche (2 + Farbgruppen)
 * @param phiAt (x, y, z, out) → alle φ an einer Stelle
 * @returns {{ mats: Mesh[], all: Mesh }} je Farbgruppe ein geschlossenes Netz + Außenhaut
 */
export function multiNets(g, labels, phis, NL, phiAt) {
    const { nx, ny, nz, ox, oy, oz, h } = g
    const cx = nx - 1, cy = ny - 1, cz = nz - 1
    const nMat = NL - 2
    const cellVert = new Int32Array(cx * cy * cz).fill(-1)
    const pos = [], nrm = [], pa = [], pb = [], sharp = []

    const Pc = new Float64Array(NL), Pp = new Float64Array(NL), Pm = new Float64Array(NL)
    const grad = new Float64Array(3 * NL)
    const e = h * 0.15
    const gradAt = (x, y, z) => {
        phiAt(x + e, y, z, Pp); phiAt(x - e, y, z, Pm)
        for (let l = 0; l < NL; l++) grad[l] = (Pp[l] - Pm[l]) / (2 * e)
        phiAt(x, y + e, z, Pp); phiAt(x, y - e, z, Pm)
        for (let l = 0; l < NL; l++) grad[NL + l] = (Pp[l] - Pm[l]) / (2 * e)
        phiAt(x, y, z + e, Pp); phiAt(x, y, z - e, Pm)
        for (let l = 0; l < NL; l++) grad[2 * NL + l] = (Pp[l] - Pm[l]) / (2 * e)
    }

    // Newton-Schritte genau auf die Grenzfläche a|b, höchstens h vom Anker weg. Ergebnis in pt, Normale in nv3.
    const pt = new Float64Array(3), nv3 = new Float64Array(3)
    const newton = (a, b, x, y, z) => {
        const ax = x, ay = y, az = z
        for (let it = 0; it <= 2; it++) {
            phiAt(x, y, z, Pc)
            gradAt(x, y, z)
            const d = sep(Pc, 0, a, b)
            const gx = sep(grad, 0, a, b), gy = sep(grad, NL, a, b), gz = sep(grad, 2 * NL, a, b)
            const gl = gx * gx + gy * gy + gz * gz
            if (gl > 1e-20) { const l = Math.sqrt(gl); nv3[0] = gx / l; nv3[1] = gy / l; nv3[2] = gz / l }
            if (it === 2 || gl < 1e-20) break
            const s = d / gl
            let tx = x - gx * s, ty = y - gy * s, tz = z - gz * s
            const ddx = tx - ax, ddy = ty - ay, ddz = tz - az
            const dl = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz)
            if (dl > h) { const c = h / dl; tx = ax + ddx * c; ty = ay + ddy * c; tz = az + ddz * c }
            x = tx; y = ty; z = tz
        }
        pt[0] = x; pt[1] = y; pt[2] = z
    }

    const lab = new Int32Array(8), cid = new Int32Array(8)
    const xp = new Float64Array(36), xn = new Float64Array(36), xa = new Int32Array(12), xb = new Int32Array(12)
    const set = new Int32Array(8)
    const A = new Float64Array(9), rv = new Float64Array(3), J = new Float64Array(9)

    for (let k = 0; k < cz; k++) {
        for (let j = 0; j < cy; j++) {
            for (let i = 0; i < cx; i++) {
                let mixed = false, mat = false
                for (let c = 0; c < 8; c++) {
                    const id = (i + CO[c][0]) + nx * ((j + CO[c][1]) + ny * (k + CO[c][2]))
                    cid[c] = id
                    lab[c] = labels[id]
                    if (lab[c] !== lab[0]) mixed = true
                    if (lab[c] >= 2) mat = true
                }
                if (!mixed || !mat) continue

                // Schnittpunkte auf den Kanten (nur Grenzen, an denen eine Farbe beteiligt ist)
                let cnt = 0, sx = 0, sy = 0, sz = 0, ns = 0
                for (const [a, b] of ED) {
                    const la = lab[a], lb = lab[b]
                    if (la === lb || (la < 2 && lb < 2)) continue
                    const hA = sep(phis, cid[a] * NL, la, lb)
                    const hB = sep(phis, cid[b] * NL, la, lb)
                    let t = hA / (hA - hB)
                    if (!(t >= 0 && t <= 1)) t = 0.5
                    const px = CO[a][0] + (CO[b][0] - CO[a][0]) * t
                    const py = CO[a][1] + (CO[b][1] - CO[a][1]) * t
                    const pz = CO[a][2] + (CO[b][2] - CO[a][2]) * t
                    xp[cnt * 3] = px; xp[cnt * 3 + 1] = py; xp[cnt * 3 + 2] = pz
                    xa[cnt] = la; xb[cnt] = lb
                    sx += px; sy += py; sz += pz
                    cnt++
                    // Bereiche der Grenzen merken
                    for (const l of [la, lb]) {
                        let has = false
                        for (let q = 0; q < ns; q++) if (set[q] === l) { has = true; break }
                        if (!has) set[ns++] = l
                    }
                }
                if (!cnt) continue
                const mx = sx / cnt, my = sy / cnt, mz = sz / cnt
                const wx = ox + (i + mx) * h, wy = oy + (j + my) * h, wz = oz + (k + mz) * h
                const vi = pos.length / 3
                cellVert[i + cx * (j + cy * k)] = vi

                // Normalen der Grenzflächen an den Schnittpunkten
                let minDot = 1
                for (let q = 0; q < cnt; q++) {
                    gradAt(ox + (i + xp[q * 3]) * h, oy + (j + xp[q * 3 + 1]) * h, oz + (k + xp[q * 3 + 2]) * h)
                    const gx = sep(grad, 0, xa[q], xb[q]), gy = sep(grad, NL, xa[q], xb[q]), gz = sep(grad, 2 * NL, xa[q], xb[q])
                    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
                    xn[q * 3] = gx / gl; xn[q * 3 + 1] = gy / gl; xn[q * 3 + 2] = gz / gl
                    for (let r = 0; r < q; r++) {
                        const d = xn[q * 3] * xn[r * 3] + xn[q * 3 + 1] * xn[r * 3 + 1] + xn[q * 3 + 2] * xn[r * 3 + 2]
                        if (d < minDot) minDot = d
                    }
                }

                let x = wx, y = wy, z = wz, isSharp = 0
                const a0 = set[0], b0 = set[1]
                pt[0] = wx; pt[1] = wy; pt[2] = wz
                nv3[0] = 0; nv3[1] = 0; nv3[2] = 1
                if (ns === 2) {
                    let done = false
                    if (minDot <= 0.82 && minDot >= -0.35 && cnt >= 3) {
                        const p = qef(xp, xn, cnt, mx, my, mz)
                        if (p) { x = ox + (i + p[0]) * h; y = oy + (j + p[1]) * h; z = oz + (k + p[2]) * h; isSharp = 1; done = true }
                    }
                    if (!done) { newton(a0, b0, wx, wy, wz); x = pt[0]; y = pt[1]; z = pt[2] }
                } else {
                    // Linie/Ecke, an der 3+ Bereiche zusammentreffen
                    isSharp = 1
                    const p = cnt >= 2 ? qef(xp, xn, cnt, mx, my, mz) : null
                    if (p) { x = ox + (i + p[0]) * h; y = oy + (j + p[1]) * h; z = oz + (k + p[2]) * h }
                    const m = Math.min(ns - 1, 3)
                    // Linie (2 Gleichungen): vom Schwerpunkt der Schnittpunkte aus → nächster Punkt der Linie,
                    // bleibt so in der Mitte der Zelle. Ecke (3 Gleichungen): vom QEF-Punkt aus.
                    let gx0 = m === 2 ? wx : x, gy0 = m === 2 ? wy : y, gz0 = m === 2 ? wz : z
                    let ok = true
                    for (let it = 0; it < 3 && ok; it++) {
                        phiAt(gx0, gy0, gz0, Pc)
                        gradAt(gx0, gy0, gz0)
                        const s0 = set[0]
                        for (let r = 0; r < m; r++) {
                            const s = set[r + 1]
                            rv[r] = sep(Pc, 0, s0, s)
                            J[r * 3] = sep(grad, 0, s0, s)
                            J[r * 3 + 1] = sep(grad, NL, s0, s)
                            J[r * 3 + 2] = sep(grad, 2 * NL, s0, s)
                        }
                        for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
                            A[r * 3 + c] = J[r * 3] * J[c * 3] + J[r * 3 + 1] * J[c * 3 + 1] + J[r * 3 + 2] * J[c * 3 + 2] + (r === c ? 1e-9 : 0)
                        }
                        if (!solve(A, rv, m)) { ok = false; break }
                        let dx = 0, dy = 0, dz = 0
                        for (let r = 0; r < m; r++) { dx -= J[r * 3] * rv[r]; dy -= J[r * 3 + 1] * rv[r]; dz -= J[r * 3 + 2] * rv[r] }
                        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz)
                        if (dl > h) { dx *= h / dl; dy *= h / dl; dz *= h / dl }
                        gx0 += dx; gy0 += dy; gz0 += dz
                    }
                    const lx = (gx0 - ox) / h - i, ly = (gy0 - oy) / h - j, lz = (gz0 - oz) / h - k
                    if (ok && lx > -0.5 && lx < 1.5 && ly > -0.5 && ly < 1.5 && lz > -0.5 && lz < 1.5) { x = gx0; y = gy0; z = gz0 }
                    else {
                        // Linie nicht in dieser Zelle zu fassen (sehr flacher Winkel): wenigstens auf der sichtbaren
                        // Fläche bleiben – Außenhaut (außen ↔ nächste Farbe), sonst Rückseite (Z = 0)
                        const cl = (v, o, c) => Math.min(Math.max(v, o + (c - 0.5) * h), o + (c + 1.5) * h)
                        x = ok ? cl(gx0, ox, i) : x; y = ok ? cl(gy0, oy, j) : y; z = ok ? cl(gz0, oz, k) : z
                        let hasOut = false, hasBed = false, mat = -1
                        phiAt(x, y, z, Pc)
                        for (let q = 0; q < ns; q++) {
                            if (set[q] === OUT) hasOut = true
                            else if (set[q] === BED) hasBed = true
                            else if (mat < 0 || Pc[set[q]] < Pc[mat]) mat = set[q]
                        }
                        if (hasOut && mat >= 0) { newton(OUT, mat, x, y, z); x = pt[0]; y = pt[1]; z = pt[2] }
                        if (hasBed && z < 0.5 * h) z = 0
                    }
                }
                const nX = nv3[0], nY = nv3[1], nZ = nv3[2]
                pos.push(x, y, z)
                nrm.push(nX, nY, nZ)
                pa.push(a0)
                pb.push(ns === 2 ? b0 : -1)
                sharp.push(isSharp)
            }
        }
    }

    // Vierecke: je Gitterkante mit Bereichswechsel. idx[m] = Dreiecke für Farbe m, idx[nMat] = Außenhaut
    const idx = Array.from({ length: nMat + 1 }, () => [])
    const cell = (i, j, k) => cellVert[i + cx * (j + cy * k)]
    const d2 = (p, q) => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2
    const emit = (list, a, b, c, d, flip, diagAC) => {
        if (flip) { const t = b; b = d; d = t }
        if (diagAC) list.push(a, b, c, a, c, d)
        else list.push(a, b, d, b, c, d)
    }
    const quad = (a, b, c, d, la, lb) => {
        if (a < 0 || b < 0 || c < 0 || d < 0) return
        const diagAC = d2(a, c) <= d2(b, d)
        if (la >= 2) emit(idx[la - 2], a, b, c, d, false, diagAC)
        if (lb >= 2) emit(idx[lb - 2], a, b, c, d, true, diagAC)
        if (la >= 2 && lb < 2) emit(idx[nMat], a, b, c, d, false, diagAC)
        else if (lb >= 2 && la < 2) emit(idx[nMat], a, b, c, d, true, diagAC)
    }
    for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
                const l0 = labels[i + nx * (j + ny * k)]
                if (i < cx && j > 0 && k > 0 && j < cy && k < cz) {
                    const l1 = labels[i + 1 + nx * (j + ny * k)]
                    if (l0 !== l1 && (l0 >= 2 || l1 >= 2)) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), l0, l1)
                }
                if (j < cy && i > 0 && k > 0 && i < cx && k < cz) {
                    const l1 = labels[i + nx * (j + 1 + ny * k)]
                    if (l0 !== l1 && (l0 >= 2 || l1 >= 2)) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), l0, l1)
                }
                if (k < cz && i > 0 && j > 0 && i < cx && j < cy) {
                    const l1 = labels[i + nx * (j + ny * (k + 1))]
                    if (l0 !== l1 && (l0 >= 2 || l1 >= 2)) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), l0, l1)
                }
            }
        }
    }

    // Je Netz nur die benutzten Punkte; Normalen: glatte Punkte aus dem Gradienten (Richtung je Seite),
    // scharfe Punkte aus den anliegenden Dreiecken dieses Netzes
    const nv = pos.length / 3
    const build = (list, side) => {
        const map = new Int32Array(nv).fill(-1)
        let n = 0
        for (const v of list) if (map[v] < 0) map[v] = n++
        const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), sh = new Uint8Array(n)
        const indices = new Uint32Array(list.length)
        for (let t = 0; t < list.length; t++) indices[t] = map[list[t]]
        for (let v = 0; v < nv; v++) {
            const o = map[v]
            if (o < 0) continue
            positions[o * 3] = pos[v * 3]; positions[o * 3 + 1] = pos[v * 3 + 1]; positions[o * 3 + 2] = pos[v * 3 + 2]
            if (sharp[v] || pb[v] < 0) { sh[o] = 1; continue }
            // Normale zeigt von pa nach pb → für die Seite pa nach außen
            const s = side(pa[v], pb[v])
            normals[o * 3] = nrm[v * 3] * s; normals[o * 3 + 1] = nrm[v * 3 + 1] * s; normals[o * 3 + 2] = nrm[v * 3 + 2] * s
        }
        // scharfe Punkte: Flächenmittel
        for (let t = 0; t < indices.length; t += 3) {
            const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3
            const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2]
            const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2]
            const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx
            for (const o of [a, b, c]) if (sh[o / 3]) { normals[o] += fx; normals[o + 1] += fy; normals[o + 2] += fz }
        }
        for (let o = 0; o < n; o++) {
            if (!sh[o]) continue
            const l = Math.hypot(normals[o * 3], normals[o * 3 + 1], normals[o * 3 + 2]) || 1
            normals[o * 3] /= l; normals[o * 3 + 1] /= l; normals[o * 3 + 2] /= l
        }
        return { positions, normals, indices, sharp: sh }
    }
    const mats = []
    for (let m = 0; m < nMat; m++) mats.push(build(idx[m], (a) => (a === m + 2 ? 1 : -1)))
    const all = build(idx[nMat], (a) => (a >= 2 ? 1 : -1))
    return { mats, all }
}

/**
 * Für die Ansicht: scharfe Punkte je Fläche aufteilen (Normale nur aus Dreiecken, die weniger als ~40° abweichen),
 * damit Kanten scharf schattiert werden statt verschmiert.
 */
export function splitSharp(mesh, cosA = 0.77) {
    const P = mesh.positions, I = mesh.indices, S = mesh.sharp
    const n = P.length / 3, nt = I.length / 3
    if (!S || !S.some(Boolean)) return { positions: P, normals: mesh.normals, indices: I }
    const fn = new Float32Array(nt * 3)
    for (let t = 0; t < nt; t++) {
        const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
        fn[t * 3] = uy * vz - uz * vy; fn[t * 3 + 1] = uz * vx - ux * vz; fn[t * 3 + 2] = ux * vy - uy * vx
    }
    // Dreiecke je scharfem Punkt (CSR)
    const start = new Int32Array(n + 1)
    for (let q = 0; q < I.length; q++) if (S[I[q]]) start[I[q] + 1]++
    for (let v = 0; v < n; v++) start[v + 1] += start[v]
    const fill = start.slice(0, n)
    const corner = new Int32Array(start[n])
    for (let q = 0; q < I.length; q++) if (S[I[q]]) corner[fill[I[q]]++] = q
    const pos = Array.from(P), nor = Array.from(mesh.normals), idx = new Uint32Array(I)
    const unit = (t) => { const x = fn[t * 3], y = fn[t * 3 + 1], z = fn[t * 3 + 2]; const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l] }
    for (let v = 0; v < n; v++) {
        if (!S[v] || start[v] === start[v + 1]) continue
        const qs = corner.subarray(start[v], start[v + 1])
        const units = Array.from(qs, q => unit((q / 3) | 0))
        const made = []   // [nx, ny, nz, Index]
        qs.forEach((q, a) => {
            let sx = 0, sy = 0, sz = 0
            qs.forEach((q2, b) => {
                const d = units[a][0] * units[b][0] + units[a][1] * units[b][1] + units[a][2] * units[b][2]
                if (d > cosA) { const t = (q2 / 3) | 0; sx += fn[t * 3]; sy += fn[t * 3 + 1]; sz += fn[t * 3 + 2] }
            })
            const l = Math.hypot(sx, sy, sz) || 1
            sx /= l; sy /= l; sz /= l
            let id = -1
            for (const m of made) if (m[0] * sx + m[1] * sy + m[2] * sz > 0.995) { id = m[3]; break }
            if (id < 0) {
                if (!made.length) { id = v; nor[v * 3] = sx; nor[v * 3 + 1] = sy; nor[v * 3 + 2] = sz }
                else { id = pos.length / 3; pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(sx, sy, sz) }
                made.push([sx, sy, sz, id])
            }
            idx[q] = id
        })
    }
    return { positions: new Float32Array(pos), normals: new Float32Array(nor), indices: idx }
}
