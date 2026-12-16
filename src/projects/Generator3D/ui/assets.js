// Was eine Quelle zusätzlich braucht (Zeichnung/Bild → Raster, Name → Gravur-Raster)
import { rasterizeStrokes, layersFromLabels, loadImage, analyzeImage, imageLabels, textGrid } from '../core/raster.js'
import { analyzeSvg, isSvgDataUrl, svgFromDataUrl } from '../core/svgImport.js'

export function drawLayersOf(draw) {
    if (!draw.strokes?.some(s => s.tool !== 'erase')) return null
    const r = rasterizeStrokes(draw.strokes)
    return layersFromLabels(r.labels, r.w, r.h, r.palette, { smooth: draw.smooth })
}

const analysisCache = new Map()
export async function imageAnalysisOf(image) {
    if (!image?.src) return null
    const svg = isSvgDataUrl(image.src)
    const key = `${image.src.length}:${image.src.slice(-64)}:${svg ? 'svg' : image.k}`
    if (!analysisCache.has(key)) {
        // Vektor: exakte Füllfarben; Bild: Farben per k-Means schätzen
        analysisCache.set(key, svg ? await analyzeSvg(svgFromDataUrl(image.src)) : analyzeImage(await loadImage(image.src), image.k))
        if (analysisCache.size > 6) analysisCache.delete(analysisCache.keys().next().value)
    }
    return analysisCache.get(key)
}

/** Rollen/Farben je Cluster: gespeicherte Wahl, sonst Vorschlag (Hintergrund = Rand-Farbe) */
export function clusterChoices(an, image) {
    return an.centers.map((c, j) => ({
        role: image.roles?.[j] || (j === an.bg ? 'bg' : 'part'),
        color: image.colors?.[j] || c,
    }))
}

export function imageLayersOf(an, image) {
    if (!an) return null
    const ch = clusterChoices(an, image)
    const lab = imageLabels(an, ch.map(c => c.role), ch.map(c => c.color))
    return layersFromLabels(lab.labels, lab.w, lab.h, lab.palette, { smooth: image.smooth })
}

/** Alles für einen gespeicherten Zustand (für Szene/Export von Entwürfen) */
export async function assetsForState(state, gridCache) {
    const assets = { gridCache }
    if (state.source === 'draw') assets.drawLayers = drawLayersOf(state.draw)
    if (state.source === 'image') assets.imageLayers = imageLayersOf(await imageAnalysisOf(state.image), state.image)
    if (state.text?.on && state.text.value?.trim()) assets.textGrid = await textGrid(state.text.value.trim(), state.text.height)
    return assets
}

/**
 * Sehr feine Teile finden: dickste Stelle jeder Farbe (größter Innenkreis) in mm.
 * Liefert Hinweise für Farben, die an keiner Stelle 1 mm breit sind.
 */
export function thinWarnings(layers, sizeMm) {
    if (!layers?.body || layers.body.empty) return []
    const b = layers.body.inner
    const px = Math.max(b[2] - b[0], b[3] - b[1])
    if (!(px > 0)) return []
    const mmPerPx = sizeMm / px
    const out = []
    ;[layers.body, ...layers.paints].forEach((g, i) => {
        if (!g || g.empty) return
        let m = 0
        for (const v of g.data) if (-v > m) m = -v
        const width = 2 * m * mmPerPx
        if (width < 1) {
            const mm = width < 0.1 ? 'unter 0,1' : width.toLocaleString('de-DE', { maximumFractionDigits: 1 })
            out.push(`${layers.names[i]} ist an der dicksten Stelle nur ${mm} mm breit – für den Druck sehr fein.`)
        }
    })
    return out
}
