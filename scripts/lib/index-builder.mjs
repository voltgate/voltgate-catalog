// Index aus geprüften Einträgen: je Addon Stufe, Homepage, Lizenz, `added` und Kanäle mit Version, URL,
// sha256, `published`, `notes` und Manifest-Auszug (`catalogExcerpt` aus @voltgate/sdk: Gerätetypen, mDNS, Texte de/en);
// geprüft gegen das Schema `CatalogIndex`
import { formatIssues, schemaIssues } from "@voltgate/sdk/internal";
import { CatalogIndex } from "@voltgate/sdk/schema";

/**
 * @param {import("./entries.mjs").CatalogEntry[]} entries
 * @param {import("./check.mjs").EntryResult[]} results
 * @param {string} generated ISO-8601
 */
export function buildIndex(entries, results, generated) {
  const index = {
    generated,
    entries: entries.map((entry) => {
      const result = results.find((r) => r.id === entry.id);
      if (!result) throw new Error(`Kein Prüfergebnis für ${entry.id}`);
      return indexEntry(entry, result);
    }),
  };
  const issues = schemaIssues(CatalogIndex, index);
  if (issues.length > 0) throw new Error(`Index ungültig: ${formatIssues(issues)}`);
  return index;
}

function indexEntry(entry, result) {
  const channels = {};
  for (const [channel, release] of Object.entries(result.releases)) {
    channels[channel] = {
      version: release.version,
      url: release.url,
      sha256: release.sha256,
      ...optional({ published: release.published, notes: release.notes }),
      manifest: release.excerpt,
    };
  }
  const { id, tier, homepage, license } = entry;
  return { id, tier, homepage, license, ...optional({ added: entry.added }), channels };
}

/** Nur gesetzte Felder: Ein Index ohne die neuen Angaben bleibt unverändert */
function optional(fields) {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}
