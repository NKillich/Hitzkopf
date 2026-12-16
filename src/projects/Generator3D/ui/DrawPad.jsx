// Zeichenfläche: Fläche umfahren (wird gefüllt), Pinsel, Radierer. Maus und Touch.
// Rückgängig/Wiederholen/Alles löschen über eine eigene Verlaufsliste (auch „Alles löschen“ ist rückgängig machbar),
// Tasten Strg+Z, Strg+Y, Strg+Umschalt+Z.
import { useEffect, useRef, useState } from 'react'
import { DRAW_SIZE } from '../core/raster.js'
import { Seg, Range } from './controls.jsx'

const QUICK = ['#FFC93C', '#FF8A3D', '#E8463A', '#FF9EB5', '#5BBF5A', '#4C8DF0', '#8E6CD8', '#9A6B47', '#F7F5F0', '#2B2B2E']

function paint(ctx, strokes, live) {
    ctx.clearRect(0, 0, DRAW_SIZE, DRAW_SIZE)
    for (const s of live ? [...strokes, live] : strokes) {
        if (!s.pts.length) continue
        ctx.globalCompositeOperation = s.tool === 'erase' ? 'destination-out' : 'source-over'
        ctx.fillStyle = s.color
        ctx.strokeStyle = s.color
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(s.pts[0][0], s.pts[0][1])
        for (const p of s.pts.slice(1)) ctx.lineTo(p[0], p[1])
        if (s.tool === 'fill') {
            ctx.closePath()
            ctx.fill()
            if (s === live) { ctx.globalAlpha = 0.6; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1 }
        } else {
            ctx.lineWidth = s.width
            if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1])
            ctx.stroke()
        }
    }
    ctx.globalCompositeOperation = 'source-over'
}

export default function DrawPad({ strokes, onChange }) {
    const cv = useRef(null)
    const live = useRef(null)
    const [tool, setTool] = useState('fill')
    const [color, setColor] = useState('#FFC93C')
    const [width, setWidth] = useState(28)
    // Verlauf: frühere/spätere Stände der Strichliste (nur in dieser Sitzung)
    const [hist, setHist] = useState({ past: [], future: [], at: strokes })
    // Strichliste von außen ersetzt (Entwurf geöffnet, neu angefangen …) → Verlauf passt nicht mehr
    const h = hist.at === strokes ? hist : { past: [], future: [], at: strokes }

    const commit = (next) => {
        setHist({ past: [...h.past, strokes].slice(-100), future: [], at: next })
        onChange(next)
    }
    const canUndo = h.past.length > 0 || strokes.length > 0
    const canRedo = h.future.length > 0
    const undo = () => {
        if (!canUndo) return
        // ohne Verlauf (z. B. nach dem Neuladen): letzten Strich entfernen
        const prev = h.past.length ? h.past[h.past.length - 1] : strokes.slice(0, -1)
        setHist({ past: h.past.slice(0, -1), future: [...h.future, strokes], at: prev })
        onChange(prev)
    }
    const redo = () => {
        if (!canRedo) return
        const next = h.future[h.future.length - 1]
        setHist({ past: [...h.past, strokes], future: h.future.slice(0, -1), at: next })
        onChange(next)
    }
    const clearAll = () => { if (strokes.length) commit([]) }

    const keys = useRef(null)
    useEffect(() => { keys.current = { undo, redo } })
    useEffect(() => {
        const onKey = (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return
            const t = e.target
            if (t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable="true"]')) return
            const k = e.key.toLowerCase()
            if (k === 'z' && !e.shiftKey) { e.preventDefault(); keys.current.undo() }
            else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); keys.current.redo() }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    useEffect(() => {
        const ctx = cv.current.getContext('2d')
        paint(ctx, strokes, null)
    }, [strokes])

    const pos = (e) => {
        const r = cv.current.getBoundingClientRect()
        return [Math.round(((e.clientX - r.left) / r.width) * DRAW_SIZE), Math.round(((e.clientY - r.top) / r.height) * DRAW_SIZE)]
    }
    const down = (e) => {
        e.preventDefault()
        try { cv.current.setPointerCapture(e.pointerId) } catch { /* z. B. künstliche Ereignisse */ }
        live.current = { tool, color, width, pts: [pos(e)] }
        paint(cv.current.getContext('2d'), strokes, live.current)
    }
    const move = (e) => {
        const s = live.current
        if (!s) return
        const p = pos(e)
        const last = s.pts[s.pts.length - 1]
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 3) return
        s.pts.push(p)
        paint(cv.current.getContext('2d'), strokes, s)
    }
    const up = () => {
        const s = live.current
        live.current = null
        if (!s) return
        if (s.tool === 'fill' && s.pts.length < 3) { paint(cv.current.getContext('2d'), strokes, null); return }
        commit([...strokes, s])
    }

    return (
        <div className="g3-draw">
            <div className="g3-drawbar">
                <Seg value={tool} onChange={setTool} label="Werkzeug" options={[
                    { value: 'fill', label: 'Fläche', title: 'Umriss ziehen – wird gefüllt' },
                    { value: 'brush', label: 'Pinsel' },
                    { value: 'erase', label: 'Radierer' },
                ]} />
                <button type="button" className="g3-icon" onClick={undo} disabled={!canUndo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">↶</button>
                <button type="button" className="g3-icon" onClick={redo} disabled={!canRedo} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">↷</button>
                <button type="button" className="g3-icon g3-icon-bad" onClick={clearAll} disabled={!strokes.length} title="Alles löschen" aria-label="Alles löschen">🗑</button>
            </div>
            <div className="g3-pad">
                <canvas ref={cv} width={DRAW_SIZE} height={DRAW_SIZE} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
                {!strokes.length && <span className="g3-pad-hint">Umriss mit „Fläche“ umfahren oder mit dem Pinsel malen. Jede Farbe wird ein eigenes Teil.</span>}
            </div>
            <div className="g3-quick">
                {QUICK.map(c => (
                    <button key={c} type="button" className={`g3-dot${c === color ? ' on' : ''}`} style={{ '--c': c }} onClick={() => setColor(c)} aria-label={`Farbe ${c}`} />
                ))}
                <label className="g3-dot g3-dot-any" style={{ '--c': color }} title="Eigene Farbe">
                    <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label="Eigene Farbe" />
                </label>
            </div>
            {tool !== 'fill' && <Range label="Pinselstärke" value={width} min={6} max={80} onChange={setWidth} unit="px" />}
        </div>
    )
}
