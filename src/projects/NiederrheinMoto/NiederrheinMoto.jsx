import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
    LOGO, KONFIGURATOR, KARTE, NEWS_TOP, PHONE, PHONE_HREF, ROUTE_HREF,
    SLIDES, NAV, PROMOS, VEHICLES, FILTERS, SERVICES, WORLD, NEWS, TEAM, FOOTER
} from './data'
import {
    IArrow, IChevDown, IChevLeft, IChevRight, IPhone, IPin, ISun, IMoon, IInsta, IFacebook, IYoutube,
    ISearch, IMenu, IClose, ICalendar, IWrench, ISliders, IKey, IAward, IBack
} from './icons'
import './NiederrheinMoto.css'

// Niederrhein Moto – Redesign-Konzept der Startseite (aus dem Design-Canvas „Niederrhein Moto Redesign“).
// Eine responsive Seite statt drei fester Entwürfe: Desktop ≥ 1100 px, Tablet 700–1099 px, Mobile < 700 px.
// Links ohne echtes Ziel bleiben auf der Seite (Konzept); Telefon und Route führen wirklich weiter.

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap'

// Platzhalter-Link: bleibt auf der Seite (ein "#" würde im Hash-Routing zur Startseite springen)
const stay = (e) => e.preventDefault()
const L = ({ children, ...rest }) => <a href="#niederrhein-moto" onClick={stay} {...rest}>{children}</a>

const SOCIAL = [
    { label: 'Instagram', Icon: IInsta },
    { label: 'Facebook', Icon: IFacebook },
    { label: 'YouTube', Icon: IYoutube }
]

const QUICK = [
    { Icon: ICalendar, title: 'Probefahrt buchen', short: 'Probefahrt', text: 'Wunschmodell wählen, Termin sichern', shortText: 'Termin sichern' },
    { Icon: IWrench, title: 'Werkstatttermin', short: 'Werkstatt', text: 'Zeitnah, ohne wochenlange Wartezeit', shortText: 'Termin anfragen' },
    { Icon: ISliders, title: 'Konfigurator', short: 'Konfigurator', text: 'Deine Traum-Ducati gestalten', shortText: 'Traum-Ducati gestalten' },
    { Icon: IKey, title: 'Motorrad mieten', short: 'Mieten', text: 'Multistrada V2 S ab 189 € / Tag', shortText: 'ab 189 € / Tag' }
]

const STATS = [
    { big: 30, title: 'Jahre Niederrhein Moto', text: '1995 – 2025' },
    { Icon: IAward, title: 'Customer Sales Award 2023', text: 'Für höchste Kundenzufriedenheit' },
    { Icon: IWrench, title: 'Werkstatt für alle Marken', text: 'Modernste Diagnosetechnik und Spezialwerkzeug' },
    { Icon: IPhone, title: 'Direkter Draht', text: 'Keine Warteschleife, kein Callcenter' }
]

const HOURS = [
    ['Mo – Fr', '09:30–12:30 · 13:30–18:00'],
    ['Sa', '10:00–13:00'],
    ['So', 'Geschlossen']
]

// Öffnungsstatus nach Uhrzeit (Europe/Berlin)
function openStatus(now = new Date()) {
    const parts = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now)
    const get = (t) => parts.find((p) => p.type === t)?.value
    const day = get('weekday')
    const min = Number(get('hour')) * 60 + Number(get('minute'))
    const span = (a, b) => min >= a && min < b
    if (day === 'So') return { open: false, label: 'Heute geschlossen', today: 'Geschlossen', hint: 'Montag ab 09:30 Uhr' }
    if (day === 'Sa') {
        return span(600, 780)
            ? { open: true, label: 'Jetzt geöffnet', today: '10:00–13:00', hint: 'bis 13:00 Uhr' }
            : { open: false, label: min < 600 ? 'Öffnet heute' : 'Geschlossen', today: '10:00–13:00', hint: min < 600 ? 'um 10:00 Uhr' : 'Montag ab 09:30 Uhr' }
    }
    const today = '09:30–12:30 · 13:30–18:00'
    if (span(570, 750) || span(810, 1080)) return { open: true, label: 'Jetzt geöffnet', today, hint: 'bis 12:30 und 13:30–18:00 Uhr' }
    if (min < 570) return { open: false, label: 'Öffnet heute', today, hint: 'um 09:30 Uhr' }
    if (span(750, 810)) return { open: false, label: 'Mittagspause', today, hint: 'wieder ab 13:30 Uhr' }
    return { open: false, label: 'Geschlossen', today, hint: day === 'Fr' ? 'Samstag ab 10:00 Uhr' : 'morgen ab 09:30 Uhr' }
}

