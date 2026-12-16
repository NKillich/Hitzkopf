// 3D-Generator: Kern-Tests (geschlossene Netze, flache Rückseite, Magnete, Export, KI-Bereinigung)
import { describe, expect, test } from 'vitest'
import { buildMeshes } from './build.js'
import { checkClosed } from './mesher.js'
import { TEMPLATES } from './templates.js'
import { buildSpec, DEFAULT_STATE, mirrorGap } from './spec.js'
import { make3mf, stlBinary, zip, crc32 } from './exporters.js'
import { sanitizeAi } from './aiSpec.js'
import { looksLikeSvg, normalizeSvg, cssToHex, svgToDataUrl, svgFromDataUrl, isSvgDataUrl, labelsFromPixels, LABEL_COLORS } from './svgImport.js'
import { imageLabels, layersFromLabels } from './raster.js'
import { compileModel } from './field.js'

const stateFor = (id, extra = {}) => ({ ...structuredClone(DEFAULT_STATE), template: { id, params: {} }, ...extra })

describe('Vorlagen', () => {
    for (const t of TEMPLATES) {
        test(`${t.name}: geschlossen, flach hinten, Halterung`, () => {
            const spec = buildSpec(stateFor(t.id))
            const r = buildMeshes(spec, 'preview')
            expect(r.layers.length).toBeGreaterThan(0)
            for (const l of r.layers) expect(checkClosed(l.mesh).openEdges).toBe(0)
            // Rückseite liegt bei Z = 0 (nichts dahinter)
            let minZ = Infinity
            for (const l of r.layers) for (let i = 2; i < l.mesh.positions.length; i += 3) minZ = Math.min(minZ, l.mesh.positions[i])
            expect(minZ).toBeGreaterThan(-0.01)
            expect(r.info.magnets.length).toBeGreaterThan(0)
            expect(r.info.volume).toBeGreaterThan(0)
        })
    }
})

test('Spaltausgleich = Glasdicke / Brechzahl + Filzüberstand', () => {
    const st = stateFor('kugel')
    expect(mirrorGap(st)).toBeCloseTo(3 / 1.49 + st.mount.feltOver, 3)
    expect(buildSpec(st).cut).toBeCloseTo(mirrorGap(st), 3)
    expect(buildSpec({ ...st, mirror: { ...st.mirror, comp: false } }).cut).toBe(0)
})

test('Gecko-Folie und Magnet innen', () => {
    const g = buildMeshes(buildSpec(stateFor('wolke', { mount: { ...DEFAULT_STATE.mount, mode: 'gecko' } })), 'preview')
    expect(g.info.recessDepth).toBeGreaterThan(0)
    const e = buildMeshes(buildSpec(stateFor('wolke', { mount: { ...DEFAULT_STATE.mount, mode: 'enclosed' } })), 'preview')
    expect(e.info.pauseZ).toBeGreaterThan(0)
    for (const l of e.layers) expect(checkClosed(l.mesh).openEdges).toBe(0)
})

test('Export: STL und 3MF', () => {
    const r = buildMeshes(buildSpec(stateFor('sonne')), 'preview')
    const stl = stlBinary(r.layers[0].mesh, 'Sonne')
    const tris = r.layers[0].mesh.indices.length / 3
    expect(stl.length).toBe(84 + tris * 50)
    const bytes = make3mf(r.layers.map((l, i) => ({ name: `Teil ${i}`, color: l.color, mesh: l.mesh })), 'Sonne')
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK')
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text).toContain('3D/3dmodel.model')
    expect(text).toContain('[Content_Types].xml')
    expect(text).toContain('<basematerials')
})

test('ZIP-Prüfsumme', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xCBF43926)
    const z = zip([{ name: 'a.txt', data: new TextEncoder().encode('hallo') }])
    expect(String.fromCharCode(z[0], z[1])).toBe('PK')
})

test('KI-Antwort wird bereinigt', () => {
    const ai = sanitizeAi({
        name: 'Test',
        parts: [
            { name: 'Augen', color: '#000000', finish: 'glanz', paint: true, shapes: [{ type: 'sphere', center: [1, 1, 0.5], radius: 0.2 }] },
            { name: 'Körper', color: 'kaputt', finish: 'x', paint: false, shapes: [{ type: 'sphere', center: [0, 0, 0], radius: 999 }, { type: 'unbekannt' }] },
        ],
    })
    expect(ai.parts.length).toBe(2)
    expect(ai.parts[0].paint).toBeFalsy()
    expect(ai.parts[0].name).toBe('Körper')
    const r = buildMeshes(buildSpec({ ...structuredClone(DEFAULT_STATE), source: 'ai', ai: { prompt: 'x', result: ai } }), 'preview')
    for (const l of r.layers) expect(checkClosed(l.mesh).openEdges).toBe(0)
})

