#!/usr/bin/env node
// Holt @voltgate/sdk als Tarball aus dem Core-Repo nach vendor/ (bis das Paket auf npm liegt):
// `pack-packages.mjs` in ../voltgate packt es wie für npm. Der Tarball heißt fest
// `vendor/voltgate-sdk.tgz`, damit package.json bei jeder Core-Version gleich bleibt; `npm install` mit
// genau dieser Datei erneuert node_modules und die Prüfsumme in package-lock.json.
// Vorher in ../voltgate: npm run build
// Aufruf: node scripts/sdk-pack.mjs [--core ../voltgate]
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const ROOT = resolve(import.meta.dirname, "..");
const VENDOR = join(ROOT, "vendor");
const PACK_DIR = join(VENDOR, ".pack");
const NAME = "@voltgate/sdk";
const FILE = "voltgate-sdk.tgz";

const { values } = parseArgs({
  options: { core: { type: "string", default: resolve(ROOT, "../voltgate") } },
});

/**
 * Packt im Core-Repo nach vendor/.pack und liefert Pfad und Version des Tarballs; Ausgabe:
 * `@voltgate/sdk: <pfad>/voltgate-sdk-0.4.0.tgz (167 Dateien)`
 */
function pack(core) {
  const script = join(core, "scripts/pack-packages.mjs");
  if (!existsSync(script)) throw new Error(`${script} fehlt (Core-Repo unter --core?)`);
  const args = [script, "--only", "sdk", "--out", PACK_DIR];
  const lines = execFileSync(process.execPath, args, { cwd: core, encoding: "utf8" });
  const match = /^@voltgate\/sdk: (\S+-(\d+\.\d+\.\d+\S*)\.tgz)/m.exec(lines);
  if (!match) throw new Error(`${NAME} nicht gepackt:\n${lines}`);
  return { path: match[1], version: match[2] };
}

/** Legt den Tarball unter festem Namen nach vendor/ und entfernt ältere mit Versionsnummer */
async function moveTarball(path) {
  for (const file of await readdir(VENDOR)) {
    if (file.endsWith(".tgz") && file !== FILE) await rm(join(VENDOR, file));
  }
  await rename(path, join(VENDOR, FILE));
}

/** Installiert den Tarball als dependency; npm übernimmt neuen Inhalt auch bei gleichem Namen */
function install() {
  const args = ["install", "--no-audit", "--no-fund", `${NAME}@file:vendor/${FILE}`];
  execFileSync("npm", args, { cwd: ROOT, stdio: "inherit" });
}

try {
  await mkdir(VENDOR, { recursive: true });
  const { path, version } = pack(resolve(values.core));
  await moveTarball(path);
  install();
  process.stdout.write(`vendor/: ${NAME} ${version}\n`);
} catch (err) {
  process.stderr.write(`sdk-pack fehlgeschlagen: ${err instanceof Error ? err.message : err}\n`);
  process.exitCode = 1;
} finally {
  await rm(PACK_DIR, { recursive: true, force: true });
}
