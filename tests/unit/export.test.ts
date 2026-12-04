import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { csvCell, formatOf, toCsv, type ExportDoc } from "@/lib/export/model";
import { fileName } from "@/lib/export/respond";
import { crc32, sheetNames, toXlsx } from "@/lib/export/xlsx";

const doc: ExportDoc = {
  fileStem: "londa-test",
  title: "Audit log",
  org: "Bets & <Sons>",
  sample: true,
  lines: ["2 entries."],
  tables: [
    {
      title: "Entries",
      columns: [{ key: "who", header: "Who" }, { key: "note", header: "Note", width: 46 }, { key: "count", header: "Count", num: true }],
      rows: [["Lerato P", "=HYPERLINK(\"x\")", 1234], ["Thandi M", "Said \"no\", twice", 2.5]],
    },
  ],
};

/** The files in a zip Londa wrote (stored, not compressed), by name. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extra;
    const data = bytes.subarray(start, start + size);
    expect(crc32(method === 0 ? data : inflateRawSync(data)), name).toBe(crc);
    out.set(name, new TextDecoder().decode(data));
    at = start + size;
  }
  return out;
}

describe("downloads", () => {
  it("are asked for by format, CSV when none is named", () => {
    expect(formatOf("http://x/audit/export")).toBe("csv");
    expect(formatOf("http://x/audit/export?format=pdf")).toBe("pdf");
    expect(formatOf("http://x/audit/export?format=xlsx")).toBe("xlsx");
    expect(formatOf("http://x/audit/export?format=docx")).toBeNull();
    expect(fileName("londa audit/log", "xlsx")).toBe("londa-audit-log.xlsx");
  });

  it("write CSV that no spreadsheet runs as a formula", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell(-1)).toBe("-1");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(toCsv(doc)).toBe(`who,note,count\nLerato P,"'=HYPERLINK(""x"")",1234\nThandi M,"Said ""no"", twice",2.5\n`);
    // Several tables: each under its title.
    expect(toCsv({ ...doc, tables: [doc.tables[0]!, { ...doc.tables[0]!, title: "Again", rows: [] }] }).split("\n")).toEqual([
      "Entries", "who,note,count", "Lerato P,\"'=HYPERLINK(\"\"x\"\")\",1234", 'Thandi M,"Said ""no"", twice",2.5', "", "Again", "who,note,count", "",
    ]);
  });

  it("write an Excel workbook: a sound zip, the sample line, a frozen bold header, figures as numbers, no formula", () => {
    const files = unzip(toXlsx(doc));
    expect([...files.keys()].sort()).toEqual(
      ["[Content_Types].xml", "_rels/.rels", "docProps/core.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"].sort(),
    );
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain("Sample data. These players are not real.");
    expect(sheet).toContain("Bets &amp; &lt;Sons&gt;");
    // Title, org, sample line, one line, a blank row: the header is row 6 and stays in view.
    expect(sheet).toContain('<pane ySplit="6" topLeftCell="A7" activePane="bottomLeft" state="frozen"/>');
    expect(sheet).toContain('<c r="A6" t="inlineStr" s="1">');
    expect(sheet).toContain('<autoFilter ref="A6:C8"/>');
    expect(sheet).toContain('<c r="C7" s="2"><v>1234</v></c>');
    expect(sheet).toContain('<c r="C8" s="6"><v>2.5</v></c>');
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;)");
    expect(files.get("xl/workbook.xml")).toContain(`<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Entries'!$A$6:$C$8</definedName>`);
    // The same document gives the same bytes.
    expect(toXlsx(doc)).toEqual(toXlsx(doc));
  });

  it("name sheets within Excel's rules, cutting at a word", () => {
    expect(sheetNames(["2. Time from flag to first action", "4. Self-exclusions and cooling-off breaks", "a/b:c", "Same", "same", ""])).toEqual([
      "Time from flag to first action", "Self-exclusions and cooling-off", "a b c", "Same", "same 2", "Sheet 6",
    ]);
    for (const n of sheetNames(["x".repeat(80)])) expect(n.length).toBeLessThanOrEqual(31);
  });

  it("check sums as zip readers do", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});