describe('Glatte Kanten (gemeinsames Netz)', () => {
    const spec = buildSpec(stateFor('sonne', { mount: { ...DEFAULT_STATE.mount, mode: 'flat' } }))
    const r = buildMeshes(spec, 'preview')
    const model = compileModel(spec)
    const buf = new Float64Array(model.groups.length + 1)

    test('Außenhaut liegt auf der Form, Kante am Spiegel exakt', () => {
        const P = r.all.positions
        let n = 0, good = 0, rim = 0, rimGood = 0
        for (let i = 0; i < P.length; i += 3) {
            const S = model.evalLayers(P[i], P[i + 1], Math.max(P[i + 2], 1e-3), buf)
            if (P[i + 2] > 0.01) { n++; if (Math.abs(S) < 0.1) good++ }
            else if (Math.abs(S) < 0.6 * r.info.cell) { rim++; if (Math.abs(S) < 0.1) rimGood++ }
        }
        expect(good / n).toBeGreaterThan(0.97)
        expect(rim).toBeGreaterThan(100)
        expect(rimGood / rim).toBeGreaterThan(0.95)
    })

    test('Farben teilen sich die Grenzpunkte', () => {
        const key = (P, i) => `${P[i]},${P[i + 1]},${P[i + 2]}`
        const a = r.layers[0].mesh.positions, b = r.layers[1].mesh.positions
        const set = new Set()
        for (let i = 0; i < a.length; i += 3) set.add(key(a, i))
        let shared = 0
        for (let i = 0; i < b.length; i += 3) if (set.has(key(b, i))) shared++
        expect(shared).toBeGreaterThan(200)
    })

    test('Maße wie die Form (dünne Spitzen bleiben)', () => {
        let lo = Infinity, hi = -Infinity
        for (let y = -60; y <= 60; y += 0.1) if (model.bodyAt(0, y, 0.05) < 0) { lo = Math.min(lo, y); hi = Math.max(hi, y) }
        expect(Math.abs(r.info.bounds[4] - r.info.bounds[1] - (hi - lo))).toBeLessThan(0.6)
    })
})

describe('Einfügen aus Illustrator (SVG)', () => {
    test('SVG-Code erkennen, Farben lesen', () => {
        expect(looksLikeSvg('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')).toBe(true)
        expect(looksLikeSvg('nur Text')).toBe(false)
        expect(cssToHex('rgb(255, 128, 0)')).toBe('#ff8000')
        expect(cssToHex('#F9C')).toBe('#ff99cc')
        expect(cssToHex('none')).toBe(null)
        expect(cssToHex('rgba(0, 0, 0, 0)')).toBe(null)
        const n = normalizeSvg('<?xml version="1.0"?>\n<!-- Illustrator --><svg viewBox="0 0 1 1"><use xlink:href="#a"/></svg>\n')
        expect(n.startsWith('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink=')).toBe(true)
        expect(n.endsWith('</svg>')).toBe(true)
        expect(normalizeSvg('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBe('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
        const svg = '<svg viewBox="0 0 10 10"><rect fill="#ff0000"/></svg>'
        expect(svgFromDataUrl(svgToDataUrl(svg))).toBe(svg)
        expect(isSvgDataUrl(svgToDataUrl(svg))).toBe(true)
    })

    test('Kennfarben → exakte Teile, verdeckte Farben fallen weg, Kanten gehen an die nächste Farbe', () => {
        const w = 20, h = 10
        const data = new Uint8ClampedArray(w * h * 4)
        const put = (x, y, [r, g, b], a = 255) => { const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (x < 10) put(x, y, LABEL_COLORS[0])
            else if (x < 19) put(x, y, LABEL_COLORS[2])
        }
        // Kantenpixel: Mischfarbe nahe Kennfarbe 2
        put(10, 0, LABEL_COLORS[2].map(v => Math.min(255, v + 20)))
        // halb durchsichtig am Rand → leer
        put(19, 0, LABEL_COLORS[2], 60)
        const an = labelsFromPixels(data, w, h, ['#111111', '#222222', '#333333'])
        expect(an.exact).toBe(true)
        expect(an.centers).toEqual(['#111111', '#333333'])   // #222222 kommt nicht vor
        expect(an.counts).toEqual([100, 90])
        expect(an.clusters[10]).toBe(1)
        expect(an.clusters[19]).toBe(255)
        const lab = imageLabels(an, ['part', 'part'], an.centers)
        expect(lab.palette.length).toBe(2)
        const layers = layersFromLabels(lab.labels, lab.w, lab.h, lab.palette)
        expect(layers.colors[0]).toBe('#111111')
        expect(layers.paints.length).toBe(1)
    })
})
