# Beamer Brawlers

Platform-Fighter für **Beamer + Handys**, direkt im Browser auf der Hitzkopf-Seite (Kachel „Party & Quiz“).
Das Spiel wird an eine Wand projiziert; die Plattformen sind echte Gegenstände an der Wand (Bilderrahmen, Regale),
die der Host per Handy nachzeichnet. Alle spielen mit dem Handy als Controller – ohne App, ohne Installation.

## Spielen

1. Laptop an den Beamer, `https://nkillich.github.io/Hitzkopf/#beamer-brawlers` öffnen (oder Startseite → Beamer Brawlers).
   **F** = Vollbild, einmal klicken für Ton.
2. Alle Handys ins **selbe WLAN** wie den Laptop. QR-Code an der Wand mit der Kamera-App scannen
   (oder auf der Startseite → Beamer Brawlers → Mitspielen → Raumcode eingeben).
3. Das erste Handy ist **Host** (Krone): Map zeichnen, Leben/Zeitlimit einstellen, Start drücken.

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

## Map-Editor (Host-Handy, Querformat)

| Werkzeug | Bedienung |
|---|---|
| Zeichnen | Finger ziehen = gerade Linie. Fast waagerecht rastet waagerecht ein (abschaltbar). |
| Auswahl | Linie/Endpunkt antippen, dann irgendwo ziehen – bewegt sich gedämpft (0,3×). |
| Pfeiltasten | 1 / 5 / 10 Beamer-Pixel pro Schritt, gedrückt halten wiederholt. |
| Spawn | Bis zu 4 Spawnpunkte, ohne Punkte automatisch über den längsten Plattformen. |
| Typ | durchlässig (gestrichelt) ↔ fest (durchgezogen). Steiler als 45° = Wand. |
| Löschen | Linie oder Spawn antippen. |

Weltmaßstab (Optionen) skaliert Figuren, Sprunghöhe, Tempo und Hitboxen. Test-Knopf: Testfigur für den Host.
Maps werden in Firestore (`bbMaps`, geräteübergreifend) und als Kopie im Beamer-Browser gespeichert.

## Steuerung

| Eingabe | Move |
|---|---|
| ANGRIFF | schneller Schlag |
| ANGRIFF + hoch | Uppercut |
| ANGRIFF + runter | Feger am Boden, Stampfer in der Luft |
| ANGRIFF halten | Smash-Schlag aufladen (bis ~1 s, ×1,5) |
| SPEZIAL | Projektil (je Figur anders) |
| SPEZIAL + hoch | Recovery, einmal pro Luftaufenthalt, danach hilflos |
| Joystick runter | schneller fallen / durch durchlässige Plattformen fallen |

Am Beamer mit `?kb` in der Adresse (z. B. `…/Hitzkopf/?kb#beamer-brawlers`) steuert die Tastatur Spieler 1
(Pfeile, Z = Sprung, X = Angriff, C = Spezial).

## Neue Figur

1. Ordner `public/beamer-brawlers/characters/<id>/` mit `character.json` anlegen (bestehende kopieren):
   Gewicht, Tempo, Sprunghöhen, `damage`/`knockback`, `projectile` (`feuerball`, `wurfstern`, `stein`, `strahl`, `bumerang`),
   `recovery` (`rakete`, `diagonal`, `wirbel`, `sprung`), `placeholder.pixels` (16 × 20, `T` = Spielerfarbe).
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
