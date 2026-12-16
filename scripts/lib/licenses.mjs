// Von der OSI anerkannte Lizenzen (SPDX-IDs, Auswahl der gängigen), Stand 2026.
// Ausdrücke mit OR/AND sind erlaubt, wenn jede Lizenz darin OSI-anerkannt ist.
export const OSI_LICENSES = new Set([
  "0BSD",
  "AFL-3.0",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
  "Apache-2.0",
  "Artistic-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSL-1.0",
  "CDDL-1.0",
  "ECL-2.0",
  "EPL-1.0",
  "EPL-2.0",
  "EUPL-1.1",
  "EUPL-1.2",
  "GPL-2.0-only",
  "GPL-2.0-or-later",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "ISC",
  "LGPL-2.1-only",
  "LGPL-2.1-or-later",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "MS-PL",
  "MS-RL",
  "NCSA",
  "OSL-3.0",
  "PostgreSQL",
  "UPL-1.0",
  "Unlicense",
  "Zlib",
]);

// Freizügige OSI-Lizenzen ohne Copyleft: Code unter diesen Lizenzen darf in den Apache-2.0-Core von
// voltgate übernommen werden (mit Hinweis auf Herkunft und Lizenz). Alle anderen OSI-Lizenzen sind
// erlaubt, lösen aber W103 aus.
export const PERMISSIVE_LICENSES = new Set([
  "0BSD",
  "AFL-3.0",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSL-1.0",
  "ECL-2.0",
  "ISC",
  "MIT",
  "MIT-0",
  "NCSA",
  "PostgreSQL",
  "UPL-1.0",
  "Unlicense",
  "Zlib",
]);

/**
 * Ob der SPDX-Ausdruck eine freizügige Wahl zulässt: `AND` verlangt alle, `OR` eine Seite;
 * `AND` bindet stärker als `OR`. Ungültige Ausdrücke gelten als nicht freizügig.
 * @param {string} expression
 * @returns {boolean}
 */
export function isPermissive(expression) {
  const tokens = expression.replace(/([()])/g, " $1 ").trim().split(/\s+/);
  try {
    const permissive = parseOr(tokens);
    return permissive && tokens.length === 0;
  } catch (err) {
    // Erwarteter Fehler: unvollständiger Ausdruck; E102 bzw. der Review melden ihn
    if (err instanceof SyntaxError) return false;
    throw err;
  }
}

/** @param {string[]} tokens */
function parseOr(tokens) {
  let value = parseAnd(tokens);
  while (tokens[0] === "OR") {
    tokens.shift();
    const next = parseAnd(tokens);
    value = value || next;
  }
  return value;
}

/** @param {string[]} tokens */
function parseAnd(tokens) {
  let value = parseTerm(tokens);
  while (tokens[0] === "AND") {
    tokens.shift();
    const next = parseTerm(tokens);
    value = value && next;
  }
  return value;
}

/** @param {string[]} tokens */
function parseTerm(tokens) {
  const token = tokens.shift();
  if (token === undefined || ["AND", "OR", ")", ""].includes(token)) {
    throw new SyntaxError(`Lizenz erwartet, gefunden: ${token ?? "Ende"}`);
  }
  if (token !== "(") return PERMISSIVE_LICENSES.has(token);
  const value = parseOr(tokens);
  if (tokens.shift() !== ")") throw new SyntaxError("schließende Klammer fehlt");
  return value;
}

/**
 * SPDX-Ausdruck wie `MIT OR Apache-2.0`; Klammern werden ignoriert, `WITH` ist nicht erlaubt
 * @param {string} expression
 * @returns {string[]} Lizenzen, die nicht OSI-anerkannt sind (leer = gültig)
 */
export function nonOsiLicenses(expression) {
  const ids = expression
    .replace(/[()]/g, " ")
    .split(/\s+(?:OR|AND)\s+/)
    .map((id) => id.trim())
    .filter((id) => id !== "");
  if (ids.length === 0) return [expression];
  return ids.filter((id) => !OSI_LICENSES.has(id));
}
