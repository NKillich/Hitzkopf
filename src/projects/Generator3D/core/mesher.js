// Abstandsfeld → Dreiecksnetz (Surface Nets): ein Punkt pro Zelle mit Vorzeichenwechsel, ein Viereck pro
// geschnittener Gitterkante. Das Netz ist geschlossen, solange der Rand des Gitters außerhalb liegt.
// Danach wird jeder Punkt per Newton-Schritt genau auf die Fläche geschoben (glatt, flache Rückseite bleibt flach).
// An scharfen Kanten (Unterkante am Druckbett, Grenze zwischen Farben) laufen die Normalen der Kantenschnitte
// auseinander – dort wird der Punkt wie beim Dual Contouring per QEF auf die Kante gesetzt (sonst Sägezahn).

/**
 * @param {Float32Array} vals Werte am Gitter, Index i + nx * (j + ny * k)
 * @param {{nx:number, ny:number, nz:number, ox:number, oy:number, oz:number, h:number}} g
 * @param {(x:number, y:number, z:number) => number} [field] für das Nachschieben auf die Fläche
 */
export function surfaceNets(vals, g, field = null, { project = 2 } = {}) {
    const { nx, ny, nz, ox, oy, oz, h } = g
    const cx = nx - 1, cy = ny - 1, cz = nz - 1
    const cellVert = new Int32Array(cx * cy * cz).fill(-1)
    const pos = []
    const at = (i, j, k) => vals[i + nx * (j + ny * k)]

    // Ecken einer Zelle und ihre 12 Kanten
    const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
    const ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
    const v = new Float64Array(8)
    const crease = []          // Punkt-Indizes an scharfen Kanten
    const fixed = []           // ... und ihre QEF-Position
    const xp = new Float64Array(36), xn = new Float64Array(36)
    const e = h * 0.15

    for (let k = 0; k < cz; k++) {
        for (let j = 0; j < cy; j++) {
            for (let i = 0; i < cx; i++) {
                let mask = 0
                for (let c = 0; c < 8; c++) {
                    const val = at(i + CO[c][0], j + CO[c][1], k + CO[c][2])
                    v[c] = val
                    if (val < 0) mask |= 1 << c
                }
                if (mask === 0 || mask === 255) continue
                let sx = 0, sy = 0, sz = 0, cnt = 0
                for (const [a, b] of ED) {
                    const va = v[a], vb = v[b]
                    if ((va < 0) === (vb < 0)) continue
                    const t = va / (va - vb)
                    const px = CO[a][0] + (CO[b][0] - CO[a][0]) * t
                    const py = CO[a][1] + (CO[b][1] - CO[a][1]) * t
                    const pz = CO[a][2] + (CO[b][2] - CO[a][2]) * t
                    xp[cnt * 3] = px; xp[cnt * 3 + 1] = py; xp[cnt * 3 + 2] = pz
                    sx += px; sy += py; sz += pz
                    cnt++
                }
                const vi = pos.length / 3
                cellVert[i + cx * (j + cy * k)] = vi
                const mx = sx / cnt, my = sy / cnt, mz = sz / cnt
                pos.push(ox + (i + mx) * h, oy + (j + my) * h, oz + (k + mz) * h)
                if (!field || cnt < 3) continue
                // Normalen an den Kantenschnitten
                let minDot = 1
                for (let q = 0; q < cnt; q++) {
                    const wx = ox + (i + xp[q * 3]) * h, wy = oy + (j + xp[q * 3 + 1]) * h, wz = oz + (k + xp[q * 3 + 2]) * h
                    const gx = field(wx + e, wy, wz) - field(wx - e, wy, wz)
                    const gy = field(wx, wy + e, wz) - field(wx, wy - e, wz)
                    const gz = field(wx, wy, wz + e) - field(wx, wy, wz - e)
                    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
                    xn[q * 3] = gx / gl; xn[q * 3 + 1] = gy / gl; xn[q * 3 + 2] = gz / gl
                    for (let r = 0; r < q; r++) {
                        const d = xn[q * 3] * xn[r * 3] + xn[q * 3 + 1] * xn[r * 3 + 1] + xn[q * 3 + 2] * xn[r * 3 + 2]
                        if (d < minDot) minDot = d
                    }
                }
                // glatt (< ca. 35°) → Newton-Schritt reicht; gegenläufige Normalen = dünne Wand in einer Zelle → auch Newton
                if (minDot > 0.82 || minDot < -0.35) continue
                const p = qef(xp, xn, cnt, mx, my, mz)
                if (!p) continue
                crease.push(vi)
                fixed.push(ox + (i + p[0]) * h, oy + (j + p[1]) * h, oz + (k + p[2]) * h)
            }
        }
    }

    const idx = []
    const cell = (i, j, k) => cellVert[i + cx * (j + cy * k)]
    const quad = (a, b, c, d, flip) => {
        if (a < 0 || b < 0 || c < 0 || d < 0) return
        if (flip) { const t = b; b = d; d = t }
        // kürzere Diagonale teilen
        const d1 = dist2(pos, a, c), d2 = dist2(pos, b, d)
        if (d1 <= d2) idx.push(a, b, c, a, c, d)
        else idx.push(a, b, d, b, c, d)
    }
    for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
                const v0 = at(i, j, k)
                const in0 = v0 < 0
                // Kante entlang x
                if (i < cx && j > 0 && k > 0 && j < cy && k < cz && in0 !== (at(i + 1, j, k) < 0)) {
                    quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), !in0)
                }
                // Kante entlang y
                if (j < cy && i > 0 && k > 0 && i < cx && k < cz && in0 !== (at(i, j + 1, k) < 0)) {
                    quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), !in0)
                }
                // Kante entlang z
                if (k < cz && i > 0 && j > 0 && i < cx && j < cy && in0 !== (at(i, j, k + 1) < 0)) {
                    quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), !in0)
                }
            }
        }
    }

    const positions = new Float32Array(pos)
    const normals = new Float32Array(positions.length)
    if (field) {
        projectToSurface(positions, normals, field, h, project)
        if (crease.length) {
            for (let n = 0; n < crease.length; n++) {
                const o = crease[n] * 3
                positions[o] = fixed[n * 3]; positions[o + 1] = fixed[n * 3 + 1]; positions[o + 2] = fixed[n * 3 + 2]
            }
            // Punkte an Kanten: Normale aus den anliegenden Dreiecken (Mittel beider Flächen)
            const tmp = new Float32Array(positions.length)
            vertexNormals(positions, idx, tmp)
            for (const vi of crease) { const o = vi * 3; normals[o] = tmp[o]; normals[o + 1] = tmp[o + 1]; normals[o + 2] = tmp[o + 2] }
        }
    } else vertexNormals(positions, idx, normals)
    return { positions, normals, indices: new Uint32Array(idx) }
}

