# Beitragen zu voltgate-catalog

Hier stehen die Einträge des Marketplace von [voltgate](https://github.com/voltgate/voltgate). Ein
Beitrag ist meist ein neues oder aktualisiertes Addon: eine Datei `addons/<id>.yaml`.

## Addon einreichen

1. Addon mit `npx voltgate-addon pack` packen. Das legt die ZIP und den Eintrag `<id>.yaml` unter
   `release/` ab.
2. Die ZIP als unveränderliches Release-Asset veröffentlichen (z. B. GitHub Release) und die URL im
   Eintrag prüfen.
3. Den Eintrag nach `addons/` legen, `npm run check` ausführen und einen Pull Request stellen.
4. Nach dem Review durch die Maintainer erscheint das Addon im signierten Index.

Die Aufnahmeregeln und die Befunde von `check.mjs` stehen in der [README](README.md).

## Lizenz

Dein Addon behält seine eigene Lizenz (Feld `license` im Manifest und im Eintrag). Der Katalog
verlangt eine von der OSI anerkannte Lizenz. Empfohlen ist eine freizügige wie Apache-2.0 oder MIT:
Dann kann voltgate Teile deines Addons später in den Core übernehmen. Copyleft-Lizenzen (GPL, AGPL,
LGPL, MPL …) sind erlaubt; `check.mjs` meldet sie als `W103`, denn eine Übernahme in den Core geht dann
nur mit deiner Zustimmung.

Die Einträge (`addons/*.yaml`) und die Skripte dieses Repositorys stehen unter der
[Apache License 2.0](LICENSE). Nach deren Abschnitt 5 gilt das auch für deine Beiträge hier; eine
zusätzliche Vereinbarung (CLA) gibt es nicht.

## Developer Certificate of Origin (DCO)

Mit jedem Commit bestätigst du das [Developer Certificate of Origin 1.1](https://developercertificate.org):
Du darfst den Beitrag unter der Lizenz des Projekts einreichen (verbindlich ist der englische Text).
Dazu gehört in jede Commit-Nachricht eine Zeile `Signed-off-by` mit deinem Namen und einer
erreichbaren E-Mail-Adresse; `git commit -s` schreibt sie selbst, `git rebase --signoff main`
ergänzt vergessene. Ein Pseudonym ist in Ordnung, wenn du unter diesem Namen bekannt und erreichbar
bist. Der Workflow `dco` prüft jeden Pull Request; Merge-Commits sind ausgenommen.

Commit-Nachrichten folgen Conventional Commits auf Deutsch, z. B. `feat(addons): wallbox-x 1.2.0`.
