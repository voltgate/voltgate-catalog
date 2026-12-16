# voltgate-catalog

Signierter Addon-Katalog für [voltgate](https://github.com/voltgate/voltgate). voltgate lädt
`index.json` und `index.json.minisig` von GitHub Pages und prüft die Signatur mit dem
Katalog-Schlüssel, der in voltgate fest eingetragen ist (`OFFICIAL_CATALOG_KEY`).

## Aufbau

- `addons/<id>.yaml` – ein Eintrag je Addon:

  ```yaml
  id: forecast-solar
  tier: official # oder community
  homepage: https://github.com/voltgate/voltgate-addons/tree/main/addons/forecast-solar
  license: Apache-2.0
  channels:
    stable:
      version: 1.0.0
      url: https://github.com/voltgate/voltgate-addons/releases/download/forecast-solar-v1.0.0/forecast-solar-1.0.0.zip
      sha256: <64 Hex-Zeichen>
    beta: # optional, muss neuer sein als stable
      version: 1.1.0-beta.1
      url: …
      sha256: …
  ```

  Die URL zeigt auf ein unveränderliches Release-Asset (ZIP aus `voltgate-addon pack`).
- `scripts/check.mjs` – prüft alle Einträge und gibt einen Bericht aus (Exit-Code 1 bei Fehlern).
- `scripts/build-index.mjs` – baut `dist/index.json` und signiert ihn nach `dist/index.json.minisig`.
- `vendor/voltgate-sdk-*.tgz` – `@voltgate/sdk` als lokaler Tarball, bis das Paket auf npm liegt
  (`npm run sdk:pack` packt ihn mit `scripts/pack-packages.mjs` aus `../voltgate` wie für npm und
  installiert ihn; vorher dort `npm run build`).

## Index-Format

`build-index.mjs` schreibt je Addon `id`, `tier`, `homepage`, `license` und je Kanal `version`, `url`,
`sha256` und einen Auszug aus dem Manifest. Den Auszug bildet `catalogExcerpt` aus
`@voltgate/sdk/internal` (dieselbe Funktion nutzt der Fake-Katalog der voltgate-Tests):

- `name`, `description`, `categories`, `dependencies`, `permissions`, `engines`, `locales`
- `devices` (nur, wenn vorhanden): je Gerätetyp `type`, `name`, `description`, `recommended` und
  `provides`, ohne Config. Damit bietet der Dialog „Gerät hinzufügen“ Typen nicht installierter Addons an
- `discovery.mdns` (nur, wenn vorhanden): mDNS-Service-Typen für Vorschläge in der Inbox
- `texts.<de|en>`: Name und Beschreibung des Addons aus `i18n/<lang>.json`, dazu unter `devices` je
  Gerätetyp Name und Beschreibung (gekürzt auf 200 bzw. 2000 Zeichen)

Alle Felder ab `devices` sind optional, und die Objekte erlauben zusätzliche Felder: Ältere voltgate-
Versionen lesen neue Indizes, neue Versionen lesen alte.

## Aufnahmeregeln

Ein Addon kommt in den Katalog, wenn

1. **die Lizenz OSI-anerkannt ist** (SPDX-ID, z. B. `MIT`, `Apache-2.0`, `GPL-3.0-or-later`) und im
   Manifest und im Eintrag gleich lautet. Empfohlen ist eine freizügige Lizenz (`Apache-2.0`, `MIT`,
   `BSD-*`, `ISC` u. a.): Nur dann kann voltgate Code aus dem Addon später in den Core übernehmen.
   Copyleft-Lizenzen (GPL, AGPL, LGPL, MPL, EPL …) sind erlaubt, `check.mjs` meldet sie als W103,
2. **`engines.voltgate`** ein gültiger Versionsbereich ist, der zur aktuellen Plattform-API passt,
3. **die Berechtigungen** (`network`, `history`, `upload`) zum Zweck passen und ein Worker oder
   Prozess sie nutzt; Sprachpakete (`locale`) haben keine Berechtigungen und keinen Code,
4. **alle Abhängigkeiten** im Katalog stehen und eine Version den geforderten Bereich erfüllt,
5. **`check.mjs` ohne Fehler** durchläuft (sha256, Manifest, id und Version, Pflichtdateien) und
6. **ein Review** durch die Maintainer stattgefunden hat: Code gelesen, Netzwerkziele plausibel,
   keine Telemetrie ohne Zustimmung.

`tier: official` erhalten nur Addons aus dem voltgate-Repository. Alle anderen sind `community` und
erscheinen in voltgate mit dem Hinweis „von Dritten“.

## Befunde von check.mjs

| Code | Bedeutung |
|---|---|
| E101 | Eintrag ungültig (id, Dateiname, tier, homepage, channels) |
| E102 | Lizenz nicht OSI-anerkannt |
| E103 | Release-Felder ungültig (version, url, sha256) |
| E201 | Download fehlgeschlagen (auch über 20 MB) |
| E202 | sha256 passt nicht |
| E204 | Paket oder Manifest ungültig |
| E205 | id oder Version im Paket ≠ Eintrag |
| E206 | Lizenz im Manifest ≠ Eintrag |
| E207 | `engines.voltgate` ist kein gültiger Bereich |
| E208 | Berechtigungen passen nicht zu Kategorien bzw. Laufzeit |
| E301 | Abhängigkeit steht nicht im Katalog |
| E302 | keine Version der Abhängigkeit erfüllt den Bereich |
| W101 | beta ist nicht neuer als stable |
| W102 | Gerätetyp ohne Namen in `de` oder `en` (wird vor der Installation nur mit seinem Schlüssel angezeigt) |
| W103 | Lizenz nicht freizügig (Copyleft): Übernahme von Code in den Core nur mit Zustimmung der Urheber |
| W201 | `history: write` ohne Kategorie `function` |

## Signatur

Der Katalog-Schlüssel ist ein minisign-Ed25519-Schlüsselpaar. Erzeugen (einmalig, mit Passwort):

```sh
minisign -G -E -p voltgate-catalog.pub -s ~/.minisign/voltgate-catalog.key
```

`-E` ist nötig: minisign ab 0.13 erzeugt sonst einen SLH-DSA-Schlüssel, den voltgate nicht prüft. Der
private Schlüssel bleibt außerhalb der Repos; `build-index.mjs` liest seinen Pfad aus
`VOLTGATE_CATALOG_KEY` und ruft `minisign -S` auf (Passwort interaktiv bzw. über stdin). Den Public Key
trägt man in voltgate als `OFFICIAL_CATALOG_KEY` (`packages/sdk/src/internal/project.ts`) ein.
Schlüssel ohne Passwort (nur Tests, `test/fixtures/`) signiert das Skript selbst.

## Befehle

```sh
npm install
npm run check                                   # Bericht
VOLTGATE_CATALOG_KEY=~/.minisign/voltgate-catalog.key npm run build-index
npm test                                        # Tests mit lokalen Fixtures
```

## Offizielle Addons eintragen

Die Einträge der offiziellen Addons (`tier: official`) schreibt `voltgate-addon release` direkt
in `addons/`, und zwar aus beiden Repos, die Addons enthalten:

- [voltgate-addons](https://github.com/voltgate/voltgate-addons) (Geräte und Dienste):
  `npm run release`
- [voltgate](https://github.com/voltgate/voltgate) (Views und Strategien, ohne `hello-worker`):
  `node scripts/release-addons.mjs`

Beide bauen nur Addons, deren Version noch nicht im Kanal steht, und nennen je ZIP den Befehl zum
Hochladen (`gh release create <id>-v<version> <zip> --latest=false`). Danach laufen hier
`npm run check` und ein Commit bzw. Pull Request mit den geänderten YAML-Dateien.

## Veröffentlichung

`.github/workflows/catalog.yml`: Bei Pull Requests läuft `check`. Auf `main` laufen `check` und
`build-index`; signiert wird in der Environment `signing` (manuelle Freigabe, Secrets
`VOLTGATE_CATALOG_KEY` und `VOLTGATE_CATALOG_KEY_PASSWORD`), veröffentlicht über GitHub Pages.

## Lizenz

Apache-2.0, siehe `LICENSE`. Die Addons selbst stehen unter ihrer eigenen Lizenz (Feld `license`).
Beiträge: [CONTRIBUTING.md](CONTRIBUTING.md).
