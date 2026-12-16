// Was eine Quelle zusätzlich braucht (Zeichnung/Bild → Raster, Name → Gravur-Raster)
import { rasterizeStrokes, layersFromLabels, loadImage, analyzeImage, imageLabels, textGrid } from '../core/raster.js'

export function drawLayersOf(draw) {
    if (!draw.strokes?.some(s => s.tool !== 'erase')) return null
    const r = rasterizeStrokes(draw.strokes)
    return layersFromLabels(r.labels, r.w, r.h, r.palette, { smooth: draw.smooth })
}

const analysisCache = new Map()
export async function imageAnalysisOf(image) {
    if (!image?.src) return null
    const key = `${image.src.length}:${image.src.slice(-64)}:${image.k}`
    if (!analysisCache.has(key)) {
        const px = await loadImage(image.src)
        analysisCache.set(key, analyzeImage(px, image.k))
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
