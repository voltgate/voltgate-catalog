#!/usr/bin/env node
// Prüft alle Einträge unter addons/ und gibt einen Bericht aus; Exit-Code 1 bei Fehlern.
// Aufruf: node scripts/check.mjs [--dir addons] [--allow-http]
import { parseArgs } from "node:util";
import { checkCatalog } from "./lib/check.mjs";
import { loadEntries } from "./lib/entries.mjs";
import { formatReport } from "./lib/report.mjs";

const { values } = parseArgs({
  options: {
    dir: { type: "string", default: "addons" },
    "allow-http": { type: "boolean", default: false },
  },
});

try {
  const entries = await loadEntries(values.dir);
  const check = await checkCatalog(entries, { allowHttp: values["allow-http"] });
  process.stdout.write(formatReport(check));
  process.exitCode = check.ok ? 0 : 1;
} catch (err) {
  process.stderr.write(`check fehlgeschlagen: ${err instanceof Error ? err.message : err}\n`);
  process.exitCode = 2;
}
