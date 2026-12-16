// 2D-Formen als Abstandsfelder (negativ = innen). Werden aufgeblasen (Platte) oder als Farbsäule (Bemalung) genutzt.
// Arten: circle, rrect, poly, arc, grid (Abstandsraster aus Zeichnung/Bild/Text).

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

/** Exakter Abstand zu einem Polygon (iq sdPolygon) */
export function polyDistance(pts, px, py) {
    const n = pts.length
    let d = (px - pts[0][0]) ** 2 + (py - pts[0][1]) ** 2
    let s = 1
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
        const vi = pts[i], vj = pts[j]
        const ex = vj[0] - vi[0], ey = vj[1] - vi[1]
        const wx = px - vi[0], wy = py - vi[1]
        const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12), 0, 1)
        const bx = wx - ex * t, by = wy - ey * t
        d = Math.min(d, bx * bx + by * by)
        const c1 = py >= vi[1], c2 = py < vj[1], c3 = ex * wy > ey * wx
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s
    }
    return s * Math.sqrt(d)
}

/** Bilineares Abtasten eines Abstandsrasters; außerhalb: Randwert + Abstand zum Rand */
export function sampleGrid(g, x, y) {
    const fx = (x - g.x0) / g.cell, fy = (y - g.y0) / g.cell
    const cx = clamp(fx, 0, g.w - 1), cy = clamp(fy, 0, g.h - 1)
    const i0 = Math.min(Math.floor(cx), g.w - 2), j0 = Math.min(Math.floor(cy), g.h - 2)
    const tx = cx - i0, ty = cy - j0
    const d = g.data, w = g.w
    const a = d[j0 * w + i0], b = d[j0 * w + i0 + 1], c = d[(j0 + 1) * w + i0], e = d[(j0 + 1) * w + i0 + 1]
    const v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty
    const ox = (fx - cx) * g.cell, oy = (fy - cy) * g.cell
    return ox || oy ? v + Math.hypot(ox, oy) : v
}

/** Übersetzt eine 2D-Form in eine Funktion (x, y) → Abstand */
export function compile2d(s, grids) {
    switch (s.k) {
        case 'circle': {
            const [cx, cy] = s.c, r = s.r
            return (x, y) => Math.hypot(x - cx, y - cy) - r
        }
        case 'ellipse': {
            const [cx, cy] = s.c, [rx, ry] = s.r
            return (x, y) => {
                const px = (x - cx) / rx, py = (y - cy) / ry
                const k0 = Math.hypot(px, py), k1 = Math.hypot(px / rx, py / ry)
                return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry)
            }
        }
        case 'rrect': {
            const [cx, cy] = s.c, [hx, hy] = s.h, r = s.r || 0
            return (x, y) => {
                const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r
                return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
            }
        }
        case 'poly': {
            const pts = s.pts
            return (x, y) => polyDistance(pts, x, y)
        }
        case 'arc': {
            // Bogen (iq sdArc), Mitte der Öffnung zeigt nach +y, gedreht um rot Grad
            const [cx, cy] = s.c, ra = s.R, rb = s.w
            const ap = (s.ap * Math.PI) / 180, sx = Math.sin(ap), sy = Math.cos(ap)
            const rot = ((s.rot || 0) * Math.PI) / 180, cr = Math.cos(-rot), sr = Math.sin(-rot)
            return (x, y) => {
                let px = x - cx, py = y - cy
                const rx = px * cr - py * sr
                py = px * sr + py * cr
                px = Math.abs(rx)
                return (sy * px > sx * py ? Math.hypot(px - sx * ra, py - sy * ra) : Math.abs(Math.hypot(px, py) - ra)) - rb
            }
        }
        case 'grid': {
            const g = grids[s.g]
            const ox = s.off ? s.off[0] : 0, oy = s.off ? s.off[1] : 0
            const sc = s.scale || 1
            if (sc === 1) return (x, y) => sampleGrid(g, x - ox, y - oy)
            return (x, y) => sampleGrid(g, (x - ox) / sc, (y - oy) / sc) * sc
        }
        default:
            throw new Error(`Unbekannte 2D-Form: ${s.k}`)
    }
}

/** Grenzen einer 2D-Form [x0, y0, x1, y1] */
export function bounds2d(s, grids) {
    switch (s.k) {
        case 'circle': return [s.c[0] - s.r, s.c[1] - s.r, s.c[0] + s.r, s.c[1] + s.r]
        case 'ellipse': return [s.c[0] - s.r[0], s.c[1] - s.r[1], s.c[0] + s.r[0], s.c[1] + s.r[1]]
        case 'rrect': return [s.c[0] - s.h[0], s.c[1] - s.h[1], s.c[0] + s.h[0], s.c[1] + s.h[1]]
        case 'poly': {
            const xs = s.pts.map(p => p[0]), ys = s.pts.map(p => p[1])
            return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
        }
        case 'arc': {
            const r = s.R + s.w
            return [s.c[0] - r, s.c[1] - r, s.c[0] + r, s.c[1] + r]
        }
        case 'grid': {
            const g = grids[s.g], sc = s.scale || 1
            const ox = s.off ? s.off[0] : 0, oy = s.off ? s.off[1] : 0
            const b = g.inner || [g.x0, g.y0, g.x0 + (g.w - 1) * g.cell, g.y0 + (g.h - 1) * g.cell]
            return [b[0] * sc + ox, b[1] * sc + oy, b[2] * sc + ox, b[3] * sc + oy]
        }
        default: return [0, 0, 0, 0]
    }
}

