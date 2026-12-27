// Wochenküche – Zustand, Speichern auf dem Gerät, gemeinsame Küche, Zurück-Geste, Timer
import { Component } from 'react'
import '@fontsource/bricolage-grotesque/700.css'
import '@fontsource/bricolage-grotesque/800.css'
import '@fontsource/figtree/400.css'
import '@fontsource/figtree/600.css'
import '@fontsource/figtree/700.css'
import './Wochenkueche.css'
import { R, todayNo, weekNo } from './data.js'
import { Planner } from './planner.js'
import { viewModel } from './viewModel.js'
import { ring } from './sound.js'
import { SHARED, CODE_LEN, cleanCode, diff, loadCode, loadLocal, loadUi, newCode, pack, rollover, same, saveCode, saveLocal, saveUi, unpack } from './store.js'
import View from './View.jsx'
import Share, { Invite } from './Share.jsx'

const DEPTH = { recipe: 1, cook: 2 }
const depth = (s) => (DEPTH[s.screen] || 0) + (s.sheet || s.ds || s.out ? 1 : 0)

// Am vorgezogenen Einkaufstag (Do/Fr) gleich die kommende Woche zeigen
const startWeek = (s, cur) => {
    const t = todayNo()
    return t >= 0 && s.cfg.shop < 0 && t - cur * 7 >= 7 + s.cfg.shop && !s.okd[cur + 1] ? cur + 1 : cur
}

export default class Kitchen extends Component {
    constructor(props) {
        super(props)
        const cur = weekNo(), data = unpack(loadLocal()), code = loadCode(), ui = loadUi() || {}, join = cleanCode(props.joinCode)
        const keep = R[ui.id] && ui.week >= 0 && ui.week <= cur + 3 && data.plans[ui.week]
        this.state = {
            ...data, screen: 'plan', id: 'dal', from: 'plan', sid: null, step: 0, timer: null, market: 'rewe', week: startWeek(data, cur),
            sheet: null, ds: null, out: null, peek: false, draft: '', routeOpen: false, path: [], seen: {}, undo: null, note: '', filt: '', dev: 'Alle',
            ...(keep ? { screen: ui.screen, id: ui.id, from: ui.from, sid: ui.sid, step: ui.step, week: ui.week } : {}),
            ...(ui.timer ? { timer: ui.timer } : {}), ...(ui.market ? { market: ui.market } : {}),
            code, link: code ? 'wait' : 'off', invite: join.length === CODE_LEN && join !== code ? join : null, busy: false, error: '',
        }
        this.base = null      // zuletzt mit dem Server abgeglichener Stand (nur bei gemeinsamer Küche)
        this.pushed = 0       // eigene Einträge im Browser-Verlauf
        if (!code) Object.assign(this.state, this.prepared(this.state))
    }

    /** Woche wechseln und fehlende Vorschläge ergänzen. Bei gemeinsamer Küche erst, wenn der Serverstand da ist. */
    prepared(s) {
        const cur = weekNo(), k = new Planner(s, cur), roll = rollover(s, cur, (w) => k.stockAt(w), (w) => k.counts(w)), n = { ...s, ...roll }
        return { ...roll, plans: new Planner(n, cur).fill(Math.max(n.week, cur)) }
    }

    componentDidMount() {
        document.body.classList.add('wk-body')
        this.day = todayNo()
        this.tick = setInterval(() => this.onTick(), 500)
        window.addEventListener('popstate', this.onPop)
        document.addEventListener('visibilitychange', this.onVisible)
        if (this.state.code) this.connect(this.state.code)
        this.onVisible()
        this.toToday()
        const d = depth(this.state)
        for (let i = 0; i < d; i++) this.pushHistory()
    }

    componentWillUnmount() {
        document.body.classList.remove('wk-body')
        clearInterval(this.tick)
        clearTimeout(this.wait)
        window.removeEventListener('popstate', this.onPop)
        document.removeEventListener('visibilitychange', this.onVisible)
        this.stop?.()
        this.target = null
        this.lock?.release?.().catch(() => {})
    }

    componentDidUpdate(_, prev) {
        const s = this.state
        if (SHARED.some((k) => s[k] !== prev[k])) {
            const now = pack(s)
            saveLocal(now)
            if (s.code && this.base) {
                const changes = diff(this.base, now)
                this.base = now
                if (changes.length) this.cloud.then((c) => c.push(s.code, changes)).catch((e) => this.onCloudError(e))
            }
        }
        if (['screen', 'id', 'from', 'sid', 'step', 'week', 'timer', 'market'].some((k) => s[k] !== prev[k])) {
            saveUi({ screen: s.screen, id: s.id, from: s.from, sid: s.sid, step: s.step, week: s.week, timer: s.timer, market: s.market })
        }
        if (s.screen !== prev.screen) { this.onVisible(); if (s.screen === 'plan') this.toToday() }
        this.syncHistory(depth(prev), depth(s))
    }

    // ---- Zurück-Geste: Rezept, Kochmodus und Blätter liegen als Einträge im Verlauf
    pushHistory() { window.history.pushState({ wk: true }, ''); this.pushed++ }
    syncHistory(was, now) {
        if (this.popping) { this.popping = false; return }
        for (let i = was; i < now; i++) this.pushHistory()
        const back = Math.min(was - now, this.pushed)
        if (back > 0) { this.pushed -= back; this.ignore = true; window.history.go(-back) }
    }
    onPop = () => {
        if (this.ignore) { this.ignore = false; return }
        if (!this.pushed) return
        this.pushed--
        const s = this.state
        const to = s.sheet || s.ds || s.out ? { sheet: null, ds: null, out: null } : s.screen === 'cook' ? { screen: 'recipe' } : s.screen === 'recipe' ? { screen: s.from } : null
        if (to) { this.popping = true; this.setState(to) }
    }

