# Hitzkopf – Party Games







React + Vite, Firebase (anonymer Login + Firestore), Spotify Web API, veröffentlicht über GitHub Pages



(`https://nkillich.github.io/Hitzkopf/`, Pfad `/Hitzkopf/`). Nach jedem Merge auf `main` baut GitHub Actions



die Seite neu (1–2 Minuten).







Projekte unter `src/projects/`: `Hitzkopf`, `QuizGame`, `SecondSound` (= **Identify**, früher „Song raten“),



`MusicVoter` (= Amplify 1.0), `Amplify2` (= **Amplify**, intern „Amplify 2.0“), `Testify`, `TimeRun` (= **Ages Up**). Ordner- und Code-Namen bleiben so.

`NiederrheinMoto` (Kachel-Gruppe „Designs“, `#niederrhein-moto`) ist kein Spiel, sondern ein Redesign-Konzept der Startseite von Niederrhein Moto,
nachgebaut aus dem Design-Canvas „Niederrhein Moto Redesign“: eine responsive Seite (Desktop ≥ 1100 px, Tablet 700–1099, Mobile < 700),
Styles nur unter `.nm` in `NiederrheinMoto.css` (neutralisiert die globalen button/input/h1-Stile), Bilder in `public/niederrhein-moto/`.
Oben steht der Hinweis „Redesign-Konzept – keine offizielle Seite“, die Seite setzt `noindex`.
Hero = genau erster Bildschirm (`100svh` minus Hinweis + Topbar, per JS als `--nm-top` gemessen; Schrift skaliert mit vh).
Effekte: Ken-Burns + Fortschrittsbalken im Hero, Zeilen-Einstieg, Einblenden beim Scrollen (`.nm-rv`/`.nm-rv-kids`, per
`translate`-Animation, damit Hover-`transform` frei bleibt), Zähler, Laufband, feste Kopfzeile nach dem Hero (nicht mobil),
Mobile-Aktionsleiste erst nach dem Hero; alles aus bei „reduzierter Bewegung“.



Startseite: `src/components/ProjectHub.jsx` (Raumcode/QR → erst Amplify, dann Testify; Spiele-Liste, Zahnrad = Hell/Dunkel),



Routing per Hash in `src/App.jsx` (`#identify`, alter Link `#songraten` geht weiter).



**Schwerpunkt: Amplify und Identify.** Hitzkopf ist auf Eis – keine Updates nötig, auch wenn es nicht mehr läuft.



Identify hat zwei Modi (Seite „Spiel einrichten“): **Quick** (nur Schnipsel + Erraten/Nicht erraten) und **Pro**



(zusätzlich Bonus-Tipp Interpret/Titel/Jahr); Joker in beiden. Logik ohne React in `SecondSound/songGuess.js`.







### Identify: Gastmodus (ohne Login, für alle)



- „Als Gast spielen“ auf der Identify-Startseite: statt Spotify-Playlists die **kuratierten Listen** aus Firestore



  (`identifyIndex/main` + `identifyLists/<id>`, `SecondSound/listStore.js`; lesen darf jeder) – Rückfall auf die Dateien in



  `public/identify/lists/`, solange dort nichts liegt. Ton = **Apples freie 30-s-Hörproben** (iTunes-Suche, CORS erlaubt,



  kein Schlüssel). Spieler brauchen kein Konto; Spotify-Modus bleibt unverändert für freigeschaltete Konten.



- Player: `src/services/appleClipPlayer.js` – gleiche Befehle wie `clipPlayerCore.js` (startNew/replay/resumeTo/extendTo),



  der Spielbildschirm wählt per `guestRef` den Player. Kein Einsetzpunkt (Hörprobe ist fest), Statistik nur auf dem Gerät.



- Pro-Vorschläge im Gastmodus über Apple (`SecondSound/guestMusic.js`), nicht über die Spotify-ID (die bleibt für Amplify frei).



  Apple sucht nur ganze Wörter → mit Interpret werden dessen Songs einmal geholt und lokal gefiltert.



- Auswahl „Musik wählen“ (nur Gastmodus): Suche, Kategorie-Chips, Gruppen je Kategorie (`SecondSound/listTiles.js`:



  Jahrzehnte → Genres → Best of → Party-Mixe → weitere alphabetisch → „Weitere“ ohne Kategorie). Kategorie und Kachel



  (`category`, `badge` = Kürzel/Emoji, max. 4 Zeichen) trägt der User pro Liste im Studio ein; Kachelfarbe kommt fest aus dem Namen.



- **Identify Studio** (`#studio`, nicht auf der Startseite, `src/projects/IdentifyStudio/`): Der User pflegt die Listen



  selbst – anlegen, umbenennen, **CSV von exportify.net hochladen** (Hauptweg: Titel/Interpret/Album/Länge stehen drin,



  **keine Spotify-Anfrage** → kein Kontingent), einzelne Spotify-Links (1 Anfrage/Song über die App-ID, gebremst 1,5 s,



  bei langer 429-Sperre sofort Abbruch mit Uhrzeit) – Zuordnung zu Apple im Browser (`SecondSound/appleMatch.js`),



  Songs löschen, nicht gefundene von Hand bei Apple suchen, „Andere Version“ pro Song, „Versionen prüfen“ pro Liste, Liste löschen.



  **Warteschlange** (`IdentifyStudio/useImportQueue.js`, `QueuePanel.jsx`): mehrere CSV-Dateien auf einmal (auch nachreichen),



  Abarbeitung nacheinander im Hintergrund der Studio-Seite; Liste = Dateiname, gleicher Name → Liste wird ergänzt; Stand im



  localStorage (`identify_studio_queue_v1`) → nach Neuladen geht es weiter. Die Liste, die gerade befüllt wird, ist im Editor



  gesperrt; arbeitet der Editor selbst an einer Liste (Links/Versionen prüfen), wartet die Warteschlange für diese Liste.



  Zuordnung: gleicher Titel + Interpret; Varianten (Live, Instrumental, Remix, Acoustic, Karaoke …) nur, wenn der Spotify-Song



  selbst eine ist; Original-Album vor Single/Deluxe/Jubiläum/Best-of – **immer**, auch wenn Spotify selbst eine Sonderausgabe



  nennt (Spotify: „Hybrid Theory (Bonus Edition)“); bei Gleichstand ältere Apple-ID. Apples **Suche** ist



  lückenhaft (z. B. „Collision Course“, „From Zero“ fehlen), per ID ist aber alles abrufbar → zweiter Weg:



  Künstler-ID (musicArtist-Suche) → `lookup?id=…&entity=album` (alle Alben) → Album mit dem Spotify-Namen (Kern ohne



  „- EP“/„(Deluxe)“), sonst Original-Alben aus dem Erscheinungsjahr (Spotify nennt oft die Single) → Songliste. Künstler/Alben/Songlisten werden pro Lauf gemerkt. Notfalls Apple-Music-Link (Album/Song)



  ins Suchfeld des Studios einfügen; bei Album-Links gibt es „Alle übernehmen“. Google-Login über eine **eigene Firebase-Instanz**



  („studio“), damit der anonyme Login der Spiele (Amplify-Host!) unberührt bleibt. Schreiben nur, wenn die UID in



  `isStudioAdmin()` in `firestore.rules` steht (UID statt E-Mail, weil die Regeln öffentlich im Repo liegen).



- Alternativ per Skript (große Mengen am PC, schreibt nur Dateien):



  Links in `scripts/identify-lists/<id>.txt` speichern, dann `node scripts/identify-list.mjs <id> "<Name>" <emoji> scripts/identify-lists/<id>.txt`.



  Das Skript fragt Spotify einmalig pro Song (App-Token), sucht bei Apple (ca. 20 Suchen/Minute → 400 Songs ≈ 25 Min.,



  im Hintergrund laufen lassen) und schreibt Liste, Verzeichnis und Bericht (`<id>.report.txt`: nicht gefunden/unsicher).



  Gespeichert werden nur Apple-Daten (ID, Titel, Interpret, Jahr, Cover, Hörprobe-Adresse), keine Spotify-Daten.







