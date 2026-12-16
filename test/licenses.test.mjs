// SPDX-Ausdrücke: OSI-Prüfung und freizügige Wahl
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPermissive, nonOsiLicenses, OSI_LICENSES, PERMISSIVE_LICENSES } from "../scripts/lib/licenses.mjs";

describe("isPermissive", () => {
  it("erkennt einzelne Lizenzen", () => {
    assert.equal(isPermissive("Apache-2.0"), true);
    assert.equal(isPermissive("MIT"), true);
    assert.equal(isPermissive("GPL-3.0-or-later"), false);
    assert.equal(isPermissive("MPL-2.0"), false);
  });

  it("OR genügt eine freizügige Seite, AND verlangt alle", () => {
    assert.equal(isPermissive("MIT OR GPL-3.0-only"), true);
    assert.equal(isPermissive("MIT AND GPL-3.0-only"), false);
    assert.equal(isPermissive("Apache-2.0 AND MIT"), true);
  });

  it("AND bindet stärker als OR, Klammern gehen vor", () => {
    assert.equal(isPermissive("GPL-3.0-only OR MIT AND ISC"), true);
    assert.equal(isPermissive("(GPL-3.0-only OR MIT) AND ISC"), true);
    assert.equal(isPermissive("(GPL-3.0-only OR LGPL-3.0-only) AND MIT"), false);
  });

  it("ungültige Ausdrücke sind nicht freizügig", () => {
    assert.equal(isPermissive(""), false);
    assert.equal(isPermissive("(MIT"), false);
    assert.equal(isPermissive("MIT ISC"), false);
    assert.equal(isPermissive("MIT OR"), false);
  });

  it("jede freizügige Lizenz ist OSI-anerkannt", () => {
    const missing = [...PERMISSIVE_LICENSES].filter((id) => !OSI_LICENSES.has(id));
    assert.deepEqual(missing, []);
    assert.deepEqual(nonOsiLicenses([...PERMISSIVE_LICENSES].join(" OR ")), []);
  });
});
