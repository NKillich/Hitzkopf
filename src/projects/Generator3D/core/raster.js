// Zeichnung, Bild und Name → Masken → Abstandsraster.
// Läuft im Browser (Canvas); die Rechenteile (k-Means, Aufräumen, Ebenen) sind reines JS.

import { gridFromMask } from './shape2d.js'

export const DRAW_SIZE = 512

// ---------- gemeinsam: Etiketten-Bild → Ebenen ----------

/**
 * labels: Uint8Array (0 = leer, 1.. = Farbe palette[l - 1]), Zeile 0 = oben.
 * Größte Fläche = Körper (Grundfarbe), alle anderen = Bemalung darauf.
 */
export function layersFromLabels(labels, w, h, palette, { smooth = 2 } = {}) {
    const counts = new Array(palette.length + 1).fill(0)
    for (let i = 0; i < labels.length; i++) counts[labels[i]]++
    const used = palette.map((c, i) => ({ l: i + 1, color: c, n: counts[i + 1] })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)
    if (!used.length) return null
    const union = new Uint8Array(w * h)
    for (let i = 0; i < labels.length; i++) union[i] = labels[i] ? 1 : 0
    const opts = { cell: 1, pad: 10, smooth }
    const body = gridFromMask(union, w, h, opts)
    const paints = []
    const colors = [used[0].color]
    for (const u of used.slice(1)) {
        const m = new Uint8Array(w * h)
        for (let i = 0; i < labels.length; i++) m[i] = labels[i] === u.l ? 1 : 0
        paints.push(gridFromMask(m, w, h, opts))
        colors.push(u.color)
    }
    const names = colors.map((_, i) => (i === 0 ? 'Grundfarbe' : `Farbe ${i + 1}`))
    return { body, paints, colors, names }
}

// ---------- Zeichnen ----------

let drawCanvas = null
const canvasFor = (w, h) => {
    if (!drawCanvas) drawCanvas = document.createElement('canvas')
    if (drawCanvas.width !== w || drawCanvas.height !== h) { drawCanvas.width = w; drawCanvas.height = h }
    return drawCanvas
}

/** Striche → Etiketten. stroke = { tool: 'fill' | 'brush' | 'erase', color, width, pts: [[x, y], …] } (0..DRAW_SIZE) */
export function rasterizeStrokes(strokes, size = DRAW_SIZE) {
    const palette = []
    const labels = new Uint8Array(size * size)
    const cv = canvasFor(size, size)
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    for (const s of strokes) {
        if (!s.pts?.length) continue
        let label = 0
        if (s.tool !== 'erase') {
            let i = palette.indexOf(s.color)
            if (i < 0) { palette.push(s.color); i = palette.length - 1 }
            label = i + 1
        }
        ctx.clearRect(0, 0, size, size)
        ctx.fillStyle = '#fff'
        ctx.strokeStyle = '#fff'
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(s.pts[0][0], s.pts[0][1])
        for (const p of s.pts.slice(1)) ctx.lineTo(p[0], p[1])
        if (s.tool === 'fill') {
            ctx.closePath()
            ctx.fill()
        } else {
            ctx.lineWidth = s.width
            if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1])
            ctx.stroke()
        }
        let x0 = size, y0 = size, x1 = 0, y1 = 0
        const pad = s.tool === 'fill' ? 2 : s.width / 2 + 2
        for (const p of s.pts) { x0 = Math.min(x0, p[0] - pad); y0 = Math.min(y0, p[1] - pad); x1 = Math.max(x1, p[0] + pad); y1 = Math.max(y1, p[1] + pad) }
        x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0))
        x1 = Math.min(size, Math.ceil(x1)); y1 = Math.min(size, Math.ceil(y1))
        if (x1 <= x0 || y1 <= y0) continue
        const img = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data
        const bw = x1 - x0
        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
                if (img[((y - y0) * bw + (x - x0)) * 4 + 3] > 127) labels[y * size + x] = label
            }
        }
    }
    return { labels, palette, w: size, h: size }
}

// ---------- Bild ----------

