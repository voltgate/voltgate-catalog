#!/usr/bin/env node
// Holt @voltgate/sdk als Tarball aus dem Core-Repo nach vendor/ (bis das Paket auf npm liegt):
// `pack-packages.mjs` in ../voltgate packt es wie für npm, danach installiert npm genau diesen Tarball,
// damit package.json und die Prüfsumme in package-lock.json auch bei gleicher Version stimmen.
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

const { values } = parseArgs({
  options: { core: { type: "string", default: resolve(ROOT, "../voltgate") } },
});

/** Packt im Core-Repo nach vendor/.pack und liefert den Pfad des Tarballs */
function pack(core) {
  const script = join(core, "scripts/pack-packages.mjs");
  if (!existsSync(script)) throw new Error(`${script} fehlt (Core-Repo unter --core?)`);
  const args = [script, "--only", "sdk", "--out", PACK_DIR];
  const lines = execFileSync(process.execPath, args, { cwd: core, encoding: "utf8" });
  // Ausgabe: `@voltgate/sdk: <pfad>/voltgate-sdk-0.4.0.tgz (167 Dateien)`
  const match = /^@voltgate\/sdk: (\S+\.tgz)/m.exec(lines);
  if (!match) throw new Error(`${NAME} nicht gepackt:\n${lines}`);
  return match[1];
}

/** Ersetzt die alten Tarballs in vendor/ durch den neuen und liefert seinen Dateinamen */
async function replaceTarball(path) {
  for (const file of await readdir(VENDOR)) {
    if (file.endsWith(".tgz")) await rm(join(VENDOR, file));
  }
  const file = path.split("/").at(-1);
  await rename(path, join(VENDOR, file));
  return file;
}

/** Installiert den Tarball neu; ohne das Entfernen bliebe bei gleicher Version die alte Prüfsumme */
function install(file) {
  const spec = `${NAME}@file:vendor/${file}`;
  execFileSync("npm", ["uninstall", "--no-audit", "--no-fund", NAME], { cwd: ROOT, stdio: "inherit" });
  execFileSync("npm", ["install", "--no-audit", "--no-fund", spec], { cwd: ROOT, stdio: "inherit" });
}

try {
  await mkdir(VENDOR, { recursive: true });
  const file = await replaceTarball(pack(resolve(values.core)));
  await rm(PACK_DIR, { recursive: true, force: true });
  install(file);
  process.stdout.write(`vendor/: ${file}\n`);
} catch (err) {
  await rm(PACK_DIR, { recursive: true, force: true });
  process.stderr.write(`sdk-pack fehlgeschlagen: ${err instanceof Error ? err.message : err}\n`);
  process.exitCode = 1;
}
