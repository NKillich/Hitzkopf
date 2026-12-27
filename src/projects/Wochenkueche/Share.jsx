// Wochenküche – „Zusammen nutzen“ in den Einstellungen
import { useState } from 'react'

const LINK = (code) => `${window.location.origin}${window.location.pathname}#wochenkueche/${code}`
const dark = { height: 54, border: 0, borderRadius: 18, background: '#16261F', color: '#FFFFFF', font: 'inherit', fontWeight: 700, padding: '0 18px' }
const light = { ...dark, background: '#DDE4E0', color: '#16261F' }
const STATE = { on: 'Verbunden', wait: 'Verbinde …', offline: 'Offline, wird nachgereicht' }

export default function Share({ code, link, busy, error, onStart, onJoin, onLeave }) {
    const [text, setText] = useState('')
    const [copied, setCopied] = useState(false)
    const share = async () => {
        try {
            if (navigator.share) await navigator.share({ title: 'Wochenküche', text: 'Unser Wochenplan und die Einkaufsliste', url: LINK(code) })
            else { await navigator.clipboard.writeText(LINK(code)); setCopied(true); setTimeout(() => setCopied(false), 2000) }
        } catch { /* abgebrochen */ }
    }
    return (
        <>
            <h2 style={{ margin: '24px 4px 8px', fontFamily: "'Bricolage Grotesque', sans-serif", fontWeight: 700, fontSize: 21 }}>Zusammen nutzen</h2>
            <div style={{ background: '#FFFFFF', borderRadius: 22, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {code ? (
                    <>
                        <div><b style={{ fontSize: 22, letterSpacing: '.06em' }}>{code}</b><div style={{ fontSize: 15, color: '#3D4E46' }}>{STATE[link]}</div></div>
                        <button type="button" onClick={share} style={dark}>{copied ? 'Link kopiert' : 'Link teilen'}</button>
                        <button type="button" onClick={onLeave} style={light}>Auf diesem Handy trennen</button>
                    </>
                ) : (
                    <>
                        <p style={{ fontSize: 15, lineHeight: 1.35 }}>Plan und Einkaufsliste auf mehreren Handys. Wer den Link hat, kann alles sehen und ändern.</p>
                        <button type="button" onClick={onStart} disabled={busy} style={dark}>Gemeinsame Küche starten</button>
                        <form onSubmit={(e) => { e.preventDefault(); onJoin(text) }} style={{ display: 'flex', gap: 8 }}>
                            <input aria-label="Code eingeben" placeholder="Code" value={text} onChange={(e) => setText(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck="false"
                                style={{ flex: 1, minWidth: 0, height: 54, boxSizing: 'border-box', border: '2px solid #B4C2BB', borderRadius: 16, padding: '0 14px', fontFamily: 'inherit', fontSize: 18, fontWeight: 600, background: '#FFFFFF', color: '#16261F' }} />
                            <button type="submit" disabled={busy} style={light}>Beitreten</button>
                        </form>
                        <p style={{ fontSize: 14, color: '#3D4E46' }}>Beim Beitreten ersetzt der gemeinsame Plan den auf diesem Handy.</p>
                    </>
                )}
                {error && <p role="alert" style={{ fontSize: 15, fontWeight: 600, color: '#9B2C16' }}>{error}</p>}
            </div>
        </>
    )
}

/** Einladung über den Link: fragt, bevor der Plan auf diesem Handy ersetzt wird */
export function Invite({ code, busy, error, onJoin, onClose }) {
    return (
        <div role="dialog" aria-modal="true" aria-labelledby="wk-invite" style={{ position: 'absolute', inset: 0, background: 'rgba(22,38,31,.6)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
            <div style={{ background: '#F1F4F2', borderRadius: '28px 28px 0 0', padding: '22px 16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 id="wk-invite" style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontWeight: 800, fontSize: 26, lineHeight: 1.1 }}>Gemeinsame Küche öffnen?</h2>
                <p>Plan und Einkaufsliste kommen dann aus der gemeinsamen Küche. Der Plan auf diesem Handy wird ersetzt.</p>
                {error && <p role="alert" style={{ fontWeight: 600, color: '#9B2C16' }}>{error}</p>}
                <button type="button" disabled={busy} onClick={() => onJoin(code)} style={{ ...dark, height: 60 }}>Beitreten</button>
                <button type="button" onClick={onClose} style={light}>Nicht jetzt</button>
            </div>
        </div>
    )
}