/** Bild (Datei oder Data-URL) → verkleinerte Pixel (max. maxSide) + Data-URL zum Speichern */
export async function loadImage(src, maxSide = 360) {
    const img = new Image()
    img.decoding = 'async'
    const url = typeof src === 'string' ? src : URL.createObjectURL(src)
    try {
        img.src = url
        await img.decode()
    } finally {
        if (typeof src !== 'string') URL.revokeObjectURL(url)
    }
    const sc = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc))
    const cv = document.createElement('canvas')
    cv.width = w
    cv.height = h
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h).data
    let transparent = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] < 128) transparent++
    const hasAlpha = transparent > w * h * 0.02
    return { data, w, h, hasAlpha, dataUrl: cv.toDataURL(hasAlpha ? 'image/png' : 'image/jpeg', 0.9) }
}

/** kleiner Zufallsgenerator mit festem Startwert (gleiches Bild → gleiche Farben) */
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }

export const toHex = (r, g, b) => `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`

/** Farben im Bild finden (k-Means), Hintergrund schätzen. Ergebnis: Cluster je Pixel (255 = durchsichtig) */
export function analyzeImage(px, k) {
    const { data, w, h, hasAlpha } = px
    const n = w * h
    const opaque = []
    for (let i = 0; i < n; i++) if (!hasAlpha || data[i * 4 + 3] >= 128) opaque.push(i)
    const rand = rng(12345)
    const sample = []
    const step = Math.max(1, Math.floor(opaque.length / 15000))
    for (let i = 0; i < opaque.length; i += step) sample.push(opaque[i])
    const col = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
    const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
    // k-Means++ Start
    const centers = [col(sample[Math.floor(rand() * sample.length)] ?? 0)]
    while (centers.length < k && sample.length) {
        const dist = sample.map(i => Math.min(...centers.map(c => d2(col(i), c))))
        const tot = dist.reduce((s, v) => s + v, 0)
        if (tot <= 0) break
        let r = rand() * tot, pick = 0
        for (; pick < dist.length - 1 && r > dist[pick]; pick++) r -= dist[pick]
        centers.push(col(sample[pick]))
    }
    for (let it = 0; it < 10; it++) {
        const sum = centers.map(() => [0, 0, 0, 0])
        for (const i of sample) {
            const c = col(i)
            let best = 0, bd = Infinity
            centers.forEach((ce, j) => { const d = d2(c, ce); if (d < bd) { bd = d; best = j } })
            sum[best][0] += c[0]; sum[best][1] += c[1]; sum[best][2] += c[2]; sum[best][3]++
        }
        sum.forEach((s, j) => { if (s[3]) centers[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]] })
    }
    let cl = new Uint8Array(n).fill(255)
    for (const i of opaque) {
        const c = col(i)
        let best = 0, bd = Infinity
        centers.forEach((ce, j) => { const d = d2(c, ce); if (d < bd) { bd = d; best = j } })
        cl[i] = best
    }
    cl = majority(cl, w, h, 2)
    const counts = centers.map(() => 0)
    const border = centers.map(() => 0)
    for (let i = 0; i < n; i++) {
        if (cl[i] === 255) continue
        counts[cl[i]]++
        const x = i % w, y = (i / w) | 0
        if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) border[cl[i]]++
    }
    const bg = hasAlpha ? -1 : border.indexOf(Math.max(...border))
    return { clusters: cl, w, h, centers: centers.map(c => toHex(...c)), counts, bg }
}

/** Mehrheitsfilter 3×3 gegen Pixel-Rauschen */
function majority(cl, w, h, passes) {
    let a = cl
    for (let p = 0; p < passes; p++) {
        const b = new Uint8Array(a)
        const cnt = new Map()
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
                cnt.clear()
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                    const v = a[(y + dy) * w + x + dx]
                    cnt.set(v, (cnt.get(v) || 0) + 1)
                }
                let best = a[y * w + x], bn = 0
                for (const [v, c] of cnt) if (c > bn) { bn = c; best = v }
                if (bn >= 5) b[y * w + x] = best
            }
        }
        a = b
    }
    return a
}

