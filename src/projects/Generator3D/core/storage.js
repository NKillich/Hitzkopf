// Entwürfe, Szene und der zuletzt offene Stand – nur auf diesem Gerät (localStorage)

const DESIGNS = 'g3_designs_v1'
const CURRENT = 'g3_current_v1'
const SCENE = 'g3_scene_v1'

const read = (key, def) => {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? def } catch { return def }
}
const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}

export const loadDesigns = () => read(DESIGNS, [])
export const saveDesigns = (list) => write(DESIGNS, list)
export const loadCurrent = () => read(CURRENT, null)
export const saveCurrent = (state) => write(CURRENT, state)
export const loadScene = () => read(SCENE, { mirror: { w: 600, h: 400 }, items: [] })
export const saveScene = (scene) => write(SCENE, scene)

export const newId = () => Math.random().toString(36).slice(2, 10)
