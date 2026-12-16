// Vektorform aus Illustrator & Co. (SVG-Code aus der Zwischenablage oder .svg-Datei) → Farbteile.
// Nur Füllungen zählen (Konturen werden ausgeblendet). Jede Füllfarbe bekommt beim Zeichnen eine eindeutige
// Kennfarbe – so gibt es exakte Teile ohne Farbschätzung; was oben liegt, verdeckt wie im Original.

import { toHex } from './raster.js'

export const SVG_MAX_SIDE = 420
const MAX_COLORS = 24

/** Sieht der Text wie SVG-Code aus? (Illustrator legt ihn als Klartext in die Zwischenablage) */
export const looksLikeSvg = (text) => typeof text === 'string' && /<svg[\s>]/i.test(text) && /<\/svg>/i.test(text)

/** Ab <svg> schneiden und fehlende Namensräume ergänzen (ohne xmlns erkennt der Browser kein SVG) */
export function normalizeSvg(text) {
    let s = String(text)
    const at = s.search(/<svg[\s>]/i)
    if (at > 0) s = s.slice(at)
    s = s.slice(0, s.toLowerCase().lastIndexOf('</svg>') + 6)
    const head = s.slice(0, s.indexOf('>') + 1)
    let add = ''
    if (!/\sxmlns\s*=/.test(head)) add += ' xmlns="http://www.w3.org/2000/svg"'
    if (/xlink:/.test(s) && !/xmlns:xlink\s*=/.test(head)) add += ' xmlns:xlink="http://www.w3.org/1999/xlink"'
    return add ? s.replace(/<svg/i, `<svg${add}`) : s
}

export const svgToDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
export const isSvgDataUrl = (src) => typeof src === 'string' && src.startsWith('data:image/svg+xml')
export const svgFromDataUrl = (src) => decodeURIComponent(src.slice(src.indexOf(',') + 1))

/** Kennfarben: gut unterscheidbar (Stufen 0/85/170/255, ohne Schwarz/Weiß) */
export const LABEL_COLORS = (() => {
    const out = []
    const lv = [0, 85, 170, 255]
    for (const r of lv) for (const g of lv) for (const b of lv) {
        if ((r === 0 && g === 0 && b === 0) || (r === 255 && g === 255 && b === 255)) continue
        out.push([r, g, b])
    }
    return out.slice(0, MAX_COLORS)   // je Kanal mind. 85 auseinander
})()

/**
 * Gezeichnete Kennfarben → Cluster je Pixel (255 = leer). Kantenpixel (Mischfarben) gehen an die nächste Kennfarbe.
 * Ergebnis wie analyzeImage, damit Rollen/Farben im Bild-Tab gleich funktionieren.
 */
export function labelsFromPixels(data, w, h, fills) {
    const n = w * h
    const cl = new Uint8Array(n).fill(255)
    const counts = fills.map(() => 0)
    const lc = LABEL_COLORS.slice(0, fills.length)
    for (let i = 0; i < n; i++) {
        if (data[i * 4 + 3] < 128) continue
        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]
        let best = 0, bd = Infinity
        for (let j = 0; j < lc.length; j++) {
            const d = (r - lc[j][0]) ** 2 + (g - lc[j][1]) ** 2 + (b - lc[j][2]) ** 2
            if (d < bd) { bd = d; best = j }
        }
        cl[i] = best
        counts[best]++
    }
    // Farben ohne sichtbare Pixel (ganz verdeckt) weglassen
    const keep = counts.map((c, j) => (c > 0 ? j : -1)).filter(j => j >= 0)
    const remap = new Uint8Array(256).fill(255)
    keep.forEach((j, k) => { remap[j] = k })
    for (let i = 0; i < n; i++) if (cl[i] !== 255) cl[i] = remap[cl[i]]
    return { clusters: cl, w, h, centers: keep.map(j => fills[j]), counts: keep.map(j => counts[j]), bg: -1, exact: true }
}

/** CSS-Farbe (rgb(…), #…) → #rrggbb, sonst null */
export function cssToHex(c) {
    if (!c) return null
    const s = String(c).trim().toLowerCase()
    if (s === 'none' || s === 'transparent') return null
    let m = s.match(/^#([0-9a-f]{3})$/)
    if (m) return `#${m[1].split('').map(x => x + x).join('')}`
    m = s.match(/^#([0-9a-f]{6})/)
    if (m) return `#${m[1]}`
    m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/)
    if (m) {
        if (m[4] != null && parseFloat(m[4]) === 0) return null
        return toHex(+m[1], +m[2], +m[3])
    }
    return null
}

/** Ähnliche Farben zusammenlegen, falls es mehr als MAX_COLORS sind */
function limitColors(list) {
    const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
    const out = [...list]
    while (out.length > MAX_COLORS) {
            let bj = 1, bd = Infinity
        for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
            const a = rgb(out[i]), b = rgb(out[j])
            const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
            if (d < bd) { bd = d; bj = j }
        }
        out.splice(bj, 1)
    }
    return out
}