### Testify („Wie gut kennt ihr euch?“, `#testify/CODE`)



- Genau 2 Handys. Pro Frage: eigene Antwort (danach gesperrt) → Tipp für den anderen → warten → Countdown → Aufdeckung →



  beide „Weiter“. Fragetypen Eins aus 4 / Dies oder das (beides auf einem Bildschirm) / Skala 1–5 (1 daneben = „knapp“, ½ Punkt).



  Ergebnis „X kennt Y zu …“ bereinigt um Zufallstreffer. „Nochmal“: Host stellt neu ein, Gast bestätigt „Nochmal spielen“.



- Design nach `testify_screendesigns.pdf` (Akzent Lila `#C791FF`), Aufbau Start/Erstellen/Beitreten wie Amplify (Tier-Karussell geteilt).



- Feste Fragen in `Testify/questions.js` (Rückfall für KI-Fragen), sortiert nach **Themen** (`CATEGORIES`, Chips in „Spiel einrichten“,



  mehrere wählbar, u. a. „Freundeskreis“ und „Paar & Liebe“ – kein Freunde/Paar-Set mehr). Jede Frage nennt eindeutig, um wen es geht:



  `own` = „Hast du …?“, `other` = „Hat {n} …?“; Wer von uns? = „… – du oder {n}?“. Neutral formuliert, kein Gendern. Logik ohne React: `testifyLogic.js`.



  Typen: `pick4`, `pair`, `scale`, `emoji4` (Bildwahl 2 × 2), `yesno` (Schon mal …?), `who` (Wer von uns?: kein Tipp, zählt nur



  für den gemeinsamen Wert). Mischung pro Spiel `TYPE_MIX`. Ziel: ≥ 5 Spiele à 15 ohne Wiederholung – pro Typ genug Fragen



  (bei 15 Runden: 4 Eins aus 4, 3 Dies oder das, je 2 der übrigen). Gespielte Fragen merkt sich jedes Gerät



  (`tf_played_v1`, beim Beitreten als `players.<uid>.played` in die Lobby) → auch neue Lobbys wiederholen nichts.



- **KI-Fragen** (Schalter „KI-Fragen“ in „Spiel einrichten“, dazu bis zu 5 eigene Themen wie „Herr der Ringe“): Der Host ruft beim



  Erstellen bzw. bei „Nochmal“ die Firebase-Funktion `testifyQuestions` auf (`functions/testifyQuestions.js`, Logik in `testifyCore.js`).



  Sie nimmt zuerst Fragen aus dem gemeinsamen Pool `testifyPool` (gleiches Thema + Typ, noch nicht gespielt), nur Fehlendes erzeugt



  Claude Opus 5.5 (Secret `ANTHROPIC_API_KEY`, Tageslimit 20 pro Gerät in `testifyUsage`). Persönliche eigene Themen landen nicht im Pool.



  Ergebnis in der Lobby: `gen` (Status + Schlüssel `genKey`) und `genQuestions`; das Spiel nimmt sie nur bei passendem Schlüssel,



  leere Plätze und Fehler → feste Fragen. 👍/👎 nach der Aufdeckung (`testifyPool/{id}/votes/{uid}`, gezählt von `testifyVote`,



  ab 3 👎 und mehr 👎 als 👍 ausgeblendet). `genKey`/`cleanTheme` gibt es doppelt (App + Funktion) – immer beide ändern.



  KI-Oberfläche ohne veröffentlichte Funktion testen: Bot mit `FAKE_KI=1` starten. Kern-Logik: `node scripts/testify-ki-test.mjs`.



- Firestore `testifyLobbies`, Spieler-Schlüssel = UID (nicht der Name). Countdown synchron über `round.doneAt` (Serverzeit) + Uhrabgleich.



- Testen ohne zweites Handy: `scripts/testify-test.mjs` (Bot spielt mit). Vor dem Veröffentlichen der Regeln im Dev-Modus



  `localStorage.tf_dev_col = 'lobbies'` setzen (offene Hitzkopf-Sammlung) und das Skript mit `TF_COL=lobbies` starten; Lobbys danach löschen.







### TimeRun (Arbeitstitel, `#timerun`, Pitch „Ages Up“: Survivors-like von der Mikrobe bis ins Weltall)



- **Phaser 4 + TypeScript** in `src/projects/TimeRun/` – einziges TS-Projekt im Repo; React-Hülle `TimeRun.jsx` lädt Phaser erst beim Öffnen



  (eigener Bundle-Teil). Fläche 390×844, `Scale.FIT`, `pixelArt`. Szenen: `boot` (Daten prüfen, Platzhalter-Texturen) → `game` → `ui` (HUD,



  Level-up, Run-Ende; liegt darüber, Spielszene pausiert beim Level-up).



- Daten datengetrieben in `TimeRun/data/*.json` (`epochs`, `genes`, `upgrades`, `evolution-options` mit `requires`/`excludes`/`grants`,



  `stage` = Epoche, die man mit der Wahl betritt, `general` = immer wählbar); beim Start geprüft (`logic/data.ts`, Fehler stehen im Bild).



  Logik ohne Phaser in `logic/` mit Vitest-Tests (`npm test`), Typprüfung `npm run typecheck:timerun` (ESLint prüft nur JS/JSX).



- Leistung: Gegner/Geschosse/XP aus festen Pools (`game/config.ts`), Gegner kollidieren nicht untereinander. `#timerun/debug` zeigt FPS +



  Knopf „+300 Gegner“ und legt das Spiel als `window.__timerun` ab (für Tests in der Konsole).



- **18 Stufen nach echter Evolution** (1.1 Präbiotische Chemie … 6.3 Tiefe Raumfahrt, Liste vom User): jede Stufe hat



  `code`, `phase` (1–6), `fromYear`/`toYear` (Kalenderjahr, negativ = vor heute), `shortName`, `texts` (Beschreibung der Stufe) und



  Gegner aus genau diesem Zeitraum. **Das Spiel soll lehren → alles muss fachlich stimmen** (Namen, Zeiträume, Fakten;



  im Zweifel „vermutlich“/„ca.“ schreiben). Zeit im HUD läuft mit der Höhe (`logic/time.ts`: „vor 3,42 Mrd. Jahren“ … „1969“



  … „ferne Zukunft“). Höhe 2000 pro Stufe in Phase 1–2, sonst 2500 (gerafft – Jahre hängen an der Höhe, Fakten bleiben); an der Linie direkt Evolutionswahl, **Boss nur am Ende jeder Hauptphase**



  (1.3, 2.3, …; Linie wird zur Wand, keine neuen Wellen, Auto-Attack zielt zuerst auf den Boss).



- Evolutionsoptionen: Optionen der Stufe, die man betritt; `real: true` = so passiert (★ Echte Zeitlinie, bis heute genau eine



  je Stufe, Tests prüfen, dass sie immer erreichbar ist und es eine Alternative gibt). Ende: Auswertung „Echte Zeitlinie x von y“



  + Abzeichen. Infokarte beim Betreten jeder Stufe (Zeitraum, Waffe, Fakt). Level, Upgrades, Tags bleiben über Stufen.



