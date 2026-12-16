// Worker: rechnet die Netze, damit die Seite flüssig bleibt
import { buildMeshes } from './build.js'

self.onmessage = (e) => {
    const { id, spec, quality } = e.data
    try {
        let last = 0
        const r = buildMeshes(spec, quality, (p) => {
            if (p - last > 0.05) { last = p; self.postMessage({ id, progress: p }) }
        })
        const transfer = new Set()
        const pack = (m) => { if (m) { transfer.add(m.positions.buffer); transfer.add(m.normals.buffer); transfer.add(m.indices.buffer); if (m.display) pack(m.display) } }
        r.layers.forEach(l => pack(l.mesh))
        pack(r.all)
        self.postMessage({ id, result: r }, [...transfer])
    } catch (err) {
        self.postMessage({ id, error: err?.message || String(err) })
    }
}
