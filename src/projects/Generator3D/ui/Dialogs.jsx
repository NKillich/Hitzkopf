// Entwürfe (speichern/öffnen) und Ergebnis des Exports
import { useEffect, useState } from 'react'
import { Note } from './controls.jsx'

export function Modal({ title, onClose, children, wide = false }) {
    useEffect(() => {
        const key = (e) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
    }, [onClose])
    return (
        <div className="g3-modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
            <div className={`g3-modal-box${wide ? ' wide' : ''}`}>
                <div className="g3-modal-h">
                    <h2>{title}</h2>
                    <button type="button" className="g3-icon" onClick={onClose} aria-label="Schließen">✕</button>
                </div>
                <div className="g3-modal-b">{children}</div>
            </div>
        </div>
    )
}

export function DesignsDialog({ designs, currentName, onSave, onOpen, onDelete, onNew, onClose }) {
    const [name, setName] = useState(currentName || '')
    const [confirm, setConfirm] = useState(null)
    return (
        <Modal title="Entwürfe" onClose={onClose} wide>
            <form className="g3-row" onSubmit={e => { e.preventDefault(); if (name.trim()) onSave(name.trim()) }}>
                <input className="g3-input" value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder="Name des Entwurfs" aria-label="Name des Entwurfs" />
                <button type="submit" className="g3-btn g3-btn-p" disabled={!name.trim()}>Speichern</button>
                <button type="button" className="g3-btn" onClick={onNew}>Neu anfangen</button>
            </form>
            <Note>Gespeichert wird nur auf diesem Gerät. Gleicher Name = überschreiben.</Note>
            {designs.length ? (
                <div className="g3-designs">
                    {designs.map(d => (
                        <div key={d.id} className="g3-design">
                            <button type="button" className="g3-design-open" onClick={() => onOpen(d)}>
                                {d.thumb ? <img src={d.thumb} alt="" /> : <span className="g3-design-ph" aria-hidden="true">🪞</span>}
                                <span className="g3-design-n">{d.name}</span>
                                <span className="g3-design-d">{new Date(d.at).toLocaleDateString('de-DE')}</span>
                            </button>
                            {confirm === d.id
                                ? <button type="button" className="g3-btn g3-btn-bad g3-design-del" onClick={() => { onDelete(d); setConfirm(null) }}>Wirklich löschen</button>
                                : <button type="button" className="g3-icon g3-design-x" onClick={() => setConfirm(d.id)} aria-label={`${d.name} löschen`}>🗑</button>}
                        </div>
                    ))}
                </div>
            ) : <p className="g3-empty">Noch keine Entwürfe gespeichert.</p>}
        </Modal>
    )
}

export function ExportDialog({ out, onDownload, onClose }) {
    return (
        <Modal title="Druckdateien fertig" onClose={onClose} wide>
            <div className="g3-row g3-row-wrap">
                <button type="button" className="g3-btn g3-btn-p" onClick={() => onDownload('3mf')}>3MF herunterladen <small>(alle Farben, ein Objekt)</small></button>
                <button type="button" className="g3-btn" onClick={() => onDownload('zip')}>STL-Paket (ZIP) <small>(je Farbe + komplett + Anleitung)</small></button>
            </div>
            <Note>3MF in Bambu Studio, PrusaSlicer oder Orca öffnen: Es kommt als ein Objekt mit einem Teil pro Farbe – dort jedem Teil sein Filament zuweisen. Einfarbig drucken: die „komplett“-STL nehmen.</Note>
            <pre className="g3-pre">{out.text}</pre>
        </Modal>
    )
}
