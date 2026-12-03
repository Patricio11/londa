import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// The rules that guard the docs' promises are themselves tested, so they cannot rot silently.
const eslint = new ESLint();

async function messages(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.ruleId === "no-restricted-syntax").map((m) => m.message);
}

describe("lint rules", () => {
  it("refuses a raw form element outside components/ui", async () => {
    const found = await messages("export function A() { return <button type=\"button\">Go</button>; }\n", "components/Example.tsx");
    expect(found.join(" ")).toContain("Nothing default");
  });

  it("allows the same element inside components/ui", async () => {
    const found = await messages("export function A() { return <button type=\"button\">Go</button>; }\n", "components/ui/Example.tsx");
    expect(found).toEqual([]);
  });

  it("refuses reading the time outside lib/clock.ts", async () => {
    expect((await messages("export const a = new Date();\n", "lib/example.ts")).join(" ")).toContain("lib/clock.ts");
    expect((await messages("export const a = Date.now();\n", "lib/example.ts")).join(" ")).toContain("lib/clock.ts");
    expect(await messages("export const a = new Date(0);\n", "lib/example.ts")).toEqual([]);
  });
}, 60_000);