- **Kampf je Phase** (`logic/weapon.ts`, `genes.json`): Phase 1–2 = **Fressen** – nur in Bewegung (Phagozytose, `EAT_REACH`), danach Verdauen (`DIGEST_MS`), keine Heilung; kleine/mittlere Gegner treiben harmlos (`behavior: drift`), nur große jagen. Kleinere fressen (XP direkt),



  Größere/Bosse anknabbern (`BITE_COOLDOWN_MS`); man wächst mit dem Level (`playerSize`). Fernwaffe dort erst mit Upgrade



  „Toxin-Ausstoß“ (Tag `toxin`). Bosse 1.3/2.3 sind harmlos (Stromatolith steht still, Dickinsonia hatte keinen Mund) – Bosse



  erscheinen knapp unter der Linie. Ab Phase 3 Waffenformen aus `forms` (gilt ab ihrer Stufe): Stachel → Biss/Klauen (`melee`,



  Rundumschlag) → Steinwurf → Speer → Pfeil & Bogen → Laser (`beam`, trifft alles auf der Linie); `mod` = Faktoren.



  Upgrades mit `phases` werden nur in diesen Hauptphasen angeboten (themenpassend), gewählte wirken weiter.



- **Tempo/ruhiger Start:** Wellen je Stufe erst nur die kleinsten Gegner, ab 25 % Mittlere, ab 60 % Jäger; Stufe 1.1 ganz ohne
  Jäger (nur treibende Beute), Jäger nach Zeit (`ambient`) erst ab 20 s. Hauptfigur in Phase 1–2 je Stufe eigene Form
  (`MICROBE_FORMS` in `microbes.ts`, 2.1 = Vorlage). **Parallax:** zwei Teilchen-Ebenen (`nearA` 1,35×, `nearB` 1,8× ganz vorn,
  Art je Stufe `particleKindFor`), Boden 1× (Texte stehen darauf), im All (6.1/6.3) Sternenkachel 0,35×. Teilchen bewegen sich
  **nicht von selbst** – nur mit Kamera (hoch/runter) und Figur (seitlich).
- **Doppelte Auflösung:** Spielbild 780 × 1688 (`RES = 2`, Kamera-Zoom 2), Welt bleibt 390 × 844. Bildschirmfeste Objekte und
  Joystick liegen bei `VIEW_OX/VIEW_OY` (Zoom um die Kameramitte), oberer Bildrand = `cam.scrollY + VIEW_OY`. Figur genau mittig.
- **Hintergrund nach Höhe** (`updateBackground`): an der nächsten Stufengrenze ±300 px Überblendung (Kachel, Grundfarbe, Teilchen),
  auch rückwärts in die vorige Stufe. **Goldene Linie** mit Schild „↑ 1.2 … 3,80 MRD.“ am Ende jeder Stufe (`buildGoalLine`).
- **Evolution mit „Tada“:** Blitz, Strahlen, alte Form flackert in die neue, dann Karte (`Evolved`: alt → neu, „Neu: …“,
  **Durchbruch** +20 % Schaden / +10 % Leben je Evolution (`applyBreakthroughs`), volle LP, ggf. „Waffe entwickelt“). Phase 3–4:
  eigene Heldenform je Stufe der echten Linie (`HERO_STAGE_FORMS`: 3.1 Chordatier, 3.2 Kiefer + Fleischflossen, 4.1 frühes
  Säugetier, 4.3 Primat). Sterbeanimation (rot blinken, in Pixel zerplatzen). Leiste unten: eigene Upgrades mit Level.
- **Onboarding** beim ersten Run (`ages_up_onboard_v1`): Hinweis „Zieh …“ bis zur Bewegung, dann „Fressen“, Bodentext zur Linie.
  **Easter Egg:** in 1.1 nach unten schwimmen → Zeit rückwärts (`logic/bigbang.ts`, Stationen Mond/Erde/Sonne/erste Sterne) bis
  zum Urknall (Blitz, Abzeichen `ages_up_bigbang_v1`, zurück zum Start).
- **Teleporter** (nur `#timerun/debug`, im Pausenmenü): jede Stufe Start/Mitte/Ende bzw. Boss, Weg über die echte Zeitlinie
  (`logic/teleport.ts`), Level/Upgrades passend zur Stufe.
- Gegner stoßen sich über ein Raster (24 px) leicht ab – kostet bei 450 Gegnern ca. 0,1 ms pro Bild.



- **Oberfläche = React über Phaser** (`TimeRun/ui/`, Design nach Klickdummy „Ages Up“: Pixelify Sans/Silkscreen per Fontsource,



  Panels `#2A2140` mit Pixel-Kanten). Spiel ↔ UI über `game/bridge.ts` (`UiBridge`: Zustand per `useSyncExternalStore`, HUD 10×/s,



  Aktionen pickUpgrade/reroll/pickEvolution/pause/…). Ebene skaliert wie Phaser FIT. Klassen immer mit Präfix `tr-` –



  globale Klassen anderer Spiele (z. B. `.screen { display:none }`) greifen sonst. Startscreen → „Run starten“ startet die



  Szene `game`; bester Run im localStorage `ages_up_best_v1`. Level-up: „Neu würfeln“ 1× pro Run.



- **Wellen nach Höhe**: `waves` from/to/every = Anteil der Stufenhöhe (nur neue Höhe zählt → Stehenbleiben bringt nichts),



  `ambient` nach Zeit (wenige Jäger). **Boden statt Infokarte:** Zeitstrahl als Lineal am linken Rand (Striche + Jahre), Stufenname



  am Start, `texts` (2 je Stufe: beschreiben, was passiert – **keine Fun-Facts**, Zukunft mit „Zukunft:“) als Bodentexte
  (140 px / 300 px über dem Start und bei 62 %). Bodentexte sind Phaser-Texte (`resolution: RES`) mit Kasten, **unter** Figur und
  Gegnern – scharf dank doppelter Auflösung. Boden gedämpft (`BG_ALPHA`).
  HUD nach Vorlage: Stufe/Zeit/Pause, darunter volle Breite Leben + LV + XP-Zahl, dann 18 Fortschritts-Kästchen; Waffe/Tags im
  Pausenmenü. Level-up nach Entwurf „03 Level-up“: 3 Karten nebeneinander, Antippen wählt aus, grüner Knopf übernimmt. Daten werden mit einem Skript erzeugt



  (nur epochs/evolution-options; `genes.json` von Hand) – bei Handänderungen am JSON das Skript nicht mehr blind laufen lassen.



- **Grafik (im Code gezeichnet):** `game/sprites.ts` = 16×16-Raster für 16 Formen (`SHAPES` in `logic/appearance.ts`), graustufig →



  Gegner per Tint in ihrer Datenfarbe (`shape` je Gegner in epochs.json). Spieler-Körper nach Phase + Evolutions-Tags (`bodyFor`:



  Zelle → Kolonie → Fisch/Gliederfüßer/Vierbeiner → Säuger/Reptil/Vogel → Mensch nur mit `primat`), darüber Ausrüstung je



  Epoche (`outfitFor`: 5.2 Fell, 5.3 Kleidung, 6.x Raumanzug). Bodenmuster je Stufe (`groundFor`, Wege erst ab 5.3).



  Sprites schauen nach rechts, gespiegelt per flipX. Pixel-Schrift: Ligaturen „fi/fl“ per `noLigatures` brechen.



- **Paket 1 (Phase 1–2, Optik nach Vorlage „8-Bit Mikrobe“):** Hauptfigur `HERO` (2 Bilder, Fühler gelb) und farbige Gegner-Figuren



  in `game/art/microbes.ts` (`art` je Gegner, Töne aus der Datenfarbe, 2. Bild = Wippen), doppelt groß (Held 32→48 px, Gegner 20/34/46,



  Bosse 84). Jede Stufe hat eine **eigene Pixel-Kachel + Deko** (`game/art/backgrounds.ts`, 64×64, 2× gezeigt); Ziellinie = goldene Linie –



  in den letzten 15 % blendet der Hintergrund der nächsten Stufe ein, beim Boss bleibt eine unsichtbare Grenze. Phase 3–6 noch alte Formen



  (Paket 3). Upgrades, Gene und Evolutionswahl sind vorerst **Platzhalter** – Fokus Gameplay/Optik.


