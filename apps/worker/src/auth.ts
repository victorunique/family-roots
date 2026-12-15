import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import {
  type C,
  type Access,
  encode,
  decode,
  bytes,
  digest,
  equal,
  mac,
  fail,
  input,
  sql,
  ok,
} from "./core";
const verifier = /^v1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{43}$/;
const secret = /^[A-Za-z0-9_-]{43}$/;
const passcode = z
  .string()
  .min(1)
  .refine((p) => bytes(p).length <= 256);
const local = (c: C) =>
  ["local", "test"].includes(c.env.APP_ENV) &&
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(c.env.ALLOWED_ORIGIN);
const cookie = (c: C) => (local(c) ? "fr_local" : "__Host-familyroots_session");
function set(c: C, value: string, maxAge: number) {
  setCookie(c, cookie(c), value, {
    secure: !local(c),
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    maxAge,
  });
}
export async function config(c: C) {
  const {
    DB,
    AUTH_RATE_LIMIT,
    AUTH_VERSION,
    INSTANCE_ID,
    VIEWER_PASSCODE_VERIFIER: v,
    ADMIN_PASSCODE_VERIFIER: a,
    CSRF_SECRET: s,
    RATE_KEY_SECRET: r,
    ALLOWED_ORIGIN: origin,
  } = c.env;
  if (
    !DB ||
    !c.env.MEDIA ||
    !AUTH_RATE_LIMIT ||
    !AUTH_VERSION ||
    !INSTANCE_ID ||
    !origin ||
    (!local(c) &&
      (c.env.APP_ENV !== "production" || !origin.startsWith("https://"))) ||
    !verifier.test(v) ||
    !verifier.test(a) ||
    v === a ||
    !secret.test(s) ||
    !secret.test(r) ||
    s === r
  )
    fail(503, "UNAVAILABLE");
  if (new URL(c.req.url).origin !== origin) fail(403, "FORBIDDEN");
  for (const str of [s, r, ...a.split(":").slice(1), ...v.split(":").slice(1)])
    if (encode(decode(str)) !== str) fail(503, "UNAVAILABLE");
  c.set(
    "authVersion",
    await digest(JSON.stringify([INSTANCE_ID, AUTH_VERSION, v, a, s])),
  );
}
async function match(p: string, value: string) {
  const [, salt, hash] = value.split(":");
  const actual = await digest(
    new Uint8Array([
      ...bytes("familyroots:v1:"),
      ...decode(salt!),
      ...bytes(p),
    ]),
  );
  return equal(hash!, actual);
}
async function identify(c: C, p: string, action: string) {
  const e = c.env;
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  for (const key of [
    action + ":" + (await mac(e.RATE_KEY_SECRET, ip)),
    action + ":bucket:" + (await mac(e.RATE_KEY_SECRET, ip))[0],
  ]) {
    if (!(await e.AUTH_RATE_LIMIT.limit({ key })).success) {
      c.header("Retry-After", "60");
      fail(429, "RATE_LIMITED");
    }
  }
  const [viewer, admin] = await Promise.all([
    match(p, e.VIEWER_PASSCODE_VERIFIER),
    match(p, e.ADMIN_PASSCODE_VERIFIER),
  ]);
  if (viewer === admin) fail(401, "INVALID_CREDENTIALS");
  return admin ? "admin" : "viewer";
}
const tokenHash = (c: C, token: string) =>
  digest(c.env.INSTANCE_ID + ":" + token);
export async function login(c: C) {
  const body = input(
    c,
    z.strictObject({ passcode, rememberMe: z.boolean().default(false) }),
  );
  const role = await identify(c, body.passcode, "login");
  const token = encode(crypto.getRandomValues(new Uint8Array(32)));
  const csrfToken = await mac(c.env.CSRF_SECRET, token);
  const now = Date.now(),
    ttl = body.rememberMe ? 2592000 : 86400,
    expiresAt = now + ttl * 1000;
  const old = getCookie(c, cookie(c));
  const insert = sql(
    c,
    "INSERT INTO sessions(token_hash,role,created_at,expires_at,auth_version,auth_epoch,csrf_hash) SELECT ?,?,?,?,?,auth_epoch,? FROM instance_state WHERE singleton=1",
    await tokenHash(c, token),
    role,
    now,
    expiresAt,
    c.var.authVersion,
    await digest(csrfToken),
  );
  const result = await c.env.DB.batch([
    insert,
    ...(old
      ? [
          sql(
            c,
            "DELETE FROM sessions WHERE token_hash=?",
            await tokenHash(c, old),
          ),
        ]
      : []),
  ]);
  if (!result[0]?.meta.changes) fail(503, "UNAVAILABLE");
  set(c, token, ttl);
  return ok(c, { role, expiresAt, csrfToken });
}
export async function access(c: C) {
  const token = getCookie(c, cookie(c));
  if (!token || !secret.test(token)) fail(401, "AUTH_REQUIRED");
  const hash = await tokenHash(c, token);
  const row = await sql(
    c,
    `SELECT a.role, a.expires_at,a.auth_epoch,a.auth_version,a.reconfirmed_until,a.csrf_hash,
 s.active_generation,s.data_revision,s.graph_revision,s.maintenance_job,f.initialized,f.person_schema
 FROM sessions a JOIN instance_state s ON a.auth_epoch=s.auth_epoch JOIN family_settings f ON s.active_generation=f.generation
 WHERE a.token_hash=? AND a.revoked_at IS NULL AND a.expires_at>? AND a.auth_version=?`,
    hash,
    Date.now(),
    c.var.authVersion,
  ).first<Omit<Access, "hash"> & { csrf_hash: string }>();
  if (!row) fail(401, "SESSION_EXPIRED");
  const csrf = await mac(c.env.CSRF_SECRET, token);
  if (
    c.req.method !== "GET" &&
    (!equal(await digest(c.req.header("X-CSRF-Token") ?? ""), row.csrf_hash) ||
      !equal(csrf, c.req.header("X-CSRF-Token") ?? ""))
  )
    fail(403, "CSRF_INVALID");
  c.set("csrf", csrf);
  c.set("session", { ...row, hash });
  return c.var.session;
}
export async function confirm(c: C) {
  const body = input(c, z.strictObject({ passcode }));
  if ((await identify(c, body.passcode, "confirm")) !== "admin")
    fail(401, "INVALID_CREDENTIALS");
  const reconfirmedUntil = Date.now() + 300000;
  await sql(
    c,
    "UPDATE sessions SET reconfirmed_until=? WHERE token_hash=?",
    reconfirmedUntil,
    c.var.session.hash,
  ).run();
  return ok(c, { reconfirmedUntil });
}
export async function logout(c: C) {
  await sql(
    c,
    "DELETE FROM sessions WHERE token_hash=?",
    c.var.session.hash,
  ).run();
  set(c, "", 0);
  return c.body(null, 204);
}
