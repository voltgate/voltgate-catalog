// Einträge des Katalogs: eine YAML-Datei je Addon unter addons/<id>.yaml
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";

/**
 * `published` (Tag des Release) und `notes` (Release-Hinweise, Klartext) sind optional, ebenso
 * `added` (Tag der Aufnahme in den Katalog); alle Tage als `YYYY-MM-DD`
 * @typedef {{ version: string, url: string, sha256: string, published?: string, notes?: string }} ChannelRelease
 * @typedef {{
 *   id: string, tier: string, homepage: string, license: string, added?: string,
 *   channels: { stable?: ChannelRelease, beta?: ChannelRelease },
 *   file: string
 * }} CatalogEntry
 */

/**
 * Liest alle `*.yaml` in `dir`, sortiert nach Dateiname
 * @param {string} dir
 * @returns {Promise<CatalogEntry[]>}
 */
export async function loadEntries(dir) {
  const files = (await readdir(dir)).filter((name) => name.endsWith(".yaml")).sort();
  const entries = [];
  for (const file of files) {
    const text = await readFile(join(dir, file), "utf8");
    let data;
    try {
      data = parse(text);
    } catch (err) {
      throw new Error(`${file}: kein gültiges YAML: ${err instanceof Error ? err.message : err}`, {
        cause: err,
      });
    }
    entries.push({ ...data, file });
  }
  return entries;
}
