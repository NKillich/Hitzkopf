// 3D-Ansicht (three.js): Druckteil auf dem Druckbett, am Spiegel (mit Spiegelbild), ganzes Objekt, Szene.
// Alle Maße in mm; Druck-Koordinaten wie im Kern (Rückseite bei Z = 0, Spiegel liegt in der x-y-Ebene).

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const FINISH = {
    matt: { roughness: 0.62, clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0.25 },
    glanz: { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0 },
}

export function makeMaterial(color, finish) {
    const f = FINISH[finish] || FINISH.matt
    return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(color), metalness: 0, roughness: f.roughness,
        clearcoat: f.clearcoat, clearcoatRoughness: f.clearcoatRoughness,
        sheen: f.sheen, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff'),
    })
}

function geometryOf(mesh) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3))
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
}

/** Gruppe aus allen Farbteilen eines Ergebnisses (Geometrien werden geteilt, Materialien je Farbe) */
export function partGroup(result) {
    const group = new THREE.Group()
    for (const l of result.layers) {
        const m = new THREE.Mesh(geometryOf(l.mesh.display || l.mesh), makeMaterial(l.color, l.finish))
        m.castShadow = true
        m.receiveShadow = true
        group.add(m)
    }
    return group
}

const cloneShared = (group) => {
    const c = new THREE.Group()
    for (const m of group.children) c.add(new THREE.Mesh(m.geometry, m.material))
    return c
}

const disposeGroup = (g) => {
    g?.traverse(o => {
        if (o.isMesh) { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m?.dispose()) }
    })
}

export class Viewer {
    constructor(el, { dark = true } = {}) {
        this.el = el
        this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        this.renderer.toneMapping = THREE.NeutralToneMapping
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        el.appendChild(this.renderer.domElement)
        this.scene = new THREE.Scene()
        const pmrem = new THREE.PMREMGenerator(this.renderer)
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
        this.scene.environmentIntensity = 0.85
        this.sun = new THREE.DirectionalLight('#ffffff', 1.6)
        this.sun.castShadow = true
        this.sun.shadow.mapSize.set(2048, 2048)
        this.sun.shadow.bias = -0.0004
        this.scene.add(this.sun, this.sun.target)
        this.camera = new THREE.PerspectiveCamera(35, 1, 1, 20000)
        this.controls = new OrbitControls(this.camera, this.renderer.domElement)
        this.controls.enableDamping = true
        this.controls.dampingFactor = 0.12
        this.world = new THREE.Group()
        this.scene.add(this.world)
        this.view = 'mirror'
        this.opts = { gap: 0, realistic: true, orientation: 'back', bed: 256 }
        this.model = null
        this.sceneItems = null
        this.setTheme(dark)
        this.ro = new ResizeObserver(() => this.resize())
        this.ro.observe(el)
        this.resize()
        this.renderer.setAnimationLoop(() => {
            this.controls.update()
            this.renderer.render(this.scene, this.camera)
        })
        this.setupDrag()
    }

    setTheme(dark) {
        this.dark = dark
        this.scene.background = new THREE.Color(dark ? '#15171C' : '#E9EBEF')
        if (this.view) this.rebuild(false)
    }

    resize() {
        const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1
        this.renderer.setSize(w, h, false)
        this.renderer.domElement.style.width = '100%'
        this.renderer.domElement.style.height = '100%'
        this.camera.aspect = w / h
        this.camera.updateProjectionMatrix()
    }

    /** Neues Ergebnis (Netze) anzeigen; Kamera nur beim ersten Mal oder auf Wunsch einpassen */
    setModel(result, { fit = false } = {}) {
        disposeGroup(this.model)
        this.model = result ? partGroup(result) : null
        this.sceneItems = null
        this.rebuild(fit || !this.fitted)
    }

    setView(view, opts = {}) {
        const changed = view !== this.view || opts.orientation !== this.opts.orientation
        this.view = view
        this.opts = { ...this.opts, ...opts }
        this.rebuild(changed)
    }

    /** Szene: mehrere Objekte auf einem Spiegel. items = [{ id, result, x, y }] */
    setScene(items, mirror, onMove) {
        if (this.sceneItems) for (const it of this.sceneItems) disposeGroup(it.group)
        this.sceneItems = items.map(it => ({ ...it, group: partGroup(it.result) }))
        this.sceneMirror = mirror
        this.onMove = onMove
        this.view = 'scene'
        this.rebuild(!this.sceneFitted)
        this.sceneFitted = true
    }

    clearWorld() {
        for (const c of [...this.world.children]) {
            this.world.remove(c)
            if (c.userData.own) disposeGroup(c)
        }
    }