- **Paket 2 (Phase 3–4):** `game/art/animals.ts` – Hauptfigur-Körper (`HERO_BODIES`: fish/arthropod/tetrapod/reptile/mammal/bird,


  behalten Gesicht + gelbe Fühler, Farben wie die Mikrobe; Wahl per `bodyFor`) und 17 Tierfiguren (`ANIMAL_ART`, `motion` bob/walk/static).


  Gegner 22/32/44 px, Bosse 84; Spieler ab Phase 3 32 px. Eigene Hintergründe 3.1–4.3 (Riff, Ufer mit Cooksonia, Karbon-Sumpfwald,


  Farne/Palmfarne/Nadelbäume, Paläozän-Wald, Primaten-Wald).

- **Paket 3 (Phase 5–6):** `game/art/modern.ts` – Hauptfigur als Mensch (`HERO_HUMAN`) und 20 Figuren (Eiszeit-Tiere, Ratte/Heuschrecken/

  Pest, Weltraumschrott, Staubteufel, Kometen, Asteroiden). Ausrüstung wird in die Heldenbilder eingebacken (`hero_<körper>-<outfit>_<bild>`,

  `HERO_ANCHORS` = Rumpf/Kopf je Körper). Hintergründe: Savanne, Eiszeit-Steppe (hell → `isLightStage`, dunkle Bodentexte),

  Felder/Häuser/Schlot, Erdorbit, Mars, tiefer Raum. Damit haben alle 18 Stufen eigene Figuren und Hintergründe; `sprites.ts` ist nur noch Rückfall.



- Daten-Generator im Repo: `python scripts/timerun/gen-data.py src/projects/TimeRun/data` (schreibt epochs + evolution-options,



  Formen/Figuren in `scripts/timerun/shapes.py`).



- Texte: wegen `pixelArt` werden Texte per `smoothTexts()` (config.ts) linear gefiltert, sonst verschwinden „-“, „–“, „→“.



- Debug `#timerun/debug`: „[Ziel]“ springt vor die Ziellinie. Tests in der versteckten Browser-Ansicht: rAF ist gedrosselt →



  Spiel per `__timerun.step(t, 16.67)` mit stetig steigendem `t` antreiben, Steuerung per W/A/S/D-KeyboardEvents.







## Arbeitsweise







- Sprache: **Deutsch** – Antworten, Code-Kommentare, Commit- und PR-Texte.



- Bei Wünschen **erst Einschätzung + Vorschlag + kurze Rückfragen (jeweils mit Empfehlung)**, ehrlich auch bei Risiken.



  **Umsetzen erst nach ausdrücklichem „go“.**



- Pro Paket ein Branch von `main` (`feat/…`, `fix/…`, `docs/…`) und ein PR. **Mergen macht der User selbst.**



- Vor dem PR: `npm run lint` (für den betroffenen Ordner) und `npm run build` müssen fehlerfrei sein.



- Wenn möglich im Browser testen (Dev-Server `npm run dev`, Port 5173, Pfad `/Hitzkopf/`), Handy-Breite 375 px.



  Test-Lobbys für Amplify 2.0 per `scripts/amplify2-test.mjs` anlegen und **danach wieder löschen**.



- Echte Spotify-Wiedergabe lässt sich nur am Host-Gerät des Users testen – im PR klar sagen, was ungetestet ist.



- Firestore-Regeln stehen in `firestore.rules`; veröffentlichen mit `npm run deploy:rules` (braucht Firebase-Login,



  geht nur am PC des Users – sonst im PR darauf hinweisen).







### Designs nach Vorlage (Screenshot/Mockup vom User)



- **Vorher:** Maße aus der Vorlage ablesen (Größen, Rundungen, Abstände, Schrift, Farben, Anzahl sichtbarer Elemente)



  und im Vorschlag nennen – der User bestätigt sie mit dem „go“.



- **Nachher:** Screenshot in derselben Breite, Seite an Seite mit der Vorlage in ein Bild legen, Element für Element



  vergleichen; erst ohne Abweichung fertig. Vergleichsbild + bewusste Abweichungen **im Chat** schicken (nicht im PR).



- Ziehen/Wischen immer mit **Maus und Touch** testen (der User prüft oft am PC).



- Neue Elemente bekommen eigene Klassen mit genug Spezifität (z. B. `.start button.x`): `.mvRoot .mvBtn`/`.mvInput`



  und die globalen `button`/`input`-Styles aus `App.css` überschreiben sonst Hintergrund, Rahmen und Größe.







## Amplify: zwei Versionen







- **Amplify 2.0** (in der App nur „Amplify“) = `src/projects/Amplify2/` – hier wird weiterentwickelt. Routen `#amplify2/CODE` und `#live2/CODE`,



  Firestore-Sammlung `amplify2Lobbies` (+ Unterliste `reactions`), Sitzungsschlüssel `a2_…`.



- **Amplify 1.0** = `src/projects/MusicVoter/` (`#amplify`, `#live`, `musicVoterLobbies`, `mv_…`) ist das Backup –



  **nicht ändern**, außer der User verlangt es. Steht nicht mehr auf der Startseite, nur noch per Link erreichbar.



- Gemeinsam genutzt (vor Änderungen fragen): `src/services/spotifyService.js`, `src/shared/ui/*`, `ProjectHub.jsx`, `App.jsx`.







### So funktioniert Amplify 2.0



- Eine lange Playlist ohne Phasen: Jeder schlägt jederzeit Songs vor (Limit pro Person) und votet jederzeit (↑/↓-Budget,



  eine Stimme steckt im Song und kommt zurück, sobald er läuft). Eigene Songs kann man nicht voten.



- **Platz 1 läuft als Nächstes:** Das Host-Gerät legt Platz 1 per `finishRound` 5 s vor Ende des laufenden Songs fest



  (`LOCK_BEFORE_END_MS`, in den letzten 15 s wird alle 0,5 s abgefragt). Läuft nichts → sofort; läuft fremde Musik



  (Spotify-Autoplay) → anstellen und überspringen.



- **Backup-Playlist** (`backupPlaylist`): läuft, wenn kein Song im Voting ist; neue Songs werden danach angestellt.



- Verdienter Nummer-1-Hit = Song lief mit mindestens einer Stimme hoch → Toast + Konfetti beim Einreichenden, Streak +1.



- Ladenhüter (`dropBelow`, `dropAfterMin`), ✨ NEU (10 Min.), Runden-Modi (Künstler/Jahrzehnt/Stichwort), Live-Board



  mit Top 10, Live-Emoji-Reaktionen.



- „Song hinzufügen“: Suche (Titel/Band/Album) mit Filtern **Genre** und **Jahrzehnt**. Mit Suchwort zählt nur das Jahrzehnt.



  Ohne Wort kommen bekannte Songs aus **Last.fm-Hitlisten** (Firebase-Funktion `lastfmTop`, Tags in `SEARCH_GENRES`):



  Genre + Jahrzehnt → Top-Künstler des Genres, je 2 ihrer Top-5-Songs im Jahrzehnt (Spotify); nur Genre / nur Jahrzehnt →



  Top-Songs des Tags, bei Spotify gesucht. Spotifys eigene Genres sind zu unsauber. Künstler-Seite; ein Suchfeld für



  Titel/Band/Album oder Spotify-Link (Link → Song sofort hinzugefügt), daneben Knopf „Spotify öffnen“.



- Startseiten „Neue Playlist“ / „Beitreten“: Tier-Karussell (`ANIMALS` in `avatars.js`, `AvatarPicker.jsx`: endlos, Mitte groß = gewählt,



  Schwung + Einrasten, Positionen direkt am DOM statt React-Neuzeichnen, gespeichert beim Stillstand),



  Name-Platzhalter immer „z. B. Niklas“, Regeln beim Erstellen (2 sichtbar, Rest unter „Mehr Regeln“), Knöpfe erst aktiv,



  wenn alles passt. Gäste: Raumcode mit Live-Prüfung + QR-Scanner (`QrScanner.jsx`, `BarcodeDetector`, sonst `jsqr`);



  Einladungslink/QR füllt den Code vor.



