import { expect, test } from "vitest";
import {
  ZipReader,
  ZipWriter,
  BlobWriter,
  BlobReader,
  TextReader,
  TextWriter,
} from "@zip.js/zip.js";
import { createRequire } from "node:module";
import Papa from "papaparse";
test("kinship adapter: elder paternal uncle", () => {
  const relationship = createRequire(import.meta.url)("relationship.js");
  expect(relationship({ text: "爸爸的哥哥" })).toContain("伯父");
});
test("CSV typed values and independent ZIP parts round trip", async () => {
  for (const data of [
    [null, "", "N:", "'", "@risk"],
    ["=1", "+1", "林,\n一", "Ô", "🐼"],
  ]) {
    const csv = Papa.unparse([data.map((v) => (v === null ? "N:" : "V:" + v))]);
    const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
    await writer.add("people.csv", new TextReader(csv));
    const archive = await writer.close();
    const reader = new ZipReader(new BlobReader(archive), {
      useWebWorkers: false,
    });
    const [entry] = await reader.getEntries();
    if (!entry || entry.directory) throw Error("Missing CSV");
    const parsed = Papa.parse<string[]>(await entry.getData(new TextWriter()))
      .data[0]!;
    expect(parsed.map((v) => (v === "N:" ? null : v.slice(2)))).toEqual(data);
    await reader.close();
  }
});
