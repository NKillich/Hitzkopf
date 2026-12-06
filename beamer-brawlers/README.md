# Beamer Brawlers

Lokaler Multiplayer-Platform-Fighter für **Beamer + Handys**. Teil des Hitzkopf-Universums, Kategorie Spiele.
Das Spiel wird an eine Wand projiziert; die Plattformen sind echte Gegenstände an der Wand (Bilderrahmen, Regale),
die der Host per Handy nachzeichnet. Alle spielen mit dem Handy als Controller im Browser – ohne App.

> Läuft nur lokal (Laptop als Server im WLAN), nicht auf GitHub Pages.

## Start

```powershell
cd beamer-brawlers
npm install      # nur beim ersten Mal
npm run dev
```

Die Konsole zeigt zwei Adressen:

- **Beamer:** `http://localhost:5190/display` auf dem Laptop öffnen, Fenster auf den Beamer ziehen, **F** = Vollbild.
  Einmal klicken oder eine Taste drücken, damit der Browser Ton erlaubt.
- **Handys:** QR-Code an der Wand mit der Kamera-App scannen (oder `http://<Laptop-IP>:5190/play` eintippen und den Raumcode eingeben).

Der Port lässt sich ändern: `$env:PORT=5191; npm run dev`.
Ohne Vite (schneller, z. B. für den Spieleabend): `npm run build` und danach `npm start`.

## Handys verbinden

- Alle Handys müssen im **selben WLAN** wie der Laptop sein. Gast-WLANs blockieren oft Verbindungen zwischen Geräten.
- Windows fragt beim ersten Start nach der **Firewall** → für **private Netzwerke** erlauben. Das WLAN muss in Windows als „Privat“ eingestellt sein.
- Hat der Laptop mehrere Netzwerk-Adressen (VPN, WSL, VirtualBox …), wählt das Spiel die wahrscheinlichste. Stimmt sie nicht: am Beamer **N** drücken, um durchzuschalten.
- Das erste Handy wird **Host** (Krone). Der Host stellt Leben und Zeitlimit ein, öffnet den Map-Editor und startet das Spiel.
- Verbindungsabbruch: Seite einfach neu laden – die Spieler-ID liegt im Handy (localStorage), man landet wieder im selben Slot.
- **iPhone:** Webseiten können dort nicht in den Vollbild-Modus. Tipp: in Safari „Teilen → Zum Home-Bildschirm“, dann startet der Controller ohne Browserleiste.
- **Bildschirm bleibt an:** Die Wake-Lock-Funktion der Browser braucht HTTPS. Im lokalen Netz (HTTP) nutzt das Spiel deshalb ein unsichtbares Mini-Video als Ersatz. Klappt das auf einem Handy nicht, die automatische Bildschirmsperre kurz hochsetzen.

## Beamer-Tipps

- **Trapezkorrektur aus** oder **vor dem Mappen fertig einstellen**. Jede spätere Änderung verschiebt das Bild – die Plattformen passen dann nicht mehr.
- Am Beamer den **Spielmodus / Low-Latency-Modus** einschalten (sonst merkliche Verzögerung).
- Beamer **hoch oder seitlich** aufstellen, damit die Spieler keine Schatten auf die Wand werfen.
- Im Editor unter Optionen **„Rahmen + Gitter am Beamer“** einschalten: Der weiße Rahmen muss komplett auf der Wand sein.
- Ist der Beamer verrutscht: im Editor unter Optionen **„Ganze Map verschieben“** bzw. **„Ganze Map skalieren“** statt neu zu zeichnen.
- Die Spielwelt ist fest 16:9. Bei 16:10- oder 4:3-Beamern bleibt der Rest schwarz (= kein Licht).

## Map-Editor (Host-Handy, Querformat)

| Werkzeug | Bedienung |
|---|---|
| Zeichnen | Finger ziehen = gerade Linie. Fast waagerechte Linien rasten exakt waagerecht ein (abschaltbar in Optionen). |
| Auswahl | Linie antippen = ganze Linie, Endpunkt antippen = nur dieser Punkt. Danach **irgendwo** ziehen: bewegt sich gedämpft (0,3×), der Finger verdeckt nichts. Tippen ins Leere hebt die Auswahl auf. |
| Pfeiltasten | 1 / 5 / 10 Beamer-Pixel pro Schritt (Mitte tippen), gedrückt halten wiederholt. |
| Spawn | Tippen setzt bis zu 4 Spawnpunkte. Ohne Spawnpunkte verteilt das Spiel sie automatisch über den längsten Plattformen. |
| Typ | Linie antippen: **durchlässig** (gestrichelt, von unten durchspringbar, mit Joystick runter durchfallen) ↔ **fest** (durchgezogen). |
| Löschen | Linie oder Spawn antippen. |

- Linien steiler als 45° sind automatisch **Wände** (immer fest, blockieren seitlich).
- Zwei Finger: Zoomen und Verschieben. Dazu Rückgängig/Wiederholen, Speichern/Laden.
- **Weltmaßstab** (Optionen): skaliert Figuren, Sprunghöhe, Tempo und Hitboxen gemeinsam – damit das Spiel zu den echten Abständen an deiner Wand passt.
- **Test**: Eine Testfigur erscheint, der Host steuert sie direkt. Änderungen an der Map wirken sofort.
- Gespeichert wird im Ordner `maps/` (JSON, eine Datei pro Map) und zusätzlich im Browser des Beamers.

## Steuerung

Links Floating-Joystick (erscheint dort, wo der Daumen aufsetzt), rechts **SPRUNG**, **ANGRIFF**, **SPEZIAL**.
Springen geht nur über den Sprung-Button, nicht über den Joystick.

