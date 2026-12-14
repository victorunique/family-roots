import { z } from "zod";
import spring from "./spring.json" with { type: "json" };
const year = z.int().min(1).max(9999),
  month = z.int().min(1).max(12),
  day = z.int().min(1).max(31);
const iso = z.iso.date().refine((v) => !v.startsWith("0000"));
const original = z.string().max(200).optional();
const span = { from: iso, to: iso, original };
export const partialDate = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("exact"), date: iso }),
    z.strictObject({ kind: z.literal("month"), year, month }),
    z.strictObject({ kind: z.literal("year"), year }),
    z.strictObject({ kind: z.literal("month_day"), month, day }),
    z.strictObject({ kind: z.literal("range"), ...span }),
    z.strictObject({ kind: z.literal("approximate"), ...span }),
    z.strictObject({ kind: z.literal("unknown"), original }),
  ])
  .refine((d) =>
    d.kind === "month_day"
      ? d.day <= days(2000, d.month)
      : !("from" in d) || d.from <= d.to,
  );
export type PartialDate = z.infer<typeof partialDate>;
function days(y: number, m: number) {
  return m === 2
    ? y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
      ? 29
      : 28
    : [4, 6, 9, 11].includes(m)
      ? 30
      : 31;
}
const pad = (n: number, size = 2) => String(n).padStart(size, "0");
export function bounds(d?: PartialDate): [string, string] | undefined {
  if (!d) return;
  switch (d.kind) {
    case "exact":
      return [d.date, d.date];
    case "month": {
      const start = pad(d.year, 4) + "-" + pad(d.month) + "-";
      return [start + "01", start + days(d.year, d.month)];
    }
    case "year":
      return [pad(d.year, 4) + "-01-01", pad(d.year, 4) + "-12-31"];
    case "range":
    case "approximate":
      return [d.from, d.to];
  }
}
export function localDay(timeZone: string, now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(now);
  return ["year", "month", "day"]
    .map((k) => parts.find((p) => p.type === k)?.value)
    .join("-");
}
export function age(birth?: PartialDate, end?: PartialDate) {
  const b = bounds(birth),
    e = bounds(end);
  if (!b || !e || e[1] < b[0]) return;
  const years = (a: string, z: string) =>
    Number(z.slice(0, 4)) -
    Number(a.slice(0, 4)) -
    Number(z.slice(5) < a.slice(5));
  const lo = Math.max(0, years(b[1], e[0])),
    hi = years(b[0], e[1]);
  return lo === hi ? String(lo) : lo + "–" + hi;
}
export function zodiac(birth?: PartialDate) {
  const dates = bounds(birth);
  if (!dates) return [];
  const lunar = (d: string) => {
    const y = Number(d.slice(0, 4)),
      newYear = spring[y - 1900];
    return newYear ? y - Number(d.slice(5) < newYear) : 0;
  };
  const a = lunar(dates[0]),
    b = lunar(dates[1]);
  if (!a || !b || b - a > 1) return [];
  const animal = (year: number) =>
    [
      "rat",
      "ox",
      "tiger",
      "rabbit",
      "dragon",
      "snake",
      "horse",
      "goat",
      "monkey",
      "rooster",
      "dog",
      "pig",
    ][(year - 4) % 12]!;
  return a === b ? [animal(a)] : [animal(a), animal(b)];
}
export function displayDate(d: PartialDate, locale: string) {
  if (d.kind === "unknown") return d.original ?? "";
  if (d.kind === "year") return d.year + (locale === "zh-CN" ? "年" : "");
  if (d.kind === "month_day")
    return new Intl.DateTimeFormat(locale, {
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2000, d.month - 1, d.day)));
  const fmt = (s: string) =>
    new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
      ...(d.kind === "month" ? {} : { day: "numeric" }),
      timeZone: "UTC",
    }).format(new Date(s + "T00:00:00Z"));
  if ("from" in d)
    return (
      d.original ||
      (d.kind === "approximate" ? "≈ " : "") + fmt(d.from) + " – " + fmt(d.to)
    );
  return fmt(bounds(d)![0]);
}
