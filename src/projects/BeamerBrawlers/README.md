# Beamer Brawlers

Platform-Fighter für **Beamer + Handys**, direkt im Browser auf der Hitzkopf-Seite (Kachel „Party & Quiz“).
Das Spiel wird an eine Wand projiziert; die Plattformen sind echte Gegenstände an der Wand (Bilderrahmen, Regale),
die der Host per Handy nachzeichnet. Alle spielen mit dem Handy als Controller – ohne App, ohne Installation.

## Spielen

Startseite → Party & Quiz → **Beamer Brawlers** → **SPIEL ERSTELLEN** („Ich bin Host“ / „Das ist der Beamer“) oder **SPIEL BEITRETEN**.

| Rolle | Adresse | Gerät |
|---|---|---|
| **Beamer** | `…/Hitzkopf/#bb-beamer` | Smart-Beamer/Rechner: nur Empfänger – Spiel, Lobby, QR-Code. Einmal **OK** (Fernbedienung/Enter) = Vollbild + Ton. |
| **Regie** | `…/Hitzkopf/#bb-regie/CODE` | Handy quer (Hauptgerät) oder Laptop = Host: Map-Editor, Einstellungen, Spielerliste, Testlauf, Start/Pause, Spiel beenden. |
| **Mitspielen** | QR-Code → `#brawler/CODE` | Handys = Controller. |
| **Beamer-Test** | `…/Hitzkopf/#bb-check` | Am Beamer öffnen: Browser, Internet, WebRTC, Handy-Verbindung, Bildrate, Ton + Vollbild. |

1. Beamer-Seite einmal öffnen (Smart-Beamer: Lesezeichen in **TV Bro**; Puffin geht nicht – rechnet in der Cloud, kein WebRTC im WLAN).
   Sie zeigt einen großen **Start-QR**. **Wer ihn zuerst scannt, ist Host** (Regie am Handy, kein PIN).
   Ohne Kamera: in der App „Spiel erstellen → Ich bin Host“ und den Code vom Beamer eingeben.
2. Danach zeigt der Beamer den **Mitspiel-QR** – alle anderen scannen ihn (oder „Spiel beitreten“ + Code).
   Ein zweites Gerät, das Host werden will, bekommt „Dieses Spiel hat schon einen Host“ und kann als Spieler beitreten.
3. Start in der Regie. Es gibt **keinen** Notfall-Host mehr – Handys sind nur Spieler.
4. Host-Handy weg (Akku, Seite zu)? Der Platz bleibt **2 Minuten** reserviert (gleiches Handy koppelt automatisch neu),
   danach zeigt der Beamer wieder den Start-QR.
5. **Spiel beenden** (Regie → RUNDE → SPIEL): alle Handys werden getrennt, der Beamer zeigt wieder den Start-QR.
6. **Host spielt mit:** gelber Knopf **SPIELEN** in der Regie-Kopfzeile → eigener Controller (tritt sofort bei), Knopf **REGIE**
   führt zurück. Im Controller-Warteraum hat der Host „Spiel starten“. Fehlt nur noch die eigene Figur, heißt START in der Regie
   „FIGUR WÄHLEN“. Beim Spielstart springt das Handy in den Controller, nach dem Spiel (4 s) bzw. beim Abbruch zurück zur Regie.
   Am Beamer trägt der Host-Spieler eine Krone, die Lobby zeigt „NAME RICHTET EIN …“.

**Regie (mobile-first):** Handy quer ist das Hauptgerät, ab 1100 px Breite dasselbe Layout großzügiger (Laptop).
- Kopfzeile in einer Reihe: Zurück, Map-Name, Raumcode · Status (LIVE AN DER WAND / LOBBY / TESTLAUF / KEIN BEAMER) ·
  Rückgängig/Wiederholen, **LOBBY | MAP** (was der Beamer zeigt – wechselt **nie** automatisch; Map-Änderungen in der Lobby
  zeigen nur den Hinweis „Beamer zeigt noch die Lobby – Map zeigen“), TEST, START (Grund daneben, wenn Start nicht geht).