| Eingabe | Move |
|---|---|
| ANGRIFF | schneller Schlag |
| ANGRIFF + hoch | Uppercut (schleudert nach oben) |
| ANGRIFF + runter | am Boden Feger, in der Luft Stampfer (schleudert nach unten) |
| ANGRIFF halten | Smash-Schlag aufladen (bis ~1 s, bis ×1,5 Schaden und Knockback) |
| SPEZIAL | Projektil (je Figur anders) |
| SPEZIAL + hoch | Recovery-Move, einmal pro Luftaufenthalt; danach hilflos bis zur Landung |
| Joystick runter | in der Luft schneller fallen, am Boden durch durchlässige Plattformen fallen |

Treffer: Handy vibriert (Android) und blitzt kurz rot (alle, auch iPhone).

Zum Testen ohne Handy: `http://localhost:5190/display?kb=1` – dann steuert die Tastatur Spieler 1
(Pfeile, Z = Sprung, X = Angriff, C = Spezial).

## Balancing

Alle Werte stehen zentral in [`shared/config.ts`](shared/config.ts): Physik (Schwerkraft, Reibung, Coyote Time,
Input-Puffer), Knockback-Formel, Hitstun/Hitlag, Moves (Startup/Active/Recovery-Frames, Hitboxen), Projektile,
Recovery-Typen, Blast-Zones, Respawn.

Knockback = Basis + (Prozent × Schaden × Wachstum) / Gewicht.

## Neue Figur hinzufügen

1. Ordner `public/assets/characters/<id>/` anlegen (`<id>` = kleingeschrieben, z. B. `lukas`).
2. `character.json` hineinlegen – am einfachsten eine bestehende kopieren:

```json
{
  "id": "lukas",
  "name": "LUKAS",
  "archetype": "Allrounder",
  "weight": 100,
  "runSpeed": 2.3,
  "airSpeed": 1.8,
  "jumpHeight": 50,
  "doubleJumpHeight": 44,
  "fallSpeed": 1.0,
  "damage": 1.0,
  "knockback": 1.0,
  "projectile": "feuerball",
  "recovery": "rakete",
  "placeholder": { "palette": { "a": "#5A3A2B" }, "pixels": ["…20 Zeilen à 16 Zeichen…"] }
}
```

   - `projectile`: `feuerball`, `wurfstern`, `stein`, `strahl` oder `bumerang`
   - `recovery`: `rakete`, `diagonal`, `wirbel` oder `sprung`
   - `placeholder.pixels`: 16 × 20 Pixel, `.` = durchsichtig, `T` = Spielerfarbe (Oberteil), andere Buchstaben aus `palette`.
     Wird für Menüs und HUD-Porträt genutzt und als Spielfigur, solange es kein Sprite-Sheet gibt.
3. Optional die Reihenfolge in `public/assets/characters/order.json` ergänzen.
4. Seite neu laden – die Figur ist sofort wählbar. Fehlerhafte Dateien stehen in der Server-Konsole.

### Eigenes Sprite-Sheet (z. B. aus Aseprite)

`sprites.png` (Frames in einem Raster, Standard 32 × 32 px, zeilenweise nummeriert ab 0) und `sprites.json` in den Figurenordner legen:

```json
{
  "frameWidth": 32,
  "frameHeight": 32,
  "anchorX": 16,
  "anchorY": 32,
  "animations": {
    "idle": { "frames": [0, 1], "durations": [30, 24] },
    "run": { "frames": [2, 3, 4, 5], "frameDuration": 6 },
    "attack_side": { "frames": [6, 7], "frameDuration": 5, "loop": false }
  }
}
```

- Animationen: `idle`, `run`, `jump`, `fall`, `attack_side`, `attack_up`, `attack_down`, `attack_down_air`, `smash_charge`, `smash`,
  `special`, `recovery`, `hurt`, `helpless`, `ko`. Dauer in Frames (60 pro Sekunde).
- `anchorX`/`anchorY` = Punkt zwischen den Füßen. Die Figur schaut im Sheet nach **rechts**, links wird gespiegelt.
- Fehlende Animationen fallen auf ähnliche zurück (z. B. `attack_down_air` → `attack_down`). Fehlt das ganze Sheet oder ist es kaputt,
  nimmt das Spiel automatisch den Platzhalter.
- Die Hitboxen hängen nicht am Sprite, sondern an den Moves in `shared/config.ts`.

## Projektaufbau

```
server/         Node-Server: HTTP (Vite im Dev-Modus), socket.io, Räume, Maps speichern, LAN-IP
shared/         Gemeinsame Typen, Protokoll, Map-Geometrie, config.ts (Balancing)
src/display/    Beamer: Simulation (game/), Rendering, Effekte, Sound, Screens
src/play/       Handy: Beitreten, Figurenwahl, Warteraum, Map-Editor, Controller, Spielende
src/common/     Schriften, Icons, Figuren/Sprites
public/assets/characters/   Figuren (eine pro Ordner)
maps/           Gespeicherte Maps
tests/          Vitest: Physik, Plattformen, Kampf, Regeln
```

Der Beamer simuliert das Spiel (feste 60 Hz, eigene Physik ohne Engine). Handys schicken nur Inputs
(`[x, y, Buttons]`, bei Änderung + Heartbeat) über den Server; der Beamer schickt Prozent, Leben und Treffer zurück.
Schild und Griff sind noch nicht drin – neue Aktionen kommen als weitere `kind` in `Fighter.start()`/`stepAction()`
und als Button-Bit in `BTN` (`shared/protocol.ts`).

## Tests

```powershell
npm test           # Physik, Plattformen, Kampf, Regeln
npm run typecheck
```