/**
 * Punkt, der am besten auf allen Tangentialebenen (Kantenschnitt p_i, Normale n_i) liegt – mit leichtem Zug zum
 * Mittelpunkt (λ), damit er bei fast parallelen Ebenen stabil bleibt. Rechnung in Zellkoordinaten, Ergebnis in der Zelle.
 */
export function qef(P, N, cnt, mx, my, mz) {
    const L = 0.02
    let a00 = L, a01 = 0, a02 = 0, a11 = L, a12 = 0, a22 = L, b0 = 0, b1 = 0, b2 = 0
    for (let q = 0; q < cnt; q++) {
        const nx = N[q * 3], ny = N[q * 3 + 1], nz = N[q * 3 + 2]
        const d = nx * (P[q * 3] - mx) + ny * (P[q * 3 + 1] - my) + nz * (P[q * 3 + 2] - mz)
        a00 += nx * nx; a01 += nx * ny; a02 += nx * nz; a11 += ny * ny; a12 += ny * nz; a22 += nz * nz
        b0 += nx * d; b1 += ny * d; b2 += nz * d
    }
    const c00 = a11 * a22 - a12 * a12, c01 = a02 * a12 - a01 * a22, c02 = a01 * a12 - a02 * a11
    const det = a00 * c00 + a01 * c01 + a02 * c02
    if (Math.abs(det) < 1e-12) return null
    const c11 = a00 * a22 - a02 * a02, c12 = a01 * a02 - a00 * a12, c22 = a00 * a11 - a01 * a01
    const y0 = (c00 * b0 + c01 * b1 + c02 * b2) / det
    const y1 = (c01 * b0 + c11 * b1 + c12 * b2) / det
    const y2 = (c02 * b0 + c12 * b1 + c22 * b2) / det
    const x = mx + y0, y = my + y1, z = mz + y2
    // deutlich außerhalb der Zelle → keine echte Kante, lieber normal behandeln
    if (x < -0.15 || x > 1.15 || y < -0.15 || y > 1.15 || z < -0.15 || z > 1.15) return null
    const cl = (t) => Math.min(1, Math.max(0, t))
    return [cl(x), cl(y), cl(z)]
}

