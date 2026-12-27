import { useState, useEffect } from 'react'
import { logEvent } from './firebase.js'
import ProjectHub from './components/ProjectHub'
import HitzkopfGame from './projects/Hitzkopf/HitzkopfGame'
import MusicVoter from './projects/MusicVoter/MusicVoter'
import QuizGame from './projects/QuizGame/QuizGame'
import SecondSound from './projects/SecondSound/SecondSound'
import LiveBoard from './projects/MusicVoter/LiveBoard'
import Amplify2 from './projects/Amplify2/Amplify2'
import LiveBoard2 from './projects/Amplify2/LiveBoard'
import IdentifyStudio from './projects/IdentifyStudio/IdentifyStudio'
import Testify from './projects/Testify/Testify'
import TimeRun from './projects/TimeRun/TimeRun'
import NiederrheinMoto from './projects/NiederrheinMoto/NiederrheinMoto'
import BeamerBrawlers from './projects/BeamerBrawlers/BeamerBrawlers'
import Generator3D from './projects/Generator3D/Generator3D'
import UgaUga from './projects/UgaUga/UgaUga'
import Wochenkueche from './projects/Wochenkueche/Wochenkueche'
import { lobbyCollection as testifyCollection } from './projects/Testify/store'
import { getApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { getFirestore, doc, getDoc } from 'firebase/firestore'
import './App.css'

const PROJECT_META = {
    hitzkopf:    { title: 'Hitzkopf',    emoji: '🔥' },
    musicvoter:  { title: 'Amplify 1.0', emoji: '🎵' },
    amplify2:    { title: 'Amplify', emoji: '🎵' },
    quizroyale:  { title: 'Quiz Royale', emoji: '🧠' },
    secondsound: { title: 'Identify',    emoji: '🎧' },
    live:        { title: 'Amplify 1.0 Live', emoji: '📺' },
    live2:       { title: 'Amplify Live', emoji: '📺' },
    studio:      { title: 'Identify Studio', emoji: '🎛️' },
    testify:     { title: 'Testify', emoji: '🧩' },
    timerun:     { title: 'Ages Up', emoji: '🧬' },
    niederrheinmoto: { title: 'Niederrhein Moto – Redesign-Konzept', emoji: '🏍️' },
    beamerbrawlers: { title: 'Beamer Brawlers', emoji: '🥊' },
    brawler: { title: 'Beamer Brawlers', emoji: '🎮' },
    bbbeamer: { title: 'Beamer Brawlers – Beamer', emoji: '🥊' },
    bbregie: { title: 'Beamer Brawlers – Regie', emoji: '🎬' },
    bbcheck: { title: 'Beamer Brawlers – Beamer-Test', emoji: '🔧' },
    generator3d: { title: '3D-Generator', emoji: '🪞' },
    ugauga: { title: 'Kurz & Knapp', emoji: '⚡' },
    wochenkueche: { title: 'Wochenküche', emoji: '🍲' },
}

const setPageMeta = (projectId) => {
    const meta = projectId ? PROJECT_META[projectId] : { title: 'Party Games', emoji: '🔥' }
    if (!meta) return
    document.title = meta.title
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    ctx.font = '52px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(meta.emoji, 32, 36)
    let link = document.querySelector("link[rel~='icon']")
    if (!link) {
        link = document.createElement('link')
        link.rel = 'icon'
        document.head.appendChild(link)
    }
    link.href = canvas.toDataURL()
}

// Hash → projectId Mapping (shareable deep-links)
const HASH_MAP = {
    songraten: 'secondsound',  // alter Link, führt weiter zu Identify
    amplify:   'musicvoter',
    hitzkopf:  'hitzkopf',
    quizroyale:'quizroyale',
    live:      'live',         // #live/RAUMCODE – Live-Board einer Amplify-Playlist
    amplify2:  'amplify2',     // Amplify 2.0 (Weiterentwicklung; 1.0 bleibt als Backup)
    live2:     'live2',        // #live2/RAUMCODE – Live-Board 2.0
    studio:    'studio',       // #studio – Identify Studio (Listen pflegen, nur für den Betreiber, nicht auf der Startseite)
    testify:   'testify',      // #testify/RAUMCODE – Testify (Wie gut kennt ihr euch?)
    timerun:   'timerun',      // #timerun – Ages Up (Code-Name TimeRun), #timerun/debug mit FPS-Anzeige
    'niederrhein-moto': 'niederrheinmoto', // #niederrhein-moto – Redesign-Konzept der Niederrhein-Moto-Startseite (Kachel „Designs“)
    'beamer-brawlers': 'beamerbrawlers', // #beamer-brawlers – Auswahl Beamer / Regie / Mitspielen
    'bb-beamer': 'bbbeamer',   // #bb-beamer – Beamer-Ansicht (Raum, Spiel, QR-Code)
    'bb-regie':  'bbregie',    // #bb-regie/CODE – Regie (Host): Start-QR am Beamer führt hierher
    'bb-check':  'bbcheck',    // #bb-check – Beamer-Test (Browser, WebRTC, Bildrate, Ton)
    brawler:   'brawler',      // #brawler/RAUMCODE – Handy-Controller für Beamer Brawlers
    '3d-generator': 'generator3d', // #3d-generator – halbe Objekte für den Spiegel als Druckdatei (Kachel „Tools“)
    wochenkueche: 'wochenkueche', // #wochenkueche – Wochenplan, Einkaufsliste, Rezepte (Kachel „Tools“); #wochenkueche/CODE = gemeinsame Küche
    'uga-uga': 'ugauga',       // alter Link #uga-uga (früherer Name UGA UGA) geht weiter
    'kurz-knapp': 'ugauga',    // #kurz-knapp – Kurz & Knapp (Begriffe in Ein-Silben-Wörtern erklären, ein Handy); steht nach #uga-uga, damit die Adresse so lautet
    identify:  'secondsound',  // Identify (früher „Song raten“) – steht zuletzt, damit die Adresse #identify lautet
}
const ID_TO_HASH = Object.fromEntries(Object.entries(HASH_MAP).map(([h, id]) => [id, h]))

// Hash "#amplify/ABC123" → Projekt + Zusatz (Raumcode)
function parseHash() {
    const [name, param] = window.location.hash.replace('#', '').split('/')
    return { project: HASH_MAP[name.toLowerCase()] ?? null, param: param ? param.toUpperCase() : null }
}

// Zu welchem Spiel gehört ein Raumcode? (anonymer Login nötig zum Lesen)
async function gameForCode(code) {
    try {
        const app = getApp()
        const auth = getAuth(app)
        await auth.authStateReady()
        if (!auth.currentUser) await signInAnonymously(auth)
        const db = getFirestore(app)
        if ((await getDoc(doc(db, 'amplify2Lobbies', code))).exists()) return 'amplify2'
        if (/^[A-Z0-9]{6}$/.test(code) && (await getDoc(doc(db, testifyCollection(), code))).exists()) return 'testify'
    } catch { /* dann Amplify – zeigt selbst, wenn es den Code nicht gibt */ }
    return 'amplify2'
}

function getInitialProject() {
    const params = new URLSearchParams(window.location.search)
    if (params.get('code')) {
        const returnTo = sessionStorage.getItem('spotify_return_to')
        return returnTo || 'musicvoter'
    }
    return parseHash().project
}

function App() {
    const [currentProject, setCurrentProject] = useState(getInitialProject)
    const [hashParam, setHashParam] = useState(() => parseHash().param)   // nur beim ersten Laden (Beitritts-/Board-Link)

    // URL-Hash und Tab-Meta synchron halten
    useEffect(() => {
        const hash = currentProject ? ID_TO_HASH[currentProject] : null
        const current = parseHash()
        // Raumcode im Hash behalten, solange das Projekt gleich bleibt (#live/ABC123)
        if (!(hash && current.project === currentProject && current.param)) {
            window.location.hash = hash ? `#${hash}` : ''
        }
        setPageMeta(currentProject)
    }, [currentProject])

    const handleSelectProject = (projectId) => {
        logEvent('open_project', { project: projectId })
        setCurrentProject(projectId)
    }
    // Raumcode/QR auf der Startseite → das Spiel mit diesem Code öffnen (wie ein Einladungslink).
    // Erst Amplify, dann Testify; gibt es keins von beiden, zeigt Amplify „gibt es nicht“.
    const handleJoinCode = async (code, game = null) => {
        const project = game || await gameForCode(code)
        logEvent('open_project', { project, via: 'code' })
        setHashParam(code)
        setCurrentProject(project)
    }
    const handleBackToHub = () => {
        setHashParam(null)
        setCurrentProject(null)
    }

    return (
        <div className="App">
            {!currentProject && (
                <ProjectHub onSelectProject={handleSelectProject} onJoinCode={handleJoinCode} />
            )}
            
            {currentProject === 'hitzkopf' && (
                <HitzkopfGame onBack={handleBackToHub} />
            )}
            
            {currentProject === 'musicvoter' && (
                <MusicVoter onBack={handleBackToHub} joinCode={hashParam} />
            )}

            {currentProject === 'quizroyale' && (
                <QuizGame onBack={handleBackToHub} />
            )}

            {currentProject === 'live' && (
                <LiveBoard roomCode={hashParam} onBack={handleBackToHub} />
            )}

            {currentProject === 'amplify2' && (
                <Amplify2 onBack={handleBackToHub} joinCode={hashParam} />
            )}

            {currentProject === 'live2' && (
                <LiveBoard2 roomCode={hashParam} onBack={handleBackToHub} />
            )}

            {currentProject === 'studio' && (
                <IdentifyStudio onBack={handleBackToHub} />
            )}

            {currentProject === 'secondsound' && (
                <SecondSound onBack={handleBackToHub} />
            )}

            {currentProject === 'testify' && (
                <Testify onBack={handleBackToHub} joinCode={hashParam} />
            )}

            {currentProject === 'timerun' && (
                <TimeRun onBack={handleBackToHub} param={hashParam} />
            )}

            {currentProject === 'generator3d' && (
                <Generator3D onBack={handleBackToHub} />
            )}

            {currentProject === 'ugauga' && (
                <UgaUga onBack={handleBackToHub} />
            )}

            {currentProject === 'wochenkueche' && (
                <Wochenkueche onBack={handleBackToHub} joinCode={hashParam} />
            )}

            {currentProject === 'niederrheinmoto' && (
                <NiederrheinMoto onBack={handleBackToHub} />
            )}

            {['beamerbrawlers', 'bbbeamer', 'bbregie', 'bbcheck', 'brawler'].includes(currentProject) && (
                <BeamerBrawlers
                    key={currentProject}
                    onBack={handleBackToHub}
                    onNavigate={handleSelectProject}
                    onJoinCode={handleJoinCode}
                    mode={{ beamerbrawlers: 'menu', bbbeamer: 'display', bbregie: 'regie', bbcheck: 'check', brawler: 'play' }[currentProject]}
                    code={hashParam}
                />
            )}
        </div>
    )
}

export default App
