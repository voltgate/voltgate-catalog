// Prüfung der Katalog-Einträge nach dem Vorbild des ioBroker-repocheckers: je Eintrag und Kanal
// ZIP laden (mit Limit), sha256, Manifest mit @voltgate/sdk, id/Version, Lizenz, engines,
// Abhängigkeiten im Katalog, Berechtigungen gegen Kategorien und Angaben zum Release (Tage, Hinweise). Ergebnis als Befunde mit Code.
import {
  VERSION_PATTERN,
  assertPackageFiles,
  catalogExcerpt,
  errorMessage,
  isSafeRelativePath,
  isValidAddonId,
  isValidRange,
  parseManifest,
  satisfies,
} from "@voltgate/sdk/internal";
import { verifySha256 } from "@voltgate/sdk/internal/node";
import { CATALOG_NOTES_MAX } from "@voltgate/sdk/schema";
import { strFromU8, unzipSync } from "fflate";
import { downloadWithRetry } from "./download.mjs";
import { isPermissive, nonOsiLicenses } from "./licenses.mjs";

export const MAX_ZIP_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 1000;
const TIERS = ["official", "community"];
const CHANNELS = ["stable", "beta"];
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * @typedef {{ level: "error" | "warning", code: string, message: string, channel?: string }} Finding
 * @typedef {{ version: string, url: string, sha256: string, manifest: object, excerpt: object }} CheckedRelease
 * @typedef {{ id: string, file: string, findings: Finding[], releases: Record<string, CheckedRelease> }} EntryResult
 * @typedef {{ fetch?: typeof fetch, allowHttp?: boolean, wait?: (ms: number) => Promise<unknown> }} CheckOptions
 */

/**
 * Prüft alle Einträge; `ok` ist falsch, sobald ein Befund der Stufe `error` vorliegt
 * @param {import("./entries.mjs").CatalogEntry[]} entries
 * @param {CheckOptions} [options]
 * @returns {Promise<{ ok: boolean, results: EntryResult[] }>}
 */
export async function checkCatalog(entries, options = {}) {
  const results = [];
  for (const entry of entries) results.push(await checkEntry(entry, options));
  checkDependencies(results, entries);
  const ok = results.every((r) => r.findings.every((f) => f.level !== "error"));
  return { ok, results };
}

/**
 * @param {import("./entries.mjs").CatalogEntry} entry
 * @param {CheckOptions} options
 * @returns {Promise<EntryResult>}
 */
async function checkEntry(entry, options) {
  /** @type {EntryResult} */
  const result = { id: String(entry.id), file: entry.file, findings: [], releases: {} };
  const report = finder(result);
  checkEntryFields(entry, report, options);
  for (const channel of CHANNELS) {
    const release = entry.channels?.[channel];
    if (!release) continue;
    const checked = await checkRelease(entry, release, report.on(channel), options);
    if (checked) result.releases[channel] = checked;
  }
  checkChannelOrder(result, report);
  return result;
}

/** Hilfsfunktionen zum Sammeln von Befunden, optional mit Kanal */
function finder(result, channel) {
  const add = (level) => (code, message) =>
    result.findings.push({ level, code, message, ...(channel ? { channel } : {}) });
  return { error: add("error"), warning: add("warning"), on: (c) => finder(result, c) };
}

function checkEntryFields(entry, report, options) {
  if (!isValidAddonId(String(entry.id))) report.error("E101", `id „${entry.id}“ ist ungültig`);
  if (entry.file !== `${entry.id}.yaml`) report.error("E101", `Datei muss ${entry.id}.yaml heißen`);
  if (!TIERS.includes(entry.tier)) report.error("E101", `tier muss official oder community sein`);
  if (!isUrl(entry.homepage, options)) report.error("E101", "homepage muss eine https-URL sein");
  checkLicense(entry.license, report);
  if (entry.added !== undefined && !isDate(entry.added)) {
    report.error("E104", "added muss ein Tag im Format YYYY-MM-DD sein");
  }
  const channels = Object.keys(entry.channels ?? {});
  if (channels.length === 0 || channels.some((c) => !CHANNELS.includes(c))) {
    report.error("E101", "channels braucht stable und/oder beta, sonst nichts");
  }
}

/**
 * OSI-Lizenz ist Pflicht (E102). Copyleft ist erlaubt, wird aber gemeldet (W103): Code daraus kann
 * nur mit Zustimmung der Urheber in den Apache-2.0-Core übernommen werden.
 */
function checkLicense(value, report) {
  const license = typeof value === "string" ? value : "";
  const bad = nonOsiLicenses(license);
  if (bad.length > 0) {
    report.error("E102", `Lizenz nicht OSI-anerkannt: ${bad.join(", ")}`);
  } else if (!isPermissive(license)) {
    report.warning("W103", `Lizenz ${license} ist nicht freizügig; Übernahme in den Core nur mit Zustimmung`);
  }
}

/** Beta muss neuer sein als Stable, sonst ist sie wirkungslos */
function checkChannelOrder(result, report) {
  const { stable, beta } = result.releases;
  if (stable && beta && !isNewer(beta.version, stable.version)) {
    report.warning("W101", `beta ${beta.version} ist nicht neuer als stable ${stable.version}`);
  }
}

function isNewer(a, b) {
  return satisfies(a, `>${b}`);
}

function isUrl(value, options) {
  if (typeof value !== "string") return false;
  return value.startsWith("https://") || (options.allowHttp === true && value.startsWith("http://"));
}

/**
 * Ein Release: Felder, Download, sha256, Paket und Manifest
 * @returns {Promise<CheckedRelease | null>}
 */
