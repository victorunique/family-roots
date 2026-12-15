import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Role } from "../../../packages/domain";
import { z } from "zod";
export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  AUTH_RATE_LIMIT: {
    limit(args: { key: string }): Promise<{ success: boolean }>;
  };
  APP_ENV: string;
  INSTANCE_ID: string;
  ALLOWED_ORIGIN: string;
  AUTH_VERSION: string;
  VIEWER_PASSCODE_VERIFIER: string;
  ADMIN_PASSCODE_VERIFIER: string;
  CSRF_SECRET: string;
  RATE_KEY_SECRET: string;
}
export interface Access {
  role: Role;
  hash: string;
  auth_version: string;
  auth_epoch: number;
  expires_at: number;
  reconfirmed_until: number | null;
  active_generation: string;
  data_revision: number;
  graph_revision: number;
  maintenance_job: string | null;
  initialized: number;
  person_schema: number;
}
export type Runtime = {
  Bindings: Env;
  Variables: {
    requestId: string;
    session: Access;
    csrf: string;
    body: unknown;
    authVersion: string;
  };
};
export type C = Context<Runtime>;
export class Problem extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
  ) {
    super(code);
  }
}
export function fail(status: ContentfulStatusCode, code: string): never {
  throw new Problem(status, code);
}
export const ok = <T>(
  c: C,
  data: T,
  status: 200 | 201 = 200,
  meta: Record<string, string> = {},
) => c.json({ data, meta: { requestId: c.var.requestId, ...meta } }, status);
export const sql = (c: C, query: string, ...params: unknown[]) =>
  c.env.DB.prepare(query).bind(...params);
export function input<T>(c: C, schema: z.ZodType<T>): T {
  const result = schema.safeParse(c.var.body);
  if (!result.success) fail(400, "INVALID_INPUT");
  return result.data;
}
export async function readBody(c: C) {
  if (
    c.req.header("content-type")?.split(";")[0]?.trim() !== "application/json"
  )
    fail(415, "UNSUPPORTED_FORMAT");
  const max = 65536;
  if (Number(c.req.header("content-length")) > max) fail(413, "TOO_LARGE");
  const reader = c.req.raw.body?.getReader();
  if (!reader) fail(400, "INVALID_INPUT");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let content = "",
    size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > max) {
        await reader.cancel();
        fail(413, "TOO_LARGE");
      }
      content += decoder.decode(chunk.value, { stream: true });
    }
    c.set("body", JSON.parse(content + decoder.decode()));
  } catch (err) {
    if (err instanceof Problem) throw err;
    fail(400, "INVALID_INPUT");
  }
}
export const bytes = (value: string) => new TextEncoder().encode(value);
export const encode = (arr: Uint8Array) =>
  btoa(String.fromCharCode(...arr))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
export const decode = (str: string) =>
  Uint8Array.from(atob(str.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
export const digest = async (value: string | Uint8Array<ArrayBuffer>) =>
  encode(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof value === "string" ? bytes(value) : value,
      ),
    ),
  );
export async function mac(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    decode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return encode(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(value))),
  );
}
export function equal(a: string, b: string) {
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: Uint8Array, b: Uint8Array) => boolean;
  };
  const left = bytes(a),
    right = bytes(b);
  if (left.length !== right.length) return false;
  if (subtle.timingSafeEqual) return subtle.timingSafeEqual(left, right);
  let result = 0;
  for (let i = 0; i < left.length; i++) result |= left[i]! ^ right[i]!;
  return result === 0;
}
