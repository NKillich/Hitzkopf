// Linke Spalte: Woher kommt die Form? Vorlage · Zeichnen · Bild · KI
import { useRef, useState } from 'react'
import { TEMPLATES, TEMPLATE_GROUPS, templateById, defaultParams } from '../core/templates.js'
import { Section, Range, Toggle, Seg, Note } from './controls.jsx'
import DrawPad from './DrawPad.jsx'
import { clusterChoices } from './assets.js'

const SOURCES = [
    { value: 'template', label: 'Vorlage' },
    { value: 'draw', label: 'Zeichnen' },
    { value: 'image', label: 'Bild' },
    { value: 'ai', label: 'KI' },
]

const AI_IDEAS = ['Giraffe', 'Rakete', 'Schildkröte', 'Pilz', 'Auto', 'Schneemann', 'Eule', 'Dino']

function Inflate({ cfg, onChange }) {
    return (
        <>
            <Range label="Dicke" value={cfg.thick} min={5} max={30} unit="%" onChange={v => onChange({ thick: v })} />
            <Range label="Rundung" value={cfg.round} min={0.4} max={3} step={0.1} onChange={v => onChange({ round: v })}
                format={v => (v < 0.9 ? 'kantig' : v < 1.6 ? 'rund' : 'sehr rund')} />
            <Range label="Glätten" value={cfg.smooth} min={0} max={6} onChange={v => onChange({ smooth: v })} />
        </>
    )
}

