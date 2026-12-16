// 3D-Generator: Kern-Tests (geschlossene Netze, flache Rückseite, Magnete, Export, KI-Bereinigung)
import { describe, expect, test } from 'vitest'
import { buildMeshes } from './build.js'
import { checkClosed } from './mesher.js'
import { TEMPLATES } from './templates.js'
import { buildSpec, DEFAULT_STATE, mirrorGap } from './spec.js'
import { make3mf, stlBinary, zip, crc32 } from './exporters.js'
import { sanitizeAi } from './aiSpec.js'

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
