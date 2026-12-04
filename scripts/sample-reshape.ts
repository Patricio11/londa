// Writes the sample files the way another betting platform might export them (Phase 10A.7), for
// trying the Match step by hand: npm run sample:reshape -- --from sample-data --out sample-data-operator
// Other column names, semicolons, day-first local times, rand with a decimal comma, Y and N, and the
// platform's own words. "PayShap" is the one word Londa does not know: the Match step asks about it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLE_FILES } from "@/lib/sample/csv";
import { reshape } from "@/lib/sample/reshape";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const from = arg("from") ?? "sample-data";
const out = arg("out") ?? "sample-data-operator";
mkdirSync(out, { recursive: true });
for (const file of SAMPLE_FILES) {
  const source = join(from, `${file}.csv`);
  if (!existsSync(source)) {
    console.error(`${source} is missing. Run npm run sample:generate first.`);
    process.exit(1);
  }
  writeFileSync(join(out, `${file}.csv`), reshape(file, readFileSync(source, "utf8")));
  console.log(`${file}.csv written to ${out}`);
}