- Werkzeugleiste (Handy links senkrecht, Laptop über der Zeichenfläche): AUSWAHL (V) · ZEICHNEN (L = Linie, K = Kasten) ·
  SPAWN (P) · GEFAHR (G: Lava, Kreissäge, Turbine, Portale) · LÖSCHEN (X); T = Typ wechseln, H = HUD-Karten aufleuchten lassen.
- Zeichenfläche: ein Finger = Werkzeug, zwei Finger = zoomen/verschieben, Doppeltipp auf leere Fläche = einpassen.
  Laptop: Mausrad = Zoom, Leertaste+Ziehen oder rechte Maustaste = verschieben (Ziehen auf leerer Fläche verschiebt nicht),
  Umschalt = fein (¼), Pfeiltasten = 1 px (Umschalt 10 px), Entf, Strg+Z/Y, Strg+A, Alt beim Zeichnen = nicht einrasten.
- Rechts: mit Auswahl der **Inspektor** (Eigenschaften, großes Steuerkreuz: tippen = 1 Schritt, halten = immer schneller,
  Mitte = 1/5/10 px; Linie Punkt A/B/Ganze, Kasten Ganzer/Größe), sonst die Tabs **MAP** (Check, Speichern/Laden, HUD),
  **RUNDE** (Spieler, + Bot, Modus, Regeln), **BEAMER** (Rahmen, Plattformen zeigen, Weltmaßstab, Vollbild),
  **STEUERUNG** (Presets, Experte, im Testlauf Dummys/CPU). Der Tab folgt dem Modus (Lobby → RUNDE, Map → MAP,
  Testlauf → STEUERUNG), eine eigene Wahl pro Modus bleibt. Am Laptop stehen Inspektor und Tabs untereinander.
- „Als Spieler beitreten“ öffnet den Controller auf demselben Gerät, „Regie“ / „Zur Regie“ (Pausenmenü) führt zurück.
**Testlauf:** Testfigur am Beamer; am Handy öffnet sich der Controller als Overlay, am Laptop Tastatur
(Pfeile/WASD, Leertaste, J/X, K/C, Shift/I, Esc = Ende).

## Wie die Verbindung funktioniert

- Der **Beamer-Browser ist der Server**: Er hält den Raum (Spieler, Einstellungen, Map) und simuliert das Spiel.
- Handys verbinden sich per **WebRTC direkt im WLAN** mit dem Beamer (DataChannel, ca. 5–20 ms).
- **Firestore** wird nur zum Verbindungsaufbau gebraucht (Sammlung `bbSignal`: `room_CODE` vom Beamer,
  `peer_CODE_SPIELERID` vom Handy mit Angebot/Antwort) – danach laufen keine Spieldaten mehr über das Internet.
- **WLAN-Suche:** Browser verstecken ihre lokale Adresse (mDNS, „abc.local“), viele Router lösen das zwischen WLAN-Geräten
  nicht auf. Deshalb fragt der Beamer einmal nach der **Mikrofon-Freigabe** (es wird nichts aufgenommen) – dann gibt der Browser
  die echte Adresse heraus und die Handys finden ihn (`net/lan.ts`). Hinweis dazu steht in der Lobby.
- **Diagnose:** Scheitert ein Handy, steht auf dem Handy und im Signal-Dokument (`fail`), wie weit es kam und welche Wege
  beide Seiten gefunden haben (`lokal-ip`, `lokal-versteckt`, `internet`). Auslesen: `node scripts/bb-signal-check.mjs`.
- Ohne Direktverbindung (z. B. Gast-WLAN, das Geräte voneinander abschottet) kann das Handy nicht beitreten.
  Es gibt bewusst **keine Notlösung** über Firestore (wäre zu träge für ein Prügelspiel).
- Neuladen des Beamers: Raumcode und Spieler bleiben erhalten (localStorage), die Handys verbinden sich neu.
- Neuladen eines Handys: Spieler-ID liegt im localStorage → man landet wieder im selben Slot.

Firestore-Regeln: `bbSignal` und `bbMaps` in `firestore.rules` (veröffentlichen mit `npm run deploy:rules`).
Zum Testen ohne veröffentlichte Regeln im Browser `localStorage.bb_dev_col = 'lobbies'` setzen (offene
Hitzkopf-Sammlung) – danach die Dokumente mit `kind` `bbroom`/`bbpeer`/`bbmap` wieder löschen.

