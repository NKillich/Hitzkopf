// Inhalte der Startseite – übernommen aus dem Design „Niederrhein Moto Redesign“ (Desktop/Tablet/Mobile).
const img = (name) => `${import.meta.env.BASE_URL}niederrhein-moto/${name}`

export const LOGO = img('logo.png')
export const KONFIGURATOR = img('konfigurator.jpg')
export const KARTE = img('karte.jpg')
export const NEWS_TOP = img('news-stiefel.jpg')

export const PHONE = '02831 / 949 99'
export const PHONE_HREF = 'tel:+49283194999'
export const ROUTE_HREF = 'https://www.google.com/maps/dir/?api=1&destination=Liebigstra%C3%9Fe+25%2C+47608+Geldern'

export const SLIDES = [
    { src: img('hero-showroom.jpg'), alt: 'Showroom von Niederrhein Moto mit Ducati-Modellen', pos: 'center' },
    { src: img('hero-showroom-2.jpg'), alt: 'Showroom mit Ducati Monster, Hypermotard und Multistrada', pos: 'center' },
    { src: img('hero-aussen.jpg'), alt: 'Außenansicht von Niederrhein Moto', pos: 'center 60%' }
]

export const NAV = [
    { label: 'Modelle', sub: true },
    { label: 'Fahrzeugbestand' },
    { label: 'Service', sub: true },
    { label: 'Shop', sub: true },
    { label: 'Unternehmen', sub: true }
]

export const PROMOS = [
    { tag: 'Ducati Modelle', src: img('promo-desertx.jpg'), title: 'Ducati DesertX', sub: 'Jetzt bei uns erleben' },
    { tag: 'Verleih', src: img('promo-multistrada.jpg'), title: 'Multistrada V2 S', sub: 'ab 189 € / Tag' },
    { tag: 'Service', src: img('promo-werkstatt.jpg'), title: 'Werkstattservice', sub: 'auf höchstem Niveau' }
]

export const VEHICLES = [
    { model: 'Panigale V2 MM93', src: img('bike-panigale-v2-mm93.jpg'), km: '–', ez: '2026', ps: '120 PS', price: '22.290 €', isNew: true },
    { model: 'Panigale V4 S Corse', src: img('bike-panigale-v4s-corse.jpg'), km: '–', ez: '2026', ps: '216 PS', price: '37.290 €', isNew: true },
    { model: 'Streetfighter V4', src: img('bike-streetfighter-v4.jpg'), km: '11.638 km', ez: '2023', ps: '208 PS', price: '18.990 €', isNew: false },
    { model: 'XDiavel V4', src: img('bike-xdiavel-v4.jpg'), km: '414 km', ez: '2025', ps: '169 PS', price: '26.149 €', isNew: false },
    { model: 'Panigale V2 S', src: img('bike-panigale-v2s.jpg'), km: '1.017 km', ez: '2025', ps: '120 PS', price: '17.290 €', isNew: false }
]

// Filter-Chips im Fahrzeugbestand
export const FILTERS = [
    { id: 'alle', label: 'Alle', test: () => true },
    { id: 'neu', label: 'Neufahrzeuge', test: (v) => v.isNew },
    { id: 'gebraucht', label: 'Gebraucht', test: (v) => !v.isNew },
    { id: 'panigale', label: 'Panigale', test: (v) => v.model.includes('Panigale') },
    { id: 'streetfighter', label: 'Streetfighter', test: (v) => v.model.includes('Streetfighter') },
    { id: 'diavel', label: 'Diavel', test: (v) => v.model.includes('Diavel') }
]

export const SERVICES = ['Neumotorräder', 'Gebrauchtmotorräder', 'Motorradverleih', 'Finanzierung', 'Werkstatt', 'TÜV', 'Prüfstelle', 'Reifenservice', 'Tuning', 'Ersatzteile', 'Racing-Teile', 'Zubehör', 'Sport- und Freizeitbekleidung']

export const WORLD = [
    { tag: 'Ducati100', src: img('welt-ducati100.jpg'), pos: 'center top', title: 'Der Start einer besonderen Feier' },
    { tag: 'Service', src: img('welt-ersatzteile.jpg'), pos: '55% center', title: 'Originalersatzteile von Ducati' },
    { tag: 'MyDucati App', src: img('welt-app.jpg'), pos: 'center top', title: 'Deine Ducati Welt im Web und als App' },
    { tag: 'Social Media', src: img('welt-instagram.jpg'), pos: '72% center', title: 'Folge uns auf Instagram' }
]

export const NEWS = [
    { date: '05.10.2026', title: 'Lukas Tulovic holt mit Ducati den Titel in der Euro Moto!', src: img('news-tulovic.jpg') },
    { date: '27.09.2026', title: 'Nicolò Bulega und Ducati sind Superbike-Weltmeister 2026!', src: img('news-bulega.jpg') },
    { date: '21.09.2026', title: 'Zwei Podestplätze bei der Euro Moto am Nürburgring: Tulovic und Ducati auf Titelkurs!', src: img('news-nuerburgring.jpg') },
    { date: '21.09.2026', title: 'Ducati DesertX überzeugt im Motorrad-Vergleichstest', src: img('news-desertx.jpg') }
]

export const TEAM = [
    { name: 'Uli', dept: 'Werkstatt', role: 'Kfz-Mechanikermeister', src: img('team-uli.jpg') },
    { name: 'Cornelia', dept: 'Büro', role: 'Bürokauffrau', src: img('team-cornelia.jpg') },
    { name: 'Sebastian', dept: 'Verkauf', role: 'Neu- und Gebrauchtfahrzeuge', src: img('team-sebastian.jpg') },
    { name: 'Daniela', dept: 'Büro', role: 'Kaufmännische Angestellte', src: img('team-daniela.jpg') },
    { name: 'Franz', dept: 'Werkstatt', role: 'Kfz-Mechanikermeister & Servicetechniker', src: img('team-franz.jpg') },
    { name: 'Frank', dept: 'Werkstatt', role: 'Werkstatt', src: img('team-frank.jpg') },
    { name: 'Antonio (Toni)', dept: 'Werkstatt', role: 'Werkstatt', src: img('team-toni.jpg') },
    { name: 'Lea', dept: 'Werkstatt', role: 'Werkstatt', src: img('team-lea.jpg') },
    { name: 'Ole & Ida', dept: 'Kundenbetreuung', role: 'Kundenbetreuung', src: img('team-ole-ida.jpg') }
]

export const FOOTER = [
    { title: 'Fahrzeuge', links: ['Ducati Modelle', 'Fahrzeugbestand', 'Gebrauchtmotorräder', 'Motorradverleih', 'Konfigurator'] },
    { title: 'Service', links: ['Werkstatt', 'TÜV & Prüfstelle', 'Reifenservice', 'Ersatzteile', 'Finanzierung'] },
    { title: 'Shop', links: ['Bekleidung', 'Zubehör', 'Racing-Teile', 'Tuning'] },
    { title: 'Unternehmen', links: ['Über uns', 'Team', 'News', 'Erlebnis'] }
]