/** Kleine Inseln (Teile) und kleine Löcher entfernen; arbeitet auf der Vordergrund-Maske */
function cleanMask(mask, w, h, minArea) {
    const seen = new Int32Array(w * h).fill(-1)
    const stack = []
    for (const target of [1, 0]) {
        for (let s = 0; s < w * h; s++) {
            if (mask[s] !== target || seen[s] >= 0) continue
            const comp = []
            stack.push(s)
            seen[s] = s
            let touchesBorder = false
            while (stack.length) {
                const i = stack.pop()
                comp.push(i)
                const x = i % w, y = (i / w) | 0
                if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true
                for (const j of [i - 1, i + 1, i - w, i + w]) {
                    if (j < 0 || j >= w * h) continue
                    if ((j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue
                    if (mask[j] === target && seen[j] < 0) { seen[j] = s; stack.push(j) }
                }
            }
            // Insel zu klein → weg; Loch zu klein (und nicht am Rand) → füllen
            if (comp.length < minArea && (target === 1 || !touchesBorder)) for (const i of comp) mask[i] = 1 - target
        }
    }
    return mask
}

/**
 * Cluster + Rollen/Farben → Etiketten für layersFromLabels.
 * roles[j] = 'bg' | 'part', colors[j] = gewählte Farbe (gleiche Farben werden ein Teil).
 */
export function imageLabels(an, roles, colors) {
    const { clusters, w, h } = an
    const palette = []
    const map = an.centers.map((_, j) => {
        if (roles[j] !== 'part') return 0
        const c = String(colors[j]).toLowerCase()
        let i = palette.indexOf(c)
        if (i < 0) { palette.push(c); i = palette.length - 1 }
        return i + 1
    })
    const labels = new Uint8Array(w * h)
    for (let i = 0; i < labels.length; i++) labels[i] = clusters[i] === 255 ? 0 : map[clusters[i]]
    const fg = new Uint8Array(w * h)
    for (let i = 0; i < labels.length; i++) fg[i] = labels[i] ? 1 : 0
    // exakte Vektorfarben: nur echte Krümel entfernen, Fotos/Bilder: Rauschen kräftiger aufräumen
    cleanMask(fg, w, h, an.exact ? 6 : Math.max(12, Math.round(w * h * 0.002)))
    // gefüllte Löcher bekommen die häufigste Nachbarfarbe (einfach: Grundfarbe)
    const counts = palette.map(() => 0)
    for (const l of labels) if (l) counts[l - 1]++
    const base = counts.indexOf(Math.max(...counts)) + 1
    for (let i = 0; i < labels.length; i++) {
        if (!fg[i]) labels[i] = 0
        else if (!labels[i]) labels[i] = base
    }
    return { labels, palette, w, h }
}

// ---------- Name (Gravur) ----------

/** Text → Abstandsraster in mm (gespiegelt, damit er von hinten lesbar ist) */
export async function textGrid(value, heightMm) {
    const pxPerMm = 10
    const font = `700 ${Math.round(heightMm * 1.35 * pxPerMm)}px Figtree, 'Segoe UI', Arial, sans-serif`
    try { await document.fonts?.load(font, value) } catch { /* Ersatzschrift reicht */ }
    const cv = document.createElement('canvas')
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    ctx.font = font
    const m = ctx.measureText(value)
    const w = Math.max(8, Math.ceil(m.width) + 8)
    const h = Math.ceil(heightMm * 1.35 * pxPerMm * 1.3) + 8
    cv.width = w
    cv.height = h
    ctx.font = font
    ctx.fillStyle = '#000'
    ctx.textBaseline = 'middle'
    ctx.fillText(value, 4, h / 2)
    const img = ctx.getImageData(0, 0, w, h).data
    const mask = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) mask[i] = img[i * 4 + 3] > 127 ? 1 : 0
    return gridFromMask(mask, w, h, { cell: 1 / pxPerMm, pad: 6, smooth: 1, flipX: true })
}