## Beamer-Tipps

- **Trapezkorrektur aus** oder **vor dem Mappen fertig einstellen** – sonst passen die Plattformen nicht mehr.
- Am Beamer den **Spielmodus / Low-Latency-Modus** einschalten.
- Beamer **hoch oder seitlich** aufstellen, damit niemand Schatten wirft.
- Im Editor unter Optionen **„Rahmen + Gitter am Beamer“**: Der weiße Rahmen muss komplett auf der Wand sein.
- Beamer verrutscht? Optionen → **„Ganze Map verschieben/skalieren“** statt neu zeichnen.

## Map-Editor (Regie)

Zeichne die **echten Objekte** der Wand, der Rest wird ergänzt.

| Werkzeug | Bedienung |
|---|---|
| Auswahl (V) | Kasten, Linie, Endpunkt oder Spawn anklicken, dann ziehen (mit Umschalt fein). Bei einem Kasten: Kante/Ecke ziehen = Größe, Anfasser anklicken + Pfeiltasten = pixelgenau. |
| **Kasten (K)** | Rechteck aufziehen, z. B. um einen ganzen Bilderrahmen. **Oberseite = Plattform**, **Seiten = Wände** (Walljump, abschaltbar). Mit Wänden ist der Kasten **rundum fest** (niemand kommt hinein); durchlässig geht nur ohne Wände. Figuren und Effekte werden über Kästen nie gezeichnet. Pro Kasten: *echt* (unsichtbar im Spiel, die Wand ist die Plattform) oder *virtuell* (wird im Spiel als Licht gezeichnet). Duplizieren in der Seitenleiste. |
| Linie (L) | Gerade Linie (Schräge bis 45°, steiler = Wand). Linie/Kasten = Umschalter im Werkzeug ZEICHNEN. |
| Spawn (P) / Löschen (X) | Typ wechseln: T oder im Inspektor. |
| **HUD** | Die vier Prozent-/Leben-Karten im Auswahl-Werkzeug auf der Zeichenfläche ziehen (H lässt sie aufleuchten). Größe und feste Plätze im Tab MAP. |

**Maße in Spielergrößen (H):** 1 H = Figurenhöhe (18 Weltpixel × Weltmaßstab). Alle Längen zeigt der Editor in H an.
Empfehlungen: Hauptplattform 7–12 H, kleine Plattformen 3–4,5 H, Etagenabstand 2,5–4 H, Plattformdicke 0,25–0,4 H,
Kampfzone 45–65 % der Bildbreite, 15–25 % freier Rand.

**Spielbarkeits-Check:** Prüft mit der echten Sprungphysik (Sprung + Doppelsprung, ohne Recovery), ob jede Plattform von der
Hauptplattform aus erreichbar ist. Nicht erreichbare Plattformen sind in der Regie und am Beamer rot markiert, die Seitenleiste
nennt Lücke und maximale Weite. Dazu Hinweise zu fehlender Hauptplattform, zu schmalen/breiten Plattformen und zu enger Stapelung.

**Generator:** Der Code (`shared/generate.ts`) ist vorhanden, die Oberfläche ist vorerst **abgeschaltet** (`GENERATOR_ENABLED = false`).

**Gefahren und Dynamik** (Regie, Werkzeug GEFAHR: hinzufügen, dann ziehen oder im Inspektor einstellen):

| Element | Verhalten |
|---|---|
| **Lava** | Linie ziehen, alles darunter ist Lava (Treffer: 8 % Schaden und Schleudern nach oben, kurze Sperre). Steigt nicht, langsam oder erst im Sudden Death. |
| **Kreissäge** | Fährt zwischen zwei Endpunkten hin und her (Tempo in H/s, Radius in H; Tempo 0 = steht). Treffer: 7 % Schaden und Rückstoß. |
| **Turbine** | Windfeld (Rechteck) mit Richtung, Stärke 1–3 und Takt „an/aus“ in Sekunden (aus „nie“ = immer an). |
| **Portale** | Paar A/B, Geschwindigkeit bleibt erhalten, 50 Frames Sperre gegen Zurückspringen. |
| **Bewegte Plattform** | Nur virtuelle Kästen: Weg (H), Dauer hin+zurück. Figuren fahren mit, kein Kantengriff. |