    // ---- Uhr: Timer läuft gegen einen festen Endzeitpunkt; nach Mitternacht neu rechnen
    onTick() {
        const t = this.state.timer
        if (t && t.end) {
            const left = Math.max(0, Math.round((t.end - Date.now()) / 1000))
            if (left !== t.left || !left) this.setState({ timer: { ...t, left, end: left ? t.end : null, done: !left } })
            if (!left) { this.rings = 0; ring() }
        } else if (t && t.done && this.rings < 20 && Date.now() - (this.rang || 0) > 2500) { this.rang = Date.now(); this.rings++; ring() }
        if (this.day !== todayNo()) { this.day = todayNo(); this.setState((s) => ({ ...(s.link === 'wait' ? {} : this.prepared(s)), week: startWeek(s, weekNo()) })) }
    }
    // Bildschirm bleibt beim Kochen und im Laden an
    onVisible = () => {
        const want = document.visibilityState === 'visible' && (this.state.screen === 'cook' || (this.state.screen === 'shop' && !this.state.okd[this.state.week]))
        if (!want) { this.lock?.release?.().catch(() => {}); this.lock = null; return }
        if (!this.lock || this.lock.released) navigator.wakeLock?.request('screen').then((l) => { this.lock = l }).catch(() => {})
    }
    toToday() { document.querySelector('.wk-app [data-today]')?.scrollIntoView({ block: 'center' }) }

    // ---- Gemeinsame Küche
    connect(code) {
        this.stop?.()
        this.base = null
        this.target = code   // sofort gültig, setState greift erst später
        this.setState({ code, link: 'wait', error: '' })
        saveCode(code)
        this.cloud = import('./cloud.js')
        clearTimeout(this.wait)
        // Kein Netz: nach 4 s mit dem Stand auf dem Gerät weitermachen
        this.wait = setTimeout(() => this.setState((s) => s.link === 'wait' ? { link: 'offline', ...this.prepared(s) } : null), 4000)
        this.cloud.then((c) => {
            if (this.target !== code) return
            this.stop = c.watch(code, (data, server) => this.onRemote(data, server), (e) => this.onCloudError(e))
        }).catch((e) => this.onCloudError(e))
    }
    onRemote(data, server) {
        const remote = unpack(data), packed = pack(remote)
        this.base = packed
        this.setState((s) => {
            const next = same(pack(s), packed) ? {} : remote
            if (!server) return next
            return { ...next, ...this.prepared({ ...s, ...next }), link: 'on', error: '' }
        })
        if (server) clearTimeout(this.wait)
    }
    onCloudError(e) {
        clearTimeout(this.wait)
        const text = e?.code === 'gone' ? 'Diese gemeinsame Küche gibt es nicht mehr.' : e?.code === 'permission-denied' ? 'Die gemeinsame Küche ist noch nicht freigeschaltet.' : 'Keine Verbindung. Dein Stand bleibt auf diesem Handy.'
        this.setState((s) => ({ link: 'offline', error: text, busy: false, ...(s.link === 'wait' ? this.prepared(s) : {}) }))
    }
    start = async () => {
        this.setState({ busy: true, error: '' })
        const code = newCode()
        try {
            await (await import('./cloud.js')).create(code, pack(this.state))
            this.setState({ busy: false })
            this.connect(code)
        } catch (e) { this.onCloudError(e); this.setState({ link: 'off' }) }
    }
    join = async (text) => {
        const code = cleanCode(text)
        if (code.length !== CODE_LEN) { this.setState({ error: `Der Code hat ${CODE_LEN} Zeichen.` }); return }
        this.setState({ busy: true, error: '' })
        try {
            if (await (await import('./cloud.js')).exists(code)) { this.setState({ busy: false, invite: null }); this.connect(code) }
            else this.setState({ busy: false, error: 'Diesen Code gibt es nicht.' })
        } catch (e) { this.onCloudError(e); this.setState((s) => ({ link: s.code ? s.link : 'off' })) }
    }
    leave = () => { this.stop?.(); this.stop = null; this.base = null; this.target = null; saveCode(null); clearTimeout(this.wait); this.setState((s) => ({ code: null, link: 'off', error: '', ...this.prepared(s) })) }

    render() {
        const s = this.state
        if (s.link === 'wait' && !s.plans[s.week]) return <div className="wk-app"><p style={{ margin: 'auto' }}>Gemeinsame Küche lädt …</p></div>
        return (
            <>
            <View v={viewModel(this)}>
                <Share code={s.code} link={s.link} busy={s.busy} error={s.error} onStart={this.start} onJoin={this.join} onLeave={this.leave} />
                <button type="button" onClick={this.props.onBack} style={{ width: '100%', height: 50, marginTop: 8, border: 0, background: 'transparent', color: '#16261F', font: 'inherit', fontSize: 15, fontWeight: 700 }}>Zurück zu den Party Games</button>
            </View>
            {s.invite && <div className="wk-app" style={{ background: 'transparent' }}><Invite code={s.invite} busy={s.busy} error={s.error} onJoin={this.join} onClose={() => this.setState({ invite: null, error: '' })} /></div>}
            </>
        )
    }
}