function useHeadExtras() {
    useEffect(() => {
        const added = []
        const add = (tag, attrs) => {
            const el = document.createElement(tag)
            Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v))
            document.head.appendChild(el)
            added.push(el)
        }
        add('link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' })
        add('link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' })
        add('link', { rel: 'stylesheet', href: FONT_HREF })
        // Konzept, keine offizielle Seite: nicht in Suchmaschinen aufnehmen
        add('meta', { name: 'robots', content: 'noindex, nofollow' })
        const prevBg = document.body.style.background
        return () => {
            added.forEach((el) => el.remove())
            document.body.style.background = prevBg
        }
    }, [])
}

const Rail = ({ className = '', railRef, children }) => (
    <div className={`nm-rail nm-rv-kids ${className}`} ref={railRef}>{children}</div>
)

// Bewegung nur, wenn das System keine reduzierte Bewegung wünscht
const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const canObserve = () => typeof window !== 'undefined' && 'IntersectionObserver' in window

// Inhalte blenden beim Scrollen ein: .nm-rv (Element selbst) bzw. .nm-rv-kids (Kinder nacheinander) bekommen .in.
// Ohne Observer oder bei reduzierter Bewegung bleibt alles sofort sichtbar (Klasse nm-rv-on fehlt dann).
function useReveal(rootRef) {
    const [on] = useState(() => !prefersReduced() && canObserve())
    useEffect(() => {
        const root = rootRef.current
        if (!on || !root) return
        const io = new IntersectionObserver((entries) => {
            entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } })
        }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 })
        root.querySelectorAll('.nm-rv, .nm-rv-kids').forEach((el) => io.observe(el))
        return () => io.disconnect()
    }, [on, rootRef])
    return on
}

// Zahl zählt hoch, sobald sie zur Hälfte sichtbar ist
function CountUp({ to, ms = 1400 }) {
    const ref = useRef(null)
    const [n, setN] = useState(() => (prefersReduced() || !canObserve() ? to : 0))
    useEffect(() => {
        const el = ref.current
        if (!el || prefersReduced() || !canObserve()) return
        let raf = 0
        const io = new IntersectionObserver(([e]) => {
            if (!e.isIntersecting) return
            io.disconnect()
            const t0 = performance.now()
            const tick = (t) => {
                const p = Math.min(1, (t - t0) / ms)
                setN(Math.round(to * (1 - Math.pow(1 - p, 3))))
                if (p < 1) raf = requestAnimationFrame(tick)
            }
            raf = requestAnimationFrame(tick)
        }, { threshold: 0.5 })
        io.observe(el)
        return () => { io.disconnect(); cancelAnimationFrame(raf) }
    }, [to, ms])
    return <><span className="nm-sr">{to}</span><span ref={ref} aria-hidden="true">{n}</span></>
}

