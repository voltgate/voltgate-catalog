// Test-Hilfen: Addon-ZIPs bauen, per HTTP ausliefern, Einträge als YAML schreiben
import { strToU8, zipSync } from "fflate";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";

export function manifest(overrides = {}) {
  const id = overrides.id ?? "demo";
  return {
    id,
    version: "1.0.0",
    license: "MIT",
    name: `${id}.name`,
    description: `${id}.description`,
    engines: { voltgate: "^1.0.0-beta" },
    categories: ["function"],
    worker: "worker.mjs",
    ...overrides,
  };
}

/** Geräte-Addon mit Gerätetyp, mDNS und Texten; in en fehlt der Name des Gerätetyps (W102) */
export function deviceManifest() {
  return manifest({
    id: "plug",
    categories: ["device"],
    devices: [
      {
        ...{ type: "plug-switch", name: "plug.type.switch", description: "plug.type.hint" },
        ...{ recommended: true, provides: ["switch@1"] },
        config: { fields: [{ type: "host", key: "host", label: "plug.field.host" }] },
      },
    ],
    discovery: { mdns: ["_plug._tcp"], scan: true },
  });
}

export function deviceZip(m) {
  const json = (value) => strToU8(JSON.stringify(value));
  return addonZip(m, {
    "i18n/de.json": json({
      ...{ name: "Steckdose", description: "Schaltbare Steckdose" },
      type: { switch: "Schaltsteckdose", hint: "Vorher in der App koppeln" },
      field: { host: "Host" },
    }),
    "i18n/en.json": json({ name: "Plug", description: "Switchable plug" }),
  });
}

export function addonZip(m, extra = {}) {
  const json = (value) => strToU8(JSON.stringify(value));
  return zipSync({
    "voltgate-addon.json": json(m),
    "worker.mjs": strToU8("export default {};\n"),
    "i18n/de.json": json({ name: `${m.id} (de)`, description: `Beschreibung von ${m.id}` }),
    "i18n/en.json": json({ name: `${m.id} (en)`, description: `Description of ${m.id}` }),
    ...extra,
  });
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** HTTP-Server für `files` (Pfad → Bytes); liefert Basis-URL und `close` */
export async function serve(files) {
  const server = createServer((req, res) => {
    const data = files.get(req.url ?? "");
    res.writeHead(data ? 200 : 404).end(data ?? "not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { base: `http://127.0.0.1:${port}`, close: () => server.close() };
}

/** Schreibt Einträge als addons/<id>.yaml in ein neues Verzeichnis */
export async function writeEntries(entries) {
  const dir = await mkdtemp(join(tmpdir(), "voltgate-catalog-"));
  for (const entry of entries) await writeFile(join(dir, `${entry.id}.yaml`), stringify(entry));
  return dir;
}

/** Eintrag zu einem ZIP unter `base/<id>-<version>.zip` */
export function entryFor(base, files, m, options = {}) {
  const zip = options.zip ?? addonZip(m);
  const path = `/${m.id}-${m.version}.zip`;
  files.set(path, zip);
  return {
    id: m.id,
    tier: options.tier ?? "official",
    homepage: "https://example.org/addon",
    license: options.license ?? m.license,
    channels: {
      [options.channel ?? "stable"]: {
        version: m.version,
        url: `${base}${path}`,
        sha256: options.sha256 ?? sha256(zip),
      },
    },
  };
}
