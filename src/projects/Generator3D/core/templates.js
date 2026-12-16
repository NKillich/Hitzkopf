// Vorlagen: ganze, zu z = 0 symmetrische Objekte aus weichen Grundformen (Einheiten ≈ 100 breit).
// Alles berührt die Spiegelebene (sonst bräuchte der Druck Stützen). Bemalung (paint) färbt nur die Haut.
// Nützliche Dinge (fixedScale) sind direkt in mm gebaut und werden stehend gedruckt.

import { gridFromPoly } from './shape2d.js'

export const COLORS = {
    yellow: '#FFC93C', orange: '#FF8A3D', red: '#E8463A', pink: '#FF9EB5', green: '#5BBF5A', darkGreen: '#3E9A4A',
    brown: '#9A6B47', wood: '#D9A56C', darkWood: '#B07A4A', white: '#F7F5F0', black: '#2B2B2E', sky: '#7EC8F0',
    blue: '#4C8DF0', violet: '#8E6CD8', cream: '#F6E7C8', brick: '#B5523B', horn: '#F2E2B6', grey: '#8A8F98',
}

const SKIN = 1.2   // Dicke der Bemalung in mm

const sphere = (c, r) => ({ t: 'sphere', c, r })
const ell = (c, r, rot = 0) => ({ t: 'ellipsoid', c, r, rot })
const box = (c, h, r = 0, rot = 0) => ({ t: 'box', c, h, r, rot })
const cone = (a, b, ra, rb) => ({ t: 'cone', a, b, ra, rb })
const cyl = (c, r, h, round = 0, axis = 'y') => ({ t: 'cyl', c, r, h, round, axis })
const union = (k, ...ch) => ({ t: 'union', k, ch })
const sub = (k, a, b) => ({ t: 'sub', k, a, b })
const inter = (k, a, b) => ({ t: 'inter', k, a, b })
const col = (s) => ({ t: 'col', s })

/** Gesicht (Augen + Lächeln) als Bemalung */
function face(cx, cy, size, { cheeks = false } = {}) {
    const parts = [{
        key: 'face', name: 'Gesicht', color: COLORS.black, paint: true, skin: SKIN,
        node: union(0,
            col({ k: 'circle', c: [cx - size * 0.28, cy + size * 0.14], r: size * 0.085 }),
            col({ k: 'circle', c: [cx + size * 0.28, cy + size * 0.14], r: size * 0.085 }),
            col({ k: 'arc', c: [cx, cy + size * 0.06], R: size * 0.3, w: size * 0.04, ap: 50, rot: 180 }),
        ),
    }]
    if (cheeks) {
        parts.unshift({
            key: 'cheeks', name: 'Bäckchen', color: COLORS.pink, paint: true, skin: SKIN,
            node: union(0, col({ k: 'circle', c: [cx - size * 0.42, cy - size * 0.1], r: size * 0.09 }),
                col({ k: 'circle', c: [cx + size * 0.42, cy - size * 0.1], r: size * 0.09 })),
        })
    }
    return parts
}

const range = (key, label, min, max, step, def, unit = '') => ({ key, label, type: 'range', min, max, step, def, unit })
const toggle = (key, label, def) => ({ key, label, type: 'toggle', def })

const heartPts = (() => {
    const pts = []
    for (let i = 0; i < 160; i++) {
        const t = (i / 160) * Math.PI * 2
        pts.push([3.1 * 16 * Math.sin(t) ** 3, 3.1 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))])
    }
    return pts
})()

const starPts = (n, inner, R) => {
    const pts = []
    for (let i = 0; i < n * 2; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / n
        const r = i % 2 ? R * inner : R
        pts.push([Math.cos(a) * r, Math.sin(a) * r])
    }
    return pts
}