const SHAPES = 'path,rect,circle,ellipse,polygon,polyline,line,text,tspan,use'

/**
 * SVG-Code → Analyse (Browser: braucht DOM + Canvas).
 * Wirft einen deutschen Fehler, wenn nichts Gefülltes darin ist.
 */
export async function analyzeSvg(svgText) {
    const doc = new DOMParser().parseFromString(normalizeSvg(svgText), 'image/svg+xml')
    const svg = doc.querySelector('svg')
    if (!svg || doc.querySelector('parsererror')) throw new Error('Der SVG-Code ließ sich nicht lesen.')

    // Im Dokument einhängen (unsichtbar), damit Klassen/Stile/Vererbung vom Browser aufgelöst werden
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:10px;height:10px;overflow:hidden;opacity:0;pointer-events:none'
    const live = document.importNode(svg, true)
    host.appendChild(live)
    document.body.appendChild(host)
    try {
        // Größe aus viewBox (Illustrator schreibt sie immer), sonst aus der gezeichneten Fläche
        let vb = live.viewBox?.baseVal
        let vw = vb?.width, vh = vb?.height
        if (!vw || !vh) {
            const bb = live.getBBox()
            if (!bb.width || !bb.height) throw new Error('In der Zwischenablage ist keine Fläche.')
            live.setAttribute('viewBox', `${bb.x} ${bb.y} ${bb.width} ${bb.height}`)
            vb = live.viewBox.baseVal
            vw = bb.width
            vh = bb.height
        }

        const fills = []
        // Inhalte von defs/clipPath/mask werden nicht selbst gezeichnet → nicht mitzählen
        const elements = [...live.querySelectorAll(SHAPES)].filter(el => !el.closest('defs,clipPath,mask,pattern,symbol,marker'))
        const plan = []
        for (const el of elements) {
            const cs = getComputedStyle(el)
            let hex = null
            const f = cs.fill
            const ref = f && f.match(/url\(["']?#([^"')]+)["']?\)/)
            if (ref) {
                // Verlauf/Muster → erste Farbe des Verlaufs
                const g = live.querySelector(`[id="${CSS.escape(ref[1])}"]`)
                const stop = g?.querySelector('stop')
                hex = stop ? cssToHex(getComputedStyle(stop).stopColor) : null
            } else hex = cssToHex(f)
            const hidden = cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0 || parseFloat(cs.fillOpacity) === 0
            plan.push({ el, hex: hidden ? null : hex })
            if (hex && !hidden && !fills.includes(hex)) fills.push(hex)
        }
        if (!fills.length) throw new Error('Keine gefüllte Fläche gefunden – nur Konturen? Nur Füllungen werden übernommen.')

        const kept = limitColors(fills)
        const nearest = (hex) => {
            if (kept.includes(hex)) return kept.indexOf(hex)
            const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
            const a = rgb(hex)
            let best = 0, bd = Infinity
            kept.forEach((k, j) => { const b = rgb(k); const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (d < bd) { bd = d; best = j } })
            return best
        }
        // Kennfarben setzen, Konturen/Bilder weg
        for (const { el, hex } of plan) {
            el.style.stroke = 'none'
            el.style.opacity = '1'
            el.style.filter = 'none'
            if (!hex) { el.style.fill = 'none'; continue }
            const [r, g, b] = LABEL_COLORS[nearest(hex)]
            el.style.fill = `rgb(${r},${g},${b})`
            el.style.fillOpacity = '1'
        }
        for (const el of live.querySelectorAll('image,foreignObject,filter,mask')) el.remove()

        const sc = SVG_MAX_SIDE / Math.max(vw, vh)
        const w = Math.max(1, Math.round(vw * sc)), h = Math.max(1, Math.round(vh * sc))
        live.setAttribute('width', String(w))
        live.setAttribute('height', String(h))
        live.setAttribute('preserveAspectRatio', 'none')
        const code = new XMLSerializer().serializeToString(live)

        const img = new Image()
        img.src = svgToDataUrl(code)
        await img.decode()
        const cv = document.createElement('canvas')
        cv.width = w
        cv.height = h
        const ctx = cv.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(img, 0, 0, w, h)
        const an = labelsFromPixels(ctx.getImageData(0, 0, w, h).data, w, h, kept)
        if (!an.centers.length) throw new Error('Die Form ist leer oder zu klein.')
        return an
    } finally {
        host.remove()
    }
}
