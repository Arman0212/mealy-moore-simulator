// tests/index.js — makes `node --test tests/` work on Node >= 22.
// Newer Node versions treat a directory argument as a module path, which resolves to
// this index.js. We simply import every *.test.js file in this folder so the
// test runner picks up all their tests.
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
for (const file of readdirSync(here).sort()) {
  if (file.endsWith(".test.js")) await import(pathToFileURL(`${here}/${file}`).href);
}
