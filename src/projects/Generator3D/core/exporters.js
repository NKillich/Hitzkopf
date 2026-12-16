// Druckdateien: STL (binär), 3MF (ein Objekt, ein Teil pro Farbe) und ZIP (ohne Kompression).
// Ausrichtung: 'back' = Rückseite aufs Druckbett (Z nach oben), 'upright' = Unterseite aufs Bett.

/** Netz in Druck-Ausrichtung bringen: tiefster Punkt auf Z = 0, in x/y zentriert */
export function orientMeshes(meshes, orientation) {
    const out = meshes.map(m => {
        const P = new Float32Array(m.positions.length)
        for (let i = 0; i < P.length; i += 3) {
            const x = m.positions[i], y = m.positions[i + 1], z = m.positions[i + 2]
            if (orientation === 'upright') { P[i] = x; P[i + 1] = -z; P[i + 2] = y }
            else { P[i] = x; P[i + 1] = y; P[i + 2] = z }
        }
        return { positions: P, indices: m.indices }
    })
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    for (const m of out) {
        const P = m.positions
        for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) {
            if (P[i + a] < bb[a]) bb[a] = P[i + a]
            if (P[i + a] > bb[a + 3]) bb[a + 3] = P[i + a]
        }
    }
    const sx = -(bb[0] + bb[3]) / 2, sy = -(bb[1] + bb[4]) / 2, sz = -bb[2]
    for (const m of out) {
        const P = m.positions
        for (let i = 0; i < P.length; i += 3) { P[i] += sx; P[i + 1] += sy; P[i + 2] += sz }
    }
    return out
}

export function stlBinary(mesh, name = 'Objekt') {
    const P = mesh.positions, I = mesh.indices
    const n = I.length / 3
    const buf = new ArrayBuffer(84 + n * 50)
    const dv = new DataView(buf)
    const head = `3D-Generator ${name}`.slice(0, 79)
    for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f)
    dv.setUint32(80, n, true)
    let o = 84
    for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        const l = Math.hypot(nx, ny, nz) || 1
        nx /= l; ny /= l; nz /= l
        dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true)
        o += 12
        for (const v of [a, b, c]) {
            dv.setFloat32(o, P[v], true); dv.setFloat32(o + 4, P[v + 1], true); dv.setFloat32(o + 8, P[v + 2], true)
            o += 12
        }
        dv.setUint16(o, 0, true)
        o += 2
    }
    return new Uint8Array(buf)
}

const esc = (s) => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]))
const hex8 = (c) => `${String(c).toUpperCase().replace(/^#?/, '#').slice(0, 7)}FF`

/** 3MF: ein Objekt mit einem Bauteil pro Farbe (PrusaSlicer, Bambu Studio, Orca lesen das als mehrteiliges Objekt) */
export function make3mf(parts, title) {
    // parts: [{ name, color, mesh }]
    const chunks = []
    chunks.push('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n')
    chunks.push(`<metadata name="Title">${esc(title)}</metadata>\n<metadata name="Application">Party Games 3D-Generator</metadata>\n<resources>\n<basematerials id="1">\n`)
    for (const p of parts) chunks.push(`<base name="${esc(p.name)}" displaycolor="${hex8(p.color)}"/>\n`)
    chunks.push('</basematerials>\n')
    parts.forEach((p, i) => {
        const id = i + 2
        chunks.push(`<object id="${id}" type="model" name="${esc(p.name)}" pid="1" pindex="${i}"><mesh><vertices>\n`)
        const P = p.mesh.positions
        let s = ''
        for (let v = 0; v < P.length; v += 3) {
            s += `<vertex x="${P[v].toFixed(3)}" y="${P[v + 1].toFixed(3)}" z="${P[v + 2].toFixed(3)}"/>\n`
            if (s.length > 1e6) { chunks.push(s); s = '' }
        }
        chunks.push(s)
        chunks.push('</vertices><triangles>\n')
        const I = p.mesh.indices
        s = ''
        for (let t = 0; t < I.length; t += 3) {
            s += `<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}"/>\n`
            if (s.length > 1e6) { chunks.push(s); s = '' }
        }
        chunks.push(s)
        chunks.push('</triangles></mesh></object>\n')
    })
    const parent = parts.length + 2
    chunks.push(`<object id="${parent}" type="model" name="${esc(title)}"><components>\n`)
    parts.forEach((_, i) => chunks.push(`<component objectid="${i + 2}"/>\n`))
    chunks.push(`</components></object>\n</resources>\n<build><item objectid="${parent}"/></build>\n</model>\n`)

    const enc = new TextEncoder()
    const model = concat(chunks.map(c => enc.encode(c)))
    return zip([
        { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n') },
        { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n') },
        { name: '3D/3dmodel.model', data: model },
    ])
}

function concat(arrs) {
    const n = arrs.reduce((s, a) => s + a.length, 0)
    const out = new Uint8Array(n)
    let o = 0
    for (const a of arrs) { out.set(a, o); o += a.length }
    return out
}

// ---------- ZIP (Speichern ohne Kompression) ----------

let CRC_TABLE = null
export function crc32(data) {
    if (!CRC_TABLE) {
        CRC_TABLE = new Uint32Array(256)
        for (let n = 0; n < 256; n++) {
            let c = n
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
            CRC_TABLE[n] = c >>> 0
        }
    }
    let c = 0xffffffff
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
}

export function zip(files) {
    const enc = new TextEncoder()
    const parts = []
    const central = []
    let offset = 0
    for (const f of files) {
        const name = enc.encode(f.name)
        const crc = crc32(f.data)
        const local = new DataView(new ArrayBuffer(30))
        local.setUint32(0, 0x04034b50, true)
        local.setUint16(4, 20, true)
        local.setUint16(6, 0x0800, true)   // Namen in UTF-8
        local.setUint16(8, 0, true)        // gespeichert
        local.setUint16(10, 0, true)
        local.setUint16(12, 0x21, true)
        local.setUint32(14, crc, true)
        local.setUint32(18, f.data.length, true)
        local.setUint32(22, f.data.length, true)
        local.setUint16(26, name.length, true)
        local.setUint16(28, 0, true)
        parts.push(new Uint8Array(local.buffer), name, f.data)
        const cd = new DataView(new ArrayBuffer(46))
        cd.setUint32(0, 0x02014b50, true)
        cd.setUint16(4, 20, true)
        cd.setUint16(6, 20, true)
        cd.setUint16(8, 0x0800, true)
        cd.setUint16(10, 0, true)
        cd.setUint16(12, 0, true)
        cd.setUint16(14, 0x21, true)
        cd.setUint32(16, crc, true)
        cd.setUint32(20, f.data.length, true)
        cd.setUint32(24, f.data.length, true)
        cd.setUint16(28, name.length, true)
        cd.setUint32(42, offset, true)
        central.push(new Uint8Array(cd.buffer), name)
        offset += 30 + name.length + f.data.length
    }
    const cdSize = central.reduce((s, a) => s + a.length, 0)
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, files.length, true)
    end.setUint16(10, files.length, true)
    end.setUint32(12, cdSize, true)
    end.setUint32(16, offset, true)
    return concat([...parts, ...central, new Uint8Array(end.buffer)])
}

/** Dateiname ohne Sonderzeichen */
export const safeName = (s) => String(s || 'objekt').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'objekt'