export default function SourcePanel({ state, patch, setSource, imgAn, imgBusy, imgError, onImageFile, onPaste, ai, onAsk }) {
    const fileRef = useRef(null)
    const [drag, setDrag] = useState(false)
    const [prompt, setPrompt] = useState(state.ai.prompt || '')
    const tpl = templateById(state.template.id)
    const params = { ...defaultParams(tpl), ...state.template.params }

    const pickTemplate = (id) => patch(s => ({ ...s, source: 'template', template: { id, params: {} }, colors: {}, depth: null }))
    const setParam = (k, v) => patch(s => ({ ...s, template: { ...s.template, params: { ...s.template.params, [k]: v } } }))

    const dropFile = (e) => {
        e.preventDefault()
        setDrag(false)
        const f = e.dataTransfer?.files?.[0]
        if (f && (f.type.startsWith('image/') || /\.svg$/i.test(f.name))) onImageFile(f)
    }

    return (
        <aside className="g3-side g3-left" aria-label="Form">
            <div className="g3-side-head">
                <Seg value={state.source} onChange={setSource} label="Quelle" options={SOURCES} />
            </div>
            <div className="g3-side-body">
                {state.source === 'template' && (
                    <>
                        {TEMPLATE_GROUPS.map(g => (
                            <Section key={g} title={g}>
                                <div className="g3-tiles">
                                    {TEMPLATES.filter(t => t.group === g).map(t => (
                                        <button key={t.id} type="button" className={`g3-tile${t.id === tpl.id ? ' on' : ''}`} onClick={() => pickTemplate(t.id)}>
                                            <span className="g3-tile-e" aria-hidden="true">{t.emoji}</span>
                                            <span className="g3-tile-n">{t.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </Section>
                        ))}
                        {tpl.params.length > 0 && (
                            <Section title={`${tpl.name} anpassen`}>
                                {tpl.params.map(p => p.type === 'toggle'
                                    ? <Toggle key={p.key} label={p.label} checked={params[p.key]} onChange={v => setParam(p.key, v)} />
                                    : <Range key={p.key} label={p.label} value={params[p.key]} min={p.min} max={p.max} step={p.step} unit={p.unit} onChange={v => setParam(p.key, v)} />)}
                            </Section>
                        )}
                        {tpl.group === 'Nützlich' && <Note>Nützliche Teile sind in echten mm gebaut und werden stehend gedruckt. Die Rückwand trägt die Halterung.</Note>}
                    </>
                )}

                {state.source === 'draw' && (
                    <>
                        <Section title="Zeichnen">
                            <DrawPad strokes={state.draw.strokes} onChange={strokes => patch(s => ({ ...s, draw: { ...s.draw, strokes }, colors: {} }))} />
                        </Section>
                        <Section title="Form">
                            <Inflate cfg={state.draw} onChange={o => patch(s => ({ ...s, draw: { ...s.draw, ...o } }))} />
                        </Section>
                        <Note>Die Zeichnung ist die Ansicht von vorne. Daraus wird eine runde Figur aufgeblasen; die Rückseite liegt flach am Spiegel.</Note>
                    </>
                )}

                {state.source === 'image' && (
                    <>
                        <Section title="Bild oder Vektorform">
                            <div className={`g3-drop${drag ? ' on' : ''}`} onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={dropFile}>
                                {state.image.src
                                    ? <img src={state.image.src} alt="Gewähltes Bild" />
                                    : <span>Form in Illustrator kopieren und hier <b>Strg+V</b> drücken – oder ein Bild / eine SVG-Datei hierher ziehen.</span>}
                                <div className="g3-row g3-row-wrap g3-row-c">
                                    <button type="button" className="g3-btn g3-btn-p" onClick={onPaste}>Aus Zwischenablage einfügen</button>
                                    <button type="button" className="g3-btn" onClick={() => fileRef.current?.click()}>{state.image.src ? 'Andere Datei' : 'Datei wählen'}</button>
                                </div>
                                <input ref={fileRef} type="file" accept="image/*,.svg" hidden onChange={e => { const f = e.target.files?.[0]; if (f) onImageFile(f); e.target.value = '' }} />
                            </div>
                            {imgBusy && <Note>Farben werden gesucht …</Note>}
                            {imgError && !imgBusy && <Note kind="bad">{imgError}</Note>}
                        </Section>
                        {imgAn && (
                            <Section title={imgAn.exact ? 'Farben der Vektorform' : 'Farben im Bild'}>
                                {imgAn.exact
                                    ? <Note>Jede Füllfarbe ist ein Teil (Konturen werden ignoriert).</Note>
                                    : <Range label="Anzahl Farben" value={state.image.k} min={2} max={8} onChange={k => patch(s => ({ ...s, image: { ...s.image, k, roles: [], colors: [] }, colors: {} }))} />}
                                <div className="g3-clusters">
                                    {clusterChoices(imgAn, state.image).map((c, j) => {
                                        const share = Math.round((imgAn.counts[j] / imgAn.counts.reduce((a, b) => a + b, 0)) * 100)
                                        const set = (o) => patch(s => {
                                            const ch = clusterChoices(imgAn, s.image).map((x, i) => (i === j ? { ...x, ...o } : x))
                                            return { ...s, image: { ...s.image, roles: ch.map(x => x.role), colors: ch.map(x => x.color) }, colors: {} }
                                        })
                                        return (
                                            <div key={j} className={`g3-cluster${c.role === 'bg' ? ' bg' : ''}`}>
                                                <span className="g3-cl-src" style={{ '--c': imgAn.centers[j] }} title="Farbe im Bild" />
                                                <span className="g3-cl-arrow" aria-hidden="true">→</span>
                                                <label className="g3-swatch g3-swatch-s" style={{ '--c': c.color }}>
                                                    <input type="color" value={c.color} onChange={e => set({ color: e.target.value })} aria-label="Druckfarbe" disabled={c.role === 'bg'} />
                                                </label>
                                                <span className="g3-cl-share">{share} %</span>
                                                <Seg small value={c.role} onChange={role => set({ role })} options={[{ value: 'part', label: 'Teil' }, { value: 'bg', label: 'Weg' }]} />
                                            </div>
                                        )
                                    })}
                                </div>
                                <Note>Gleiche Druckfarben werden ein Teil. Die größte Fläche ist der Körper, die anderen Farben werden aufgemalt.</Note>
                            </Section>
                        )}
                        {imgAn && (
                            <Section title="Form">
                                <Inflate cfg={state.image} onChange={o => patch(s => ({ ...s, image: { ...s.image, ...o } }))} />
                            </Section>
                        )}
                    </>
                )}

                {state.source === 'ai' && (
                    <>
                        <Section title="Figur beschreiben">
                            <textarea className="g3-input g3-text" rows={3} maxLength={120} value={prompt} onChange={e => setPrompt(e.target.value)}
                                placeholder="z. B. eine lachende Giraffe mit Flecken" />
                            <div className="g3-chips">
                                {AI_IDEAS.map(i => <button key={i} type="button" className="g3-chip" onClick={() => setPrompt(i)}>{i}</button>)}
                            </div>
                            <button type="button" className="g3-btn g3-btn-p g3-wide" disabled={ai.busy || prompt.trim().length < 2} onClick={() => onAsk(prompt.trim())}>
                                {ai.busy ? 'KI baut die Figur …' : 'Figur bauen lassen'}
                            </button>
                            {ai.error && <Note kind="bad">{ai.error}</Note>}
                            {state.ai.result && !ai.busy && <Note>„{state.ai.result.name}“ aus {state.ai.result.parts.length} Teilen. Farben rechts anpassen, oder neu bauen lassen.</Note>}
                        </Section>
                        <Note>Claude setzt die Figur aus runden Grundformen zusammen – in der Regel 20–60 Sekunden. Ergebnisse schwanken; bis zu 15 Figuren pro Tag und Gerät.</Note>
                    </>
                )}
            </div>
        </aside>
    )
}
