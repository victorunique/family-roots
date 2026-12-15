import { z } from "zod";
import { bounds, partialDate } from "./date";
import type { Person } from "./index";
export const sharing = z.enum(["family", "admin"]);
export const fields = [
  "gender",
  "surname",
  "nicknames",
  "birthDate",
  "deathDate",
  "lifeStatus",
  "birthPlace",
  "country",
  "city",
  "biography",
] as const;
export type Field = (typeof fields)[number];
export const defaultVisibility = (field: Field) =>
  ["gender", "surname", "nicknames", "lifeStatus"].includes(field)
    ? ("family" as const)
    : ("admin" as const);
const place = z.string().max(300).optional();
export const attributes = z.strictObject({
  nicknames: z.array(z.string().trim().min(1).max(200)).max(32).optional(),
  birthDate: partialDate.optional(),
  deathDate: partialDate.optional(),
  lifeStatus: z.enum(["living", "deceased", "unknown"]).optional(),
  birthPlace: place,
  country: place,
  city: place,
  biography: z.string().max(4096).optional(),
  genderLabel: z.string().max(100).optional(),
});
export type Attributes = z.infer<typeof attributes>;
export function datesValid(p: Attributes) {
  const b = bounds(p.birthDate),
    d = bounds(p.deathDate);
  return (
    !(p.lifeStatus === "living" && d) &&
    !(
      p.birthDate?.kind === "exact" &&
      p.deathDate?.kind === "exact" &&
      b &&
      d &&
      b[0] > d[1]
    )
  );
}
const base = {
  visibility: sharing.default("family"),
  certainty: z
    .enum(["confirmed", "reported", "uncertain"])
    .default("confirmed"),
};
const period = {
  startDate: partialDate.optional(),
  endDate: partialDate.optional(),
};
const pair = { ...base, aId: z.uuid(), bId: z.uuid() };
export const relationInput = z.discriminatedUnion("type", [
  z.strictObject({
    ...base,
    ...period,
    type: z.literal("parent"),
    parentId: z.uuid(),
    childId: z.uuid(),
    kind: z.enum(["biological", "adoptive", "step", "guardian", "unknown"]),
    status: z.enum(["current", "historical", "unknown"]).default("current"),
  }),
  z.strictObject({
    ...pair,
    ...period,
    type: z.literal("partner"),
    kind: z.enum(["marriage", "partnership", "unknown"]),
    status: z
      .enum(["current", "separated", "divorced", "widowed", "ended", "unknown"])
      .default("current"),
  }),
  z.strictObject({
    ...pair,
    type: z.literal("sibling"),
    kind: z.enum(["full", "half", "unknown"]),
    relativeOrder: z
      .enum(["a_older", "b_older", "same", "unknown"])
      .default("unknown"),
  }),
]);
export type RelationInput = z.output<typeof relationInput>;
export type Relation = RelationInput & { id: string; version: number };
export const ends = (r: RelationInput): [string, string] =>
  r.type === "parent" ? [r.parentId, r.childId] : [r.aId, r.bId];
export function normalise(r: RelationInput): RelationInput {
  if (r.type === "parent" || r.aId < r.bId) return r;
  const swap = { aId: r.bId, bId: r.aId };
  return r.type === "sibling"
    ? {
        ...r,
        ...swap,
        relativeOrder:
          r.relativeOrder === "a_older"
            ? "b_older"
            : r.relativeOrder === "b_older"
              ? "a_older"
              : r.relativeOrder,
      }
    : { ...r, ...swap };
}
export const overrideInput = z
  .strictObject({
    from: z.uuid().optional(),
    to: z.uuid().optional(),
    relationKey: z
      .string()
      .regex(/^[a-z0-9._-]{1,100}$/)
      .optional(),
    zh: z.string().max(200).optional(),
    en: z.string().max(200).optional(),
    pinyin: z.string().max(200).optional(),
    visibility: sharing.default("family"),
  })
  .refine(
    (o) =>
      !!(o.zh || o.en || o.pinyin) &&
      (o.relationKey ? !o.from && !o.to : !!o.from && !!o.to),
  );
export type Override = z.output<typeof overrideInput> & {
  id: string;
  version: number;
};
export type Graph = {
  revision?: string;
  people: Person[];
  relations: Relation[];
  overrides: Override[];
};
export function normalText(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/u\u0308/g, "v")
    .replace(/\p{M}/gu, "")
    .trim();
}
type PersonName = Pick<Person, "givenNames" | "surname">;
export function displayName(p: PersonName, language: string) {
  const given = p.givenNames.trim(),
    surname = p.surname?.trim() ?? "";
  if (!given || !surname) return given || surname;
  if (!language.startsWith("zh")) return given + " " + surname;
  return /^\p{Script=Han}+$/u.test(surname + given)
    ? surname + given
    : surname + " " + given;
}
export function sameName(a: PersonName, b: PersonName) {
  return (
    !!a.givenNames.trim() &&
    !!a.surname?.trim() &&
    normalText(a.givenNames) === normalText(b.givenNames) &&
    normalText(a.surname) === normalText(b.surname ?? "")
  );
}
export function search(people: Person[], q: string) {
  const key = normalText(q);
  if (!key) return people;
  const score = (p: Person) =>
    Math.min(
      ...[
        p.givenNames,
        p.surname,
        displayName(p, "en"),
        displayName(p, "zh"),
        ...(p.nicknames ?? []),
      ].map((n) => {
        const s = normalText(n ?? "");
        return s === key ? 0 : s.startsWith(key) ? 1 : s.includes(key) ? 2 : 3;
      }),
    );
  return people
    .map((p) => ({ p, rank: score(p) }))
    .filter((r) => r.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.p);
}
