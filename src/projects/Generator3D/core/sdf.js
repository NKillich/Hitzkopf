// 3D-Formen als Abstandsfelder (SDF, negativ = innen). Ein Knoten ist reines JSON, damit er in den Worker,
// in Entwürfe und aus der KI kommen kann. compile() macht daraus eine schnelle Funktion (x, y, z) → Abstand.
//
// Koordinaten: x = rechts, y = oben (auf dem Spiegel), z = aus dem Spiegel heraus. Die Spiegelebene ist z = 0,
// gedruckt wird nur die Hälfte z ≥ 0. Vorlagen bauen deshalb das ganze, zu z = 0 symmetrische Objekt.
//
// Knoten:
//   sphere {c, r} · ellipsoid {c, r:[rx,ry,rz], rot} · capsule {a, b, r} · cone {a, b, ra, rb} (abgerundet)
//   box {c, h:[hx,hy,hz], r, rot} · cyl {c, r, h, round, axis:'x'|'y'|'z'} · torus {c, R, r, ap, rot} (ap = halber Bogen in Grad)
//   slab {s: 2D-Form, T, R} = 2D-Form aufgeblasen (halbe Dicke T, Kantenrundung R)
//   col {s: 2D-Form} = Säule durch z (nur zum Bemalen)
//   union {k, ch} · sub {k, a, b} · inter {k, a, b} · shell {w, ch}
// rot = Drehung um z in Grad.

import { compile2d, bounds2d } from './shape2d.js'

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

export function smin(a, b, k) {
    if (k <= 0) return a < b ? a : b
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)
}
export const smax = (a, b, k) => -smin(-a, -b, k)

const rotFn = (deg) => {
    if (!deg) return null
    const a = (-deg * Math.PI) / 180
    return [Math.cos(a), Math.sin(a)]
}

export function compile(n, grids = []) {
    switch (n.t) {
        case 'sphere': {
            const [cx, cy, cz] = n.c, r = n.r
            return (x, y, z) => Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r
        }
        case 'ellipsoid': {
            const [cx, cy, cz] = n.c, [rx, ry, rz] = n.r, R = rotFn(n.rot)
            return (x, y, z) => {
                let px = x - cx, py = y - cy
                if (R) { const t = px * R[0] - py * R[1]; py = px * R[1] + py * R[0]; px = t }
                const pz = z - cz
                const k0 = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2)
                const k1 = Math.sqrt((px / (rx * rx)) ** 2 + (py / (ry * ry)) ** 2 + (pz / (rz * rz)) ** 2)
                return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz)
            }
        }
        case 'capsule': {
            const [ax, ay, az] = n.a, [bx, by, bz] = n.b, r = n.r
            const ex = bx - ax, ey = by - ay, ez = bz - az, ee = ex * ex + ey * ey + ez * ez || 1e-12
            return (x, y, z) => {
                const px = x - ax, py = y - ay, pz = z - az
                const t = clamp((px * ex + py * ey + pz * ez) / ee, 0, 1)
                return Math.sqrt((px - ex * t) ** 2 + (py - ey * t) ** 2 + (pz - ez * t) ** 2) - r
            }
        }
        case 'cone': {
            // abgerundeter Kegel zwischen zwei Kugeln (iq sdRoundCone)
            const a = n.a, b = n.b, r1 = n.ra, r2 = n.rb
            const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2]
            const l2 = bax * bax + bay * bay + baz * baz || 1e-12
            const rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2
            return (x, y, z) => {
                const pax = x - a[0], pay = y - a[1], paz = z - a[2]
                const yy = pax * bax + pay * bay + paz * baz
                const zz = yy - l2
                const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy
                const x2 = qx * qx + qy * qy + qz * qz
                const y2 = yy * yy * l2, z2 = zz * zz * l2
                const k = Math.sign(rr) * rr * rr * x2
                if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2
                if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1
                return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1
            }
        }
        case 'box': {
            const [cx, cy, cz] = n.c, [hx, hy, hz] = n.h, r = Math.min(n.r || 0, hx, hy, hz), R = rotFn(n.rot)
            return (x, y, z) => {
                let px = x - cx, py = y - cy
                if (R) { const t = px * R[0] - py * R[1]; py = px * R[1] + py * R[0]; px = t }
                const qx = Math.abs(px) - hx + r, qy = Math.abs(py) - hy + r, qz = Math.abs(z - cz) - hz + r
                return Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2 + Math.max(qz, 0) ** 2) + Math.min(Math.max(qx, qy, qz), 0) - r
            }
        }
        case 'cyl': {
            const [cx, cy, cz] = n.c, r = n.r, h = n.h, rd = Math.min(n.round || 0, r, h), axis = n.axis || 'y'
            return (x, y, z) => {
                const px = x - cx, py = y - cy, pz = z - cz
                let radial, along
                if (axis === 'y') { radial = Math.sqrt(px * px + pz * pz); along = py }
                else if (axis === 'z') { radial = Math.sqrt(px * px + py * py); along = pz }
                else { radial = Math.sqrt(py * py + pz * pz); along = px }
                const dx = radial - r + rd, dy = Math.abs(along) - h + rd
                return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - rd
            }
        }
        case 'torus': {
            // Ring in der x-y-Ebene; mit ap (< 180) nur ein Bogen um +y mit runden Enden (iq sdCappedTorus)
            const [cx, cy, cz] = n.c, ra = n.R, rb = n.r, R = rotFn(n.rot)
            const ap = n.ap == null || n.ap >= 180 ? null : (n.ap * Math.PI) / 180
            const sx = ap == null ? 0 : Math.sin(ap), sy = ap == null ? 0 : Math.cos(ap)
            return (x, y, z) => {
                let px = x - cx, py = y - cy
                if (R) { const t = px * R[0] - py * R[1]; py = px * R[1] + py * R[0]; px = t }
                const pz = z - cz
                if (ap == null) return Math.hypot(Math.hypot(px, py) - ra, pz) - rb
                px = Math.abs(px)
                const k = sy * px > sx * py ? px * sx + py * sy : Math.hypot(px, py)
                return Math.sqrt(Math.max(px * px + py * py + pz * pz + ra * ra - 2 * ra * k, 0)) - rb
            }
        }
        case 'slab': {
            // 2D-Form aufgeblasen: Rand rund (Viertelkreis, Breite R) bis zur halben Dicke T
            const f = compile2d(n.s, grids), T = n.T, R = Math.max(n.R, 1e-3)
            const zs = R / T, lip = Math.min(1, T / R)
            return (x, y, z) => {
                const sd = f(x, y)
                return (Math.hypot(Math.max(R + sd, 0), z * zs) - R) * lip
            }
        }
        case 'col': {
            const f = compile2d(n.s, grids)
            return (x, y) => f(x, y)
        }
        case 'union': {
            const fs = n.ch.map(c => compile(c, grids)), k = n.k || 0
            if (fs.length === 1) return fs[0]
            return (x, y, z) => {
                let d = fs[0](x, y, z)
                for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k)
                return d
            }
        }
        case 'sub': {
            const a = compile(n.a, grids), b = compile(n.b, grids), k = n.k || 0
            return (x, y, z) => smax(a(x, y, z), -b(x, y, z), k)
        }
        case 'inter': {
            const a = compile(n.a, grids), b = compile(n.b, grids), k = n.k || 0
            return (x, y, z) => smax(a(x, y, z), b(x, y, z), k)
        }
        case 'shell': {
            const f = compile(n.ch, grids), w = n.w
            return (x, y, z) => Math.abs(f(x, y, z)) - w
        }
        default:
            throw new Error(`Unbekannte Form: ${n.t}`)
    }
}

