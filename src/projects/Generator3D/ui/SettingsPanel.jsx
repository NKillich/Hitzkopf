// Rechte Spalte: Farben, Größe, Halterung, Spiegel, Name, Export
import { MIRRORS, mirrorGap } from '../core/spec.js'
import { Section, Range, Toggle, Seg, NumberField, ColorRow, Note } from './controls.jsx'

const fmt = (v, d = 1) => Number(v).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d })

export default function SettingsPanel({ state, patch, parts, src, depth, orientation, exporting, onExport, bed, setBed, quality, setQuality }) {
    const setMount = (o) => patch(s => ({ ...s, mount: { ...s.mount, ...o } }))
    const setMirror = (o) => patch(s => ({ ...s, mirror: { ...s.mirror, ...o } }))
    const setText = (o) => patch(s => ({ ...s, text: { ...s.text, ...o } }))
    const setColor = (key, o) => patch(s => ({ ...s, colors: { ...s.colors, [key]: { ...(s.colors[key] || {}), ...o } } }))
    const m = state.mount
    const gap = mirrorGap(state)
    const mirror = MIRRORS.find(x => x.id === state.mirror.id) || MIRRORS[1]

    return (
        <aside className="g3-side g3-right" aria-label="Einstellungen">
            <div className="g3-side-body">
                <Section title="Farben">
                    {parts.length ? parts.map(p => (
                        <ColorRow key={p.key} name={p.name} color={p.color} finish={p.finish} note={p.paint ? 'aufgemalt' : null}
                            onColor={c => setColor(p.key, { color: c, finish: p.finish })} onFinish={f => setColor(p.key, { color: p.color, finish: f })} />
                    )) : <Note>Noch keine Form.</Note>}
                    <Note>Gleiche Farbe + Oberfläche = ein Druckteil. Matt/Glanz zeigt die Vorschau; gedruckt entscheidet das Filament.</Note>
                </Section>

                <Section title="Größe & Form">
                    {src?.fixedScale
                        ? <Note>Maße stellst du links bei der Vorlage ein (in mm).</Note>
                        : <>
                            <Range label="Größe (längste Seite)" value={state.size} min={30} max={250} unit="mm" onChange={v => patch(s => ({ ...s, size: v }))} />
                            <Range label="Tiefe" value={depth} min={40} max={260} step={5} unit="%" onChange={v => patch(s => ({ ...s, depth: v }))} />
                        </>}
                    <div className="g3-field">
                        <span className="g3-label">Druck-Ausrichtung</span>
                        <Seg value={state.orientation} onChange={v => patch(s => ({ ...s, orientation: v }))} options={[
                            { value: 'auto', label: `Auto (${orientation === 'upright' ? 'stehend' : 'liegend'})` },
                            { value: 'back', label: 'Liegend' },
                            { value: 'upright', label: 'Stehend' },
                        ]} />
                    </div>
                </Section>

                <Section title="Halterung">
                    <Seg grid value={m.mode} onChange={mode => setMount({ mode })} label="Halterung" options={[
                        { value: 'felt', label: 'Magnet + Filz' },
                        { value: 'enclosed', label: 'Magnet innen' },
                        { value: 'gecko', label: 'Gecko-Folie' },
                        { value: 'flat', label: 'Flach' },
                    ]} />
                    {(m.mode === 'felt' || m.mode === 'enclosed') && (
                        <>
                            <div className="g3-grid2">
                                <NumberField label="Magnet Ø" value={m.magD} min={3} max={25} onChange={v => setMount({ magD: v })} />
                                <NumberField label="Magnet Höhe" value={m.magH} min={1} max={10} onChange={v => setMount({ magH: v })} />
                                {m.mode === 'felt' && <>
                                    <NumberField label="Filz Ø" value={m.feltD} min={5} max={40} onChange={v => setMount({ feltD: v })} />
                                    <NumberField label="Filz Dicke" value={m.feltT} min={0.5} max={6} onChange={v => setMount({ feltT: v })} />
                                    <NumberField label="Filz steht über" value={m.feltOver} min={0} max={3} step={0.1} onChange={v => setMount({ feltOver: v })} />
                                </>}
                            </div>
                            <Range label="Anzahl Magnete" value={m.count} min={0} max={8} onChange={v => setMount({ count: v })} format={v => (v ? String(v) : 'automatisch')} />
                            {m.mode === 'felt'
                                ? <Note kind="warn">Für Kinder: Filzgleiter fest verkleben, damit kein Magnet herausfallen kann (Verschluckungsgefahr). Sicherer ist „Magnet innen“.</Note>
                                : <Note>Der Magnet wird beim Druck eingeschlossen: Im Slicer an der angegebenen Höhe pausieren und einlegen.</Note>}
                            <Note>Glas ist nicht magnetisch – hinter dem Spiegel muss Stahl sein (z. B. Magnettafel mit Spiegelfolie).</Note>
                        </>
                    )}
                    {m.mode === 'gecko' && (
                        <>
                            <div className="g3-grid2">
                                <NumberField label="Folie Dicke" value={m.foilT} min={0.3} max={4} step={0.1} onChange={v => setMount({ foilT: v })} />
                                <NumberField label="Folie steht über" value={m.foilOver} min={0} max={2} step={0.1} onChange={v => setMount({ foilOver: v })} />
                                <NumberField label="Rand rundum" value={m.margin} min={1} max={15} onChange={v => setMount({ margin: v })} />
                            </div>
                            <Note>Vertiefung für Gecko-/Nano-Klebepads oder Noppenfolie. Folie passend zuschneiden.</Note>
                        </>
                    )}
                </Section>

                <Section title="Spiegel">
                    <select className="g3-input" value={state.mirror.id} onChange={e => setMirror({ id: e.target.value })} aria-label="Spiegel">
                        {MIRRORS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                    {mirror.t == null && <NumberField label="Glasdicke" value={state.mirror.t} min={0} max={10} step={0.5} onChange={t => setMirror({ t })} />}
                    <Toggle label="Spaltausgleich" checked={state.mirror.comp} onChange={comp => setMirror({ comp })}
                        hint={`Objekt wird ${fmt(gap)} mm weiter vorne geschnitten, damit Teil + Spiegelbild die richtige Tiefe haben.`} />
                    <Note>Die Spiegelschicht liegt hinter dem Glas: Zwischen Teil und Spiegelbild bleibt optisch ein Spalt von ca. {fmt(gap * 2)} mm. Dünner Acryl- oder Oberflächenspiegel = kaum sichtbar.</Note>
                </Section>

                <Section title="Name auf der Rückseite" open={state.text.on}>
                    <Toggle label="Name eingravieren" checked={state.text.on} onChange={on => setText({ on })} />
                    {state.text.on && (
                        <>
                            <input className="g3-input" value={state.text.value} maxLength={16} placeholder="z. B. Mila" onChange={e => setText({ value: e.target.value })} aria-label="Name" />
                            <Range label="Schrifthöhe" value={state.text.height} min={4} max={16} unit="mm" onChange={height => setText({ height })} />
                            <Range label="Verschieben ↔" value={state.text.dx} min={-60} max={60} unit="mm" onChange={dx => setText({ dx })} />
                            <Range label="Verschieben ↕" value={state.text.dy} min={-60} max={60} unit="mm" onChange={dy => setText({ dy })} />
                            {m.mode === 'gecko' && <Note kind="warn">Bei Gecko-Folie liegt der Name unter der Folie.</Note>}
                            <Note>0,6 mm tief, spiegelverkehrt – von hinten lesbar. Magnete weichen dem Namen aus.</Note>
                        </>
                    )}
                </Section>

                <Section title="Druckdateien">
                    <div className="g3-field">
                        <span className="g3-label">Druckbett</span>
                        <Seg small value={bed} onChange={setBed} options={[{ value: 180, label: '180' }, { value: 220, label: '220' }, { value: 256, label: '256' }, { value: 350, label: '350' }]} />
                    </div>
                    <div className="g3-field">
                        <span className="g3-label">Feinheit</span>
                        <Seg small value={quality} onChange={setQuality} options={[{ value: 'export', label: 'Normal (0,3 mm)' }, { value: 'fine', label: 'Fein (0,2 mm)' }]} />
                    </div>
                    <button type="button" className="g3-btn g3-btn-p g3-wide" disabled={!parts.length || exporting} onClick={onExport}>
                        {exporting ? 'Wird berechnet …' : 'Druckdateien erstellen'}
                    </button>
                </Section>
            </div>
        </aside>
    )
}