- Logik ohne React in `amplifyLogic.js` (App und Board nutzen dieselben Funktionen).







### Fallstricke (haben schon Bugs verursacht)



- Alle Lesen-Ändern-Schreiben-Zugriffe auf eine Lobby über `mutateLobby` (Firestore-Transaktion), sonst gehen



  gleichzeitige Stimmen verloren.



- Firestore liefert beim Abo zuerst Cache-Daten (`metadata.fromCache`) – „entfernt/geschlossen“ nur aus Serverdaten ableiten.



- Vor dem Lesen einer Lobby auf den anonymen Login warten (sonst „gibt es nicht“).



- Nur das Host-Gerät sieht Spotify. Board und Gäste rechnen Songwechsel hoch (`liveNowPlaying`, `upcomingQueue`) –



  für Anzeigen nie direkt `data.nowPlaying` nehmen. Der Host hält den Bildschirm wach (Wake Lock).



- Songs gehen immer per `addToQueue` in die Spotify-Warteschlange (nie als `uris`-Abspielliste), vorher Abgleich mit `getQueueIds`.



- Spieler-Schlüssel ist der Name (`players.<Name>`, Vergleich ohne Groß-/Kleinschreibung), dazu `uid` für den Wiedereintritt;



  nur das Gerät mit `hostUid` darf die Lobby löschen. Test-Lobbys deshalb ohne `hostUid` anlegen.







## Spotify-Grenzen (Stand Okt. 2026)



- **Kontingent der App-ID ist knapp:** Am 17.10.2026 nach >500 Einzel-Abfragen (Listen anlegen) „429 QUOTA_EXCEEDED“ für ~9 h –



  betrifft dann auch die Song-Suche der Amplify-Gäste. Massen-Abfragen vermeiden; Listen per Exportify-CSV anlegen.



- Ohne Login liefert Spotify nur: Suche, einzelne Songs per ID (`/tracks/{id}`; `/tracks?ids=` → 403), Playlist-Metadaten ohne Songs;



  oEmbed (`open.spotify.com/oembed`) nur den Titel. Playlist-Inhalte/Nutzer-Playlists nur mit Login (401/403).



- App im Entwicklermodus (Regeln seit 9. März 2026): nur **max. 5 freigeschaltete Konten** pro Client-ID (inkl. Entwickler),



  Spotify Premium nötig, nur **eine** Client-ID pro Entwickler – alle Spiele teilen sich diese 5 Plätze. Freischalten:



  developer.spotify.com/dashboard → App → Settings → User Management (Name + E-Mail des Spotify-Kontos).



- Login ist nur für den Host Pflicht – Gäste loggen sich nie ein (Suche läuft über den App-Token der Firebase-Funktion



  `spotifyToken`). Eigene Songs holen Gäste per „Teilen → Link kopieren“ aus der Spotify-App und „Einfügen“ in Amplify 2.0;



  Kurzlinks (`spotify.link/…`) löst die Firebase-Funktion `resolveSpotifyLink` auf (veröffentlichen am PC:



  `firebase deploy --only functions:resolveSpotifyLink`).



- Last.fm: API-Schlüssel nur als Firebase-Secret `LASTFM_API_KEY` (nie in den Code/Chat); die Quellenangabe verlangt Last.fm –



  sie steht im Hilfe-Text („Hitlisten beim Stöbern: Last.fm“), nicht entfernen. Last.fm ist aus der Cloud-Umgebung nicht erreichbar – Echttest nur live.



- **Bestehende Client-ID nicht löschen/neu anlegen:** Für neue Client-IDs gilt sofort eine kleinere Endpunkt-Liste



  (für bestehende ist das vorerst verschoben).



- Songs fremder/öffentlicher (auch nur gefolgter) Playlists liefert die API nicht (403); seit Feb. 2026



  `/playlists/{id}/items` statt `/tracks` (Einträge evtl. `item` statt `track` – der Code liest beides).



  Abspielen einer Playlist per `context_uri` funktioniert.



- `preview_url` ist leer → Hörprobe über den eingebetteten Player (`open.spotify.com/embed/track/<id>`).



- Suche: höchstens 10 Treffer pro Anfrage.







## Technisches



- Firebase-Funktionen (`functions/`): Node 22, `firebase-functions` 7 – Import immer `require('firebase-functions/v1')`



  (der Standard-Import ist seit Version 6 die 2. Generation mit anderer Schreibweise). Veröffentlichen nur am PC des Users.



- Die Arbeitskopie unter Windows hat CRLF (autocrlf): vor mehrzeiligen Ersetzungen per Skript Dateien auf LF bringen.



- `gh` unter Windows nur per vollem Pfad: `& "C:\Program Files\GitHub CLI\gh.exe"`; PR-Text per `--body-file`.




### Beamer Brawlers (Kachel „Party & Quiz“: `#beamer-brawlers` = Auswahl, `#bb-beamer`, `#bb-regie`, `#brawler/CODE`)
- Platform-Fighter für Beamer + Handys, komplett im Browser: **TypeScript** in `src/projects/BeamerBrawlers/` (wie TimeRun ohne Phaser,
  eigenes Canvas), React-Hülle `BeamerBrawlers.jsx` lädt Beamer (`display/`) bzw. Handy (`play/`) erst beim Öffnen. Anleitung im README dort.
- **Beamer-Browser = Server** (`host/hub.ts` + `host/rooms.ts`), Handys verbinden sich per **WebRTC direkt im WLAN** (`net/`).
  Beamer = reiner Empfänger (Smart-Beamer XGIMI mit TV Bro, Fernbedienung: ein OK `#bb-ok` = Vollbild + Ton, Escape verlässt nichts).
  Ohne Host zeigt er den **Start-QR** auf `#bb-regie/CODE`: **wer zuerst scannt, ist Host** (`regie:pair` mit `claim`, kein PIN mehr;
  besetzt → Fehler `HOST`, „Als Spieler beitreten“). **Regie** (`regie/`) = Host, ist kein Spieler; kein Handy-Host mehr (`isHost` nur Regie).
  Kopplung: Beamer `bb_regie` {id, token, code}, Handy `bb_regie_cred`. Host weg → Platz bleibt `NET.hostGraceMs` (2 Min.), dann
  `room.release()`. „Spiel beenden“ (`cmd end`) → Ereignis `ended` an alle, `room.endGame()`; Rauswurf → `kicked` (Handy tritt nicht neu bei).
  Host spielt mit: Regie öffnet `play/main` als Ebene mit `hostCmd` (Befehle über die Regie-Verbindung, sofort beitreten) und meldet
  den eigenen Spieler per `cmd me` → `RoomState.hostId` (nur Anzeige: Krone, „NAME RICHTET EIN …“); Countdown → Controller, Ergebnis/Abbruch → Regie.
  Beamer-Start/Lobby nach Design-Canvas (mittig QR + „Scannen & Host werden“, OK nur als kleine Zeile).
  Menü in `BeamerBrawlers.jsx`: Spiel erstellen (Host/Beamer) / Spiel beitreten. Testseite `#bb-check` (`check/`). Testfigur der Regie = Spieler-ID `regie`.
  Mikrofon-Freigabe am Beamer (`net/lan.ts`) gibt die echte WLAN-Adresse frei; VPN im Browser/Handy blockiert WebRTC.
  Firestore nur für den Verbindungsaufbau (`bbSignal`: `room_CODE`, `peer_CODE_PID`) und Maps (`bbMaps`, Dok.-ID `bbmap_<slug>`).
  Keine Notlösung über Firestore (bewusst, zu träge). Test ohne veröffentlichte Regeln: `localStorage.bb_dev_col = 'lobbies'`, danach aufräumen.