Gefahren zählen nicht für den Erreichbarkeits-Check.

**Sudden Death:** Mit Zeitlimit über 90 s: In der letzten Minute alle auf 200 %, rotes Pulsieren am Rand, Banner, Sirene und Ticken in den letzten 10 Sekunden. Es steigt Lava von unten (oder deine Lava mit „steigt im Sudden Death“). In der Regie im Tab RUNDE abschaltbar (nur wählbar, wenn ein Zeitlimit über 90 s gilt).

**HUD:** Größe stufenlos per Regler, **feste Positionen** (Unten, Oben, Ecken) oder einzeln mit dem Werkzeug „HUD“ ziehen.

Weitere Optionen: Weltmaßstab (0,25× bis 3×), Rahmen + Gitter am Beamer, Plattformen im Spiel zeigen, ganze Map verschieben/skalieren,
Testlauf mit der Tastatur. Maps werden in Firestore (`bbMaps`) und im Beamer-Browser gespeichert. Der Beamer zeigt im Editor
unten rechts eine kleine Lobby mit QR-Code.

## Steuerung

Links Joystick **oder Steuerkreuz** (Schalter „JOYSTICK | KREUZ“ auf jedem Handy-Bildschirm, auch oben im Controller), rechts **SPRUNG**, **ANGRIFF**, **SPEZIAL**, **SCHILD**.
Spieler geben **keinen Namen** ein: Man heißt wie die gewählte Figur (gleiche Figur doppelt ist erlaubt, die Farbe unterscheidet).

**Laufen:** Leichte Joystick-Auslenkung = langsam gehen (stufenlos), voller Anschlag = Rennen. Beim Steuerkreuz gehst du erst,
nach kurzem Halten oder Doppeltipp in eine Richtung rennst du. Beim **Gehen** bleibt man an Plattformkanten stehen (Kantenbremse),
beim Rennen, Springen oder Fallenlassen (runter) kann man abspringen.

**Wand und Kante:** An steilen Linien (Wänden) rutscht man langsam, wenn man zur Wand drückt, und kann mit SPRUNG abspringen
(3 Wandsprünge pro Luftaufenthalt, kein Doppelsprung verbraucht). An freien Plattformenden greift man automatisch die Kante
(kurz unverwundbar): Hoch oder zur Plattform = hochklettern, SPRUNG = Kantensprung, Runter oder weg = loslassen.

| Eingabe | Move |
|---|---|
| ANGRIFF | schneller Schlag |
| ANGRIFF + hoch | Uppercut |
| ANGRIFF + runter | Feger am Boden |
| ANGRIFF halten (+ hoch/runter) | Smash aufladen (seitlich, Up-Smash, Down-Smash; bis ~1 s, ×1,5) |
| ANGRIFF in der Luft | neutral / vorne / hinten / oben (Uair) / unten (Stampfer) |
| SPEZIAL | Feuerball (Projektil). Nur mit Tube (Ketchup Kid, abgeschaltet): Hot Dog, bei voller Leiste **Final Smash** „Ketchup-Flut“ |
| SPEZIAL + seitlich | Ausfall nach vorn (einmal pro Luftaufenthalt) |
| SPEZIAL + hoch | Recovery, einmal pro Luftaufenthalt, danach hilflos |
| SPEZIAL + runter | wie SPEZIAL. Nur mit Tube: Ketchup-Pfütze (Gegner rutschen aus, max. 3) |
| SCHILD halten | Blocken (Blase schrumpft, bei 0 bricht sie → betäubt) |
| SCHILD + ANGRIFF | Greifen; dann ANGRIFF = Schläge, Richtung = Wurf (vor/zurück/hoch/runter) |
| SCHILD + seitlich / runter | Rolle / Ausweichen auf der Stelle (kurz unverwundbar) |
| SCHILD in der Luft | Luft-Ausweichen (einmal pro Sprung) |
| SCHILD kurz vor dem Aufprall | Tech: sofort wieder stehen statt wegprallen |
| runter | schneller fallen / durch durchlässige Plattformen fallen |

