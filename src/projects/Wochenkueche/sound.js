// Wochenküche – Küchentimer: Ton per WebAudio (keine Datei) und Vibration
let ctx = null

/** Muss in einer Tipp-Geste laufen (iOS gibt Ton erst dann frei) */
export function unlockSound() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext
        ctx = ctx || (AC ? new AC() : null)
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
    } catch { ctx = null }
}

/** Dreiklang „Zeit ist um“ */
export function ring() {
    try { navigator.vibrate?.([250, 120, 250]) } catch { /* gibt es nicht überall */ }
    if (!ctx || ctx.state !== 'running') return
    ;[784, 988, 1319].forEach((freq, i) => {
        const t = ctx.currentTime + i * 0.18, osc = ctx.createOscillator(), gain = ctx.createGain()
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.35, t)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
        osc.connect(gain).connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.45)
    })
}
