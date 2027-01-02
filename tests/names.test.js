// Jan 2, 2027: two top-level things with the same name in app.js (or me.js) break the whole page in the browser
// ("Identifier 'x' has already been declared"), but `node --check` doesn't notice because it reads the file as a
// plain script. This catches it before anything is pushed.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
for (const f of ["app.js", "me.js", "globe.js"]) {
  test(`${f}: every top-level name is declared once`, () => {
    const s = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const names = [...s.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|var|class)\s+([A-Za-z_$][\w$]*))/gm)].map((m) => m[1] || m[2]);
    const dup = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    assert.deepStrictEqual(dup, [], `declared more than once: ${dup.join(", ")}`);
  });
}
