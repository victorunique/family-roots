import { appVersion, backupSchemaVersion } from "../domain/version";
import { ZipReader, ZipWriter, BlobReader, BlobWriter } from "@zip.js/zip.js";
import Papa from "papaparse";
import {
  blank,
  names,
  columns,
  counts,
  check,
  validateData,
  type Dataset,
  type Table,
  type Row,
} from "./model";
import { z } from "zod";
export function csv(name: Table, rows: Row[]) {
  const keys = columns(name);
  return (
    "\ufeff" +
    Papa.unparse(
      [
        keys,
        ...rows.map((row) =>
          keys.map((k) =>
            row[k] === null ? "N:" : "V:" + JSON.stringify(row[k]),
          ),
        ),
      ],
      { newline: "\r\n" },
    )
  );
}
export function parseTable(name: Table, text: string) {
  const keys = columns(name),
    result = Papa.parse<string[]>(text, { delimiter: ",", newline: "\r\n" });
  check(
    !result.errors.length &&
      JSON.stringify(result.data.shift()) === JSON.stringify(keys),
  );
  return result.data.map((cells) => {
    check(cells.length === keys.length);
    return Object.fromEntries(
      cells.map((cell, i) => {
        if (cell === "N:") return [keys[i]!, null];
        check(cell.startsWith("V:"));
        return [keys[i]!, JSON.parse(cell.slice(2))];
      }),
    ) as Row;
  });
}
const max = 64 * 1024 * 1024;
export async function hash(file: Blob) {
  const a = new Uint8Array(
    await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
  );
  return btoa(String.fromCharCode(...a))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
const manifest = z.strictObject({
  format: z.literal("familyroots-backup"),
  schemaVersion: z.literal(backupSchemaVersion),
  appVersion: z.string(),
  backupId: z.uuid(),
  generatedAt: z.iso.datetime(),
  counts: z.record(z.enum(names), z.int().nonnegative()),
  encoding: z.enum(["json", "csv"]),
  part: z.int().positive(),
  total: z.int().positive(),
  files: z.array(
    z.strictObject({
      name: z.string(),
      size: z.int().nonnegative(),
      sha: z.string(),
    }),
  ),
});
type Info = z.output<typeof manifest>;
export async function* pack(
  d: Dataset,
  encoding: Info["encoding"],
  read: (id: string) => Promise<Blob>,
  budget = max - 1024 * 1024,
) {
  validateData(d);
  check(
    Number.isSafeInteger(budget) && budget > 0 && budget <= max - 1024 * 1024,
  );
  const groups: { name: string; size: number; get: () => Promise<Blob> }[][] = [
    [],
  ];
  let used = 0;
  function add(name: string, size: number, get: () => Promise<Blob>) {
    check(size <= budget);
    if (used + size > budget || groups.at(-1)!.length >= 1500) {
      groups.push([]);
      used = 0;
    }
    groups.at(-1)!.push({ name, size, get });
    used += size;
  }
  for (const t of names) {
    // Preflight one row at a time. Only serialise a whole segment when writing its volume.
    const rows = d[t],
      json = encoding === "json";
    const encode = (items: Row[]) =>
      json ? JSON.stringify(items) : csv(t, items);
    const base = new Blob([encode([])]).size;
    // A single CSV row already includes its CRLF after the header.
    const separator = json ? 1 : 0;
    let start = 0,
      bytes = base,
      part = 0;
    function segment(end: number) {
      const first = start;
      const suffix =
        first === 0 && end === rows.length
          ? ""
          : "." + String(++part).padStart(6, "0");
      check(part <= 999999);
      add(
        t + suffix + "." + encoding,
        bytes,
        async () => new Blob([encode(rows.slice(first, end))]),
      );
      start = end;
      bytes = base;
    }
    for (const [i, row] of rows.entries()) {
      const n = new Blob([encode([row])]).size - base;
      check(base + n <= budget);
      if (bytes + n + (i > start ? separator : 0) > budget) segment(i);
      bytes += n + (i > start ? separator : 0);
    }
    segment(rows.length);
  }
  for (const obj of d.objects)
    add("media/" + obj.id, Number(obj.size), async () => {
      const file = await read(String(obj.id));
      check((await hash(file)) === obj.sha);
      return file;
    });
  const backupId = crypto.randomUUID(),
    generatedAt = new Date().toISOString();
  for (const [i, group] of groups.entries()) {
    const zip = new ZipWriter(new BlobWriter("application/zip"), {
      useWebWorkers: false,
      level: 0,
    });
    const files: Info["files"] = [];
    for (const item of group) {
      const file = await item.get();
      check(file.size === item.size);
      files.push({ name: item.name, size: item.size, sha: await hash(file) });
      await zip.add(item.name, new BlobReader(file));
    }
    const info: Info = {
      format: "familyroots-backup",
      schemaVersion: backupSchemaVersion,
      appVersion,
      backupId,
      generatedAt,
      encoding,
      counts: counts(d),
      files,
      part: i + 1,
      total: groups.length,
    };
    await zip.add(
      "manifest.json",
      new BlobReader(new Blob([JSON.stringify(info)])),
    );
    const blob = await zip.close();
    check(blob.size <= max);
    yield {
      name:
        "FamilyRoots-" +
        backupId +
        "-" +
        (i + 1) +
        "-of-" +
        groups.length +
        ".zip",
      blob,
    };
  }
}
export async function unpack(files: Blob[]) {
  const d = blank(),
    segments = new Map<Table, Map<number, Row[]>>(),
    parts = new Set<number>(),
    entries = new Map<string, () => Promise<Blob>>(),
    all = new Set<string>();
  let summary: Info | undefined;
  for (const file of files) {
    check(file.size <= max);
    const reader = new ZipReader(new BlobReader(file), {
      useWebWorkers: false,
    });
    try {
      const list = await reader.getEntries();
      check(list.length > 1 && list.length <= 10000);
      let size = 0;
      for (const entry of list) {
        size += entry.uncompressedSize;
        check(
          !entry.directory &&
            !entry.encrypted &&
            entry.compressionMethod === 0 &&
            entry.compressedSize === entry.uncompressedSize &&
            size <= max,
        );
      }
      async function get(name: string) {
        const e = list.find((x) => x.filename === name);
        check(e && !e.directory);
        const blob = await e.getData(new BlobWriter(), {
          checkSignature: true,
        });
        check(blob.size === e.uncompressedSize);
        return blob;
      }
      const raw = JSON.parse(await (await get("manifest.json")).text());
      if (raw?.format === "familyroots-backup" && raw.schemaVersion === 1)
        throw Error("OLD_BACKUP");
      const info = manifest.parse(raw);
      summary ??= info;
      check(
        info.total === files.length &&
          !parts.has(info.part) &&
          info.part <= info.total &&
          info.backupId === summary.backupId &&
          info.encoding === summary.encoding &&
          info.generatedAt === summary.generatedAt &&
          info.appVersion === summary.appVersion &&
          JSON.stringify(info.counts) === JSON.stringify(summary.counts),
      );
      parts.add(info.part);
      check(info.files.length === list.length - 1);
      for (const { name, size, sha } of info.files) {
        check(!all.has(name));
        all.add(name);
        const match = /^([a-z_]+)(?:\.([0-9]{6}))?\.(json|csv)$/.exec(name);
        const table = names.find(
          (t) => match?.[1] === t && info.encoding === match[3],
        );
        check(table || /^media\/[a-f0-9-]{36}$/.test(name));
        const data = await get(name);
        check(data.size === size && (await hash(data)) === sha);
        if (table) {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(
            await data.arrayBuffer(),
          );
          const rows =
            info.encoding === "json"
              ? JSON.parse(text)
              : parseTable(table, text);
          const index = Number(match?.[2] ?? 0);
          check(
            Array.isArray(rows) &&
              (!match?.[2] || (index > 0 && rows.length > 0)),
          );
          const pieces = segments.get(table) ?? new Map<number, Row[]>();
          check(!pieces.has(index));
          pieces.set(index, rows);
          segments.set(table, pieces);
        } else
          entries.set(name.slice(6), async () => {
            const r = new ZipReader(new BlobReader(file), {
              useWebWorkers: false,
            });
            try {
              const e = (await r.getEntries()).find((x) => x.filename === name);
              check(e && !e.directory);
              const data = await e.getData(new BlobWriter(), {
                checkSignature: true,
              });
              check((await hash(data)) === sha);
              return data;
            } finally {
              await r.close();
            }
          });
      }
    } finally {
      await reader.close();
    }
  }
  check(summary);
  for (const table of names) {
    const pieces = segments.get(table);
    check(pieces);
    if (pieces.has(0)) {
      check(pieces.size === 1);
      d[table] = pieces.get(0)!;
    } else {
      for (let i = 1; i <= pieces.size; i++) {
        const rows = pieces.get(i);
        check(rows);
        for (const row of rows) d[table].push(row);
      }
    }
    check(d[table].length === summary.counts[table]);
  }
  check(entries.size === d.objects.length);
  validateData(d);
  for (const o of d.objects) {
    const read = entries.get(String(o.id));
    check(read);
    const data = await read();
    check(data.size === o.size && (await hash(data)) === o.sha);
  }
  return {
    d,
    read: async (id: string) => {
      const get = entries.get(id);
      check(get);
      return get();
    },
  };
}
