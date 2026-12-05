import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { open, seal } from "@/lib/backup/seal";
import { differences, type Facts } from "@/lib/backup/facts";
import { renderCertificate } from "@/lib/exit/certificate";
import { refusalFor } from "@/lib/import/store";
import { contentSecurityPolicy } from "@/proxy";

async function through(input: Buffer[], ...steps: NodeJS.ReadWriteStream[]): Promise<Buffer> {
  let stream: NodeJS.ReadableStream = Readable.from(input);
  for (const step of steps) stream = stream.pipe(step);
  const out: Buffer[] = [];
  for await (const chunk of stream) out.push(chunk as Buffer);
  return Buffer.concat(out);
}

/** A stream that fails does so on the last step, which pipe() does not carry forward. */
function opened(sealed: Buffer, key: Buffer, cut = 7): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const step = open(key);
    const out: Buffer[] = [];
    step.on("data", (c: Buffer) => out.push(c));
    step.on("end", () => resolve(Buffer.concat(out)));
    step.on("error", reject);
    // Fed in small uneven pieces, as a disk or a network would.
    for (let i = 0; i < sealed.length; i += cut) step.write(sealed.subarray(i, i + cut));
    step.end();
  });
}

describe("a sealed backup", () => {
  const key = randomBytes(32);
  const plain = randomBytes(5000);

  it("opens to exactly what was sealed, however it is cut into pieces", async () => {
    const sealed = await through([plain.subarray(0, 1), plain.subarray(1, 3000), plain.subarray(3000)], seal(key));
    expect(sealed.subarray(0, 8).toString()).toBe("LONDABK1");
    expect(sealed.includes(plain.subarray(100, 140))).toBe(false);
    for (const cut of [1, 7, 16, 4096, 100000]) expect((await opened(sealed, key, cut)).equals(plain)).toBe(true);
  });

  it("seals an empty dump too", async () => {
    const sealed = await through([], seal(key));
    expect((await opened(sealed, key)).length).toBe(0);
  });

  it("refuses a file with one byte changed, a file cut short, the wrong key and a file that is not a backup", async () => {
    const sealed = await through([plain], seal(key));
    const changed = Buffer.from(sealed);
    changed[2500] = changed[2500]! ^ 1;
    await expect(opened(changed, key)).rejects.toThrow(/changed after it was made/);
    await expect(opened(sealed.subarray(0, sealed.length - 40), key)).rejects.toThrow(/changed after it was made/);
    await expect(opened(sealed.subarray(0, 25), key)).rejects.toThrow(/cut short/);
    await expect(opened(sealed, randomBytes(32))).rejects.toThrow(/key is not the one/);
    await expect(opened(Buffer.concat([Buffer.from("PGDMP123"), sealed.subarray(8)]), key)).rejects.toThrow(/not a Londa backup/);
  });
});