const BIG = 1e6

/** Grenzen eines Knotens [x0, y0, z0, x1, y1, z1] (großzügig) */
export function bounds(n, grids = []) {
    const box = (c, h) => [c[0] - h[0], c[1] - h[1], c[2] - h[2], c[0] + h[0], c[1] + h[1], c[2] + h[2]]
    switch (n.t) {
        case 'sphere': return box(n.c, [n.r, n.r, n.r])
        case 'ellipsoid': {
            const m = n.rot ? Math.max(n.r[0], n.r[1]) : null
            return box(n.c, m ? [m, m, n.r[2]] : n.r)
        }
        case 'capsule':
        case 'cone': {
            const r = n.t === 'capsule' ? n.r : Math.max(n.ra, n.rb)
            return [0, 1, 2].map(i => Math.min(n.a[i], n.b[i]) - r).concat([0, 1, 2].map(i => Math.max(n.a[i], n.b[i]) + r))
        }
        case 'box': {
            if (!n.rot) return box(n.c, n.h)
            const m = Math.hypot(n.h[0], n.h[1])
            return box(n.c, [m, m, n.h[2]])
        }
        case 'cyl': {
            const ax = n.axis || 'y'
            const h = ax === 'y' ? [n.r, n.h, n.r] : ax === 'z' ? [n.r, n.r, n.h] : [n.h, n.r, n.r]
            return box(n.c, h)
        }
        case 'torus': {
            const m = n.R + n.r
            return box(n.c, [m, m, n.r])
        }
        case 'slab': {
            const b = bounds2d(n.s, grids)
            return [b[0], b[1], -n.T, b[2], b[3], n.T]
        }
        case 'col': {
            const b = bounds2d(n.s, grids)
            return [b[0], b[1], -BIG, b[2], b[3], BIG]
        }
        case 'union': {
            const bs = n.ch.map(c => bounds(c, grids))
            const k = n.k || 0
            return [0, 1, 2].map(i => Math.min(...bs.map(b => b[i])) - k * 0.25)
                .concat([3, 4, 5].map(i => Math.max(...bs.map(b => b[i])) + k * 0.25))
        }
        case 'sub': return bounds(n.a, grids)
        case 'inter': {
            const a = bounds(n.a, grids), b = bounds(n.b, grids)
            return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3]), Math.min(a[4], b[4]), Math.min(a[5], b[5])]
        }
        case 'shell': {
            const b = bounds(n.ch, grids)
            return [b[0] - n.w, b[1] - n.w, b[2] - n.w, b[3] + n.w, b[4] + n.w, b[5] + n.w]
        }
        default: return [0, 0, 0, 0, 0, 0]
    }
}

export const unionBounds = (bs) => [0, 1, 2].map(i => Math.min(...bs.map(b => b[i]))).concat([3, 4, 5].map(i => Math.max(...bs.map(b => b[i]))))

/** Anzahl Knoten (für Grenzen bei KI-Formen) */
export function countNodes(n) {
    if (!n || typeof n !== 'object') return 0
    if (n.t === 'union') return 1 + n.ch.reduce((s, c) => s + countNodes(c), 0)
    if (n.t === 'sub' || n.t === 'inter') return 1 + countNodes(n.a) + countNodes(n.b)
    if (n.t === 'shell') return 1 + countNodes(n.ch)
    return 1
}
