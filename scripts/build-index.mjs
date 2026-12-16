#!/usr/bin/env node
// Baut dist/index.json aus den geprüften Einträgen und signiert ihn mit VOLTGATE_CATALOG_KEY
// (Pfad zum minisign-Secret-Key, außerhalb des Repos) nach dist/index.json.minisig.
// Aufruf: node scripts/build-index.mjs [--dir addons] [--out dist] [--allow-http] [--unsigned]
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkCatalog } from "./lib/check.mjs";
import { loadEntries } from "./lib/entries.mjs";
import { buildIndex } from "./lib/index-builder.mjs";
import { formatReport } from "./lib/report.mjs";
import { signFile } from "./lib/sign.mjs";

const { values } = parseArgs({
  options: {
    dir: { type: "string", default: "addons" },
    out: { type: "string", default: "dist" },
    "allow-http": { type: "boolean", default: false },
    unsigned: { type: "boolean", default: false },
  },
});

async function main() {
  const keyPath = process.env.VOLTGATE_CATALOG_KEY;
  if (!keyPath && !values.unsigned) throw new Error("VOLTGATE_CATALOG_KEY fehlt (oder --unsigned)");
  const entries = await loadEntries(values.dir);
  const check = await checkCatalog(entries, { allowHttp: values["allow-http"] });
  if (!check.ok) throw new Error(`Prüfung fehlgeschlagen:\n${formatReport(check)}`);
  const generated = new Date().toISOString();
  const index = buildIndex(entries, check.results, generated);
  await mkdir(values.out, { recursive: true });
  const file = join(values.out, "index.json");
  await writeFile(file, `${JSON.stringify(index, null, 2)}\n`);
  if (keyPath) await sign(file, keyPath, generated);
  process.stdout.write(`${file}: ${index.entries.length} Einträge${keyPath ? ", signiert" : ""}\n`);
}

async function sign(file, keyPath, generated) {
  const signature = signFile(file, keyPath, `voltgate-catalog index ${generated}`);
  if (signature !== null) await writeFile(`${file}.minisig`, signature);
}

try {
  await main();
} catch (err) {
  process.stderr.write(`build-index fehlgeschlagen: ${err instanceof Error ? err.message : err}\n`);
  process.exitCode = 1;
}