// ---------- Abstandsraster aus Masken (Zeichnung, Bild, Text) ----------

const INF = 1e20

/** 1D-Abstandstransformation (Felzenszwalb & Huttenlocher), quadriert */
function edt1d(f, n, d, v, z) {
    let k = 0
    v[0] = 0
    z[0] = -INF
    z[1] = INF
    for (let q = 1; q < n; q++) {
        let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        while (s <= z[k]) {
            k--
            s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        }
        k++
        v[k] = q
        z[k] = s
        z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++
        d[q] = (q - v[k]) ** 2 + f[v[k]]
    }
}

/** Quadrierter Abstand jedes Pixels zum nächsten Pixel mit on[i] = true */
function edt2d(on, w, h) {
    const n = Math.max(w, h)
    const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1)
    const v = new Int32Array(n)
    const out = new Float64Array(w * h)
    for (let i = 0; i < w * h; i++) out[i] = on[i] ? 0 : INF
    for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) f[y] = out[y * w + x]
        edt1d(f, h, d, v, z)
        for (let y = 0; y < h; y++) out[y * w + x] = d[y]
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) f[x] = out[y * w + x]
        edt1d(f, w, d, v, z)
        for (let x = 0; x < w; x++) out[y * w + x] = d[x]
    }
    return out
}

/** Vorzeichenbehafteter 2D-Abstand (in Zellen) aus einer Innen-Maske, Zeile für Zeile wie das Raster */
export function signedDistance(inside, w, h) {
    const outside = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) outside[i] = inside[i] ? 0 : 1
    const dIn = edt2d(outside, w, h), dOut = edt2d(inside, w, h)
    const out = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) out[i] = inside[i] ? -(Math.sqrt(dIn[i]) - 0.5) : Math.sqrt(dOut[i]) - 0.5
    return out
}

/** Weichzeichnen (Kasten, mehrfach ≈ Gauß) für Float-Raster */
export function blurGrid(data, w, h, r, passes = 2) {
    if (r < 1) return data
    let a = Float32Array.from(data)
    let b = new Float32Array(w * h)
    for (let p = 0; p < passes; p++) {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let s = 0, c = 0
                for (let k = -r; k <= r; k++) {
                    const xx = x + k
                    if (xx >= 0 && xx < w) { s += a[y * w + xx]; c++ }
                }
                b[y * w + x] = s / c
            }
        }
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let s = 0, c = 0
                for (let k = -r; k <= r; k++) {
                    const yy = y + k
                    if (yy >= 0 && yy < h) { s += b[yy * w + x]; c++ }
                }
                a[y * w + x] = s / c
            }
        }
    }
    return a
}

/**
 * Maske (Uint8, 1 = innen, Zeile 0 = oben) → Abstandsraster in Einheiten.
 * cell = Größe eines Pixels in Einheiten; Ursprung so, dass die Mitte der Maske bei (0, 0) liegt; y zeigt nach oben.
 * pad = Rand in Pixeln, damit das Raster die Form sicher umschließt.
 */
export function gridFromMask(mask, w, h, { cell = 1, pad = 8, smooth = 1, flipX = false } = {}) {
    const W = w + pad * 2, H = h + pad * 2
    const inside = new Uint8Array(W * H)
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (!mask[y * w + x]) continue
            // y umdrehen: Zeile 0 der Maske ist oben, im Raster zeigt y nach oben
            const gx = (flipX ? w - 1 - x : x) + pad, gy = (h - 1 - y) + pad
            inside[gy * W + gx] = 1
            if (gx < x0) x0 = gx
            if (gx > x1) x1 = gx
            if (gy < y0) y0 = gy
            if (gy > y1) y1 = gy
        }
    }
    const outside = new Uint8Array(W * H)
    for (let i = 0; i < W * H; i++) outside[i] = inside[i] ? 0 : 1
    const dIn = edt2d(outside, W, H)   // Abstand innerer Pixel zum Außen
    const dOut = edt2d(inside, W, H)   // Abstand äußerer Pixel zur Form
    let data = new Float32Array(W * H)
    for (let i = 0; i < W * H; i++) {
        data[i] = inside[i] ? -(Math.sqrt(dIn[i]) - 0.5) : Math.sqrt(dOut[i]) - 0.5
    }
    if (smooth > 0) data = blurGrid(data, W, H, smooth, 2)
    for (let i = 0; i < W * H; i++) data[i] *= cell
    const ox = -(W - 1) / 2 * cell, oy = -(H - 1) / 2 * cell
    const empty = x1 < 0
    return {
        x0: ox, y0: oy, cell, w: W, h: H, data,
        inner: empty ? [0, 0, 0, 0] : [ox + (x0 - 1) * cell, oy + (y0 - 1) * cell, ox + (x1 + 1) * cell, oy + (y1 + 1) * cell],
        empty,
    }
}

/** Polygon → Abstandsraster (für Formen mit vielen Ecken wie Herz oder Stern) */
export function gridFromPoly(pts, res = 220, pad = 0.15) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys)
    const size = Math.max(bx1 - bx0, by1 - by0)
    const cell = size / res
    const m = size * pad
    const x0 = bx0 - m, y0 = by0 - m
    const w = Math.ceil((bx1 - bx0 + 2 * m) / cell) + 1, h = Math.ceil((by1 - by0 + 2 * m) / cell) + 1
    const data = new Float32Array(w * h)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = polyDistance(pts, x0 + i * cell, y0 + j * cell)
    return { x0, y0, cell, w, h, data, inner: [bx0, by0, bx1, by1] }
}