export const TEMPLATES = [
    {
        id: 'wolke', name: 'Wolke', emoji: '☁️', group: 'Bild-Bausteine', depth: 90,
        params: [range('bumps', 'Bällchen', 3, 7, 1, 5), range('puff', 'Weichheit', 2, 14, 1, 8), toggle('flat', 'Unten gerade', true), toggle('face', 'Gesicht', false)],
        build: (p) => {
            const ch = []
            const n = p.bumps
            for (let i = 0; i < n; i++) {
                const t = n === 1 ? 0.5 : i / (n - 1)
                const r = 15 + 11 * Math.sin(Math.PI * t)
                ch.push(ell([-38 + 76 * t, 2 + 8 * Math.sin(Math.PI * t), 0], [r, r, r * 0.8]))
            }
            ch.push(ell([0, -6, 0], [46, 14, 15]))
            let body = union(p.puff, ...ch)
            if (p.flat) body = sub(4, body, box([0, -35, 0], [90, 20, 50]))
            return { blend: 2, parts: [{ key: 'body', name: 'Wolke', color: COLORS.white, node: body }, ...(p.face ? face(0, 4, 40, { cheeks: true }) : [])] }
        },
    },
    {
        id: 'sonne', name: 'Sonne', emoji: '☀️', group: 'Bild-Bausteine', depth: 100,
        params: [range('rays', 'Strahlen', 6, 16, 1, 10), range('len', 'Strahlenlänge', 8, 30, 1, 18), toggle('face', 'Gesicht', true)],
        build: (p) => {
            const rays = []
            for (let i = 0; i < p.rays; i++) {
                const a = Math.PI / 2 + (i * 2 * Math.PI) / p.rays
                const c = Math.cos(a), s = Math.sin(a)
                rays.push(cone([c * 24, s * 24, 0], [c * (32 + p.len), s * (32 + p.len), 0], 7, 4.2))
            }
            return {
                blend: 4,
                parts: [
                    { key: 'core', name: 'Sonne', color: COLORS.yellow, node: ell([0, 0, 0], [28, 28, 22]) },
                    { key: 'rays', name: 'Strahlen', color: COLORS.orange, node: union(0, ...rays), grow: 1 },
                    ...(p.face ? face(0, 0, 44, { cheeks: true }) : []),
                ],
            }
        },
    },
    {
        id: 'baum', name: 'Baum', emoji: '🌳', group: 'Bild-Bausteine', depth: 90,
        params: [range('bumps', 'Blätter-Bällchen', 4, 9, 1, 7), range('trunk', 'Stammhöhe', 14, 40, 1, 22), toggle('apples', 'Äpfel', true)],
        build: (p) => {
            const cy = 16
            const crown = [ell([0, cy, 0], [26, 26, 22])]
            for (let i = 0; i < p.bumps; i++) {
                const a = (-35 + (250 * i) / (p.bumps - 1)) * (Math.PI / 180)
                crown.push(ell([Math.cos(a) * 24, cy + Math.sin(a) * 22, 0], [15, 15, 13]))
            }
            const parts = [
                { key: 'trunk', name: 'Stamm', color: COLORS.brown, node: box([0, cy - 26 - p.trunk / 2, 0], [8, p.trunk / 2 + 8, 8], 6) },
                { key: 'crown', name: 'Krone', color: COLORS.green, node: union(5, ...crown), grow: 1.5 },
            ]
            if (p.apples) {
                const at = [[-12, cy + 8], [11, cy + 15], [15, cy - 7], [-17, cy - 10], [0, cy - 2]]
                parts.push({
                    key: 'apples', name: 'Äpfel', color: COLORS.red,
                    node: union(0, ...at.map(([x, y]) => sphere([x, y, 0.85 * Math.sqrt(Math.max(0, 26 * 26 - x * x - (y - cy) ** 2)) - 0.5], 4.5))),
                })
            }
            return { blend: 3, parts }
        },
    },
    {
        id: 'herz', name: 'Herz', emoji: '❤️', group: 'Bild-Bausteine', depth: 100,
        params: [range('round', 'Rundung', 0.5, 2, 0.1, 1.2), toggle('face', 'Gesicht', false)],
        build: (p, ctx) => {
            const g = ctx.addGrid('heart', () => gridFromPoly(heartPts))
            return { blend: 0, parts: [{ key: 'body', name: 'Herz', color: COLORS.red, node: { t: 'slab', s: { k: 'grid', g }, T: 16, R: 16 * p.round } }, ...(p.face ? face(0, 4, 40) : [])] }
        },
    },
    {
        id: 'stern', name: 'Stern', emoji: '⭐', group: 'Bild-Bausteine', depth: 100,
        params: [range('points', 'Zacken', 4, 8, 1, 5), range('inner', 'Dicke der Zacken', 0.35, 0.65, 0.01, 0.48), range('round', 'Rundung', 1, 9, 0.5, 5), toggle('face', 'Gesicht', true)],
        build: (p, ctx) => {
            const g = ctx.addGrid(`star-${p.points}-${p.inner}-${p.round}`, () => {
                const grid = gridFromPoly(starPts(p.points, p.inner, 52 - p.round))
                for (let i = 0; i < grid.data.length; i++) grid.data[i] -= p.round
                grid.inner = grid.inner.map((v, i) => v + (i < 2 ? -p.round : p.round))
                return grid
            })
            return { blend: 0, parts: [{ key: 'body', name: 'Stern', color: COLORS.yellow, node: { t: 'slab', s: { k: 'grid', g }, T: 14, R: 15 } }, ...(p.face ? face(0, 0, 36, { cheeks: true }) : [])] }
        },
    },
    {
        id: 'regenbogen', name: 'Regenbogen', emoji: '🌈', group: 'Bild-Bausteine', depth: 240,
        params: [range('bands', 'Farben', 3, 7, 1, 5), toggle('clouds', 'Wolken an den Enden', true)],
        build: (p) => {
            const cols = [COLORS.red, COLORS.orange, COLORS.yellow, COLORS.green, COLORS.blue, COLORS.violet, '#C86DD7']
            const r = 5.5, R0 = 22
            const parts = []
            for (let i = p.bands - 1; i >= 0; i--) {
                parts.push({ key: `band${i}`, name: `Band ${p.bands - i}`, color: cols[p.bands - 1 - i], node: { t: 'torus', c: [0, 0, 0], R: R0 + r + i * 2 * r * 0.97, r, ap: 90 }, grow: 0.3 })
            }
            if (p.clouds) {
                const xm = R0 + r * p.bands
                const cloud = (x) => [ell([x - 9, -4, 0], [10, 9, 9]), ell([x + 9, -4, 0], [10, 9, 9]), ell([x, 4, 0], [11, 10, 10])]
                parts.push({ key: 'clouds', name: 'Wolken', color: COLORS.white, node: union(4, ...cloud(-xm), ...cloud(xm)), grow: 0.5 })
            }
            return { blend: 1, parts }
        },
    },
    {
        id: 'blume', name: 'Blume', emoji: '🌼', group: 'Bild-Bausteine', depth: 170,
        params: [range('petals', 'Blütenblätter', 5, 10, 1, 7), toggle('leaf', 'Blatt am Stiel', true), toggle('face', 'Gesicht', false)],
        build: (p) => {
            const cy = 20
            const petals = []
            for (let i = 0; i < p.petals; i++) {
                const a = Math.PI / 2 + (i * 2 * Math.PI) / p.petals
                petals.push(ell([Math.cos(a) * 18, cy + Math.sin(a) * 18, 0], [12, 7.5, 7], (a * 180) / Math.PI))
            }
            const stem = [cone([0, cy - 10, 0], [0, -48, 0], 3.6, 4)]
            if (p.leaf) stem.push(ell([11, -26, 0], [12, 5, 4.5], 30))
            return {
                blend: 2,
                parts: [
                    { key: 'stem', name: 'Stiel', color: COLORS.darkGreen, node: union(2, ...stem) },
                    { key: 'petals', name: 'Blüte', color: COLORS.pink, node: union(1.5, ...petals), grow: 1 },
                    { key: 'center', name: 'Mitte', color: COLORS.yellow, node: ell([0, cy, 0], [11, 11, 10]), grow: 0.8 },
                    ...(p.face ? face(0, cy, 16) : []),
                ],
            }
        },
    },
    {
        id: 'fisch', name: 'Fisch', emoji: '🐟', group: 'Bild-Bausteine', depth: 100,
        params: [toggle('fin', 'Rückenflosse', true)],
        build: (p) => {
            const body = [ell([6, 0, 0], [34, 22, 14])]
            if (p.fin) body.push(ell([2, 19, 0], [13, 7, 5], 15))
            return {
                blend: 3,
                parts: [
                    { key: 'body', name: 'Körper', color: COLORS.orange, node: union(4, ...body) },
                    { key: 'tail', name: 'Schwanz', color: COLORS.yellow, node: { t: 'slab', s: { k: 'poly', pts: [[-22, 0], [-50, 20], [-44, 0], [-50, -20]] }, T: 9, R: 7 }, grow: 0.5 },
                    { key: 'eyeWhite', name: 'Auge', color: COLORS.white, paint: true, skin: SKIN, node: col({ k: 'circle', c: [24, 5], r: 5 }) },
                    { key: 'face', name: 'Pupille', color: COLORS.black, paint: true, skin: SKIN, node: union(0, col({ k: 'circle', c: [25, 5], r: 2.4 }), col({ k: 'arc', c: [33, -6], R: 5, w: 1.1, ap: 55, rot: 200 })) },
                ],
            }
        },
    },
    {
        id: 'kuh', name: 'Kuh', emoji: '🐄', group: 'Bild-Bausteine', depth: 100,
        params: [toggle('spots', 'Flecken', true), toggle('udder', 'Euter', true)],
        build: (p) => {
            const white = union(5,
                box([0, 6, 0], [34, 17, 19], 15),
                ell([40, 20, 0], [14, 13, 12]),
                box([22, -18, 0], [6.5, 12, 13], 6),
                box([-22, -18, 0], [6.5, 12, 13], 6),
                ell([32, 31, 0], [7, 3.5, 14], -25),
                cone([-33, 14, 0], [-43, -2, 0], 2.6, 2),
            )
            const parts = [
                { key: 'body', name: 'Körper', color: COLORS.white, node: white },
                { key: 'snout', name: 'Schnauze', color: COLORS.pink, node: union(0, ell([50, 13, 0], [9, 8, 10.5]), ...(p.udder ? [ell([-8, -10, 0], [8, 6, 9])] : [])), grow: 0.5 },
                { key: 'horns', name: 'Hörner', color: COLORS.horn, node: box([42, 34, 0], [2.6, 5.5, 9], 2.5, -10), grow: 0.4 },
                { key: 'hooves', name: 'Hufe & Schwanzquaste', color: COLORS.black, node: union(0, box([22, -30, 0], [7, 3.5, 13.6], 3), box([-22, -30, 0], [7, 3.5, 13.6], 3), sphere([-44, -5, 0], 4.5)), grow: 0.4 },
            ]
            const paint = [col({ k: 'circle', c: [44, 23], r: 2.3 }), col({ k: 'circle', c: [54, 14], r: 1.5 })]
            if (p.spots) paint.push(col({ k: 'ellipse', c: [-14, 12], r: [10, 7] }), col({ k: 'circle', c: [10, 0], r: 6.5 }), col({ k: 'ellipse', c: [-25, -3], r: [5, 6] }), col({ k: 'circle', c: [37, 28], r: 3.6 }))
            parts.push({ key: 'spots', name: 'Flecken & Augen', color: COLORS.black, paint: true, skin: SKIN, node: union(0, ...paint) })
            return { blend: 3, parts }
        },
    },
    {
        id: 'zaun', name: 'Zaun', emoji: '🪵', group: 'Bild-Bausteine', depth: 200,
        params: [range('posts', 'Latten', 3, 7, 1, 4), toggle('grass', 'Gras', true)],
        build: (p) => {
            const half = ((p.posts - 1) * 22) / 2
            const posts = []
            for (let i = 0; i < p.posts; i++) posts.push(box([-half + i * 22, 0, 0], [7.5, 30, 5.5], 5.5))
            const parts = [
                { key: 'posts', name: 'Latten', color: COLORS.wood, node: union(0, ...posts) },
                { key: 'rails', name: 'Querbalken', color: COLORS.darkWood, node: union(0, box([0, 10, 0], [half + 10, 4, 4], 3.5), box([0, -14, 0], [half + 10, 4, 4], 3.5)), grow: 0.3 },
            ]
            if (p.grass) parts.push({ key: 'grass', name: 'Gras', color: COLORS.green, node: box([0, -30, 0], [half + 14, 5, 7], 4.5), grow: 0.3 })
            return { blend: 1, parts }
        },
    },
    {
        id: 'haus', name: 'Haus', emoji: '🏠', group: 'Bild-Bausteine', depth: 70,
        params: [toggle('chimney', 'Schornstein', true)],
        build: (p) => ({
            blend: 1.5,
            parts: [
                { key: 'walls', name: 'Wände', color: COLORS.cream, node: box([0, -12, 0], [30, 24, 22], 5) },
                ...(p.chimney ? [{ key: 'chimney', name: 'Schornstein', color: COLORS.brick, node: box([20, 34, 0], [5, 10, 8], 2), grow: 0.3 }] : []),
                { key: 'roof', name: 'Dach', color: COLORS.red, node: { t: 'slab', s: { k: 'poly', pts: [[-40, 10], [40, 10], [0, 46]] }, T: 24, R: 5 }, grow: 0.3 },
                { key: 'door', name: 'Tür', color: COLORS.brown, paint: true, skin: SKIN, node: col({ k: 'rrect', c: [0, -26], h: [8, 12], r: 4 }) },
                { key: 'windows', name: 'Fenster', color: COLORS.sky, paint: true, skin: SKIN, node: union(0, col({ k: 'rrect', c: [-17, -4], h: [6, 6], r: 2 }), col({ k: 'rrect', c: [17, -4], h: [6, 6], r: 2 })) },
            ],
        }),
    },
    {
        id: 'kugel', name: 'Kugel', emoji: '⚪', group: 'Bild-Bausteine', depth: 100,
        params: [],
        build: () => ({ blend: 0, parts: [{ key: 'body', name: 'Kugel', color: COLORS.blue, node: sphere([0, 0, 0], 50) }] }),
    },
    {
        id: 'becher', name: 'Becher', emoji: '🪥', group: 'Nützlich', fixedScale: true, orientation: 'upright',
        params: [range('dia', 'Durchmesser', 50, 100, 1, 72, 'mm'), range('height', 'Höhe', 60, 150, 1, 100, 'mm'), range('wall', 'Wandstärke', 1.6, 4, 0.1, 2.4, 'mm'),
            range('back', 'Rückwand (Halterung)', 6, 12, 0.5, 8, 'mm'), toggle('drain', 'Ablaufloch', true), toggle('handle', 'Henkel', false)],
        build: (p) => {
            const R = p.dia / 2, H = p.height, bottom = 3
            const outer = cyl([0, H / 2, 0], R, H / 2, 4)
            const cavity = cyl([0, H / 2 + bottom, 0], R - p.wall, H / 2, 3)
            const shellParts = [outer]
            if (p.handle) shellParts.push({ t: 'torus', c: [R + 7, H * 0.55, 0], R: 15, r: 4.5 })
            let cup = sub(1, union(2, ...shellParts), cavity)
            cup = union(0, cup, inter(0, box([0, (H - 3) / 2, 0], [R - p.wall * 0.5, (H - 3) / 2, p.back], 1.5), outer))
            if (p.drain) cup = sub(0.5, cup, cyl([0, bottom / 2, R * 0.45], 3.5, bottom * 2))
            return { blend: 0, parts: [{ key: 'body', name: 'Becher', color: COLORS.sky, node: cup }] }
        },
    },
    {
        id: 'ablage', name: 'Ablage', emoji: '🧴', group: 'Nützlich', fixedScale: true, orientation: 'upright',
        params: [range('width', 'Breite', 60, 200, 1, 120, 'mm'), range('height', 'Höhe', 25, 80, 1, 40, 'mm'), range('depth', 'Tiefe ab Spiegel', 15, 60, 1, 30, 'mm'),
            range('wall', 'Wandstärke', 1.6, 4, 0.1, 2.4, 'mm'), range('back', 'Rückwand (Halterung)', 6, 12, 0.5, 8, 'mm')],
        build: (p) => {
            const W = p.width, H = p.height, D = p.depth, bottom = 3
            const outer = box([0, H / 2, 0], [W / 2, H / 2, D], 6)
            const cavity = box([0, H / 2 + bottom, 0], [W / 2 - p.wall, H / 2, D - p.wall], 4)
            const tray = union(0, sub(0.8, outer, cavity), inter(0, box([0, (H - 3) / 2, 0], [W / 2 - p.wall * 0.5, (H - 3) / 2, p.back], 1.5), outer))
            return { blend: 0, parts: [{ key: 'body', name: 'Ablage', color: COLORS.white, node: tray }] }
        },
    },
]

export const TEMPLATE_GROUPS = ['Bild-Bausteine', 'Nützlich']

export const templateById = (id) => TEMPLATES.find(t => t.id === id) || TEMPLATES[0]

export const defaultParams = (t) => Object.fromEntries(t.params.map(p => [p.key, p.def]))