**Wie Smash Bros:** Joystick-Richtung beim Wegfliegen verschiebt den Flugwinkel leicht (DI). An der Kante: ANGRIFF = Kantenangriff,
SCHILD = Rolle auf die Plattform; Kantengriff macht kurz unverwundbar. Nach einem K.O. kommt man auf einer schwebenden Plattform
zurück (kurz unverwundbar, verschwindet nach Bewegung oder 2,5 s). Treffer-Serien zeigen „n HITS“, K.O.s einen Strahl vom Rand,
am Ende Zeitlupe + „GAME!“ (Ansage per Sprachausgabe). Die Final-Smash-Leiste unter dem HUD füllt sich durch Austeilen und Einstecken.

**Regie – Tab RUNDE:** Modus **Leben** oder **Zeit** (K.O. +1, selbst rausfallen −1; ohne Zeitlimit 2 Min.), **Teams** 2 gegen 2
(P1+P3 Rot, P2+P4 Blau, Eigentreffer abschaltbar), **Items** (Senfflasche zum Werfen, Burger heilt 25 %), **Final Smash** an/aus.
**Regie – Spieler:** „+ BOT“ → Dummy (steht), Dummy (springt) (unendlich Leben, zählen nicht fürs Spielende, auch im Testlauf)
oder CPU (Computer-Gegner: läuft hin, springt über Lücken und auf Kästen, greift an); „Prozent zurücksetzen“ nur, wenn ein Dummy da ist. ✕ entfernt Bots sofort, echte Spieler nach zweitem Tipp. Tastatur im Testlauf: Shift/I = Schild.

**Steuergefühl live einstellen:** Tab STEUERUNG: Presets **ARCADE · SMASH 64 · SCHWER · EIGENE** (`FEEL_PRESETS` in
`shared/config.ts`, SMASH 64 = Standardwerte; ein bewegter Regler → EIGENE). Unter „Experte“ (zugeklappt) die Schieberegler (Gehtempo, Renn-Schwelle,
Steuerkreuz-Rennen, Beschleunigung, Bremskraft, Luftsteuerung, Sprunghöhe, Hit-Freeze) und Schaltern (Kantenbremse, Walljump,
Kantengriff). Die Werte wirken sofort (am besten im Testlauf ausprobieren) und gelten für den Raum. Standardwerte: `FEEL_DEFAULTS`
in `shared/config.ts`.

## Modus Invasion (Koop)

Zweiter Spielmodus neben Smash (Regie → Tab RUNDE → Modus **INVASION**): Alle zusammen gegen Wellen von Invasoren,
Roguelike-Upgrades nach jeder Welle. Logik in `display/game/invasion.ts` (Daten/Rechenhilfen in `shared/invasion.ts`),
Zeichnen in `display/invRender.ts`, Anzeigen (Welle, Kern, Karten, Bauphase) in `screens.ts` (`invHud`).

- **Gegner** kommen überraschend (rote Pfeile kurz vorher): Krabbler, Kletterer (klettern Wände hoch, auch alle anderen nach
  kurzem Festhängen), Springer, Flieger (stürzen sich auf den Kern), Bohrer (zerlegen gebaute Wände), Elite (größer, gelber Rand,
  bessere Karten danach). **Boss** (Mutterschiff) alle 5 Wellen und im Finale: schwebt, ruft Krabbler, wirft Bomben, stampft.
- **Kern** (Kristall auf dem breitesten Boden) verteidigen – Regie-Schalter „Kern verteidigen“ aus = nur überleben.
- **Leben statt Prozent:** 100 LP, kleiner Rückstoß. Bei 0 liegt man am Boden; ein Mitspieler stellt sich 2,5 s daneben →
  wieder da. Nach jeder Welle stehen alle wieder auf. Aus dem Bild fallen = zurück zum Start, −15 LP. Spieler treffen sich nicht.
- **Karten** nach jeder Welle: 3 pro Spieler (Seltenheit Normal/Selten/Episch), nur **auf dem eigenen Handy** nebeneinander –
  antippen nimmt die Karte (Stick + ANGRIFF geht auch). Der Beamer zeigt nur, wer schon gewählt hat. Spieler-Karten (Schaden, Tempo, Lebensraub, Kettenblitz, Explosiv, Schockwelle …),
  Team-Karten (Kern reparieren, Erste Hilfe) und höchstens eine Bau-Karte.