    rebuild(fit) {
        this.clearWorld()
        const c = this.controls
        c.minAzimuthAngle = -Infinity
        c.maxAzimuthAngle = Infinity
        c.minPolarAngle = 0
        c.maxPolarAngle = Math.PI
        if (this.view === 'scene') return this.buildScene(fit)
        if (!this.model) return
        const box = new THREE.Box3()
        if (this.view === 'print') {
            const pivot = new THREE.Group()
            pivot.add(cloneShared(this.model))
            if (this.opts.orientation === 'upright') pivot.rotation.set(0, 0, 0)
            else pivot.rotation.set(-Math.PI / 2, 0, 0)
            pivot.updateMatrixWorld(true)
            box.setFromObject(pivot)
            const center = box.getCenter(new THREE.Vector3())
            pivot.position.set(-center.x, -box.min.y, -center.z)
            this.world.add(pivot)
            const bed = this.opts.bed || 256
            const grid = new THREE.GridHelper(bed, bed / 10, this.dark ? '#4A505C' : '#9AA0AA', this.dark ? '#2A2E36' : '#C9CDD4')
            grid.userData.own = true
            const plate = new THREE.Mesh(new THREE.PlaneGeometry(bed, bed), new THREE.MeshStandardMaterial({ color: this.dark ? '#1E2128' : '#D7DAE0', roughness: 0.9 }))
            plate.rotation.x = -Math.PI / 2
            plate.position.y = -0.3
            plate.receiveShadow = true
            plate.userData.own = true
            this.world.add(grid, plate)
            box.setFromObject(pivot)
            this.placeSun(box, new THREE.Vector3(0.6, 1.4, 0.8))
            if (fit) this.fitTo(box, new THREE.Vector3(0.9, 0.9, 1.3))
            return
        }
        const mirrorZ = this.view === 'mirror' && this.opts.realistic ? -this.opts.gap : 0
        const real = cloneShared(this.model)
        const image = cloneShared(this.model)
        image.scale.z = -1
        image.position.z = 2 * mirrorZ
        this.world.add(real, image)
        box.setFromObject(this.world)
        if (this.view === 'mirror') {
            this.addMirror(box, mirrorZ)
            c.minAzimuthAngle = -1.35
            c.maxAzimuthAngle = 1.35
            c.minPolarAngle = 0.25
            c.maxPolarAngle = Math.PI - 0.25
        }
        this.placeSun(box, new THREE.Vector3(0.7, 0.9, 1.2))
        if (fit) this.fitTo(box, this.view === 'mirror' ? new THREE.Vector3(0.45, 0.22, 1) : new THREE.Vector3(1, 0.5, 0.9))
    }

