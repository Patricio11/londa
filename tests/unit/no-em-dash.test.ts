import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// No em-dash, anywhere: not in copy, comments, docs or config. Built from its code point so
// this file passes its own test.
const EM_DASH = String.fromCharCode(0x2014);

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "test-results", "playwright-report", "meta"]);
const TEXT = new Set([".ts", ".tsx", ".js", ".mjs", ".css", ".md", ".json", ".yml", ".yaml", ".sql", ".svg", ".html", ".txt", ".example"]);
const SKIP_FILES = new Set(["package-lock.json"]);

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(path, out);
    } else if (!SKIP_FILES.has(name) && (TEXT.has(extname(name)) || name.startsWith(".env"))) {
      out.push(path);
    }
  }
  return out;
}

describe("no em-dash", () => {
  it("finds none in any source, doc or config file", () => {
    const root = process.cwd();
    const offenders: string[] = [];
    for (const file of walk(root, [])) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (line.includes(EM_DASH)) offenders.push(`${relative(root, file)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
