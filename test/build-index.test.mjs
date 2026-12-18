// Index-Build mit Test-Schlüssel: Schema, Manifest-Auszug, gültige Signatur
import { verifyMinisignNode } from "@voltgate/sdk/internal/node";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, it } from "node:test";
import { deviceManifest, deviceZip, entryFor, manifest, serve, writeEntries } from "./helpers.mjs";

const FIXTURES = resolve(import.meta.dirname, "fixtures");
const SCRIPT = resolve(import.meta.dirname, "../scripts/build-index.mjs");
const files = new Map();
let server;

before(async () => {
  server = await serve(files);
});
after(() => server.close());

/** Startet das Skript asynchron, damit der Testserver weiter antworten kann */
async function buildIndex(dir, out, env) {
  const args = [SCRIPT, "--dir", dir, "--out", out, "--allow-http"];
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  const code = await new Promise((done) => child.on("close", done));
  return { code, stderr };
}

it("baut und signiert den Index", async () => {
  const lib = entryFor(server.base, files, manifest({ id: "lib", permissions: { network: ["lib.example"] } }));
  const dir = await writeEntries([lib]);
  const out = await mkdtemp(join(tmpdir(), "voltgate-catalog-out-"));
  const result = await buildIndex(dir, out, { VOLTGATE_CATALOG_KEY: join(FIXTURES, "test-catalog.key") });
  assert.equal(result.code, 0, result.stderr);
  const data = await readFile(join(out, "index.json"));
  const signature = await readFile(join(out, "index.json.minisig"), "utf8");
  const pub = await readFile(join(FIXTURES, "test-catalog.pub"), "utf8");
  assert.match(verifyMinisignNode(data, signature, pub), /^voltgate-catalog index /);
  const index = JSON.parse(data.toString());
  assert.deepEqual(index.entries[0].channels.stable.manifest, {
    name: "lib.name",
    description: "lib.description",
    categories: ["function"],
    dependencies: {},
    permissions: { network: ["lib.example"] },
    engines: { voltgate: "^1.0.0-beta" },
    locales: [],
    texts: {
      de: { name: "lib (de)", description: "Beschreibung von lib" },
      en: { name: "lib (en)", description: "Description of lib" },
    },
  });
});

it("schreibt Gerätetypen, mDNS und deren Texte in den Index", async () => {
  const m = deviceManifest();
  const dir = await writeEntries([entryFor(server.base, files, m, { zip: deviceZip(m) })]);
  const out = await mkdtemp(join(tmpdir(), "voltgate-catalog-out-"));
  const result = await buildIndex(dir, out, { VOLTGATE_CATALOG_KEY: join(FIXTURES, "test-catalog.key") });
  assert.equal(result.code, 0, result.stderr);
  const index = JSON.parse(await readFile(join(out, "index.json"), "utf8"));
  const excerpt = index.entries[0].channels.stable.manifest;
  assert.deepEqual(excerpt.devices.map((d) => d.type), ["plug-switch"]);
  assert.deepEqual(excerpt.discovery, { mdns: ["_plug._tcp"] });
  assert.equal(excerpt.texts.de.devices["plug-switch"].name, "Schaltsteckdose");
});

it("legt location unter extraPermissions ab, permissions bleibt im Format von 0.8.0", async () => {
  const permissions = { location: "read", network: ["api.example"] };
  const dir = await writeEntries([entryFor(server.base, files, manifest({ id: "weather", permissions }))]);
  const out = await mkdtemp(join(tmpdir(), "voltgate-catalog-out-"));
  const result = await buildIndex(dir, out, { VOLTGATE_CATALOG_KEY: join(FIXTURES, "test-catalog.key") });
  assert.equal(result.code, 0, result.stderr);
  const index = JSON.parse(await readFile(join(out, "index.json"), "utf8"));
  const excerpt = index.entries[0].channels.stable.manifest;
  assert.deepEqual(excerpt.permissions, { network: ["api.example"] });
  assert.deepEqual(excerpt.extraPermissions, { location: "read" });
});

it("übernimmt added, published und notes; ohne sie bleibt der Index wie bisher", async () => {
  const fresh = entryFor(server.base, files, manifest({ id: "fresh" }));
  fresh.added = "2026-12-18";
  Object.assign(fresh.channels.stable, { published: "2026-12-18", notes: "- Neu: Wetter\n" });
  const plain = entryFor(server.base, files, manifest({ id: "plain" }));
  const dir = await writeEntries([fresh, plain]);
  const out = await mkdtemp(join(tmpdir(), "voltgate-catalog-out-"));
  const result = await buildIndex(dir, out, { VOLTGATE_CATALOG_KEY: join(FIXTURES, "test-catalog.key") });
  assert.equal(result.code, 0, result.stderr);
  const index = JSON.parse(await readFile(join(out, "index.json"), "utf8"));
  const [withFields, without] = index.entries;
  assert.equal(withFields.added, "2026-12-18");
  assert.equal(withFields.channels.stable.published, "2026-12-18");
  assert.equal(withFields.channels.stable.notes, "- Neu: Wetter\n");
  assert.deepEqual(Object.keys(without), ["id", "tier", "homepage", "license", "channels"]);
  assert.deepEqual(Object.keys(without.channels.stable), ["version", "url", "sha256", "manifest"]);
});

it("bricht ohne Schlüssel und bei Prüffehlern ab", async () => {
  const bad = entryFor(server.base, files, manifest({ id: "bad" }), { sha256: "1".repeat(64) });
  const dir = await writeEntries([bad]);
  const out = await mkdtemp(join(tmpdir(), "voltgate-catalog-out-"));
  const noKey = await buildIndex(dir, out, { VOLTGATE_CATALOG_KEY: "" });
  assert.match(noKey.stderr, /VOLTGATE_CATALOG_KEY fehlt/);
  const failed = await buildIndex(dir, out, { VOLTGATE_CATALOG_KEY: join(FIXTURES, "test-catalog.key") });
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /\[E202\]/);
});
