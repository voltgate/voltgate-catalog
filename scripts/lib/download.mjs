// Download mit Wiederholung: Ein einzelner Aussetzer im Netz soll weder die Prüfung noch ein Release abbrechen
import { setTimeout as sleep } from "node:timers/promises";
import { fetchBytes } from "@voltgate/sdk/internal/node";

/** Pausen vor dem zweiten und dritten Versuch [ms] */
export const RETRY_DELAYS_MS = [1000, 3000];

/** Gründe von `fetchBytes`, bei denen ein neuer Versuch helfen kann; HTTP-Status und Größe gehören nicht dazu */
const RETRY_REASONS = new Set(["network", "timeout"]);

/**
 * Wie `fetchBytes`, bei Netzwerkfehlern und Zeitüberschreitung bis zu drei Versuche; danach gilt der letzte Fehler
 * @param {string} url
 * @param {{ fetch?: typeof fetch, maxBytes?: number }} options
 * @param {(ms: number) => Promise<unknown>} [wait]
 * @returns {Promise<Uint8Array>}
 */
export async function downloadWithRetry(url, options, wait = sleep) {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await fetchBytes(url, options);
    } catch (err) {
      if (!RETRY_REASONS.has(err?.details?.reason)) throw err;
      await wait(delay);
    }
  }
  return fetchBytes(url, options);
}
