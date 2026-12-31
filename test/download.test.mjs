// Wiederholung bei Netzwerkfehlern, ohne echtes Netz und ohne Wartezeit
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkCatalog } from "../scripts/lib/check.mjs";
import { downloadWithRetry, RETRY_DELAYS_MS } from "../scripts/lib/download.mjs";
import { formatReport } from "../scripts/lib/report.mjs";
import { entryFor, manifest } from "./helpers.mjs";

const URL_ZIP = "https://example.org/demo.zip";
const offline = () => {
  throw new TypeError("fetch failed");
};
const timeout = () => {
  throw new DOMException("timed out", "TimeoutError");
};
const answer = (body, status = 200) => () => new Response(body, { status });
/** Antwort, deren Inhalt mitten im Download abbricht */
const broken = () =>
  new Response(new ReadableStream({ pull: (stream) => stream.error(new Error("terminated")) }));

/** `fetch`, das die Antworten der Reihe nach liefert (die letzte wiederholt), und Protokoll der Pausen */
function network(...steps) {
  const log = { calls: 0, waits: [] };
  const fetch = async () => steps[Math.min(log.calls++, steps.length - 1)]();
  const wait = async (ms) => void log.waits.push(ms);
  return { log, fetch, wait };
}

const load = ({ fetch, wait }, options = {}) => downloadWithRetry(URL_ZIP, { fetch, ...options }, wait);

describe("downloadWithRetry", () => {
  it("lädt beim ersten Versuch ohne Pause", async () => {
    const net = network(answer("zip"));
    assert.equal(Buffer.from(await load(net)).toString(), "zip");
    assert.deepEqual(net.log, { calls: 1, waits: [] });
  });

  it("wiederholt nach Netzwerkfehler, Zeitüberschreitung und Abbruch im Download", async () => {
    for (const failure of [offline, timeout, broken]) {
      const net = network(failure, failure, answer("zip"));
      assert.equal(Buffer.from(await load(net)).toString(), "zip");
      assert.deepEqual(net.log, { calls: 3, waits: RETRY_DELAYS_MS });
    }
  });

  it("gibt nach drei Versuchen den Fehler weiter", async () => {
    const net = network(offline);
    await assert.rejects(load(net), /not reachable: fetch failed/);
    assert.deepEqual(net.log, { calls: 3, waits: RETRY_DELAYS_MS });
  });

  it("wiederholt weder HTTP-Fehler noch zu große Dateien", async () => {
    const missing = network(answer("not found", 404));
    await assert.rejects(load(missing), /answered 404/);
    const large = network(answer("0123456789"));
    await assert.rejects(load(large, { maxBytes: 5 }), /larger than 5 bytes/);
    assert.deepEqual([missing.log, large.log], Array(2).fill({ calls: 1, waits: [] }));
  });
});

describe("check mit Aussetzern im Netz", () => {
  /** Prüft einen Eintrag; `steps` bekommt das ZIP und liefert die Antworten */
  async function check(steps, options) {
    const files = new Map();
    const entry = { ...entryFor("https://example.org", files, manifest(), options), file: "demo.yaml" };
    const net = network(...steps([...files.values()][0]));
    return { net, result: await checkCatalog([entry], { fetch: net.fetch, wait: net.wait }) };
  }

  it("ein Aussetzer ist kein Befund, drei sind E201", async () => {
    const once = await check((zip) => [offline, answer(zip)]);
    assert.equal(once.result.ok, true, formatReport(once.result));
    const always = await check(() => [offline]);
    assert.deepEqual(always.result.results[0].findings.map((f) => f.code), ["E201"]);
    assert.equal(always.net.log.calls, 3);
  });

  it("eine falsche Prüfsumme bleibt E202, ohne neuen Versuch", async () => {
    const wrong = await check((zip) => [answer(zip)], { sha256: "0".repeat(64) });
    assert.deepEqual(wrong.result.results[0].findings.map((f) => f.code), ["E202"]);
    assert.equal(wrong.net.log.calls, 1);
  });
});