async function checkRelease(entry, release, report, options) {
  checkReleaseInfo(release, report);
  if (!checkReleaseFields(release, report, options)) return null;
  let bytes;
  try {
    const limits = { fetch: options.fetch, maxBytes: MAX_ZIP_BYTES };
    bytes = await downloadWithRetry(release.url, limits, options.wait);
    verifySha256(bytes, release.sha256, `${entry.id} ${release.version}`);
  } catch (err) {
    report.error(bytes ? "E202" : "E201", errorMessage(err));
    return null;
  }
  const pkg = readPackage(bytes, report);
  if (!pkg) return null;
  checkManifest(entry, release, pkg.manifest, report);
  return { ...release, manifest: pkg.manifest, excerpt: pkg.excerpt };
}

function checkReleaseFields(release, report, options) {
  const problems = [];
  if (!VERSION_PATTERN.test(String(release.version))) problems.push("version");
  if (!isUrl(release.url, options)) problems.push("url (https)");
  if (!SHA256.test(String(release.sha256))) problems.push("sha256 (64 Hex-Zeichen)");
  if (problems.length > 0) report.error("E103", `Ungültige Felder: ${problems.join(", ")}`);
  return problems.length === 0;
}

/** Angaben zum Release (E104): `published` als Tag, `notes` als Text mit höchstens 4000 Zeichen */
function checkReleaseInfo(release, report) {
  const problems = [];
  if (release.published !== undefined && !isDate(release.published)) {
    problems.push("published (YYYY-MM-DD)");
  }
  const { notes } = release;
  if (notes !== undefined && (typeof notes !== "string" || notes.length > CATALOG_NOTES_MAX)) {
    problems.push(`notes (Text, höchstens ${CATALOG_NOTES_MAX} Zeichen)`);
  }
  if (problems.length > 0) report.error("E104", `Ungültige Angaben zum Release: ${problems.join(", ")}`);
}

/** Tag als `YYYY-MM-DD`, den es im Kalender gibt (YAML liefert ihn als Text) */
function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Entpackt mit Grenzen, prüft Pfade, Manifest und Pflichtdateien und bildet den Index-Auszug */
function readPackage(bytes, report) {
  try {
    const files = unzipLimited(bytes);
    const raw = files["voltgate-addon.json"];
    if (!raw) throw new Error("voltgate-addon.json fehlt");
    const manifest = parseManifest(JSON.parse(strFromU8(raw)));
    assertPackageFiles(manifest, Object.keys(files));
    const { manifest: excerpt, missingTexts } = catalogExcerpt(manifest, files);
    for (const { type, lang } of missingTexts) {
      report.warning("W102", `Gerätetyp ${type} ohne Text in ${lang}`);
    }
    return { manifest, excerpt };
  } catch (err) {
    report.error("E204", `Paket ungültig: ${errorMessage(err)}`);
    return null;
  }
}

function unzipLimited(bytes) {
  let total = 0;
  let count = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      count += 1;
      total += file.originalSize;
      if (count > MAX_FILES) throw new Error(`mehr als ${MAX_FILES} Dateien`);
      if (total > MAX_ZIP_BYTES) throw new Error(`entpackt größer als ${MAX_ZIP_BYTES} Bytes`);
      if (!file.name.endsWith("/") && !isSafeRelativePath(file.name)) {
        throw new Error(`unzulässiger Pfad ${file.name}`);
      }
      return !file.name.endsWith("/");
    },
  });
  return files;
}

function checkManifest(entry, release, manifest, report) {
  if (manifest.id !== entry.id || manifest.version !== release.version) {
    const actual = `${manifest.id} ${manifest.version}`;
    report.error("E205", `Paket ist ${actual}, Eintrag nennt ${entry.id} ${release.version}`);
  }
  if (manifest.license !== entry.license) {
    report.error("E206", `Lizenz im Manifest (${manifest.license}) ≠ Eintrag (${entry.license})`);
  }
  if (!isValidRange(manifest.engines.voltgate)) {
    report.error("E207", `engines.voltgate „${manifest.engines.voltgate}“ ist kein gültiger Bereich`);
  }
  checkPermissions(manifest, report);
}

/** Berechtigungen brauchen Code im Backend; reine Sprachpakete haben keine */
function checkPermissions(manifest, report) {
  const permissions = Object.keys(manifest.permissions ?? {});
  const hasRuntime = Boolean(manifest.worker || manifest.process);
  if (permissions.length > 0 && !hasRuntime) {
    report.error("E208", `Berechtigungen (${permissions.join(", ")}) ohne Worker oder Prozess`);
  }
  const localeOnly = manifest.categories.every((c) => c === "locale");
  if (localeOnly && (hasRuntime || (manifest.views ?? []).length > 0)) {
    report.error("E208", "Sprachpaket mit Worker, Prozess oder Views");
  }
  if (manifest.permissions?.history === "write" && !manifest.categories.includes("function")) {
    report.warning("W201", "history: write ohne Kategorie function");
  }
}

/** Abhängigkeiten müssen im Katalog stehen, und eine Version muss den Bereich erfüllen */
function checkDependencies(results, entries) {
  const versions = new Map(
    entries.map((e) => [String(e.id), Object.values(e.channels ?? {}).map((r) => String(r.version))]),
  );
  for (const result of results) {
    for (const [channel, release] of Object.entries(result.releases)) {
      const report = finder(result, channel);
      for (const [dependency, range] of Object.entries(release.manifest.dependencies ?? {})) {
        const available = versions.get(dependency);
        if (!available) report.error("E301", `Abhängigkeit ${dependency} steht nicht im Katalog`);
        else if (!available.some((v) => satisfies(v, range))) {
          report.error("E302", `Keine Version von ${dependency} erfüllt ${range}`);
        }
      }
    }
  }
}
