// 3D-Generator: Halbe Objekte für den Spiegel gestalten und als Druckdatei exportieren
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useTheme from '../../../shared/ui/useTheme'
import theme from '../../../shared/ui/theme.module.css'
import { IconMoon, IconSun } from '../../../shared/ui/icons'
import { DEFAULT_STATE, buildSpec, sourceParts, effectiveDepth, effectiveOrientation, mirrorGap } from '../core/spec.js'
import { createBuilder } from '../core/builder.js'
import { textGrid } from '../core/raster.js'
import { zip, safeName } from '../core/exporters.js'
import { loadCurrent, saveCurrent, loadDesigns, saveDesigns, loadScene, saveScene, newId } from '../core/storage.js'
import { drawLayersOf, imageAnalysisOf, imageLayersOf, assetsForState, thinWarnings } from './assets.js'
import { looksLikeSvg, svgToDataUrl, normalizeSvg } from '../core/svgImport.js'
import { askAiShape } from './ai.js'
import { exportFiles, download } from './files.js'
import { Viewer } from './Viewer.js'
import { Seg, Toggle } from './controls.jsx'
import SourcePanel from './SourcePanel.jsx'
import SettingsPanel from './SettingsPanel.jsx'
import ScenePanel from './ScenePanel.jsx'
import { DesignsDialog, ExportDialog } from './Dialogs.jsx'
import './generator3d.css'

/** Gespeicherten Stand mit den aktuellen Standardwerten auffüllen */
const normalize = (s) => {
    const d = DEFAULT_STATE
    if (!s || typeof s !== 'object') return structuredClone(d)
    return {
        ...d, ...s,
        template: { ...d.template, ...s.template }, draw: { ...d.draw, ...s.draw }, image: { ...d.image, ...s.image },
        ai: { ...d.ai, ...s.ai }, mount: { ...d.mount, ...s.mount }, mirror: { ...d.mirror, ...s.mirror }, text: { ...d.text, ...s.text },
        colors: s.colors || {},
    }
}

const fmt = (v, d = 0) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d })

