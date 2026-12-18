// Prüfbericht für gültige und ungültige Einträge
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { checkCatalog } from "../scripts/lib/check.mjs";
import { loadEntries } from "../scripts/lib/entries.mjs";
import { formatReport } from "../scripts/lib/report.mjs";
import { deviceManifest, deviceZip, entryFor, manifest, serve, writeEntries } from "./helpers.mjs";

const files = new Map();
let server;

before(async () => {
  server = await serve(files);
});
after(() => server.close());

async function check(entries) {
  const loaded = await loadEntries(await writeEntries(entries));
  return checkCatalog(loaded, { allowHttp: true });
}

const codes = (result) => result.findings.map((f) => f.code);

describe("check", () => {
  it("akzeptiert gültige Einträge mit Abhängigkeit", async () => {
    const libEntry = entryFor(server.base, files, manifest({ id: "lib" }));
    const app = entryFor(server.base, files, manifest({ id: "app", dependencies: { lib: "^1.0.0" } }));
    const result = await check([libEntry, app]);
    assert.equal(result.ok, true, formatReport(result));
    assert.match(formatReport(result), /✔ app {2}\(stable 1\.0\.0\)/);
    const lib = result.results.find((r) => r.id === "lib");
    assert.deepEqual(lib?.releases.stable.excerpt.texts.de, {
      name: "lib (de)",
      description: "Beschreibung von lib",
    });
  });

  it("übernimmt Gerätetypen und mDNS und warnt bei fehlenden Texten (W102)", async () => {
    const m = deviceManifest();
    const result = await check([entryFor(server.base, files, m, { zip: deviceZip(m) })]);
    assert.equal(result.ok, true, formatReport(result));
    const [plug] = result.results;
    assert.deepEqual(plug.findings, [
      { level: "warning", code: "W102", message: "Gerätetyp plug-switch ohne Text in en", channel: "stable" },
    ]);
    const excerpt = plug.releases.stable.excerpt;
    assert.deepEqual(excerpt.devices, [
      {
        ...{ type: "plug-switch", name: "plug.type.switch", description: "plug.type.hint" },
        ...{ recommended: true, provides: ["switch@1"] },
      },
    ]);
    assert.deepEqual(excerpt.discovery, { mdns: ["_plug._tcp"] });
    assert.deepEqual(excerpt.texts.de.devices, {
      "plug-switch": { name: "Schaltsteckdose", description: "Vorher in der App koppeln" },
    });
    assert.equal(excerpt.texts.en.devices, undefined);
  });

  it("meldet sha256, id/Version, Lizenz und fehlende Abhängigkeiten", async () => {
    const wrongSha = entryFor(server.base, files, manifest({ id: "sha" }), { sha256: "0".repeat(64) });
    const wrongVersion = entryFor(server.base, files, manifest({ id: "ver" }));
    wrongVersion.channels.stable.version = "2.0.0";
    const proprietary = entryFor(server.base, files, manifest({ id: "lic", license: "Proprietary" }));
    const orphan = entryFor(server.base, files, manifest({ id: "orphan", dependencies: { gone: "^1.0.0" } }));
    const result = await check([wrongSha, wrongVersion, proprietary, orphan]);
    assert.equal(result.ok, false);
    const byId = Object.fromEntries(result.results.map((r) => [r.id, codes(r)]));
    assert.deepEqual(byId, { lic: ["E102"], orphan: ["E301"], sha: ["E202"], ver: ["E205"] });
    assert.match(formatReport(result), /✖ sha\n {4}\[E202\] stable: /);
  });

  it("meldet ungültige Manifeste, Bereiche und Berechtigungen ohne Worker", async () => {
    const badManifest = entryFor(server.base, files, manifest({ id: "bad", categories: ["nope"] }));
    const noWorker = manifest({ id: "view-only", permissions: { network: ["example.org"] } });
    delete noWorker.worker;
    const viewOnly = entryFor(server.base, files, noWorker);
    const range = entryFor(server.base, files, manifest({ id: "range", engines: { voltgate: "über 1" } }));
    const missing = { ...entryFor(server.base, files, manifest({ id: "missing" })) };
    missing.channels.stable.url = `${server.base}/nope.zip`;
    const result = await check([badManifest, viewOnly, range, missing]);
    const byId = Object.fromEntries(result.results.map((r) => [r.id, codes(r)]));
    assert.deepEqual(byId, { bad: ["E204"], missing: ["E201"], range: ["E204"], "view-only": ["E208"] });
  });

  it("warnt bei Copyleft-Lizenzen (W103), aber nicht bei freizügiger Wahl", async () => {
    const gpl = entryFor(server.base, files, manifest({ id: "gpl", license: "GPL-3.0-or-later" }));
    const dual = entryFor(server.base, files, manifest({ id: "dual", license: "MIT OR GPL-3.0-only" }));
    const result = await check([gpl, dual]);
    assert.equal(result.ok, true, formatReport(result));
    const byId = Object.fromEntries(result.results.map((r) => [r.id, codes(r)]));
    assert.deepEqual(byId, { dual: [], gpl: ["W103"] });
  });

  it("warnt, wenn beta nicht neuer als stable ist", async () => {
    const stable = entryFor(server.base, files, manifest({ id: "chan", version: "1.1.0" }));
    const beta = entryFor(server.base, files, manifest({ id: "chan", version: "1.0.0" }), { channel: "beta" });
    const entry = { ...stable, channels: { ...stable.channels, ...beta.channels } };
    const result = await check([entry]);
    assert.equal(result.ok, true);
    assert.deepEqual(codes(result.results[0]), ["W101"]);
  });

  it("prüft added, published und notes (E104)", async () => {
    const good = entryFor(server.base, files, manifest({ id: "good" }));
    good.added = "2026-12-18";
    Object.assign(good.channels.stable, { published: "2026-12-18", notes: "- Neu: Wetter" });
    const day = entryFor(server.base, files, manifest({ id: "day" }));
    day.added = "2026-02-30";
    const release = entryFor(server.base, files, manifest({ id: "rel" }));
    Object.assign(release.channels.stable, { published: "18.12.2026", notes: "x".repeat(4001) });
    const result = await check([good, day, release]);
    const byId = Object.fromEntries(result.results.map((r) => [r.id, codes(r)]));
    assert.deepEqual(byId, { day: ["E104"], good: [], rel: ["E104"] });
    const [finding] = result.results.find((r) => r.id === "rel")?.findings ?? [];
    assert.match(finding.message, /published \(YYYY-MM-DD\), notes \(Text, höchstens 4000 Zeichen\)/);
    assert.match(formatReport(result), /\[E104\] stable: Ungültige Angaben zum Release/);
  });
});
