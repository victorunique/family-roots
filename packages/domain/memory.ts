import { z } from "zod";
import { partialDate } from "./date";
export const categories = [
  "birth",
  "death",
  "wedding",
  "separation",
  "move",
  "graduation",
  "achievement",
  "gathering",
  "other",
] as const;
const ids = z
  .array(z.uuid())
  .max(64)
  .refine((a) => a.length === new Set(a).size)
  .default([]);
const title = z.string().trim().max(250).default("");
const text = z.string().max(7500).default("");
export const memoryInput = z
  .strictObject({
    kind: z.enum(["story", "event", "media"]),
    titleEn: title,
    titleZh: title,
    bodyEn: text,
    bodyZh: text,
    place: title,
    category: z.enum(categories).default("other"),
    date: partialDate.optional(),
    people: ids,
    attachments: ids,
    avatar: z.boolean().default(false),
    position: z.int().min(0).max(9999).default(0),
    visibility: z.enum(["family", "admin"]).default("admin"),
  })
  .refine(
    (m) =>
      (m.kind !== "event" || m.people.length > 0) &&
      (m.kind === "media" || !m.avatar) &&
      (m.kind === "story" || !m.attachments.length) &&
      (m.kind !== "story" ||
        !!(m.titleEn || m.titleZh || m.bodyEn || m.bodyZh)),
  );
export type Memory = z.output<typeof memoryInput> & {
  id: string;
  version: number;
  mime?: string;
  sha?: string;
  size?: number;
};
export function anniversary(
  d: Memory["date"],
  today: string,
  days: number,
  annual: boolean,
) {
  if (!d || !(d.kind === "exact" || d.kind === "month_day")) return;
  const md =
    d.kind === "exact"
      ? d.date.slice(5)
      : [d.month, d.day].map((x) => String(x).padStart(2, "0")).join("-");
  const start = Number(today.slice(0, 4));
  for (const year of [start, start + 1]) {
    const raw = year + "-" + md;
    const adjusted = md === "02-29" && new Date(raw).getUTCDate() !== 29;
    const date = adjusted ? year + "-02-28" : raw;
    if (d.kind === "exact" && (date < d.date || (!annual && date !== d.date)))
      continue;
    if (d.kind === "month_day" && !annual) continue;
    if (
      date >= today &&
      Date.parse(date) - Date.parse(today) <= days * 86400000
    )
      return { date, adjusted };
  }
}
