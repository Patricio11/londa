// DESIGN.md 2: every text and tint pairing passes WCAG AA, in both themes. Read from the
// stylesheet itself, so a changed hex is checked without anyone remembering to.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

type Rgb = [number, number, number];

/** A hex colour, or an rgba tint laid over the surface it sits on. */
function colour(value: string, under?: Rgb): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex[1]!.slice(i, i + 2), 16)) as Rgb;
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(value);
  if (!rgba || !under) throw new Error(`cannot read colour ${value}`);
  const a = Number(rgba[4]);
  return [1, 2, 3].map((i, n) => Math.round(Number(rgba[i]) * a + under[n]! * (1 - a))) as Rgb;
}

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe.each([
  ["light", ":root"],
  ["dark", '[data-theme="dark"]'],
])("the %s theme", (_name, selector) => {
  const t = tokens(selector);
  const surfaces = ["paper", "sheet", "sheet-2"] as const;

  it("has every token", () => {
    for (const name of ["paper", "sheet", "sheet-2", "rule", "rule-strong", "ink", "ink-2", "ink-3", "blue", "blue-soft", "action", "action-press", "on-action", "ochre", "clay", "lock", "ribbon", "on-ribbon", "float", "scrim"]) {
      expect(t[name], name).toBeTruthy();
    }
  });

  it("keeps all text at AA on every surface", () => {
    for (const surface of surfaces) {
      for (const text of ["ink", "ink-2", "ink-3", "blue", "ochre", "clay", "lock"]) {
        expect(contrast(colour(t[text]!), colour(t[surface]!)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps a filled button, the ribbon and the tinted tags at AA", () => {
    expect(contrast(colour(t["on-action"]!), colour(t.action!)), "button").toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour(t["on-action"]!), colour(t["action-press"]!)), "button, pressed").toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour(t["on-ribbon"]!), colour(t.ribbon!)), "ribbon").toBeGreaterThanOrEqual(4.5);
    const sheet = colour(t.sheet!);
    for (const signal of ["blue", "ochre", "clay", "lock"]) {
      expect(contrast(colour(t[signal]!), colour(t[`${signal}-soft`]!, sheet)), `${signal} on its tint`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("separates the layers: a panel can be told from the page, and an inset from a panel", () => {
    expect(contrast(colour(t.sheet!), colour(t.paper!))).toBeGreaterThan(1.04);
    expect(contrast(colour(t["sheet-2"]!), colour(t.sheet!))).toBeGreaterThan(1.08);
  });

  it("dims the page behind a dialog with something dark, whatever the theme", () => {
    const scrim = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(t.scrim!)!;
    expect(Math.max(Number(scrim[1]), Number(scrim[2]), Number(scrim[3]))).toBeLessThan(40);
    expect(Number(scrim[4])).toBeGreaterThanOrEqual(0.4);
  });
});
