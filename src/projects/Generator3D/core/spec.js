// Zustand der App → Modell-Beschreibung (spec) für den Worker.
// Quellen: Vorlage, Zeichnung, Bild, KI. Dazu Größe, Tiefe, Farben, Spiegel, Halterung, Name.

import { templateById, defaultParams } from './templates.js'
import { bounds, unionBounds } from './sdf.js'
import { MOUNT_DEFAULTS, mountProtrusion } from './mount.js'

export const MIRRORS = [
    { id: 'acryl2', label: 'Acrylspiegel 2 mm', t: 2, n: 1.49 },
    { id: 'acryl3', label: 'Acrylspiegel 3 mm', t: 3, n: 1.49 },
    { id: 'glas3', label: 'Glasspiegel 3 mm', t: 3, n: 1.52 },
    { id: 'glas4', label: 'Glasspiegel 4 mm', t: 4, n: 1.52 },
    { id: 'glas6', label: 'Glasspiegel 6 mm', t: 6, n: 1.52 },
    { id: 'surface', label: 'Oberflächenspiegel', t: 0, n: 1 },
    { id: 'custom', label: 'Eigene Dicke', t: null, n: 1.5 },
]

export const DEFAULT_STATE = {
    source: 'template',
    template: { id: 'wolke', params: {} },
    draw: { strokes: [], thick: 14, round: 1.4, smooth: 2 },
    image: { k: 4, smooth: 2, thick: 14, round: 1.4, roles: [], colors: [] },
    ai: { prompt: '', result: null },
    size: 100,
    depth: null,          // null = Standard der Vorlage
    colors: {},           // Teil-Schlüssel → { color, finish }
    mount: { ...MOUNT_DEFAULTS },
    mirror: { id: 'acryl3', t: 3, comp: true },
    text: { on: false, value: '', height: 8, dx: 0, dy: 0 },
    orientation: 'auto',
    name: '',
}

/** Abstand zwischen Rückseite und Spiegelschicht (wie er fürs Auge wirkt), in mm */
export function mirrorGap(state) {
    const m = MIRRORS.find(x => x.id === state.mirror.id) || MIRRORS[1]
    const t = m.t == null ? Number(state.mirror.t) || 0 : m.t
    return t / m.n + mountProtrusion(state.mount)
}

/** Teile aus der gewählten Quelle (ohne Farb-Überschreibungen) */
export function sourceParts(state, assets = {}) {
    const grids = []
    const cache = assets.gridCache || new Map()
    const ctx = {
        addGrid: (key, make) => {
            if (!cache.has(key)) cache.set(key, make())
            grids.push(cache.get(key))
            return grids.length - 1
        },
    }
    if (state.source === 'template') {
        const t = templateById(state.template.id)
        const params = { ...defaultParams(t), ...(state.template.params || {}) }
        const r = t.build(params, ctx)
        return { ...r, grids, name: t.name, fixedScale: !!t.fixedScale, orientation: t.orientation || 'back', depth: t.depth || 100 }
    }
    if (state.source === 'draw' || state.source === 'image') {
        const layers = state.source === 'draw' ? assets.drawLayers : assets.imageLayers
        if (!layers || !layers.body) return { empty: true, grids, parts: [] }
        const cfg = state.source === 'draw' ? state.draw : state.image
        const bodyG = grids.push(layers.body) - 1
        const b = layers.body.inner
        const maxSide = Math.max(b[2] - b[0], b[3] - b[1]) || 1
        const T = (cfg.thick / 100) * maxSide
        const parts = [{ key: 'body', name: layers.names[0] || 'Körper', color: layers.colors[0], node: { t: 'slab', s: { k: 'grid', g: bodyG }, T, R: T * cfg.round } }]
        layers.paints.forEach((g, i) => {
            const gi = grids.push(g) - 1
            parts.push({ key: `paint${i + 1}`, name: layers.names[i + 1] || `Farbe ${i + 2}`, color: layers.colors[i + 1], paint: true, skin: 1.2, node: { t: 'col', s: { k: 'grid', g: gi } } })
        })
        return { blend: 0, parts, grids, name: state.source === 'draw' ? 'Zeichnung' : 'Bild', fixedScale: false, orientation: 'back', depth: 100 }
    }
    if (state.source === 'ai') {
        const r = state.ai.result
        if (!r || !r.parts?.length) return { empty: true, grids, parts: [] }
        return { blend: r.blend ?? 2, parts: r.parts, grids, name: r.name || 'KI-Figur', fixedScale: false, orientation: 'back', depth: 100 }
    }
    return { empty: true, grids, parts: [] }
}

export const effectiveDepth = (state, src) => (src.fixedScale ? 100 : state.depth ?? src.depth ?? 100)
export const effectiveOrientation = (state, src) => (state.orientation === 'auto' ? src.orientation || 'back' : state.orientation)

/** Fertige Modell-Beschreibung */
export function buildSpec(state, assets = {}) {
    const src = sourceParts(state, assets)
    if (src.empty || !src.parts.length) return null
    const parts = src.parts.map(p => {
        const o = state.colors?.[p.key]
        return { ...p, color: o?.color || p.color, finish: o?.finish || p.finish || 'matt' }
    })
    const solid = parts.filter(p => !p.paint)
    if (!solid.length) return null
    const db = unionBounds(solid.map(p => bounds(p.node, src.grids)))
    const scale = src.fixedScale ? 1 : state.size / Math.max(db[3] - db[0], db[4] - db[1], 1e-6)
    const grids = [...src.grids]
    let text = null
    if (state.text?.on && state.text.value?.trim() && assets.textGrid) {
        text = { g: grids.push(assets.textGrid) - 1, depth: 0.6, dx: state.text.dx || 0, dy: state.text.dy || 0 }
    }
    return {
        name: state.name || src.name,
        parts,
        grids,
        blend: src.blend || 0,
        scale,
        zScale: effectiveDepth(state, src) / 100,
        cut: state.mirror.comp ? mirrorGap(state) : 0,
        mount: { ...MOUNT_DEFAULTS, ...state.mount },
        text,
        orientation: effectiveOrientation(state, src),
    }
}

/** Teile mit Namen/Farbe für die Farb-Liste (gleiche Schlüssel wie im Modell) */
export function listParts(state, assets) {
    const src = sourceParts(state, assets)
    return (src.parts || []).map(p => ({ key: p.key, name: p.name, color: state.colors?.[p.key]?.color || p.color, finish: state.colors?.[p.key]?.finish || 'matt', paint: !!p.paint }))
}
