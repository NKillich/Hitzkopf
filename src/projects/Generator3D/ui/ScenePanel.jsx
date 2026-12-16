// Szene: mehrere Entwürfe auf einem Spiegel anordnen und als Set exportieren
import { Section, Note, NumberField } from './controls.jsx'

export default function ScenePanel({ scene, setScene, designs, status, onExport, exporting }) {
    const add = (d) => setScene(s => ({
        ...s,
        items: [...s.items, { id: Math.random().toString(36).slice(2, 9), designId: d.id, x: ((s.items.length % 4) - 1.5) * 110, y: (Math.floor(s.items.length / 4) % 3 - 1) * 110 }],
    }))
    const remove = (id) => setScene(s => ({ ...s, items: s.items.filter(i => i.id !== id) }))
    const byId = Object.fromEntries(designs.map(d => [d.id, d]))

    return (
        <aside className="g3-side g3-left" aria-label="Szene">
            <div className="g3-side-body">
                <Section title="Spiegel">
                    <div className="g3-grid2">
                        <NumberField label="Breite" value={scene.mirror.w} min={150} max={2000} step={10} onChange={w => setScene(s => ({ ...s, mirror: { ...s.mirror, w } }))} />
                        <NumberField label="Höhe" value={scene.mirror.h} min={150} max={2000} step={10} onChange={h => setScene(s => ({ ...s, mirror: { ...s.mirror, h } }))} />
                    </div>
                    <Note>Objekte in der Ansicht mit Maus oder Finger verschieben. Größen sind echt (mm).</Note>
                </Section>
                <Section title="Hinzufügen">
                    {designs.length ? (
                        <div className="g3-tiles">
                            {designs.map(d => (
                                <button key={d.id} type="button" className="g3-tile g3-tile-img" onClick={() => add(d)} title={`${d.name} hinzufügen`}>
                                    {d.thumb ? <img src={d.thumb} alt="" /> : <span className="g3-tile-e">🪞</span>}
                                    <span className="g3-tile-n">{d.name}</span>
                                </button>
                            ))}
                        </div>
                    ) : <Note>Erst unter „Gestalten“ Objekte bauen und als Entwurf speichern – dann erscheinen sie hier.</Note>}
                </Section>
                <Section title={`In der Szene (${scene.items.length})`}>
                    {scene.items.length ? scene.items.map(it => (
                        <div key={it.id} className="g3-scene-item">
                            <span>{byId[it.designId]?.name || 'Gelöschter Entwurf'}</span>
                            <button type="button" className="g3-icon" onClick={() => remove(it.id)} aria-label="Entfernen">✕</button>
                        </div>
                    )) : <Note>Noch leer.</Note>}
                    {status && <Note>{status}</Note>}
                    <button type="button" className="g3-btn g3-btn-p g3-wide" disabled={!scene.items.length || exporting} onClick={onExport}>
                        {exporting ? 'Wird berechnet …' : 'Ganzes Set exportieren'}
                    </button>
                </Section>
            </div>
        </aside>
    )
}
