// UGA UGA – Töne per WebAudio (keine Dateien) und Vibration
let ctx = null

function audio() {
    if (ctx) return ctx
    try {
        const AC = window.AudioContext || window.webkitAudioContext
        ctx = AC ? new AC() : null
    } catch { ctx = null }
    return ctx
}

/** Muss in einer Tipp-Geste laufen (iOS gibt Ton erst dann frei) */
export function unlockSound() {
    const a = audio()
    if (a && a.state === 'suspended') a.resume().catch(() => {})
}

function tone({ freq, to = freq, dur = 0.08, type = 'square', vol = 0.15, delay = 0 }) {
    const a = audio()
    if (!a || a.state !== 'running') return
    const t = a.currentTime + delay
    const osc = a.createOscillator()
    const gain = a.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + dur)
    gain.gain.setValueAtTime(vol, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(a.destination)
    osc.start(t)
    osc.stop(t + dur + 0.02)
}

export const sfx = {
    /** Häkchen: kurzer, harter Tick nach oben */
    hit: () => { tone({ freq: 660, to: 1320, dur: 0.09, vol: 0.12 }); tone({ freq: 1320, dur: 0.06, vol: 0.06, delay: 0.06 }) },
    /** X: dumpfer Schlag, neutral */
    skip: () => tone({ freq: 180, to: 90, dur: 0.12, type: 'triangle', vol: 0.18 }),
    /** Sekunden-Ticken in den letzten 10 s, ab 3 s lauter */
    tick: (strong) => tone({ freq: strong ? 1100 : 900, dur: 0.035, type: 'square', vol: strong ? 0.16 : 0.06 }),
    /** Karten mischen: schnelles Rattern */
    shuffle: () => { for (let i = 0; i < 9; i++) tone({ freq: 2400 - i * 90, dur: 0.02, type: 'square', vol: 0.04, delay: 0.1 + i * 0.11 }) },
    /** Countdown 3, 2, 1 */
    count: () => tone({ freq: 520, dur: 0.12, type: 'square', vol: 0.1 }),
    /** „UGA!“ – los geht's */
    go: () => { tone({ freq: 520, to: 1040, dur: 0.18, type: 'square', vol: 0.12 }); tone({ freq: 1040, dur: 0.25, type: 'triangle', vol: 0.08, delay: 0.12 }) },
    /** Zeit um: Gong */
    gong: () => {
        tone({ freq: 196, dur: 1.4, type: 'sine', vol: 0.35 })
        tone({ freq: 392, dur: 1.0, type: 'sine', vol: 0.12 })
        tone({ freq: 523, dur: 0.7, type: 'triangle', vol: 0.06 })
    },
}

export function buzz(pattern) {
    try { navigator.vibrate?.(pattern) } catch { /* nicht überall verfügbar (iPhone) */ }
}