- Raumcodes ohne in Pixelify verwechselbare Zeichen (B/8, Z/2, S/5, O/0, I/1).
- Design nach Design-Canvas „Projection Brawler“ (Pixelify Sans/Chakra Petch, Schwarz = kein Licht, Spielerfarben Blau/Orange/Gelb/Cyan mit Symbol).
  Alle Styles unter `.bbx` (`.bbx.bbx .klasse`, damit die globalen button/input/h1-Stile aus App.css nicht greifen), Body-Klassen `bb-…`.
- Steuerung/Bewegung: Spieler haben keinen Namen (Name = Figurenname), Joystick oder Steuerkreuz (`bb_ctrl` im Handy, Bit `BTN.DPAD` = digital),
  Gehen/Rennen, Kantenbremse, Walljump, Kantengriff. „Feel“-Werte (`FEEL`, `FEEL_LIMITS` in `shared/config.ts`) stellt die Regie live per Schieberegler ein
  (`settings.feel`, vom Beamer per `applyFeel` übernommen).
- Map-Bau: Karte hat `lines` und `boxes` (Kästen: Oberseite = Plattform, Seiten = Wände, `virtual` = im Spiel sichtbar, `gen` = vom Generator).
  **Kasten mit Wänden ist rundum fest** (`isSolidBox`/`boxTop`: Oberseite immer fest; `Game.solids` + `pushOutOfRects` schiebt jeden hinaus, der
  trotzdem drinsteckt). Alles Bewegte (Figuren, Geschosse, Items, Effekte) wird über allen Kästen ausgeblendet (`Renderer.clipBoxes`) –
  der Beamer projiziert nichts auf echte Gegenstände; Risse/Spritzer/Pfützen bleiben sichtbar.
  Maße in H (Figurenhöhe) und Erreichbarkeits-Check in `shared/analyze.ts` (Sprungweite per Simulation), Generator `shared/generate.ts`,
  HUD-Größe (stufenlos)/-Position/feste Positionen `shared/hud.ts` (`settings.hud`), Kasten-Hilfen `shared/boxes.ts`. Generator ist abgeschaltet (`GENERATOR_ENABLED`).
- Gefahren (`shared/hazards.ts`): `map.lava`, `saws`, `fans`, `portals`, `MapBox.move` (bewegte Plattform, nur virtuell); Spiellogik in `Game.stepHazards/stepMovers`,
  Sudden Death in `Game.checkSuddenDeath` (`settings.suddenDeath`, nur Zeitlimit > 90 s). `Fighter.takeHit(null, …)` = Treffer durch die Umgebung.
- Eigene Physik (60 Hz, Welt 480 × 270, gezeichnet ×4), Balancing zentral in `shared/config.ts`, Tests `npm test`, Typprüfung `npm run typecheck:brawlers`.
- Figuren statisch in `public/beamer-brawlers/characters/<id>/character.json` + Eintrag in `index.json` (optional Sprite-Sheet). **Aktuell wählbar: die 8 Figuren Niklas … Sophie, alle gleich stark** (Werte = Allrounder,
  Feuerball, Rakete – nur das Aussehen unterscheidet sich). **Ketchup Kid ist abgeschaltet** (Ordner liegt noch, nicht in `index.json`):
  Tube = `weapon`, Hot Dog mit Flecken `Game.stains`; Ketchup-Pfütze (Unten-Spezial) und Final Smash „Ketchup-Flut“ gibt es nur mit `weapon`.
- **Optik (Paket D):** Treffer hinterlassen Spritzer auf Boden/Wand (`Game.bleed`, Regie-Schalter `settings.splatter` Blut/Ketchup/Aus, Standard Blut;
  Hot Dog immer Ketchup), Risse (`Game.cracks`, nur Optik) nur durch Runter-Angriffe (sweep/dsmash/stomp) in den Boden, Schläge gegen eine Wand und starkes
  Gegen-die-Wand-Schleudern (`CRACKS.wallSlam`) – nie beim Springen/Landen; an derselben Stelle wächst der Riss (Stufe 1–4, `addCrack`), Plattformlinien im Modus
  „Plattformen zeigen“ bekommen einen vorgezeichneten Lichtrand (`Renderer.drawGlow`). Szene-Modus (eigene Hintergründe/Themes) ist noch offen.
- **Smash-Paket (F/G/H + Extras):** Schild (4. Handy-Knopf `BTN.SHIELD`, `SHIELD` in config), Rolle/Ausweichen/Luft-Ausweichen (`DODGE`),
  Greifen + 4 Würfe (`GRAB`), Luftangriffe je Richtung, Up/Down-Smash, Seiten-/Unten-Spezial (Ketchup-Pfütze `Game.puddles`), DI + Tech,
  Kanten-Angriff/-Rolle, Wiedereinstiegs-Plattform (`Fighter.revival`), Final Smash „Ketchup-Flut“ (`FINAL`, Projektil `flut`, Leiste `fs`),
  Items (`Game.items`, Senf/Burger), Teams (`settings.teams`, Team = Slot % 2, `friendlyFire`), Zeit-Modus (`settings.mode`, `Fighter.score`).
  **Bots** als Spieler mit `bot: 'stand'|'jump'|'cpu'` (Regie-Knöpfe, `Room.addBot`, Eingaben aus `display/game/bots.ts`; CPU springt über Lücken – Sprungweite wie `analyze.reachH` –, klettert per Doppel-/Wandsprung
  auf Kästen und versucht nach ~1 s Stillstand einen anderen Weg); Dummys haben
  unendlich Leben (`infinite`) und zählen nicht fürs Ende. Lobby/Ergebnis am Beamer ohne Map (`RenderOpts.noMap`).
  Joystick/Kreuz-Schalter `.ctrl-sw` auf jedem Handy-Bildschirm. Tests: `tests/smash.test.ts`.
- Keine Namen/Grafiken/Sounds von Nintendo/Smash oder Broforce – nur die Mechanik ist Vorbild. Sounds per WebAudio erzeugt.
- **Modus Invasion** (`settings.mode = 'invasion'`, Einstellungen `settings.invasion`, geprüft mit `sanitizeInvasion`): Koop-Roguelike-Defense.
  `Game.inv` (Klasse `Invasion` in `display/game/invasion.ts`, Daten in `shared/invasion.ts`) läuft im selben 60-Hz-Takt; Spieler haben
  `hp/maxHp/down` statt Prozent (`alive` ist bei `down` false), `canHurt` zwischen Spielern immer false, Sturz = Respawn ohne Leben.
  Gegner mit eigener einfacher Physik (laufen/klettern/springen/fliegen), Kern, Boss alle 5 Wellen, Karten nach jeder Welle
  (nur auf dem Handy, 3 nebeneinander, Antippen → Link-Ereignis `invPick` → `Invasion.pickCard`; Beamer zeigt nur den Stand), Bauphase: Cursor zieht ein Rechteck um einen echten Gegenstand → Segmente `inv<id>:t/l/r`.
  Zeichnen `display/invRender.ts` (Sprites je Art/Farbe zwischengespeichert), DOM-Anzeigen `invHud` in `screens.ts`, Handy-Hinweise
  in `play/controller.ts` (`FighterStatus.inv`). Ergebnis: `ResultRow.wave/won`, alle Platz 1. Bots spielen nicht mit.
  `#bb-check` misst danach eine volle Horde. Fehler im Spielschritt/Zeichnen fängt `display/main.ts` ab (`reportCrash`), die
  Bildschleife fordert das nächste Bild zuerst an – ein Fehler darf nie das ganze Spiel einfrieren. Stresstest: `tests/invasion-fuzz.test.ts`. Am Beamer zählt ein Klick irgendwo als OK (TV Bro mit Mauszeiger).