export default function NiederrheinMoto({ onBack }) {
    useHeadExtras()
    const [light, setLight] = useState(false)
    const [slide, setSlide] = useState(0)
    const [filter, setFilter] = useState('alle')
    const [menuOpen, setMenuOpen] = useState(false)
    const [openFoot, setOpenFoot] = useState(null)
    const [status, setStatus] = useState(() => openStatus())
    const [zoom, setZoom] = useState(false)       // Ken-Burns startet einen Frame nach dem ersten Bild
    const [past, setPast] = useState(false)       // Hero aus dem Bild → feste Kopfzeile / Mobile-Aktionsleiste
    const [scrolled, setScrolled] = useState(false)
    const promoRail = useRef(null)
    const menuBtn = useRef(null)
    const rootRef = useRef(null)
    const heroRef = useRef(null)
    const reveal = useReveal(rootRef)

    useEffect(() => { window.scrollTo(0, 0) }, [])
    // Hero = Bildschirmhöhe minus Konzept-Hinweis und Topbar (deren Höhe hängt von der Breite ab)
    useLayoutEffect(() => {
        const measure = () => {
            const root = rootRef.current, hero = heroRef.current
            if (root && hero) root.style.setProperty('--nm-top', `${Math.round(hero.getBoundingClientRect().top + window.scrollY)}px`)
        }
        measure()
        window.addEventListener('resize', measure)
        document.fonts?.ready.then(measure)
        return () => window.removeEventListener('resize', measure)
    }, [])
    useEffect(() => {
        let r2 = 0
        const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setZoom(true)) })
        return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2) }
    }, [])
    useEffect(() => {
        let raf = 0
        const check = () => {
            raf = 0
            const hero = heroRef.current
            if (hero) setPast(hero.getBoundingClientRect().bottom < 120)
            setScrolled(window.scrollY > 40)
        }
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(check) }
        onScroll()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', onScroll)
        return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf) }
    }, [])
    useEffect(() => {
        document.body.style.background = light ? '#FFFFFF' : '#0B0B0C'
    }, [light])
    useEffect(() => {
        const t = setInterval(() => setSlide((i) => (i + 1) % SLIDES.length), 6000)
        return () => clearInterval(t)
    }, [slide])
    useEffect(() => {
        const t = setInterval(() => setStatus(openStatus()), 60000)
        return () => clearInterval(t)
    }, [])
    useEffect(() => {
        if (!menuOpen) return
        const onKey = (e) => { if (e.key === 'Escape') { setMenuOpen(false); menuBtn.current?.focus() } }
        document.addEventListener('keydown', onKey)
        document.body.style.overflow = 'hidden'
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
    }, [menuOpen])

    const vehicles = VEHICLES.filter(FILTERS.find((f) => f.id === filter).test)
    const scrollPromos = (dir) => {
        const el = promoRail.current
        if (el) el.scrollBy({ left: dir * (el.clientWidth * 0.8), behavior: 'smooth' })
    }
    const smooth = prefersReduced() ? 'auto' : 'smooth'
    const toTop = (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: smooth }) }
    const scrollDown = () => {
        const hero = heroRef.current
        if (hero) window.scrollTo({ top: hero.getBoundingClientRect().bottom + window.scrollY - 64, behavior: smooth })
    }
    const nav = NAV.map((n) => <L key={n.label} aria-haspopup={n.sub ? 'true' : undefined}>{n.label}{n.sub && <IChevDown style={{ opacity: 0.6 }} />}</L>)

    const themeBtn = (
        <button type="button" className="nm-tgl" onClick={() => setLight((v) => !v)}
            aria-label={light ? 'Zum dunklen Design wechseln' : 'Zum hellen Design wechseln'}>
            {light ? <><IMoon />Dunkel</> : <><ISun />Hell</>}
        </button>
    )

    return (
        <div ref={rootRef} className={`nm${light ? ' lt' : ''}${reveal ? ' nm-rv-on' : ''}`}>
            {/* Konzept-Hinweis (gehört nicht zum Design) */}
            <div className="nm-concept">
                <div className="nm-wrap nm-concept-in">
                    <span><strong>Redesign-Konzept</strong> · keine offizielle Seite von Niederrhein Moto</span>
                    {onBack && <button type="button" onClick={onBack}><IBack />Zur Übersicht</button>}
                </div>
            </div>

            {/* Topbar */}
            <div className="nm-topbar">
                <div className="nm-wrap nm-topbar-in">
                    <div className="nm-status">
                        <span className={`nm-dot${status.open ? '' : ' off'}`} aria-hidden="true" />
                        <span><strong>{status.label}</strong> · {status.hint}</span>
                    </div>
                    <div className="nm-topbar-right">
                        <a className="nm-only-d nm-toplink" href={PHONE_HREF}><IPhone />{PHONE}</a>
                        <a className="nm-only-t nm-toplink nm-strong" href={PHONE_HREF}>{PHONE}</a>
                        <a className="nm-only-d nm-toplink" href={ROUTE_HREF} target="_blank" rel="noreferrer"><IPin />Anfahrt</a>
                        {themeBtn}
                        <span className="nm-only-d nm-vline" aria-hidden="true" />
                        <div className="nm-only-d nm-social-sm">
                            {SOCIAL.map((s) => { const Icon = s.Icon; return <L key={s.label} aria-label={s.label}><Icon /></L> })}
                        </div>
                    </div>
                </div>
            </div>

            {/* Hero */}
            <section ref={heroRef} className="nm-hero nm-ph dk">
                {SLIDES.map((s, i) => (
                    <img key={s.src} src={s.src} alt={s.alt} className={`nm-cover nm-slide${i === slide ? ' on' : ''}${zoom && i === slide ? ' z' : ''}`}
                        style={{ objectPosition: s.pos }} />
                ))}
                <div className="nm-hero-shade" aria-hidden="true" />
                <div className="nm-slides">
                    <span>0{slide + 1} / 0{SLIDES.length}</span>
                    <div>
                        {SLIDES.map((s, i) => (
                            <button key={s.src} type="button" aria-label={`Bild ${i + 1} anzeigen`} aria-current={i === slide}
                                onClick={() => setSlide(i)}><span className={i === slide ? 'on' : ''} /></button>
                        ))}
                    </div>
                </div>

                <header className="nm-header">
                    <div className="nm-wrap nm-header-in">
                        <L className="nm-logo" aria-label="Niederrhein Moto Startseite"><img src={LOGO} alt="Niederrhein Moto" /></L>
                        <nav className="nm-nav nm-only-d" aria-label="Hauptnavigation">{nav}</nav>
                        <div className="nm-header-actions">
                            <button type="button" className="nm-iconbtn nm-only-d" aria-label="Suche"><ISearch /></button>
                            <L className="nm-btn nm-btn-red nm-btn-sm nm-hide-m">Probefahrt buchen</L>
                            <a className="nm-iconbtn nm-only-m" href={PHONE_HREF} aria-label="Anrufen"><IPhone size={18} /></a>
                            <button type="button" ref={menuBtn} className="nm-iconbtn nm-hide-d" aria-label="Menü öffnen"
                                aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><IMenu /></button>
                        </div>
                    </div>
                </header>

                <div className="nm-wrap nm-hero-body">
                    <div className="nm-hero-text">
                        <div className="nm-hero-badge nm-in">
                            <span className="nm-eyebrow nm-badge"><span className="nm-hide-m">Ducati Händler am Niederrhein · 30 Jahre</span><span className="nm-only-m">Ducati Händler · 30 Jahre</span></span>
                        </div>
                        <h1 className="nm-disp nm-h1">
                            <span className="nm-ln"><span>Leidenschaft.</span></span>
                            <span className="nm-ln"><span>Service.</span></span>
                            <span className="nm-ln nm-red"><span>Niederrhein.</span></span>
                        </h1>
                        <p className="nm-lead nm-in" style={{ '--d': '.55s' }}>Neumotorräder, Gebrauchte, Verleih und Werkstatt – alles aus einer Hand. Mit persönlicher Beratung.</p>
                        <div className="nm-hero-ctas nm-in" style={{ '--d': '.7s' }}>
                            <L className="nm-btn nm-btn-red">Probefahrt buchen<IArrow className="nm-hide-m" /></L>
                            <L className="nm-btn nm-btn-ghost"><span className="nm-hide-t">Fahrzeugbestand ansehen</span><span className="nm-only-t">Fahrzeugbestand</span></L>
                        </div>
                    </div>
                    <L className="nm-promo-card nm-only-d nm-in" style={{ '--d': '.85s' }}>
                        <div className="nm-promo-kicker">Ducati Aktionen</div>
                        <div className="nm-disp nm-promo-title">Finanzierung<br />ab 2,99 %</div>
                        <div className="nm-promo-text">Super Angebote ab 99 € / Monat</div>
                        <div className="nm-promo-link">Zu den Aktionen<IArrow size={16} /></div>
                    </L>
                </div>

                <button type="button" className={`nm-hint nm-hide-m${scrolled ? ' off' : ''}`} aria-label="Nach unten scrollen"
                    tabIndex={scrolled ? -1 : 0} onClick={scrollDown}><span /></button>
            </section>

            {/* Feste Kopfzeile, sobald der Hero aus dem Bild ist (Desktop/Tablet) */}
            <div className={`nm-fixbar nm-hide-m${past ? ' in' : ''}`} inert={!past}>
                <div className="nm-wrap nm-fixbar-in">
                    <a className="nm-logo" href="#niederrhein-moto" onClick={toTop} aria-label="Nach oben"><img src={LOGO} alt="Niederrhein Moto" /></a>
                    <nav className="nm-nav nm-only-d" aria-label="Hauptnavigation (fest)">{nav}</nav>
                    <div className="nm-header-actions">
                        <button type="button" className="nm-iconbtn nm-only-d" aria-label="Suche"><ISearch /></button>
                        <L className="nm-btn nm-btn-red nm-btn-sm">Probefahrt buchen</L>
                        <button type="button" className="nm-iconbtn nm-hide-d" aria-label="Menü öffnen"
                            aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><IMenu /></button>
                    </div>
                </div>
            </div>

            {/* Aktionsband (Tablet/Mobile) */}
            <L className="nm-promo-band nm-hide-d">
                <div className="nm-wrap nm-promo-band-in">
                    <div>
                        <div className="nm-promo-kicker">Ducati Aktionen</div>
                        <div className="nm-disp nm-promo-band-title">Finanzierung ab 2,99 %</div>
                        <div className="nm-promo-band-text">Super Angebote ab 99 € / Monat</div>
                    </div>
                    <span className="nm-round" aria-hidden="true"><IArrow /></span>
                </div>
            </L>

            {/* Schnellzugriff */}
            <section className="nm-wrap nm-quick nm-rv-kids">
                {QUICK.map(({ title, short, text, shortText, ...q }) => { const Icon = q.Icon; return (
                    <L key={title} className="nm-tile">
                        <span className="nm-ic"><Icon /></span>
                        <span>
                            <span className="nm-tile-title"><span className="nm-hide-m">{title}</span><span className="nm-only-m">{short}</span></span>
                            <span className="nm-muted nm-tile-text"><span className="nm-hide-m">{text}</span><span className="nm-only-m">{shortText}</span></span>
                        </span>
                    </L>
                ) })}
            </section>

            {/* Aktuelles */}
            <section className="nm-sec">
                <div className="nm-wrap nm-sec-head nm-rv">
                    <div><div className="nm-eyebrow nm-kicker">Aktuelles</div><h2 className="nm-disp nm-h2">Neu bei uns</h2></div>
                    <div className="nm-arrows nm-hide-m">
                        <button type="button" className="nm-iconbtn" aria-label="Zurück" onClick={() => scrollPromos(-1)}><IChevLeft /></button>
                        <button type="button" className="nm-iconbtn" aria-label="Weiter" onClick={() => scrollPromos(1)}><IChevRight /></button>
                    </div>
                </div>
                <Rail className="nm-promos" railRef={promoRail}>
                    {PROMOS.map((p) => (
                        <L key={p.title} className="nm-card nm-promo">
                            <div className="nm-ph nm-promo-img"><img className="nm-cover" src={p.src} alt={p.title} loading="lazy" /></div>
                            <div className="nm-promo-body">
                                <div className="nm-eyebrow">{p.tag}</div>
                                <h3 className="nm-disp nm-promo-h">{p.title}</h3>
                                <div className="nm-promo-foot">
                                    <span className="nm-muted">{p.sub}</span>
                                    <span className="nm-iconbtn nm-only-d" aria-hidden="true"><IArrow /></span>
                                </div>
                            </div>
                        </L>
                    ))}
                </Rail>
            </section>

            {/* Fahrzeugbestand */}
            <section className="nm-sec">
                <div className="nm-wrap nm-sec-head nm-rv">
                    <div><div className="nm-eyebrow nm-kicker">Fahrzeugbestand</div><h2 className="nm-disp nm-h2">Highlights aus dem Bestand</h2></div>
                    <L className="nm-link nm-only-d">Gesamter Fahrzeugbestand<IArrow size={16} /></L>
                </div>
                <Rail className="nm-chips" >
                    {FILTERS.map((f) => (
                        <button key={f.id} type="button" className={`nm-chip${filter === f.id ? ' on' : ''}`}
                            aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
                    ))}
                </Rail>
                <Rail className="nm-vehicles">
                    {vehicles.map((v) => (
                        <L key={v.model} className="nm-card nm-vehicle">
                            <div className="nm-ph nm-vehicle-img">
                                <img className="nm-cover" src={v.src} alt={`Ducati ${v.model}`} loading="lazy" style={{ objectPosition: 'center 60%' }} />
                                {v.isNew && <span className="nm-new">Neu</span>}
                            </div>
                            <div className="nm-vehicle-body">
                                <div className="nm-muted nm-brand">Ducati</div>
                                <h3 className="nm-disp nm-vehicle-h">{v.model}</h3>
                                <dl className="nm-specs">
                                    <div><dt>Kilometer</dt><dd>{v.km}</dd></div>
                                    <div><dt>Erstzulassung</dt><dd>{v.ez}</dd></div>
                                    <div><dt>Leistung</dt><dd>{v.ps}</dd></div>
                                </dl>
                                <div className="nm-price">
                                    <span>{v.price}</span>
                                    <span className="nm-red" aria-hidden="true"><IArrow size={20} /></span>
                                </div>
                            </div>
                        </L>
                    ))}
                </Rail>
                <div className="nm-wrap nm-hide-d nm-after"><L className="nm-btn nm-btn-ghost nm-full">Gesamter Fahrzeugbestand</L></div>
            </section>

            {/* Konfigurator */}
            <section className="nm-sec">
                <div className="nm-wrap">
                    <div className="nm-config nm-rv">
                        <div className="nm-ph nm-config-img"><img className="nm-cover" src={KONFIGURATOR} alt="Ducati Panigale V2 in Seitenansicht" loading="lazy" style={{ objectPosition: '55% 60%' }} /></div>
                        <div className="nm-config-body">
                            <div className="nm-eyebrow nm-kicker">Konfigurator</div>
                            <h2 className="nm-disp nm-config-h">Konfiguriere Deine Ducati</h2>
                            <p className="nm-muted nm-config-p">Tauche ein in die Welt von Ducati. Du hast Deine Traum-Ducati gefunden? Konfiguriere Deine persönliche Ducati und passe sie Deinen individuellen Wünschen an.</p>
                            <div><L className="nm-btn nm-btn-red nm-full-m">Jetzt konfigurieren<IArrow className="nm-hide-m" /></L></div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Laufband mit den Leistungen (Deko, Inhalte stehen unten noch einmal als Links) */}
            <div className="nm-marquee" aria-hidden="true">
                <div className="nm-marquee-track">
                    {[0, 1].map((k) => (
                        <div key={k} className="nm-marquee-set">
                            {SERVICES.map((s, i) => <span key={s} className={i % 2 ? 'o' : undefined}>{s}<i /></span>)}
                        </div>
                    ))}
                </div>
            </div>

            {/* Über uns (immer hell) */}
            <section className="nm-about">
                <div className="nm-wrap">
                    <div className="nm-about-grid nm-rv-kids">
                        <div>
                            <div className="nm-about-kicker">Über uns</div>
                            <h2 className="nm-disp nm-about-h">Kein Callcenter.<br />Direkt zum Experten.</h2>
                            <p className="nm-about-p">Wir stehen für echten Service, persönliche Beratung und Leidenschaft für Motorräder. Bei uns erreichst Du immer direkt einen unserer Experten – und dank flexibler Terminvergabe kommt Dein Motorrad zeitnah in die Werkstatt.</p>
                            <p className="nm-about-p nm-about-p2">Ob Probefahrt, Neufahrzeug, Gebrauchtmotorrad oder Werkstattservice – bei uns bekommst Du alles aus einer Hand. Komm vorbei und werde Teil der Niederrhein Moto-Familie!</p>
                            <L className="nm-btn nm-btn-ink nm-full-m">Mehr über uns<IArrow className="nm-hide-m" /></L>
                        </div>
                        <div className="nm-stats nm-rv-kids">
                            {STATS.map(({ big, title, text, ...st }) => { const Icon = st.Icon; return (
                                <div key={title} className="nm-stat">
                                    {big ? <div className="nm-disp nm-stat-big"><CountUp to={big} /></div> : <div className="nm-stat-ic"><Icon size={44} sw={1.6} /></div>}
                                    <div className="nm-stat-title">{title}</div>
                                    <div className="nm-stat-text nm-hide-m">{text}</div>
                                </div>
                            ) })}
                        </div>
                    </div>
                    <div className="nm-services nm-rv">
                        <h3 className="nm-disp nm-services-h">Unsere Leistungen</h3>
                        <div className="nm-lchips">{SERVICES.map((s) => <L key={s} className="nm-lchip">{s}</L>)}</div>
                    </div>
                </div>
            </section>

            {/* Ducati Welt */}
            <section className="nm-sec">
                <div className="nm-wrap nm-sec-head nm-rv">
                    <div><div className="nm-eyebrow nm-kicker">Ducati Welt</div><h2 className="nm-disp nm-h2">Mehr Ducati</h2></div>
                </div>
                <Rail className="nm-world">
                    {WORLD.map((w) => (
                        <L key={w.title} className="nm-ph nm-world-card">
                            <img className="nm-cover" src={w.src} alt={w.title} loading="lazy" style={{ objectPosition: w.pos }} />
                            <span className="nm-world-shade" aria-hidden="true" />
                            <span className="nm-world-text">
                                <span className="nm-eyebrow">{w.tag}</span>
                                <span className="nm-disp nm-world-h">{w.title}</span>
                            </span>
                        </L>
                    ))}
                </Rail>
            </section>

            {/* News */}
            <section className="nm-sec">
                <div className="nm-wrap nm-sec-head nm-rv">
                    <div><div className="nm-eyebrow nm-kicker">News</div><h2 className="nm-disp nm-h2">Aktuelle Nachrichten</h2></div>
                    <L className="nm-link nm-only-d">Alle News anzeigen<IArrow size={16} /></L>
                </div>
                <div className="nm-wrap nm-news nm-rv-kids">
                    <L className="nm-news-top">
                        <div className="nm-ph nm-news-top-img"><img className="nm-cover" src={NEWS_TOP} alt="Fahrer in Ducati-Bekleidung neben einer roten Panigale V2" loading="lazy" style={{ objectPosition: 'center 40%' }} /></div>
                        <div className="nm-muted nm-news-meta">06.10.2026 · Bekleidung</div>
                        <h3 className="nm-news-top-h">City C3, Strada C4 und Company C4: Ducati präsentiert neue Motorradstiefel für jede Reise und jede Jahreszeit</h3>
                        <p className="nm-muted nm-news-top-p">Die von Held exklusiv für Ducati entwickelten technischen Stiefel …</p>
                    </L>
                    <div>
                        {NEWS.map((n) => (
                            <L key={n.title} className="nm-news-row">
                                <span className="nm-ph nm-news-thumb"><img className="nm-cover" src={n.src} alt="" loading="lazy" /></span>
                                <span className="nm-news-row-text"><span className="nm-muted nm-news-date">{n.date}</span><span className="nm-news-row-h">{n.title}</span></span>
                                <span className="nm-iconbtn nm-hide-m" aria-hidden="true"><IArrow /></span>
                                <span className="nm-red nm-only-m" aria-hidden="true"><IArrow size={20} /></span>
                            </L>
                        ))}
                        <L className="nm-btn nm-btn-ghost nm-full nm-hide-d nm-after-sm">Alle News anzeigen</L>
                    </div>
                </div>
            </section>

            {/* Team */}
            <section className="nm-sec">
                <div className="nm-wrap nm-sec-head nm-rv">
                    <div><div className="nm-eyebrow nm-kicker">Unser Team</div><h2 className="nm-disp nm-h2">Wir sind Niederrhein Moto</h2></div>
                    <a className="nm-btn nm-btn-ghost nm-only-d" href={PHONE_HREF}><IPhone size={18} />{PHONE}</a>
                </div>
                <Rail className="nm-team">
                    {TEAM.map((t) => (
                        <div key={t.name} className="nm-member">
                            <div className="nm-ph nm-member-img"><img className="nm-cover" src={t.src} alt={`${t.name}, ${t.role}`} loading="lazy" style={{ objectPosition: 'center top' }} /></div>
                            <div className="nm-eyebrow nm-member-dept">{t.dept}</div>
                            <div className="nm-member-name">{t.name}</div>
                            <div className="nm-muted nm-member-role">{t.role}</div>
                        </div>
                    ))}
                    <a className="nm-team-cta nm-only-d" href={PHONE_HREF}>
                        <span className="nm-disp">Wir sind<br />für Dich da</span>
                        <span><span className="nm-team-cta-k">Direkt zum Experten</span><span className="nm-team-cta-n">{PHONE}</span></span>
                    </a>
                </Rail>
                <div className="nm-wrap nm-hide-d nm-after"><a className="nm-btn nm-btn-red nm-full" href={PHONE_HREF}>Direkt anrufen: {PHONE}</a></div>
            </section>

            {/* Besuch */}
            <section className="nm-sec">
                <div className="nm-wrap nm-visit nm-rv-kids">
                    <div className="nm-ph nm-map">
                        <img className="nm-cover" src={KARTE} alt="Karte: Niederrhein Moto, Liebigstraße 25, 47608 Geldern" loading="lazy" />
                        <span className="nm-pin" aria-hidden="true">
                            <svg width="40" height="52" viewBox="0 0 40 52"><path d="M20 51C20 51 38 32 38 19A18 18 0 0 0 2 19C2 32 20 51 20 51Z" fill="#CC0000" stroke="#fff" strokeWidth="2" /><circle cx="20" cy="19" r="7" fill="#fff" /></svg>
                        </span>
                    </div>
                    <div className="nm-card nm-visit-card">
                        <div className="nm-eyebrow nm-kicker">Besuch uns</div>
                        <h2 className="nm-disp nm-visit-h">Niederrhein Moto</h2>
                        <div className="nm-muted nm-address">Ulrich Ziehm GmbH<br />Liebigstraße 25, 47608 Geldern</div>
                        <div className="nm-hours">
                            <div><span className="nm-today"><span className={`nm-dot sm${status.open ? '' : ' off'}`} aria-hidden="true" />Heute</span><strong>{status.today}</strong></div>
                            {HOURS.map(([d, h]) => <div key={d}><span className="nm-muted">{d}</span><span>{h}</span></div>)}
                        </div>
                        <div className="nm-visit-ctas">
                            <a className="nm-btn nm-btn-red" href={ROUTE_HREF} target="_blank" rel="noreferrer">Route planen</a>
                            <a className="nm-btn nm-btn-ghost" href={PHONE_HREF}>Anrufen</a>
                        </div>
                    </div>
                </div>
            </section>

            {/* Newsletter */}
            <section className="nm-sec">
                <div className="nm-wrap">
                    <div className="nm-newsletter nm-rv">
                        <div>
                            <h2 className="nm-disp nm-nl-h">Ducati Deutschland Newsletter</h2>
                            <p className="nm-muted nm-nl-p">Melde Dich an, um die neuesten Nachrichten und Updates von Ducati zu erhalten.</p>
                        </div>
                        <form className="nm-nl-form" onSubmit={stay}>
                            <label htmlFor="nm-nl">E-Mail-Adresse</label>
                            <div className="nm-nl-row">
                                <input id="nm-nl" type="email" placeholder="name@beispiel.de" />
                                <button type="submit" className="nm-btn nm-btn-red">Anmelden</button>
                            </div>
                            <span className="nm-muted nm-nl-note">Bitte lies unsere <L>Datenschutzrichtlinie</L>, um mehr über die Datenverarbeitung zu erfahren.</span>
                        </form>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="nm-foot">
                <div className="nm-wrap">
                    <div className="nm-foot-grid">
                        <div className="nm-foot-brand">
                            <div>
                                <img className="nm-foot-logo" src={LOGO} alt="Niederrhein Moto" />
                                <p className="nm-muted nm-foot-addr">Ulrich Ziehm GmbH · Seit 1995<br />Tel. {PHONE}</p>
                            </div>
                            <div className="nm-foot-social">
                                {SOCIAL.map((s) => { const Icon = s.Icon; return <L key={s.label} className="nm-iconbtn" aria-label={s.label}><Icon size={18} /></L> })}
                            </div>
                        </div>
                        {FOOTER.map((col) => (
                            <div key={col.title} className={`nm-foot-col${openFoot === col.title ? ' open' : ''}`}>
                                <span className="nm-foot-h nm-hide-m">{col.title}</span>
                                <button type="button" className="nm-acc nm-only-m" aria-expanded={openFoot === col.title}
                                    onClick={() => setOpenFoot((o) => (o === col.title ? null : col.title))}>
                                    {col.title}<IChevDown size={18} className="nm-acc-ic" />
                                </button>
                                <div className="nm-foot-links">{col.links.map((l) => <L key={l}>{l}</L>)}</div>
                            </div>
                        ))}
                    </div>
                    <div className="nm-foot-bottom">
                        <span className="nm-muted">© 2026 Niederrhein Moto<span className="nm-hide-m"> – Ulrich Ziehm GmbH</span></span>
                        <div><L>Impressum</L><L>Datenschutz</L><L>Cookie-Einstellungen</L></div>
                    </div>
                </div>
            </footer>

            {/* Mobile: feste Aktionsleiste */}
            <div className={`nm-sticky nm-only-m dk${past ? ' in' : ''}`}>
                <a className="nm-btn nm-btn-ghost" href={PHONE_HREF}><IPhone size={18} />Anrufen</a>
                <L className="nm-btn nm-btn-red">Probefahrt buchen</L>
            </div>

            {/* Menü (Tablet/Mobile) */}
            {menuOpen && (
                <div className="nm-menu dk" role="dialog" aria-modal="true" aria-label="Menü">
                    <div className="nm-wrap nm-menu-head">
                        <img src={LOGO} alt="Niederrhein Moto" />
                        <button type="button" className="nm-iconbtn" aria-label="Menü schließen" autoFocus
                            onClick={() => { setMenuOpen(false); menuBtn.current?.focus() }}><IClose /></button>
                    </div>
                    <nav className="nm-wrap nm-menu-nav" aria-label="Hauptnavigation">
                        {NAV.map((n) => <L key={n.label}>{n.label}{n.sub && <IChevRight />}</L>)}
                    </nav>
                    <div className="nm-wrap nm-menu-ctas">
                        <L className="nm-btn nm-btn-red nm-full">Probefahrt buchen</L>
                        <a className="nm-btn nm-btn-ghost nm-full" href={PHONE_HREF}><IPhone size={18} />{PHONE}</a>
                    </div>
                </div>
            )}
        </div>
    )
}
