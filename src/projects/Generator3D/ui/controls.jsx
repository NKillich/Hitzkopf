// Kleine Bedienelemente (Klassen mit Präfix g3-, unter .g3 – globale button/input-Stile greifen dort nicht)
import { useId } from 'react'

export function Section({ title, children, open = true, right = null }) {
    return (
        <details className="g3-sec" open={open}>
            <summary className="g3-sec-h"><span>{title}</span>{right}</summary>
            <div className="g3-sec-b">{children}</div>
        </details>
    )
}

export function Range({ label, value, min, max, step = 1, unit = '', onChange, format = null }) {
    const id = useId()
    const shown = format ? format(value) : `${Number(value).toLocaleString('de-DE', { maximumFractionDigits: step < 1 ? 2 : 0 })}${unit ? ` ${unit}` : ''}`
    return (
        <div className="g3-field">
            <label htmlFor={id} className="g3-label"><span>{label}</span><span className="g3-val">{shown}</span></label>
            <input id={id} className="g3-range" type="range" min={min} max={max} step={step} value={value}
                onChange={e => onChange(Number(e.target.value))} />
        </div>
    )
}

export function Toggle({ label, checked, onChange, hint = null }) {
    return (
        <label className="g3-toggle">
            <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} />
            <span className="g3-switch" aria-hidden="true" />
            <span className="g3-toggle-t">{label}{hint && <small>{hint}</small>}</span>
        </label>
    )
}

export function Seg({ value, options, onChange, label = null, small = false, grid = false }) {
    return (
        <div className={`g3-seg${small ? ' g3-seg-s' : ''}${grid ? ' g3-seg-g' : ''}`} role="radiogroup" aria-label={label || undefined}>
            {options.map(o => (
                <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
                    className={`g3-seg-b${value === o.value ? ' on' : ''}`} onClick={() => onChange(o.value)} title={o.title || undefined}>
                    {o.label}
                </button>
            ))}
        </div>
    )
}

export function NumberField({ label, value, onChange, min, max, step = 0.5, unit = 'mm' }) {
    const id = useId()
    return (
        <div className="g3-num">
            <label htmlFor={id}>{label}</label>
            <div className="g3-num-in">
                <input id={id} type="number" value={value} min={min} max={max} step={step}
                    onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))) }} />
                <span>{unit}</span>
            </div>
        </div>
    )
}

/** Farbe frei wählen + matt/glänzend */
export function ColorRow({ name, color, finish, onColor, onFinish, note = null }) {
    const id = useId()
    return (
        <div className="g3-color">
            <label className="g3-swatch" htmlFor={id} style={{ '--c': color }}>
                <input id={id} type="color" value={color} onChange={e => onColor(e.target.value)} aria-label={`Farbe ${name}`} />
            </label>
            <div className="g3-color-t">
                <span className="g3-color-n">{name}</span>
                <span className="g3-color-h">{color.toUpperCase()}{note ? ` · ${note}` : ''}</span>
            </div>
            <Seg small value={finish} onChange={onFinish} label={`Oberfläche ${name}`}
                options={[{ value: 'matt', label: 'Matt' }, { value: 'glanz', label: 'Glanz' }]} />
        </div>
    )
}

export function Note({ kind = 'info', children }) {
    return <p className={`g3-note g3-note-${kind}`}>{children}</p>
}