describe("what a restore is checked against", () => {
  const facts: Facts = { tables: { players: 10, bets: 200 }, rows: 210, auditSeals: { a: "x1" }, forcedPolicies: 40, migrations: 19 };
  it("finds nothing between a database and itself", () => expect(differences(facts, structuredClone(facts))).toEqual([]));
  it("names a lost row, a lost table, a changed seal and a policy that did not come back", () => {
    const got: Facts = { tables: { players: 10 }, rows: 10, auditSeals: { a: "x2" }, forcedPolicies: 39, migrations: 19 };
    const found = differences(facts, got).join("\n");
    expect(found).toMatch(/bets: 200 rows in the backup's record, no table restored/);
    expect(found).toMatch(/audit log of operator a/);
    expect(found).toMatch(/40 tables were behind a forced policy, 39 are/);
  });
});

describe("a file sent as a CSV", () => {
  const first = (bytes: number[] | string) => refusalFor(Buffer.from(bytes as never), true);
  it("is taken when it is text", () => {
    expect(first("player_code,amount\nP-1,100\n")).toBeNull();
    expect(first([0xef, 0xbb, 0xbf, ...Buffer.from("a,b\n1,2\n")])).toBeNull();
    expect(first("naam;bedrag\nÄ;1\n")).toBeNull();
  });
  it("is refused when it is a workbook, a PDF, a zip, a program or a picture under a .csv name", () => {
    expect(first([0x50, 0x4b, 0x03, 0x04, 1, 2])).toMatch(/Excel workbook or a zip/);
    expect(first([0xd0, 0xcf, 0x11, 0xe0])).toMatch(/older Excel/);
    expect(first("%PDF-1.7")).toMatch(/a PDF/);
    expect(first([0x1f, 0x8b, 8])).toMatch(/compressed/);
    expect(first([0x4d, 0x5a, 0x90])).toMatch(/a program/);
    expect(first([0x89, 0x50, 0x4e, 0x47])).toMatch(/a picture/);
    expect(first([0xff, 0xfe, 0x61, 0x00])).toMatch(/UTF-16/);
  });
  it("is refused at the first zero byte, wherever in the file it is", () => {
    expect(refusalFor(Buffer.from("a,b\n1,2\n"), false)).toBeNull();
    expect(refusalFor(Buffer.from([0x61, 0x2c, 0x00, 0x62]), false)).toMatch(/not text/);
  });
});

describe("the certificate of deletion", () => {
  const html = renderCertificate({
    operator: { name: `Bets & <b>Sons</b>`, licenceNumber: "SAMPLE-0000", licensingBoard: "Sample board", isSample: true },
    reason: `Contract ended <script>alert(1)</script>`, askedBy: "Ayanda N", askedAt: new Date("2026-12-03T06:00:00Z"), finishedAt: new Date("2026-12-03T06:05:00Z"),
    exported: { file: "x.zip", bytes: 1234, sha256: "ab".repeat(32), files: [{ name: "bets.csv", rows: 20, sha256: "cd".repeat(32) }] },
    removed: [{ what: "Bets", rows: 20 }, { what: "Players", rows: 5 }], signIns: 1, stagedFiles: 0,
    kept: [{ what: "Audit log", count: 12, why: "Nobody can change it." }], audit: { entries: 12, seal: "ef".repeat(32) },
  });
  it("escapes what people wrote", () => {
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Sons</b>");
    expect(html).toContain("Bets &amp; &lt;b&gt;Sons&lt;/b&gt;");
  });
  it("adds the rows up, says what was kept, and carries the sample mark", () => {
    expect(html).toMatch(/All rows<\/td><td class="r">25</);
    expect(html).toContain("Nobody can change it.");
    expect(html).toContain("Sample data");
    expect(html).toContain("ab".repeat(32));
  });
});

describe("what a page may load", () => {
  const policy = contentSecurityPolicy("abc123", false);
  it("lets a script run only with this request's number, and nothing from another site", () => {
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(policy).not.toMatch(/https?:/);
  });
  it("lets no other site frame Londa or take a form", () => {
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
  });
  it("allows eval only while developing", () => expect(contentSecurityPolicy("n", true)).toContain("'unsafe-eval'"));
});

describe("secrets", () => {
  it("no file in the repository holds a key", async () => {
    const { execSync } = await import("node:child_process");
    const { readFileSync } = await import("node:fs");
    const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter((f) => f && !/\.(png|jpg|ico|woff2?|pdf)$/.test(f) && f !== "package-lock.json");
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((f) => /(^|\/)\.env($|\.(?!example))/.test(f)), "no environment file is tracked").toEqual([]);
    // A live key of the services Londa calls, a private key, or a database address with a password that is not the local one.
    const shapes = [/sk-(?!test)[A-Za-z0-9_-]{24,}/, /\bre_[A-Za-z0-9]{20,}/, /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/, /postgres(ql)?:\/\/[^:\s"'`$]+:(?!londa\b|londa_app\b|a-password-of-its-own|\$|<)[^@\s"'`]{6,}@(?!localhost|127\.)/];
    const found: string[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      for (const shape of shapes) if (shape.test(text)) found.push(`${file}: ${shape.source.slice(0, 20)}`);
    }
    expect(found).toEqual([]);
  });
  it("the example environment file names every secret and holds none", async () => {
    const { readFileSync } = await import("node:fs");
    const example = readFileSync(".env.example", "utf8");
    for (const name of ["BETTER_AUTH_SECRET", "LONDA_SECRETS_KEY", "LONDA_BACKUP_KEY"]) expect(example, name).toMatch(new RegExp(`^${name}=\s*$`, "m"));
  });
});
