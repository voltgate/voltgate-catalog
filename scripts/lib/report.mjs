// Bericht der Prüfung als Text: eine Zeile je Eintrag, darunter die Befunde mit Code
const SYMBOL = { error: "✖", warning: "⚠", ok: "✔" };

/**
 * @param {{ ok: boolean, results: import("./check.mjs").EntryResult[] }} check
 * @returns {string}
 */
export function formatReport(check) {
  const lines = [`voltgate-catalog check – ${check.results.length} Einträge`, ""];
  for (const result of check.results) lines.push(...entryLines(result));
  const count = (level) =>
    check.results.flatMap((r) => r.findings).filter((f) => f.level === level).length;
  lines.push("", `Ergebnis: ${count("error")} Fehler, ${count("warning")} Warnungen`);
  return `${lines.join("\n")}\n`;
}

function entryLines(result) {
  const levels = result.findings.map((f) => f.level);
  const symbol = levels.includes("error")
    ? SYMBOL.error
    : levels.includes("warning")
      ? SYMBOL.warning
      : SYMBOL.ok;
  const versions = Object.entries(result.releases).map(([c, r]) => `${c} ${r.version}`);
  const head = `${symbol} ${result.id}${versions.length ? `  (${versions.join(", ")})` : ""}`;
  return [
    head,
    ...result.findings.map(
      (f) => `    [${f.code}]${f.channel ? ` ${f.channel}:` : ""} ${f.message}`,
    ),
  ];
}
