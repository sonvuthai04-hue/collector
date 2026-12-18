# Kartenbinder

Private Sammel-App für Pokémon-Karten und Sealed-Produkte.

- Kartendaten, Bilder und Cardmarket-Preise: [TCGdex](https://tcgdex.dev) (freie API)
- Speicherung: nur im Browser des Geräts (localStorage) – Sicherung über „Einstellungen → Sicherung herunterladen“
- Karten-Scan: Texterkennung mit [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), läuft komplett auf dem Gerät (Dateien in `vendor/tesseract`)
- Kein Build: einfach die Dateien ausliefern (z. B. GitHub Pages)

Pokémon und alle Kartenbilder © Nintendo / Creatures / GAME FREAK / The Pokémon Company. Private, nicht-kommerzielle Nutzung.