export default function Studio({ onBack }) {
    const { isDark, toggleTheme } = useTheme()
    const [state, setState] = useState(() => normalize(loadCurrent()))
    const patch = useCallback((fn) => setState(s => (typeof fn === 'function' ? fn(s) : { ...s, ...fn })), [])
    const [mode, setMode] = useState('edit')
    const [view, setView] = useState('mirror')
    const [realistic, setRealistic] = useState(true)
    const [bed, setBed] = useState(256)
    const [quality, setQuality] = useState('export')
    const [gridCache] = useState(() => new Map())
    const [builder] = useState(() => createBuilder())
    const [exportBuilder] = useState(() => createBuilder())
    const [sceneBuilder] = useState(() => createBuilder())

    // ---------- Quellen → Raster ----------
    const drawLayers = useMemo(() => (state.source === 'draw' ? drawLayersOf(state.draw) : null), [state.source, state.draw])
    const [imgAn, setImgAn] = useState(null)
    const [imgBusy, setImgBusy] = useState(false)
    const [imgError, setImgError] = useState(null)
    const imgSrc = state.source === 'image' ? state.image.src : null
    const imgK = state.image.k
    useEffect(() => {
        if (!imgSrc) return undefined
        let off = false
        Promise.resolve().then(() => { if (!off) { setImgBusy(true); setImgError(null) } })
        imageAnalysisOf({ src: imgSrc, k: imgK })
            .then(a => { if (!off) setImgAn(a) })
            .catch(e => { if (!off) { setImgAn(null); setImgError(e?.message || 'Das Bild konnte nicht gelesen werden.') } })
            .finally(() => { if (!off) setImgBusy(false) })
        return () => { off = true }
    }, [imgSrc, imgK])
    const imageLayers = useMemo(() => (imgSrc && imgAn ? imageLayersOf(imgAn, state.image) : null), [imgSrc, imgAn, state.image])

    const textOn = state.text.on && state.text.value.trim() ? state.text.value.trim() : ''
    const textH = state.text.height
    const [textG, setTextG] = useState(null)
    useEffect(() => {
        if (!textOn) return undefined
        let off = false
        textGrid(textOn, textH).then(g => { if (!off) setTextG({ key: `${textOn}|${textH}`, g }) })
        return () => { off = true }
    }, [textOn, textH])
    const textGridNow = textOn && textG?.key === `${textOn}|${textH}` ? textG.g : null

    const assets = useMemo(() => ({ gridCache, drawLayers, imageLayers, textGrid: textGridNow }), [gridCache, drawLayers, imageLayers, textGridNow])
    const src = useMemo(() => sourceParts(state, assets), [state, assets])
    const spec = useMemo(() => {
        try { return buildSpec(state, assets) } catch { return null }
    }, [state, assets])
    const parts = useMemo(() => (src.parts || []).map(p => ({
        key: p.key, name: p.name, paint: !!p.paint,
        color: state.colors[p.key]?.color || p.color, finish: state.colors[p.key]?.finish || p.finish || 'matt',
    })), [src, state.colors])
    const depth = effectiveDepth(state, src)
    const orientation = effectiveOrientation(state, src)
    const gap = mirrorGap(state)

    // ---------- Vorschau rechnen ----------
    const [preview, setPreview] = useState({ result: null, error: null, busy: false, spec: null })
    useEffect(() => {
        if (!spec) return undefined
        const t = setTimeout(() => {
            setPreview(p => ({ ...p, busy: true }))
            builder.build(spec, 'preview')
                .then(result => setPreview({ result, error: null, busy: false, spec }))
                .catch(e => { if (!e.cancelled) setPreview(p => ({ ...p, error: e.message, busy: false })) })
        }, 200)
        return () => clearTimeout(t)
    }, [spec, builder])
    const result = spec ? preview.result : null

    useEffect(() => () => { builder.dispose(); exportBuilder.dispose(); sceneBuilder.dispose() }, [builder, exportBuilder, sceneBuilder])

    // Stand merken
    useEffect(() => {
        const t = setTimeout(() => saveCurrent(state), 500)
        return () => clearTimeout(t)
    }, [state])

    // ---------- 3D-Ansicht ----------
    const stageRef = useRef(null)
    const viewerRef = useRef(null)
    const darkRef = useRef(isDark)
    useEffect(() => {
        const v = new Viewer(stageRef.current, { dark: darkRef.current })
        viewerRef.current = v
        return () => { v.dispose(); viewerRef.current = null }
    }, [])
    useEffect(() => { darkRef.current = isDark; viewerRef.current?.setTheme(isDark) }, [isDark])
    useEffect(() => {
        if (mode !== 'edit') return
        viewerRef.current?.setModel(result)
    }, [result, mode])
    useEffect(() => {
        if (mode !== 'edit') return
        viewerRef.current?.setView(view, { gap, realistic, orientation: result?.info.orientation || orientation, bed })
    }, [view, gap, realistic, orientation, bed, result, mode])

    // ---------- KI ----------
    const [ai, setAi] = useState({ busy: false, error: null })
    const onAsk = async (prompt) => {
        setAi({ busy: true, error: null })
        try {
            const r = await askAiShape(prompt)
            patch(s => ({ ...s, source: 'ai', ai: { prompt, result: r }, colors: {}, depth: null, name: s.name }))
            setAi({ busy: false, error: null })
        } catch (e) {
            setAi({ busy: false, error: e.message })
        }
    }

    const applySvg = (code) => patch(s => ({ ...s, source: 'image', image: { ...s.image, src: svgToDataUrl(normalizeSvg(code)), roles: [], colors: [] }, colors: {}, depth: null }))
    const onImageFile = async (file) => {
        if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
            const code = await file.text()
            if (looksLikeSvg(code)) applySvg(code)
            else setNotice('Die SVG-Datei ließ sich nicht lesen.')
            return
        }
        const { loadImage } = await import('../core/raster.js')
        try {
            const px = await loadImage(file, 360)
            patch(s => ({ ...s, source: 'image', image: { ...s.image, src: px.dataUrl, roles: [], colors: [] }, colors: {} }))
        } catch {
            setPreview(p => ({ ...p, error: 'Das Bild konnte nicht gelesen werden.' }))
        }
    }

    // ---------- Einfügen (Strg+V überall in „Gestalten“, außer in Textfeldern) ----------
    const [notice, setNotice] = useState(null)
    useEffect(() => {
        if (!notice) return undefined
        const t = setTimeout(() => setNotice(null), 7000)
        return () => clearTimeout(t)
    }, [notice])
    const NO_SVG = 'In der Zwischenablage ist keine Vektorform. In Illustrator die Form auswählen, Strg+C, dann hier Strg+V. Klappt es nicht: in Illustrator unter Voreinstellungen → Dateihandhabung/Zwischenablage „SVG-Code“ beim Kopieren einschalten.'
    const takeClipboard = useCallback(async ({ text, file }) => {
        if (text && looksLikeSvg(text)) { applySvg(text); setNotice(null); return true }
        if (file) { await onImageFile(file); setNotice(null); return true }
        setNotice(NO_SVG)
        return false
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    useEffect(() => {
        if (mode !== 'edit') return undefined
        const onPaste = (e) => {
            const t = e.target
            if (t instanceof HTMLElement && (t.closest('input, textarea, select, [contenteditable="true"]'))) return
            const cd = e.clipboardData
            if (!cd) return
            const text = cd.getData('image/svg+xml') || cd.getData('text/plain') || cd.getData('text/html')
            const file = [...(cd.files || [])].find(f => f.type.startsWith('image/')) || null
            e.preventDefault()
            takeClipboard({ text, file })
        }
        window.addEventListener('paste', onPaste)
        return () => window.removeEventListener('paste', onPaste)
    }, [mode, takeClipboard])
    /** Knopf „Aus Zwischenablage einfügen“ (fragt den Browser nach Erlaubnis) */
    const onPasteButton = async () => {
        try {
            if (navigator.clipboard?.read) {
                const items = await navigator.clipboard.read()
                for (const it of items) {
                    for (const type of ['image/svg+xml', 'text/plain', 'text/html']) {
                        if (!it.types.includes(type)) continue
                        const text = await (await it.getType(type)).text()
                        if (looksLikeSvg(text)) return takeClipboard({ text })
                    }
                    const img = it.types.find(t => t.startsWith('image/') && t !== 'image/svg+xml')
                    if (img) {
                        const blob = await it.getType(img)
                        return takeClipboard({ file: new File([blob], 'zwischenablage.png', { type: img }) })
                    }
                }
                return takeClipboard({})
            }
            return takeClipboard({ text: await navigator.clipboard.readText() })
        } catch {
            setNotice('Kein Zugriff auf die Zwischenablage – einfach Strg+V drücken.')
        }
    }

    const setSource = (source) => patch(s => ({ ...s, source, colors: {}, depth: null }))

    // ---------- Export ----------
    const [exporting, setExporting] = useState(null)   // Fortschritt 0..1
    const [exportOut, setExportOut] = useState(null)
    const designName = state.name || src.name || 'Objekt'
    const onExport = async () => {
        if (!spec) return
        setExporting(0)
        try {
            const r = await exportBuilder.build(spec, quality, p => setExporting(p))
            setExportOut({ ...exportFiles(designName, r, spec), info: r.info })
        } catch (e) {
            if (!e.cancelled) setPreview(p => ({ ...p, error: e.message }))
        } finally {
            setExporting(null)
        }
    }
    const onDownload = (kind) => {
        if (!exportOut) return
        if (kind === '3mf') download(exportOut.threeMf, `${exportOut.base}.3mf`, 'model/3mf')
        else download(exportOut.stlZip, `${exportOut.base}-stl.zip`, 'application/zip')
    }

    // ---------- Entwürfe ----------
    const [designs, setDesigns] = useState(() => loadDesigns())
    const [showDesigns, setShowDesigns] = useState(false)
    const [saveError, setSaveError] = useState(null)
    const storeDesigns = (list) => {
        setDesigns(list)
        setSaveError(saveDesigns(list) ? null : 'Speicher voll – alte Entwürfe löschen (Bilder brauchen viel Platz).')
    }
    const onSave = (name) => {
        const thumb = viewerRef.current?.thumbnail() || null
        const existing = designs.find(d => d.name === name)
        const entry = { id: existing?.id || newId(), name, state: { ...state, name }, thumb, at: Date.now() }
        storeDesigns([entry, ...designs.filter(d => d.id !== entry.id)])
        patch(s => ({ ...s, name }))
        setShowDesigns(false)
    }
    const onOpen = (d) => { setState(normalize(d.state)); setShowDesigns(false); setMode('edit') }
    const onDelete = (d) => storeDesigns(designs.filter(x => x.id !== d.id))
    const onNew = () => { setState(structuredClone(DEFAULT_STATE)); setShowDesigns(false) }

    // ---------- Szene ----------
    const [scene, setSceneState] = useState(() => loadScene())
    const setScene = useCallback((fn) => setSceneState(s => {
        const next = typeof fn === 'function' ? fn(s) : fn
        saveScene(next)
        return next
    }), [])
    const [sceneResults, setSceneResults] = useState({})   // Schlüssel = Entwurf-ID + Zeitstempel
    const [sceneStatus, setSceneStatus] = useState(null)
    const sceneKey = (d) => `${d.id}:${d.at}`
    useEffect(() => {
        if (mode !== 'scene') return undefined
        let off = false
        const todo = [...new Set(scene.items.map(i => i.designId))].map(id => designs.find(d => d.id === id)).filter(d => d && !sceneResults[sceneKey(d)])
        if (!todo.length) return undefined
        ;(async () => {
            for (const [n, d] of todo.entries()) {
                if (off) return
                setSceneStatus(`Rechne ${d.name} (${n + 1}/${todo.length}) …`)
                try {
                    const st = normalize(d.state)
                    const sp = buildSpec(st, await assetsForState(st, gridCache))
                    if (!sp) continue
                    const r = await sceneBuilder.build(sp, 'preview')
                    if (!off) setSceneResults(m => ({ ...m, [sceneKey(d)]: r }))
                } catch (e) {
                    if (e.cancelled) return
                }
            }
            if (!off) setSceneStatus(null)
        })()
        return () => { off = true }
    }, [mode, scene.items, designs, sceneResults, gridCache, sceneBuilder])
    useEffect(() => {
        if (mode !== 'scene' || !viewerRef.current) return
        const items = scene.items.map(it => {
            const d = designs.find(x => x.id === it.designId)
            const r = d && sceneResults[sceneKey(d)]
            return r ? { id: it.id, x: it.x, y: it.y, result: r } : null
        }).filter(Boolean)
        viewerRef.current.setView('scene', { gap })
        viewerRef.current.setScene(items, scene.mirror, (id, x, y) => setScene(s => ({ ...s, items: s.items.map(i => (i.id === id ? { ...i, x, y } : i)) })))
    }, [mode, scene, designs, sceneResults, gap, setScene])
    const switchMode = (m) => {
        setMode(m)
        if (m === 'edit') {
            viewerRef.current?.setModel(result, { fit: true })
            viewerRef.current?.setView(view, { gap, realistic, orientation, bed })
        }
    }
    const [sceneExporting, setSceneExporting] = useState(false)
    const onSceneExport = async () => {
        setSceneExporting(true)
        try {
            const files = []
            const ids = [...new Set(scene.items.map(i => i.designId))]
            for (const [n, id] of ids.entries()) {
                const d = designs.find(x => x.id === id)
                if (!d) continue
                setSceneStatus(`Druckdatei ${n + 1}/${ids.length}: ${d.name} …`)
                const st = normalize(d.state)
                const sp = buildSpec(st, await assetsForState(st, gridCache))
                if (!sp) continue
                const r = await exportBuilder.build(sp, quality)
                const out = exportFiles(d.name, r, sp)
                const count = scene.items.filter(i => i.designId === id).length
                files.push({ name: `${out.base}${count > 1 ? `-${count}x` : ''}.3mf`, data: out.threeMf })
                files.push({ name: `${out.base}-Anleitung.txt`, data: new TextEncoder().encode(out.text.replace(/\n/g, '\r\n')) })
            }
            download(zip(files), `${safeName('Spiegel-Szene')}.zip`, 'application/zip')
            setSceneStatus(null)
        } catch (e) {
            if (!e.cancelled) setSceneStatus(`Fehler: ${e.message}`)
        } finally {
            setSceneExporting(false)
        }
    }

    // ---------- Anzeige ----------
    const info = result?.info
    const footprint = info ? (info.orientation === 'upright' ? [info.dims[0], info.dims[2], info.dims[1]] : [info.dims[0], info.dims[1], info.dims[2]]) : null
    const tooBig = footprint && Math.max(footprint[0], footprint[1]) > bed
    const thin = useMemo(() => {
        const layers = state.source === 'draw' ? drawLayers : state.source === 'image' ? imageLayers : null
        return src.fixedScale ? [] : thinWarnings(layers, state.size)
    }, [state.source, state.size, drawLayers, imageLayers, src.fixedScale])
    const grams = info ? (info.volume / 1000) * 1.24 * 0.45 : 0

    return (
        <div className={`g3 ${isDark ? theme.dark : theme.light}`}>
            <header className="g3-top">
                <button type="button" className="g3-btn g3-back" onClick={onBack} aria-label="Zurück zur Startseite">← Zurück</button>
                <span className="g3-brand">🪞 3D-Generator</span>
                <Seg value={mode} onChange={switchMode} label="Bereich" options={[{ value: 'edit', label: 'Gestalten' }, { value: 'scene', label: 'Szene' }]} />
                <span className="g3-top-sp" />
                <button type="button" className="g3-btn" onClick={() => setShowDesigns(true)}>Entwürfe{designs.length ? ` (${designs.length})` : ''}</button>
                <button type="button" className="g3-icon" onClick={toggleTheme} aria-label={isDark ? 'Helles Design' : 'Dunkles Design'} title={isDark ? 'Hell' : 'Dunkel'}>
                    {isDark ? <IconSun /> : <IconMoon />}
                </button>
            </header>

            <div className={`g3-main${mode === 'scene' ? ' scene' : ''}`}>
                {mode === 'edit'
                    ? <SourcePanel state={state} patch={patch} setSource={setSource} imgAn={imgSrc ? imgAn : null} imgBusy={imgBusy} imgError={imgError} onImageFile={onImageFile} onPaste={onPasteButton} ai={ai} onAsk={onAsk} />
                    : <ScenePanel scene={scene} setScene={setScene} designs={designs} status={sceneStatus} onExport={onSceneExport} exporting={sceneExporting} />}

                <section className="g3-stage" aria-label="3D-Ansicht">
                    {mode === 'edit' && (
                        <div className="g3-stage-bar">
                            <Seg value={view} onChange={setView} label="Ansicht" options={[
                                { value: 'print', label: 'Druckteil' },
                                { value: 'mirror', label: 'Am Spiegel' },
                                { value: 'full', label: 'Ganzes Objekt' },
                            ]} />
                            {view === 'mirror' && <Toggle label="Spalt durchs Glas zeigen" checked={realistic} onChange={setRealistic} />}
                            <span className="g3-top-sp" />
                            <button type="button" className="g3-btn" onClick={() => viewerRef.current?.resetCamera()}>Ansicht zurücksetzen</button>
                        </div>
                    )}
                    <div className="g3-canvas" ref={stageRef}>
                        {mode === 'edit' && !spec && (
                            <div className="g3-empty-stage">
                                {state.source === 'draw' ? 'Links etwas zeichnen …' : state.source === 'image' ? 'Links ein Bild wählen …' : state.source === 'ai' ? 'Links beschreiben, was die KI bauen soll …' : 'Wähle links eine Vorlage.'}
                            </div>
                        )}
                        {mode === 'edit' && preview.busy && <div className="g3-busy">rechnet …</div>}
                        {mode === 'edit' && preview.error && spec && <div className="g3-error">{preview.error}</div>}
                        {exporting != null && <div className="g3-progress"><span style={{ width: `${Math.round(exporting * 100)}%` }} /><em>Druckdateien {Math.round(exporting * 100)} %</em></div>}
                    </div>
                    {mode === 'edit' && info && (
                        <div className="g3-info">
                            <span><b>{fmt(info.dims[0])} × {fmt(info.dims[1])} × {fmt(info.dims[2])} mm</b> <small>B × H × T</small></span>
                            <span>ca. {fmt(grams)} g</span>
                            <span className={info.overhang < 300 ? 'ok' : 'warn'}>{info.overhang < 300 ? 'ohne Stützen' : `Stützen nötig (${fmt(info.overhang / 100, 1)} cm²)`}</span>
                            {state.mount.mode !== 'flat' && state.mount.mode !== 'gecko' && <span className={info.magnets.length ? 'ok' : 'warn'}>{info.magnets.length} Magnet{info.magnets.length === 1 ? '' : 'e'}</span>}
                            {info.pauseZ != null && <span>Pause bei Z = {fmt(info.pauseZ, 1)} mm</span>}
                            {tooBig && <span className="warn">größer als das Druckbett ({bed} mm)</span>}
                            {[...info.warnings, ...thin].map(w => <span key={w} className="warn">{w}</span>)}
                        </div>
                    )}
                </section>

                {mode === 'edit' && (
                    <SettingsPanel state={state} patch={patch} parts={parts} src={src} depth={depth} orientation={orientation}
                        exporting={exporting != null} onExport={onExport} bed={bed} setBed={setBed} quality={quality} setQuality={setQuality} />
                )}
            </div>

            {showDesigns && <DesignsDialog designs={designs} currentName={state.name} onSave={onSave} onOpen={onOpen} onDelete={onDelete} onNew={onNew} onClose={() => setShowDesigns(false)} />}
            {saveError && <div className="g3-toast" role="alert">{saveError}</div>}
            {notice && !saveError && <div className="g3-toast g3-toast-info" role="status" onClick={() => setNotice(null)}>{notice}</div>}
            {exportOut && <ExportDialog out={exportOut} onDownload={onDownload} onClose={() => setExportOut(null)} />}
        </div>
    )
}
