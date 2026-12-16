// Zeichenfläche: Fläche umfahren (wird gefüllt), Pinsel, Radierer. Maus und Touch.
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
        onChange([...strokes, s])
    }

    return (
        <div className="g3-draw">
            <Seg value={tool} onChange={setTool} label="Werkzeug" options={[
                { value: 'fill', label: 'Fläche', title: 'Umriss ziehen – wird gefüllt' },
                { value: 'brush', label: 'Pinsel' },
                { value: 'erase', label: 'Radierer' },
            ]} />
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
            <div className="g3-row">
                <button type="button" className="g3-btn" disabled={!strokes.length} onClick={() => onChange(strokes.slice(0, -1))}>Rückgängig</button>
                <button type="button" className="g3-btn" disabled={!strokes.length} onClick={() => onChange([])}>Leeren</button>
            </div>
        </div>
    )
}