- **Bauphase** (Regie: an/aus, 30/60/90 s): echten Gegenstand an die Wand stellen/kleben (Karton, Bilderrahmen, Tasse, Post-it)
  und mit dem Cursor nachzeichnen: Stick bewegt, ANGRIFF = Ecke 1 / Ecke 2, SPRUNG = neu, SPEZIAL = später, SCHILD = fein.
  Wand (blockt, Gegner greifen sie an), Geschützturm (schießt), Stromfalle (Schaden), Heilstation (heilt daneben).
- **Regie:** Wellen 5/10/15/20/∞, Schwierigkeit, Gegnermenge Wenige/Viele/Horde (50/110/200 gleichzeitig), Kern, Bauen + Bauzeit.
  Bots spielen nicht mit. **#bb-check** misst nach der normalen Bildrate 10 s eine volle Horde und empfiehlt die Gegnermenge.

Am Beamer mit `?kb` in der Adresse steuert die Tastatur Spieler 1 (Pfeile, Z = Sprung, X = Angriff, C = Spezial, V = Schild; wie ein Steuerkreuz).

## Neue Figur

1. Ordner `public/beamer-brawlers/characters/<id>/` mit `character.json` anlegen (bestehende kopieren):
   Gewicht, Tempo, Sprunghöhen, `damage`/`knockback`, `projectile` (`feuerball`, `wurfstern`, `stein`, `strahl`, `bumerang`),
   `recovery` (`rakete`, `diagonal`, `wirbel`, `sprung`), `placeholder.pixels` (16 × 20, `T` = Spielerfarbe).
   Optional `weapon`: `{ "kind": "ketchup", "moves": { "jab"|"up"|"sweep"|"smash"|"stomp": { startup, active, recovery, damage, angle, kbBase, kbGrowth, hitbox } } }`
   – nur angegebene Werte ersetzen den Standard-Move. `kind` bestimmt die gezeichnete Waffe (bisher nur `ketchup`).
   Projektil `hotdog` zerplatzt an Boden/Wand und hinterlässt Ketchup-/Gurkenflecken (20 s, max. 36).
2. In `public/beamer-brawlers/characters/index.json` eintragen.
3. Optional eigenes Sprite-Sheet: `sprites.png` + `sprites.json` in den Ordner legen und im Index `"sprites": true` setzen.

`sprites.json`:

```json
{
  "frameWidth": 32, "frameHeight": 32, "anchorX": 16, "anchorY": 32,
  "animations": {
    "idle": { "frames": [0, 1], "durations": [30, 24] },
    "run": { "frames": [2, 3, 4, 5], "frameDuration": 6 },
    "attack_side": { "frames": [6, 7], "frameDuration": 5, "loop": false }
  }
}
```

Animationen: `idle`, `run`, `jump`, `fall`, `attack_side`, `attack_up`, `attack_down`, `attack_down_air`, `smash_charge`,
`smash`, `special`, `recovery`, `hurt`, `helpless`, `ko`. Figur schaut nach rechts; fehlende Animationen fallen auf ähnliche
zurück, fehlt das Sheet → Platzhalter.

## Code

```
BeamerBrawlers.jsx   React-Hülle (#beamer-brawlers = Beamer, #brawler/CODE = Handy), lädt das Spiel erst beim Öffnen
shared/              Typen, Protokoll, Map-Geometrie, config.ts (alle Balancing-Werte)
host/                Raum-Logik (rooms.ts), Hub (Beamer als Server), Maps (Firestore + localStorage)
net/                 WebRTC-Verbindung (link.ts), Verbindungsaufbau über Firestore (signal.ts), Handy-Client
display/             Beamer: Simulation (game/), Rendering, Effekte, Sound, Screens
play/                Handy: Beitreten, Figurenwahl, Warteraum, Map-Editor, Controller, Spielende
common/              Schrift-/Grundstile (alles unter .bbx), Icons, Figuren/Sprites
tests/               Vitest: Physik, Plattformen, Kampf, Regeln
```

Tests: `npm test`, Typprüfung: `npm run typecheck:brawlers`.
Styles sind komplett unter `.bbx` gekapselt (die globalen button/input/h1-Stile aus `App.css` werden dort zurückgesetzt).
