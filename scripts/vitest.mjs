// Starts Vitest from a path with an upper-case drive letter. On Windows a terminal opened at
// "c:\..." makes Vitest load itself twice (once as c:, once as C:) and every suite then fails
// before it runs. On other systems this changes nothing.

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const fix = (p) => (/^[a-z]:/.test(p) ? p[0].toUpperCase() + p.slice(1) : p);
const root = fix(resolve(import.meta.dirname, ".."));
const entry = resolve(root, "node_modules/vitest/vitest.mjs");

const result = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
process.exit(result.status ?? 1);