const dist2 = (p, a, b) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2

/** Punkte per Newton-Schritt auf die Fläche schieben (höchstens eine Zelle weit) und Normalen aus dem Gradienten */
function projectToSurface(P, N, f, h, iters) {
    const e = h * 0.2
    for (let i = 0; i < P.length; i += 3) {
        const x0 = P[i], y0 = P[i + 1], z0 = P[i + 2]
        let x = x0, y = y0, z = z0
        let gx = 0, gy = 0, gz = 1
        for (let it = 0; it <= iters; it++) {
            const d = f(x, y, z)
            gx = f(x + e, y, z) - f(x - e, y, z)
            gy = f(x, y + e, z) - f(x, y - e, z)
            gz = f(x, y, z + e) - f(x, y, z - e)
            const gl = gx * gx + gy * gy + gz * gz
            if (it === iters || gl < 1e-12) break
            const s = (d * 2 * e) / gl
            let nx = x - gx * s, ny = y - gy * s, nz = z - gz * s
            // nicht weiter als eine Zelle vom Startpunkt
            const mx = nx - x0, my = ny - y0, mz = nz - z0
            const ml = Math.sqrt(mx * mx + my * my + mz * mz)
            if (ml > h) { const c = h / ml; nx = x0 + mx * c; ny = y0 + my * c; nz = z0 + mz * c }
            x = nx; y = ny; z = nz
        }
        P[i] = x; P[i + 1] = y; P[i + 2] = z
        const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
        N[i] = gx / l; N[i + 1] = gy / l; N[i + 2] = gz / l
    }
}

function vertexNormals(P, idx, N) {
    for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        for (const o of [a, b, c]) { N[o] += nx; N[o + 1] += ny; N[o + 2] += nz }
    }
    for (let i = 0; i < N.length; i += 3) {
        const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1
        N[i] /= l; N[i + 1] /= l; N[i + 2] /= l
    }
}

// ---------- Auswertung ----------

/** Prüft, ob das Netz geschlossen und einheitlich ausgerichtet ist (jede Kante hin und zurück gleich oft) */
export function checkClosed(mesh) {
    const m = new Map()
    const I = mesh.indices
    for (let t = 0; t < I.length; t += 3) {
        for (let e = 0; e < 3; e++) {
            const a = I[t + e], b = I[t + ((e + 1) % 3)]
            const key = a < b ? `${a},${b}` : `${b},${a}`
            m.set(key, (m.get(key) || 0) + (a < b ? 1 : -1))
        }
    }
    let open = 0
    for (const v of m.values()) if (v !== 0) open++
    return { closed: open === 0, openEdges: open }
}

/** Volumen (mm³) und Fläche (mm²) */
export function volumeArea(mesh) {
    const P = mesh.positions, I = mesh.indices
    let vol = 0, area = 0
    for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
        const ax = P[a], ay = P[a + 1], az = P[a + 2]
        const bx = P[b], by = P[b + 1], bz = P[b + 2]
        const cx = P[c], cy = P[c + 1], cz = P[c + 2]
        vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
    }
    return { volume: vol, area }
}

/** Überhänge für eine Druckrichtung (Einheitsvektor up): Fläche, die steiler als 45° nach unten zeigt */
export function overhangArea(mesh, up, bedLevel, tol = 0.4, roofMax = 0, keep = null) {
    const P = mesh.positions, I = mesh.indices
    let over = 0
    const lim = -Math.SQRT1_2
    for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        const l = Math.hypot(nx, ny, nz)
        if (l < 1e-12) continue
        const dot = (nx * up[0] + ny * up[1] + nz * up[2]) / l
        if (dot >= lim) continue
        // liegt auf dem Druckbett → kein Überhang
        const h = (o) => P[o] * up[0] + P[o + 1] * up[1] + P[o + 2] * up[2]
        if (h(a) - bedLevel < tol && h(b) - bedLevel < tol && h(c) - bedLevel < tol) continue
        // flache Decken der Taschen/Vertiefung (kurze Brücken) zählen nicht
        if (roofMax > 0 && dot < -0.9 && Math.max(h(a), h(b), h(c)) - bedLevel < roofMax + tol) continue
        // innere Grenzflächen zwischen Farbteilen sind kein Überhang
        if (keep && !keep((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) continue
        over += l / 2
    }
    return over
}