- **Regie mobile-first** (`regie/main.ts`, `regie.css`): Handy quer = Hauptgerät, ab 1100 px Laptop-Layout (gleicher Code). Raster Kopfzeile /
  Werkzeugleiste (5 Werkzeuge) / Zeichenfläche / Kontext rechts (Inspektor bei Auswahl, sonst Tabs MAP·RUNDE·BEAMER·STEUERUNG, Tab folgt
  dem Modus, letzte Wahl `bb_regie_tab`). Seite scrollt nie, nur Inspektor/Tab-Inhalt. **Beamer-Ansicht (Lobby/Map) wechselt nie automatisch**
  (nur Toast „Map zeigen“). Kürzel am `document` (ignoriert nur Eingabefelder), Knöpfe geben den Fokus ab. Auswahl wird nach Undo/Redo/Löschen
  geprüft (`fixSel`). Presets `FEEL_PRESETS` (SMASH 64 = `FEEL_DEFAULTS`). „Als Spieler beitreten“ lädt `play/main` als Ebene (`.rg-layer`),
  Rückweg per `onRegie`; Testlauf am Handy = Controller-Overlay (`controllerScreen` mit `REGIE_FIGHTER`). Klassen nur `rg-…` – `.nm` ist z. B.
  global von Niederrhein Moto belegt.

### 3D-Generator (Kachel-Gruppe „Tools“, `#3d-generator`, `src/projects/Generator3D/`)
- Kein Spiel: halbe, runde Spielzeug-Figuren für einen Spiegel gestalten (Spiegelbild macht sie ganz) und als **3MF (ein Teil je Farbe)
  + STL-ZIP** exportieren. Alles im Browser; Hülle `Generator3D.jsx` lädt `ui/Studio.jsx` (three.js) erst beim Öffnen. Für den PC gedacht.
- Kern ohne React in `core/`: SDF-Modell (`sdf.js`, 2D-Formen/Raster `shape2d.js`), Felder je Farbgruppe (`field.js`, Teile-Vorrang,
  aufgemalte Teile mit `skin`), **ein gemeinsames Netz für alle Farben** (`multinets.js`: Bereich je Gitterpunkt = außen / hinter
  dem Spiegel / Farbe, Farben teilen ihre Grenzpunkte; Punkte per Newton genau auf die Fläche, an Linien mit 3+ Bereichen –
  Kante am Spiegel, Farbgrenze an der Oberfläche – per Gauß-Newton genau auf die Linie, Grenze zum Spiegel immer exakt Z = 0;
  Gitter um eine halbe Zelle versetzt; Vorschau-Normalen an Kanten getrennt per `splitSharp`), Halterung (`mount.js`:
  Magnet + Filz / Magnet innen mit Pause-Höhe / Gecko-Vertiefung / flach, Magnete automatisch verteilt), Rechnen im Web Worker
  (`worker.js`, `builder.js` – neuer Auftrag bricht den alten ab), Export (`exporters.js`, eigener ZIP-Schreiber).
- Koordinaten: Spiegel = Ebene z = 0, gedruckt wird nur z ≥ cut; Druck-Rückseite bei Z = 0. **Spaltausgleich** cut = Glasdicke/Brechzahl
  + Überstand von Filz/Folie (`spec.js` `mirrorGap`). Teile mit `fixedScale` (Becher, Ablage) sind in echten mm gebaut und stehen beim Druck.
- Quellen: Vorlagen (`templates.js`, Gruppen „Bild-Bausteine“/„Nützlich“), Zeichnen (`raster.js`, jede Farbe = Teil, größte Fläche = Körper),
  Bild (k-means-Farben, Rolle Teil/Weg je Farbe), **Einfügen aus Illustrator** (Strg+V überall in „Gestalten“ außer in Textfeldern,
  Knopf im Bild-Tab, auch .svg-Dateien; `core/svgImport.js`: SVG-Code aus der Zwischenablage, **nur Füllungen**, jede Füllfarbe wird mit einer
  Kennfarbe gezeichnet → exakte Teile, Verläufe = erste Farbe, `defs`/`clipPath` zählen nicht, fehlendes `xmlns` wird ergänzt;
  gespeichert als SVG-Data-URL in `image.src`), Hinweis bei Farben unter 1 mm Breite (`thinWarnings`), **KI** über Firebase-Funktion `generator3dShape` (Claude Opus 5.5, Secret
  `ANTHROPIC_API_KEY`, 15 pro Tag und UID in `generator3dUsage`, Antwort wird in `aiSpec.js` geprüft/begrenzt). Name als Gravur hinten.
- Zeichnen: Werkzeugleiste ↶ ↷ 🗑 + Strg+Z/Strg+Y/Strg+Umschalt+Z, eigener Verlauf in `DrawPad.jsx` („Alles löschen“ ist rückgängig machbar).
- Entwürfe/Szene nur im localStorage (`g3_designs_v1`, `g3_current_v1`, `g3_scene_v1`). Klassen nur `g3-…` unter `.g3`
  (Reset setzt u. a. `min-height` der globalen Buttons zurück). Tests: `core/generator3d.test.js`.

### Kurz & Knapp (früher UGA UGA; Kachel „Party & Quiz“, `#kurz-knapp`, alter Link `#uga-uga` geht weiter, `src/projects/UgaUga/`)
- **Rebranding Dez. 2026:** Name „Kurz & Knapp“, Ordner/Code-Namen (`UgaUga`, `ug-…`, `.uga`), localStorage-Schlüssel (`uga_…`) und Firestore (`ugaLists`) bleiben.
  Teams Blitz/Turbo/Rakete/Komet (alte Standardnamen Stein/Speer/Wolf/Bär im gespeicherten Setup werden ersetzt). Ruf beim Buzzer: „Stopp!“, Countdown „3, 2, 1, LOS!“.
- Partyspiel an **einem Handy**, 2–4 Teams reihum: Wer dran ist, erklärt den Begriff auf der Karte nur mit **einsilbigen Wörtern**;
  die Gegner sehen mit und drücken bei Fehlern. Häkchen = +1, X = Buzzer (keine Strafe, nur gezählt). Runden 3/5/8, Zeit 45/60/90 s.
- **Feste Rundenzahl, keine Zielpunkte:** Runde = jedes Team einmal, feste Reihenfolge. Nach der letzten Runde gewinnt die höchste
  Punktzahl. Liegen die **Ersten** gleichauf, bekommen **nur sie** je einen Extra-Zug (Stechen), bis einer vorn liegt. Nach jeder Runde
  Zwischenstand (Plätze rutschen animiert, +Punkte der Runde), vor der letzten „Letzte Runde!“, im Spiel „RUNDE x VON y“ + „LETZTE“.
  Setup zeigt die Spieldauer (`estimateMinutes`: Runden × Teams × (Zeit + 20 s)). Punkteleiste oben zeigt alle Teams (ohne Balken).
- Kein Firebase, alles auf dem Gerät. Design nach Design-Canvas „UGA UGA – App-Gestaltung“, **Seite „Kurz & Knapp“** (Grund #11140F, Limette #B3D32B = Hauptaktion/Häkchen/Sieg,
  Gelb #E9EB30 = Timer, Rot #F73132 = Druck; Barlow Condensed ExtraBold Italic in Großbuchstaben + Barlow per Fontsource;
  ein Logo `public/kurz-knapp/logo.webp` für Hell und Dunkel, fährt schräg von links herein). **Text-Regel:** Die Oberfläche spricht normales, klares Deutsch – einsilbig ist nur die Spielregel.
- Logik ohne React in `ugaLogic.js` (Tests `ugaLogic.test.js`: Runden, Stechen, Liste einfügen, Stapel). Begriffe in `words.js`
  (**11 Kategorien wie bei Quizspielen à 150 Begriffe, nur Nomen, leicht zu erraten – nichts Spezielles/Fachsprache**, bekannte Namen erlaubt, keine 18+-Kategorie, kein Begriff doppelt –
  Test prüft das), wird erst beim Öffnen geladen (eigener Bundle-Teil). Stapel = Ziehen ohne Zurücklegen → im Spiel keine Wiederholung,
  solange er reicht; `estimateCards` schätzt den Bedarf, der Kategorien-Screen warnt bei zu wenig Begriffen.
