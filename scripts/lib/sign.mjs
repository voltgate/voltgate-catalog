// Signatur des Index im minisign-Format `ED` (BLAKE2b-512 vorab, Ed25519).
// Schlüssel ohne Passwort (Tests) signiert Node selbst; für einen Schlüssel mit Passwort
// (VOLTGATE_CATALOG_KEY) läuft das minisign-Tool, das Passwort kommt interaktiv bzw. über stdin.
import { spawnSync } from "node:child_process";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

/** DER-Präfix eines Ed25519-Private-Keys (PKCS#8 mit 32-Byte-Seed, RFC 8410) */
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SECRET_KEY_BYTES = 158;

/**
 * Secret-Key-Datei: "Ed", KDF ("\0\0" = ohne Passwort), "B2", Salt, Limits, Key-ID (8),
 * Secret Key (Seed 32 + Public Key 32), Prüfsumme (32)
 * @param {string} text
 */
function parseSecretKey(text) {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "" && !l.startsWith("untrusted"));
  const raw = Buffer.from(line ?? "", "base64");
  if (raw.length !== SECRET_KEY_BYTES || raw.subarray(0, 2).toString() !== "Ed") {
    throw new Error("Kein minisign-Ed25519-Secret-Key (Schlüssel mit `minisign -G -E` erzeugen)");
  }
  const encrypted = raw[2] !== 0 || raw[3] !== 0;
  const keyId = raw.subarray(54, 62);
  const seed = raw.subarray(62, 94);
  return { encrypted, keyId, seed };
}

/**
 * Inhalt der .minisig-Datei, mit Node signiert (nur Schlüssel ohne Passwort)
 * @param {Uint8Array} data
 * @param {string} secretKeyText
 * @param {string} trustedComment
 */
export function signWithNode(data, secretKeyText, trustedComment) {
  const { encrypted, keyId, seed } = parseSecretKey(secretKeyText);
  if (encrypted) throw new Error("Schlüssel hat ein Passwort; dafür das minisign-Tool verwenden");
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_PREFIX, seed]),
    format: "der",
    type: "pkcs8",
  });
  const digest = createHash("blake2b512").update(data).digest();
  const signature = sign(null, digest, key);
  const global = sign(null, Buffer.concat([signature, Buffer.from(trustedComment)]), key);
  return [
    "untrusted comment: signature from minisign secret key",
    Buffer.concat([Buffer.from("ED"), keyId, signature]).toString("base64"),
    `trusted comment: ${trustedComment}`,
    global.toString("base64"),
    "",
  ].join("\n");
}

/**
 * Signiert `file` nach `file.minisig`; Schlüssel mit Passwort über `minisign -S`
 * @param {string} file
 * @param {string} keyPath
 * @param {string} trustedComment
 * @returns {string | null} Signatur, wenn Node signiert hat (sonst schreibt minisign die Datei)
 */
export function signFile(file, keyPath, trustedComment) {
  const keyText = readFileSync(keyPath, "utf8");
  if (!parseSecretKey(keyText).encrypted) {
    return signWithNode(readFileSync(file), keyText, trustedComment);
  }
  const args = ["-S", "-s", keyPath, "-m", file, "-t", trustedComment];
  const result = spawnSync("minisign", args, { stdio: "inherit" });
  if (result.error) throw new Error(`minisign nicht ausführbar: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`minisign endete mit Status ${result.status}`);
  return null;
}
