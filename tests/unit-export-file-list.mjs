// Every file the exported game imports must be in ExportGame.js's copy lists,
// otherwise the game 404s on start. Run: node tests/unit-export-file-list.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project = join(dirname(fileURLToPath(import.meta.url)), "..", "project");
const source = readFileSync(join(project, "editor/export/ExportGame.js"), "utf8");
const list = source.match(/const RUNTIME_FILES = \[([\s\S]*?)\n\];/)[1];
const shipped = new Set([...list.matchAll(/"([^"]+\.js)"/g)].map((m) => m[1]));

for (const file of shipped) assert.ok(existsSync(join(project, "runtime", file)), "listed but does not exist: " + file);

const missing = [];
for (const file of shipped) {
  const code = readFileSync(join(project, "runtime", file), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)["'](\.{1,2}\/[^"']+)["']/gm)) {
    const target = relative(join(project, "runtime"), resolve(join(project, "runtime", dirname(file)), m[1]));
    if (!target.startsWith("..") && !shipped.has(target)) missing.push(file + " imports " + target);
  }
}
assert.deepEqual(missing, [], "add these to RUNTIME_FILES");
console.log("unit-export-file-list: " + shipped.size + " runtime files, all imports covered");