- **Eigene Listen** (Kachel „+ Eigene Liste“, `Lists.jsx`): Kategoriename + **Name des Erstellers (Pflicht)** + Begriffe (Zeilen/Komma,
  `parseList`, max. 300). Gespeichert in Firestore **ohne Konto** (`listCloud.js`, erst beim Öffnen geladen): `ugaLists/{CODE}`
  (5 Zeichen aus `CODE_CHARS`, ohne B/8, S/5, O/0, I/1, Z/2) mit `owner` = anonyme UID; `ugaListOwners/{uid}.codes` = eigene Codes
  (max. 10 pro Gerät, Regel prüft per `getAfter`, Anlegen = ein Batch). **Keine globale Liste:** man sieht eigene Listen und per Code
  geladene („Liste laden“, Codes in `uga_listcodes_v1`). **Stift** auf jeder eigenen Kachel → „Liste bearbeiten“ (Name, Ersteller,
  Begriffe; Code bleibt, `updateList`), unten „Liste löschen“ mit Nachfrage (`dropKind`: delete/remove/session); fremde Listen nur ansehen +
  „Von diesem Handy entfernen“. Ändern darf nur das Gerät des Erstellers; löschen außerdem der **Admin**
  (Google-Login des Identify Studios im selben Browser, Firebase-Instanz „studio“, `isStudioAdmin`) – der sieht „Admin: alle Listen“.
  Klappt Speichern nicht (Regeln nicht veröffentlicht, offline): „Nur für dieses Spiel“
  (Liste nur in der Sitzung, Kachel „Nur für heute“). Regeln testen: Firestore-Emulator (Java vorhanden), `firebase emulators:exec`.
- **Spielabend-Paket:** Spielstand wird nach jeder Aktion gespeichert (`uga_game_v1` + `uga_game_meta_v1` = Phase, Restzeit, Kartenzeit;
  `restoreGame` prüft ihn) → beim Öffnen „Spiel fortsetzen?“, mitten im Zug geht es in der Pause mit der Restzeit weiter. Vor jedem Zug
  Countdown „3, 2, 1, UGA!“ (Uhr startet danach); beim Spielstart direkt nach „Los geht's!“ (kein zweiter Klick), über dem Countdown
  „Team X beginnt“ (nur allererster Zug), sonst „Team X ist dran“. Keine Misch-Animation, kein Hinweis unter dem Begriff. „Spiel beenden“ mit Nachfrage.
  Siegerehrung mit 4 Spaß-Statistiken (`funStats`: bester Zug, schnellster Treffer, längste Serie ohne X, meiste Buzzer; Daten in
  `game.cur`/`game.log`). Regeln mit Abschnitt „Im Zweifel“ (Wortteile/Übersetzungen tabu, keine Gesten/Geräusche, Zahlen/Namen nur
  einsilbig, Mehrheit der Gegner entscheidet, bei Gleichstand zählt der Buzzer).
- Screens in `UgaUga.jsx`, Spiel in `Play.jsx` (Uhr gegen festen Endzeitpunkt, Wake Lock), Töne per WebAudio + Vibration in `sound.js`.
  Zusätzlich zum Design: „Team X ist dran“ vor jedem Zug (Uhr läuft erst nach „Los geht's“), Pause-Overlay, Blatt „So geht's“,
  Zurück-Knopf auf dem Start, Team 3/4 entfernen (×), Sieg-Zeile „hat das Stechen gewonnen“ bzw. meiste Buzzer.
- localStorage: `uga-theme` (Hell/Dunkel, nur beim Umschalten gespeichert; ohne eigene Wahl startet Kurz & Knapp **hell**), `uga_setup_v1`, `uga_played_v1` (gespielte Begriffe → neue zuerst;
  sind weniger als 30 neue übrig, gelten die Kategorien wieder als neu). Klassen nur `ug-…` unter `.uga`, Knöpfe mit `.ug-b` (hebt globale Knopf-Stile auf,
  eigene Regeln mit `.uga.uga …`).

### Wochenküche (Kachel-Gruppe „Tools“, `#wochenkueche`, gemeinsame Küche `#wochenkueche/CODE`, `src/projects/Wochenkueche/`)
- Kein Spiel: vegetarischer Wochenplan (Woche = **Samstag bis Freitag**, Tag 0 = 2.1.2027), Einkaufsliste nach Laufweg, Rezepte, Kochmodus mit Timer.
  Hülle `Wochenkueche.jsx` lädt `Kitchen.jsx` erst beim Öffnen. Oberfläche `View.jsx` nach Design-Canvas „Wochenküche: App-Entwurf“ (Inline-Styles,
  Farben Grund #F1F4F2, Tinte #16261F, Gelb #F4C443; Bricolage Grotesque + Figtree per Fontsource). **Keine Fotos, keine selbst gezeichneten Grafiken** –
  Icons je Gericht (`PIC`) aus Tabler Icons (MIT) und Lucide (ISC). Übersicht minimalistisch halten, keine Zusatzinfos.
- Aufteilung: `data.js` (Rezepte `R`, Packungen `PACK`, Saison, Nährwerte, Märkte), `planner.js` (Klasse `Planner(state, cur)`: Kochtermine, Portionen,
  Wochenvorschlag, Einkaufsliste, Vorrat – ohne React), `viewModel.js` (Zustand → Anzeige + Aktionen), `store.js` (Speichern, `diff`), `cloud.js` (Firestore).
- **Rhythmus:** Mo–Fr abends frisch = Abendessen + Mittagessen am nächsten Tag; Sa/So mittags = mittags + abends, deftiger; Sonntag reicht bis Montagmittag;
  Sonntagsbrot unabhängig davon. Frühstück schnell (Joghurt/Skyr/Brot). Alles immer vegetarisch. Neue Rezepte kommen in `data.js`, nicht über die App.
- Vorschlag (`rate`/`optimize`) bewertet die ganze Woche zusammen: Abwechslung (erst nach 3 Wochen wieder), Balance, Saison, wenig Produkte und Reste, nichts Ähnliches
  nacheinander. Vergangene Wochen zählen nur mit Einkauf (`counts`: „Einkauf erledigt“ oder halbe Liste abgehakt). `rollover` hält den Vorrat der Vorwoche in `snap` fest.
- **Tage einzeln einlocken statt Woche bestätigen:** Schloss je Tag und fürs Brot (`pins`); Würfeln und Anpassen ändern nur offene Tage, von Hand tauschen geht immer.
  Die Einkaufsliste ist immer live. „Einkauf erledigt“ (`Planner.close`, rückgängig `reopen`) legt `okd[Woche] = { got, low, pins }` an: Abgehaktes = gekauft, Rest bleibt auf der Liste, alle Tage fest.
- Scrollende Spalten brauchen die Klasse `wk-col` (sonst drückt Flexbox die Knöpfe zusammen).
- **Gemeinsame Küche:** ohne Konto, der 10-stellige Code ist der Schlüssel (`wkHouseholds/{CODE}`, kein Auflisten, kein Löschen). Eigene Firebase-Instanz
  „kueche“ mit Offline-Speicher. Es werden nur Unterschiede geschrieben (`diff` → `FieldPath`, Schlüssel enthalten Punkte und Kommas), damit zwei Handys
  gleichzeitig abhaken können; Vorschläge erst nach dem ersten Serverstand erzeugen. Neue geteilte Felder in `SHARED` **und** in `firestore.rules` eintragen.
- localStorage: `wk_data_v1` (Plan), `wk_ui_v1` (Bildschirm, Kochschritt, Timer; 6 h), `wk_code_v1`. Klassen nur unter `.wk-app`. Tests: `wochenkueche.test.js`.
