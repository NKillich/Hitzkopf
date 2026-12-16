// Auftraggeber für den Worker. Ein neuer Auftrag bricht den laufenden ab (Worker wird neu gestartet).

export function createBuilder() {
    let worker = null
    let seq = 0
    let pending = null
    const start = () => {
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
        worker.onmessage = (e) => {
            const { id, progress, result, error } = e.data
            if (!pending || pending.id !== id) return
            if (progress != null) { pending.onProgress?.(progress); return }
            const p = pending
            pending = null
            if (error) p.reject(new Error(error))
            else p.resolve(result)
        }
        worker.onerror = (e) => {
            if (!pending) return
            const p = pending
            pending = null
            p.reject(new Error(e.message || 'Rechnen fehlgeschlagen'))
        }
    }
    const cancel = () => {
        if (pending) {
            pending.reject(Object.assign(new Error('abgebrochen'), { cancelled: true }))
            pending = null
            worker?.terminate()
            worker = null
        }
    }
    return {
        build(spec, quality = 'preview', onProgress = null) {
            cancel()
            if (!worker) start()
            const id = ++seq
            return new Promise((resolve, reject) => {
                pending = { id, resolve, reject, onProgress }
                worker.postMessage({ id, spec, quality })
            })
        },
        cancel,
        dispose() { cancel(); worker?.terminate(); worker = null },
    }
}