    /** Spiegel: Glasscheibe vor der Spiegelschicht + Rahmen */
    addMirror(box, mirrorZ, size = null) {
        const pad = 40
        const w = size ? size.w : Math.max(box.max.x - box.min.x + pad * 2, 160)
        const h = size ? size.h : Math.max(box.max.y - box.min.y + pad * 2, 160)
        const cx = size ? 0 : (box.max.x + box.min.x) / 2, cy = size ? 0 : (box.max.y + box.min.y) / 2
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({
            color: this.dark ? '#9FB4C8' : '#C9D8E6', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide,
        }))
        glass.position.set(cx, cy, Math.min(-0.05, mirrorZ))
        glass.userData.own = true
        const frameMat = new THREE.MeshStandardMaterial({ color: this.dark ? '#3A3F4A' : '#B8BDC6', roughness: 0.5 })
        const t = 8, d = 6
        const frame = new THREE.Group()
        frame.userData.own = true
        for (const [x, y, fw, fh] of [[cx, cy + h / 2 + t / 2, w + 2 * t, t], [cx, cy - h / 2 - t / 2, w + 2 * t, t], [cx - w / 2 - t / 2, cy, t, h], [cx + w / 2 + t / 2, cy, t, h]]) {
            const b = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, d), frameMat)
            b.position.set(x, y, mirrorZ - d / 2 + 2)
            frame.add(b)
        }
        this.world.add(glass, frame)
    }

    placeSun(box, dir) {
        const c = box.getCenter(new THREE.Vector3())
        const r = Math.max(box.getSize(new THREE.Vector3()).length(), 100)
        this.sun.position.copy(c).add(dir.clone().normalize().multiplyScalar(r * 2))
        this.sun.target.position.copy(c)
        const cam = this.sun.shadow.camera
        cam.left = cam.bottom = -r
        cam.right = cam.top = r
        cam.near = 1
        cam.far = r * 5
        cam.updateProjectionMatrix()
    }

    fitTo(box, dir) {
        const c = box.getCenter(new THREE.Vector3())
        const size = box.getSize(new THREE.Vector3())
        const r = Math.max(size.x, size.y, size.z, 40) * 0.62
        const dist = r / Math.tan((this.camera.fov * Math.PI) / 360) * 1.6
        this.camera.position.copy(c).add(dir.clone().normalize().multiplyScalar(dist))
        this.controls.target.copy(c)
        this.camera.near = Math.max(0.5, dist / 100)
        this.camera.far = dist * 50
        this.camera.updateProjectionMatrix()
        this.controls.update()
        this.fitted = true
    }

    buildScene(fit) {
        const m = this.sceneMirror || { w: 600, h: 400 }
        const gap = this.opts.gap || 0
        for (const it of this.sceneItems || []) {
            const holder = new THREE.Group()
            holder.position.set(it.x, it.y, 0)
            const real = cloneShared(it.group)
            const image = cloneShared(it.group)
            image.scale.z = -1
            image.position.z = -2 * gap
            real.children.forEach(ch => { ch.userData.itemId = it.id })
            holder.add(real, image)
            holder.userData.itemId = it.id
            this.world.add(holder)
            it.holder = holder
        }
        const box = new THREE.Box3(new THREE.Vector3(-m.w / 2, -m.h / 2, -60), new THREE.Vector3(m.w / 2, m.h / 2, 60))
        this.addMirror(box, -gap, m)
        const c = this.controls
        c.minAzimuthAngle = -1.35
        c.maxAzimuthAngle = 1.35
        c.minPolarAngle = 0.25
        c.maxPolarAngle = Math.PI - 0.25
        this.placeSun(box, new THREE.Vector3(0.6, 0.9, 1.2))
        if (fit) this.fitTo(box, new THREE.Vector3(0.45, 0.2, 1))
    }

    /** Objekte in der Szene mit Maus/Finger auf dem Spiegel verschieben */
    setupDrag() {
        const ray = new THREE.Raycaster()
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
        const ndc = new THREE.Vector2()
        const hit = new THREE.Vector3()
        let drag = null
        const toNdc = (e) => {
            const r = this.renderer.domElement.getBoundingClientRect()
            ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
            ray.setFromCamera(ndc, this.camera)
        }
        const dom = this.renderer.domElement
        dom.addEventListener('pointerdown', (e) => {
            if (this.view !== 'scene' || !this.sceneItems?.length) return
            toNdc(e)
            const meshes = []
            for (const it of this.sceneItems) it.holder?.children[0]?.children.forEach(m => meshes.push(m))
            const hits = ray.intersectObjects(meshes, false)
            if (!hits.length) return
            const id = hits[0].object.userData.itemId
            const item = this.sceneItems.find(i => i.id === id)
            if (!item || !ray.ray.intersectPlane(plane, hit)) return
            drag = { item, dx: item.holder.position.x - hit.x, dy: item.holder.position.y - hit.y, pid: e.pointerId }
            this.controls.enabled = false
            try { dom.setPointerCapture(e.pointerId) } catch { /* künstliche Ereignisse */ }
            e.preventDefault()
        })
        dom.addEventListener('pointermove', (e) => {
            if (!drag || e.pointerId !== drag.pid) return
            toNdc(e)
            if (!ray.ray.intersectPlane(plane, hit)) return
            const m = this.sceneMirror
            const x = Math.max(-m.w / 2, Math.min(m.w / 2, hit.x + drag.dx))
            const y = Math.max(-m.h / 2, Math.min(m.h / 2, hit.y + drag.dy))
            drag.item.holder.position.set(x, y, 0)
        })
        const end = (e) => {
            if (!drag || e.pointerId !== drag.pid) return
            const { item } = drag
            drag = null
            this.controls.enabled = true
            item.x = item.holder.position.x
            item.y = item.holder.position.y
            this.onMove?.(item.id, item.x, item.y)
        }
        dom.addEventListener('pointerup', end)
        dom.addEventListener('pointercancel', end)
    }

    resetCamera() { this.rebuild(true) }

    thumbnail(size = 160) {
        this.renderer.render(this.scene, this.camera)
        const src = this.renderer.domElement
        const cv = document.createElement('canvas')
        const s = Math.min(src.width, src.height)
        cv.width = cv.height = size
        cv.getContext('2d').drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, size, size)
        return cv.toDataURL('image/jpeg', 0.8)
    }

    dispose() {
        this.renderer.setAnimationLoop(null)
        this.ro.disconnect()
        this.clearWorld()
        disposeGroup(this.model)
        if (this.sceneItems) for (const it of this.sceneItems) disposeGroup(it.group)
        this.controls.dispose()
        this.renderer.dispose()
        this.renderer.domElement.remove()
    }
}
