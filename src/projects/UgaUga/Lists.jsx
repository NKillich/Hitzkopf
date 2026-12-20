// Kurz & Knapp – Blätter für eigene Listen: anlegen (gespeichert, mit Code), bearbeiten, per Code laden, löschen, Admin-Übersicht
import { useEffect, useState } from 'react'
import { LIST_NAME_MAX, CREATOR_MAX, CODE_LEN, MAX_OWN_LISTS, cleanCode, parseList, dropKind } from './ugaLogic'
import { IconX } from './icons'

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`
const K_CREATOR = 'uga_creator_v1'
const readCreator = () => { try { return localStorage.getItem(K_CREATOR) || '' } catch { return '' } }
const saveCreator = (v) => { try { localStorage.setItem(K_CREATOR, v) } catch { /* optional */ } }
const tidy = (s) => String(s).replace(/\s+/g, ' ').trim()

function errText(e) {
    if (e?.code === 'uga/limit') return `Auf diesem Handy sind schon ${MAX_OWN_LISTS} Listen gespeichert. Lösche erst eine.`
    if (e?.code === 'permission-denied') return 'Speichern ist gerade nicht möglich.'
    return 'Keine Verbindung. Bitte gleich nochmal versuchen.'
}

function Sheet({ id, title, onClose, children }) {
    return (
        <div className="ug-sheetbg" onClick={onClose}>
            <div className="ug-sheet" role="dialog" aria-modal="true" aria-labelledby={id} onClick={(e) => e.stopPropagation()}>
                <h2 id={id} className="ug-h1 ug-sheet-t">{title}</h2>
                {children}
            </div>
        </div>
    )
}

/** Neue Liste: wird gespeichert und bekommt einen Code. Klappt das nicht, geht sie nur für dieses Spiel. */
export function ListSheet({ onSave, onSession, onClose }) {
    const [name, setName] = useState('')
    const [creator, setCreator] = useState(readCreator)
    const [text, setText] = useState('')
    const [busy, setBusy] = useState(false)
    const [err, setErr] = useState('')
    const [done, setDone] = useState(null)
    const words = parseList(text)
    const listName = tidy(name)
    const who = tidy(creator)
    const ok = words.length > 0 && listName && who

    const save = async () => {
        if (!ok || busy) return
        setBusy(true); setErr('')
        saveCreator(who)
        try {
            setDone(await onSave({ name: listName, creator: who, words }))
        } catch (e) {
            setErr(errText(e))
        } finally {
            setBusy(false)
        }
    }

    if (done) {
        return (
            <Sheet id="ug-list-t" title="Gespeichert!" onClose={onClose}>
                <p className="ug-sub">„{done.name}“ steht jetzt bei deinen Kategorien – auch nach dem Neuladen.</p>
                <div className="ug-codebox">
                    <span className="ug-label">CODE DER LISTE</span>
                    <span className="ug-code">{done.code}</span>
                </div>
                <p className="ug-small">Auf einem anderen Handy: Kategorien → „Liste laden“ → Code eingeben.</p>
                <div className="ug-col ug-sheetbtns">
                    <button type="button" className="ug-b ug-main ug-press" onClick={onClose}>Fertig</button>
                </div>
            </Sheet>
        )
    }

    return (
        <Sheet id="ug-list-t" title="Eigene Liste" onClose={onClose}>
            <p className="ug-sub">Ein Begriff pro Zeile oder mit Komma getrennt. Die Liste wird gespeichert und bekommt einen Code.</p>
            <label className="ug-field">
                <span className="ug-label">NAME DER KATEGORIE</span>
                <input className="ug-in ug-box" value={name} maxLength={LIST_NAME_MAX} placeholder="z. B. Unsere Firma"
                    onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="ug-field">
                <span className="ug-label">DEIN NAME</span>
                <input className="ug-in ug-box" value={creator} maxLength={CREATOR_MAX} placeholder="z. B. Niklas" autoComplete="given-name"
                    onChange={(e) => setCreator(e.target.value)} />
            </label>
            <label className="ug-field">
                <span className="ug-label">BEGRIFFE</span>
                <textarea className="ug-in ug-box ug-area" value={text} rows={6} placeholder={'Kaffeeküche\nChef\nBetriebsausflug'}
                    onChange={(e) => setText(e.target.value)} />
            </label>
            <p className="ug-small">{words.length ? `${count(words.length, 'Begriff', 'Begriffe')} erkannt` : 'Noch keine Begriffe erkannt.'}</p>
            {err && <p className="ug-warn ug-sheetwarn" role="alert">{err}</p>}
            <div className="ug-col ug-sheetbtns">
                <button type="button" className="ug-b ug-main ug-press" onClick={save} disabled={!ok || busy}>
                    {busy ? 'Wird gespeichert …' : 'Speichern'}
                </button>
                {err
                    ? <button type="button" className="ug-b ug-sec" onClick={() => onSession(listName, words)} disabled={!words.length}>Nur für dieses Spiel nutzen</button>
                    : <button type="button" className="ug-b ug-sec" onClick={onClose}>Abbrechen</button>}
            </div>
        </Sheet>
    )
}

/** Liste per Code laden */
export function CodeSheet({ onLoad, onClose }) {
    const [code, setCode] = useState('')
    const [busy, setBusy] = useState(false)
    const [err, setErr] = useState('')
    const load = async () => {
        if (code.length !== CODE_LEN || busy) return
        setBusy(true); setErr('')
        try {
            const found = await onLoad(code)
            if (!found) setErr('Keine Liste mit diesem Code gefunden.')
        } catch (e) {
            setErr(errText(e))
        } finally {
            setBusy(false)
        }
    }
    return (
        <Sheet id="ug-code-t" title="Liste laden" onClose={onClose}>
            <p className="ug-sub">Gib den Code einer gespeicherten Liste ein. Sie bleibt danach auf diesem Handy.</p>
            <label className="ug-field">
                <span className="ug-label">CODE</span>
                <input className="ug-in ug-box ug-codein" value={code} placeholder="z. B. K7QMX" autoCapitalize="characters" autoComplete="off"
                    spellCheck={false} inputMode="text" onChange={(e) => { setCode(cleanCode(e.target.value)); setErr('') }}
                    onKeyDown={(e) => { if (e.key === 'Enter') load() }} />
            </label>
            {err && <p className="ug-warn ug-sheetwarn" role="alert">{err}</p>}
            <div className="ug-col ug-sheetbtns">
                <button type="button" className="ug-b ug-main ug-press" onClick={load} disabled={code.length !== CODE_LEN || busy}>
                    {busy ? 'Wird geladen …' : 'Laden'}
                </button>
                <button type="button" className="ug-b ug-sec" onClick={onClose}>Abbrechen</button>
            </div>
        </Sheet>
    )
}

/** Liste bearbeiten (eigene, auch „Nur für heute“) oder ansehen (fremde, per Code geladen) */
export function EditSheet({ list, admin, onSave, onAskDrop, onClose }) {
    const editable = !list.cloud || list.mine
    const [name, setName] = useState(list.name)
    const [creator, setCreator] = useState(list.creator || '')
    const [text, setText] = useState(list.words.join('\n'))
    const [busy, setBusy] = useState(false)
    const [err, setErr] = useState('')
    const words = parseList(text)
    const listName = tidy(name)
    const who = tidy(creator)
    const ok = words.length > 0 && listName && (!list.cloud || who)
    const kind = dropKind(list, admin)

    const save = async () => {
        if (!ok || busy) return
        setBusy(true); setErr('')
        try {
            if (list.cloud) saveCreator(who)
            await onSave(list, { name: listName, creator: who, words })
        } catch (e) {
            setErr(errText(e))
            setBusy(false)
        }
    }

    const dropBtn = (
        <button type="button" className="ug-b ug-danger" onClick={() => onAskDrop(list)}>
            {kind === 'delete' ? 'Liste löschen' : kind === 'remove' ? 'Von diesem Handy entfernen' : 'Liste entfernen'}
        </button>
    )

    if (!editable) {
        return (
            <Sheet id="ug-edit-t" title={list.name} onClose={onClose}>
                <p className="ug-sub">von {list.creator} · Code {list.code} · {count(list.words.length, 'Begriff', 'Begriffe')}</p>
                <p className="ug-small">Nur wer die Liste erstellt hat, kann sie ändern.</p>
                <div className="ug-wordview">{list.words.join(' · ')}</div>
                <div className="ug-col ug-sheetbtns">
                    <button type="button" className="ug-b ug-main ug-press" onClick={onClose}>Schließen</button>
                    {dropBtn}
                    {admin && <button type="button" className="ug-b ug-danger" onClick={() => onAskDrop(list, 'delete')}>Als Admin für alle löschen</button>}
                </div>
            </Sheet>
        )
    }

    return (
        <Sheet id="ug-edit-t" title="Liste bearbeiten" onClose={onClose}>
            <p className="ug-sub">
                {list.cloud ? `Code ${list.code} – wer die Liste geladen hat, bekommt die Änderung beim nächsten Öffnen.` : 'Diese Liste gilt nur für heute.'}
            </p>
            <label className="ug-field">
                <span className="ug-label">NAME DER KATEGORIE</span>
                <input className="ug-in ug-box" value={name} maxLength={LIST_NAME_MAX} onChange={(e) => setName(e.target.value)} />
            </label>
            {list.cloud && (
                <label className="ug-field">
                    <span className="ug-label">DEIN NAME</span>
                    <input className="ug-in ug-box" value={creator} maxLength={CREATOR_MAX} autoComplete="given-name"
                        onChange={(e) => setCreator(e.target.value)} />
                </label>
            )}
            <label className="ug-field">
                <span className="ug-label">BEGRIFFE</span>
                <textarea className="ug-in ug-box ug-area" value={text} rows={8} onChange={(e) => setText(e.target.value)} />
            </label>
            <p className="ug-small">{words.length ? `${count(words.length, 'Begriff', 'Begriffe')} erkannt` : 'Noch keine Begriffe erkannt.'}</p>
            {err && <p className="ug-warn ug-sheetwarn" role="alert">{err}</p>}
            <div className="ug-col ug-sheetbtns">
                <button type="button" className="ug-b ug-main ug-press" onClick={save} disabled={!ok || busy}>
                    {busy ? 'Wird gespeichert …' : 'Speichern'}
                </button>
                <button type="button" className="ug-b ug-sec" onClick={onClose}>Abbrechen</button>
                {dropBtn}
            </div>
        </Sheet>
    )
}

/** Nachfrage vor dem Löschen/Entfernen einer Liste */
export function DeleteSheet({ list, kind, onDelete, onClose }) {
    const [busy, setBusy] = useState(false)
    const [err, setErr] = useState('')
    const del = async () => {
        setBusy(true); setErr('')
        try { await onDelete(list, kind) } catch (e) { setErr(errText(e)); setBusy(false) }
    }
    const text = {
        delete: <>„{list.name}“ {list.creator ? `von ${list.creator} ` : ''}wird {list.mine ? '' : 'als Admin '}für alle gelöscht – auch auf Handys,
            die sie per Code geladen haben. Das lässt sich nicht rückgängig machen.</>,
        remove: <>„{list.name}“ verschwindet von diesem Handy. Mit dem Code {list.code} kannst du sie wieder laden.</>,
        session: <>„{list.name}“ wird entfernt. Die Liste war nicht gespeichert und ist danach weg.</>,
    }[kind]
    return (
        <Sheet id="ug-del-t" title={kind === 'delete' ? 'Liste löschen?' : 'Liste entfernen?'} onClose={onClose}>
            <p className="ug-sub">{text}</p>
            {err && <p className="ug-warn ug-sheetwarn" role="alert">{err}</p>}
            <div className="ug-col ug-sheetbtns">
                <button type="button" className="ug-b ug-main ug-press" onClick={onClose}>Behalten</button>
                <button type="button" className="ug-b ug-danger" onClick={del} disabled={busy}>
                    {busy ? 'Einen Moment …' : kind === 'delete' ? 'Endgültig löschen' : 'Entfernen'}
                </button>
            </div>
        </Sheet>
    )
}

/** Admin (Google-Login des Identify Studios im selben Browser): alle Listen sehen und löschen */
export function AdminSheet({ loadAll, onAsk, onClose, version }) {
    const [lists, setLists] = useState(null)
    const [err, setErr] = useState('')
    useEffect(() => {
        let alive = true
        loadAll().then((l) => { if (alive) setLists(l) }).catch((e) => { if (alive) setErr(errText(e)) })
        return () => { alive = false }
    }, [loadAll, version])
    return (
        <Sheet id="ug-admin-t" title="Alle Listen" onClose={onClose}>
            <p className="ug-sub">Admin-Ansicht: {lists ? count(lists.length, 'gespeicherte Liste', 'gespeicherte Listen') : 'wird geladen …'}</p>
            {err && <p className="ug-warn ug-sheetwarn" role="alert">{err}</p>}
            <div className="ug-adminlist">
                {(lists || []).map((l) => (
                    <div key={l.code} className="ug-adminrow">
                        <div className="ug-admintxt">
                            <span className="ug-adminname">{l.name}</span>
                            <span className="ug-small">{l.creator} · {count(l.words.length, 'Begriff', 'Begriffe')} · {l.code}</span>
                        </div>
                        <button type="button" className="ug-b ug-packdrop ug-admindel" onClick={() => onAsk(l)} aria-label={`${l.name} löschen`}>
                            <IconX size={14} width={3} />
                        </button>
                    </div>
                ))}
            </div>
            <div className="ug-col ug-sheetbtns">
                <button type="button" className="ug-b ug-sec" onClick={onClose}>Schließen</button>
            </div>
        </Sheet>
    )
}
