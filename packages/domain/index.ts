import { attributes, datesValid, fields } from "./graph";
import type { Attributes } from "./graph";
import { z } from "zod";
export type Role = "admin" | "viewer";
export interface Session {
  role: Role;
  expiresAt: number;
  csrfToken: string;
}
export const gender = z.enum(["male", "female", "other", "unknown"]);
const name = z.string().trim().max(200).default("");
export const visibility = z.enum(["family", "admin"]);
export const personInput = z
  .strictObject({
    ...attributes.shape,
    givenNames: name,
    surname: name,
    unknown: z.boolean().default(false),
    gender: gender.default("unknown"),
    visibility: z
      .partialRecord(z.enum(fields), visibility)
      .default({ gender: "family" }),
  })
  .refine(
    (p) =>
      (p.unknown
        ? !p.givenNames && !p.surname
        : !!p.givenNames && !!p.surname) && datesValid(p),
  );
export type PersonInput = z.output<typeof personInput>;
export interface Person extends Attributes {
  id: string;
  givenNames: string;
  surname?: string;
  version: number;
  gender?: z.infer<typeof gender>;
  visibility?: PersonInput["visibility"];
}
export const settingsInput = z
  .strictObject({
    nameZh: name,
    nameEn: name,
    descriptionZh: z.string().max(2048).default(""),
    descriptionEn: z.string().max(2048).default(""),
    timezone: z
      .string()
      .max(100)
      .refine((timeZone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone });
          return !!timeZone;
        } catch {
          return false;
        }
      }),
    defaultFocusId: z.uuid().nullable().optional(),
    logoMediaId: z.uuid().nullable().optional(),
    firstPerson: personInput.optional(),
    focusFirst: z.boolean().optional(),
  })
  .refine((s) => s.nameEn || s.nameZh);
export type SettingsInput = z.input<typeof settingsInput>;
export interface Settings {
  upgradeRequired?: boolean;
  initialized: boolean;
  version: number;
  nameZh: string;
  nameEn: string;
  descriptionZh: string;
  descriptionEn: string;
  timezone: string;
  defaultFocusId: string | null;
  logoMediaId?: string | null;
}
export type Meta = {
  requestId: string;
  revision?: string;
  graphRevision?: string;
  nextCursor?: string;
};
export interface ApiSuccess<T> {
  data: T;
  meta: Meta;
}
export interface ApiError {
  error: { code: string; messageKey: string; requestId: string };
}
