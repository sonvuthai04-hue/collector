# Kartenbinder

Private Sammel-App für Pokémon-Karten und Sealed-Produkte.

- Kartendaten, Bilder und Cardmarket-Preise: [TCGdex](https://tcgdex.dev) (freie API)
- Speicherung: nur im Browser des Geräts (localStorage) – Sicherung über „Einstellungen → Sicherung herunterladen“
- Karten-Scan: Bild-Abgleich (Fingerabdruck jedes Kartenbilds, inkl. japanischer, `cardhash.js` + `data/hashes.*`), läuft auf dem Gerät. Neu erzeugen nach neuen Sets: `node tools/build-hashes.js`
- Rückfall: Texterkennung mit [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), Dateien in `vendor/tesseract`
- Kein Build: einfach die Dateien ausliefern (z. B. GitHub Pages)

Pokémon und alle Kartenbilder © Nintendo / Creatures / GAME FREAK / The Pokémon Company. Private, nicht-kommerzielle Nutzung.

## Teleprompter (`/teleprompter/`)

Eigenständige Handy-App: Skript schreiben, mit Frontkamera aufnehmen und dabei ablesen. Aufnahme bleibt auf dem Gerät („Video speichern“ → teilen/sichern). Skripte in localStorage.
