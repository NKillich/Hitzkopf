// Druckdateien zusammenstellen und herunterladen
import { orientMeshes, stlBinary, make3mf, zip, safeName } from '../core/exporters.js'

const NAMED = [
    ['Rot', '#E8463A'], ['Orange', '#FF8A3D'], ['Gelb', '#FFC93C'], ['Grün', '#5BBF5A'], ['Dunkelgrün', '#2E7D32'], ['Blau', '#4C8DF0'],
    ['Hellblau', '#7EC8F0'], ['Lila', '#8E6CD8'], ['Rosa', '#FF9EB5'], ['Braun', '#9A6B47'], ['Holz', '#D9A56C'], ['Beige', '#F2E2B6'],
    ['Weiß', '#F7F5F0'], ['Grau', '#8A8F98'], ['Schwarz', '#2B2B2E'], ['Türkis', '#2EC4B6'],
]
const rgb = (h) => [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16) || 0)
export function colorName(hex) {
    const c = rgb(hex)
    let best = NAMED[0][0], bd = Infinity
    for (const [n, h] of NAMED) {
        const d = rgb(h).reduce((s, v, i) => s + (v - c[i]) ** 2, 0)
        if (d < bd) { bd = d; best = n }
    }
    return best
}

export function download(bytes, name, type = 'application/octet-stream') {
    const url = URL.createObjectURL(new Blob([bytes], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const fmt = (v, d = 1) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d })

/** Anleitung als Text (liegt im ZIP und wird in der App angezeigt) */
export function instructions(name, result, spec) {
    const i = result.info
    const m = spec.mount
    const lines = [`${name} – 3D-Generator`, '', `Größe: ${fmt(i.dims[0])} × ${fmt(i.dims[1])} × ${fmt(i.dims[2])} mm (B × H × T)`,
        `Druck: ${i.orientation === 'upright' ? 'stehend, Unterseite aufs Druckbett' : 'Rückseite (flache Seite) aufs Druckbett'}`,
        `Stützen: ${i.overhang < 300 ? 'nicht nötig' : `ja – ca. ${fmt(i.overhang / 100)} cm² Überhang`}`, '',
        'Farben / Teile:']
    result.layers.forEach((l, n) => lines.push(`  ${n + 1}. ${colorName(l.color)} (${l.color}, ${l.finish === 'glanz' ? 'glänzend' : 'matt'}) – ${l.names.join(', ')}`))
    lines.push('')
    if (m.mode === 'felt' && i.magnets.length) {
        lines.push(`Halterung: ${i.magnets.length} × Magnet Ø ${m.magD} × ${m.magH} mm, darüber Filzgleiter Ø ${m.feltD} mm (${m.feltT} mm dick).`,
            'Magnete nach dem Druck einkleben (Polung aller Teile gleich ausrichten), Filzgleiter darüber kleben.',
            'Kinder: Filz fest verkleben – Magnete dürfen nicht herausfallen (Verschluckungsgefahr!).')
    } else if (m.mode === 'enclosed' && i.magnets.length) {
        lines.push(`Halterung: ${i.magnets.length} × Magnet Ø ${m.magD} × ${m.magH} mm, komplett eingeschlossen.`,
            `Im Slicer bei Z = ${fmt(i.pauseZ, 2)} mm eine Pause einfügen, Magnete einlegen (gleiche Polung), weiterdrucken.`)
    } else if (m.mode === 'gecko') {
        lines.push(`Halterung: Vertiefung ${fmt(i.recessDepth, 1)} mm tief für Gecko-/Noppenfolie (${m.foilT} mm), ${m.margin} mm Rand.`,
            'Die Vertiefung liegt auf dem Druckbett und wird überbrückt – „Brücken“ im Slicer eingeschaltet lassen.')
    } else lines.push('Halterung: keine (flache Rückseite).')
    if (spec.cut > 0) lines.push('', `Spaltausgleich: ${fmt(spec.cut, 1)} mm (Spiegelglas + Halterung) – das Objekt ist hinten so viel kürzer.`)
    if (i.warnings.length) lines.push('', 'Hinweise:', ...i.warnings.map(w => `  - ${w}`))
    return lines.join('\n')
}

export function exportFiles(name, result, spec) {
    const base = safeName(name)
    const parts = result.layers.map((l, n) => ({ name: `${n + 1} ${colorName(l.color)}${l.finish === 'glanz' ? ' glänzend' : ''}`, color: l.color, mesh: l.mesh }))
    const oriented = orientMeshes(parts.map(p => p.mesh), result.info.orientation)
    const threeMf = make3mf(parts.map((p, i) => ({ ...p, mesh: oriented[i] })), name)
    const files = []
    if (result.all) files.push({ name: `${base}-komplett.stl`, data: stlBinary(orientMeshes([result.all], result.info.orientation)[0], name) })
    if (parts.length > 1) parts.forEach((p, i) => files.push({ name: `${base}-${safeName(p.name)}.stl`, data: stlBinary(oriented[i], p.name) }))
    const enc = new TextEncoder()
    files.push({ name: 'Anleitung.txt', data: enc.encode(instructions(name, result, spec).replace(/\n/g, '\r\n')) })
    return { base, threeMf, stlZip: zip(files), text: instructions(name, result, spec) }
}
