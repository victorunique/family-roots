import { z } from "zod";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { access } from "./auth";
import { type C, digest, fail, ok, sql } from "./core";
type Receipt = { id: string; version: number };
export async function fresh(c: C) {
  const old = c.var.session;
  const current = await access(c);
  if (
    old.active_generation !== current.active_generation ||
    old.data_revision !== current.data_revision
  )
    fail(409, "SNAPSHOT_CHANGED");
}
export function checkVersion(c: C, version: number) {
  const expected = c.req.header("If-Match");
  if (!expected) fail(428, "PRECONDITION_REQUIRED");
  if (expected !== '"v' + version + '"') fail(409, "VERSION_CONFLICT");
}
export async function mutate(
  c: C,
  prepare: (
    add: (...args: D1PreparedStatement[]) => void,
    audit: (type: string, id: string, before: unknown, after: unknown) => void,
  ) => Promise<Receipt>,
  sensitive = false,
) {
  const s = c.var.session,
    g = s.active_generation;
  if (s.role !== "admin") fail(403, "FORBIDDEN");
  const key = c.req.header("Idempotency-Key");
  if (!key || !z.uuid().safeParse(key).success) fail(400, "INVALID_INPUT");
  const scope = [s.hash, g, c.req.method, c.req.path].join(":");
  const hash = await digest(
    JSON.stringify([c.req.header("If-Match"), c.var.body]),
  );
  const previous = async () => {
    const row = await sql(
      c,
      "SELECT request_hash,result_ref FROM idempotency_records WHERE scope=? AND key=? AND expires_at>?",
      scope,
      key,
      Date.now(),
    ).first<{ request_hash: string; result_ref: string }>();
    if (!row) return;
    if (row.request_hash !== hash) fail(409, "IDEMPOTENCY_CONFLICT");
    return JSON.parse(row.result_ref) as Receipt;
  };
  const send = (receipt: Receipt) => {
    if (c.req.method === "POST") {
      c.header("Location", c.req.path + "/" + receipt.id);
      return ok(c, receipt, 201);
    }
    return ok(c, receipt);
  };
  const replay = await previous();
  if (replay) return send(replay);
  const statements: D1PreparedStatement[] = [];
  if (sensitive && (s.reconfirmed_until ?? 0) <= Date.now())
    fail(403, "RECONFIRM");
  const batch = (sensitive ? "high:" : "") + crypto.randomUUID();
  const add = (...args: D1PreparedStatement[]) => {
    statements.push(...args);
  };
  const audit = (type: string, id: string, before: unknown, after: unknown) => {
    const aid = crypto.randomUUID();
    add(
      sql(
        c,
        "INSERT INTO audit_log(generation,id,resource_type,resource_id,action,actor_role,before_json,after_json,batch_id,timestamp) VALUES(?,?,?,?,?,?,?,?,?,?)",
        g,
        aid,
        type,
        id,
        before === null ? "create" : after === null ? "delete" : "update",
        "admin",
        JSON.stringify(before),
        JSON.stringify(after),
        batch,
        Date.now(),
      ),
    );
    if (type === "person")
      add(sql(c, "INSERT INTO audit_subjects VALUES(?,?,?)", g, aid, id));
  };
  try {
    const receipt = await prepare(add, audit);
    const now = Date.now();
    await c.env.DB.batch([
      sql(
        c,
        "INSERT INTO mutation_guard VALUES(?,?,?,?,?,?,?)",
        batch,
        g,
        s.data_revision,
        s.hash,
        s.auth_epoch,
        s.auth_version,
        now,
      ),
      ...statements,
      sql(
        c,
        "UPDATE instance_state SET data_revision=data_revision+1,graph_revision=graph_revision+1 WHERE singleton=1",
      ),
      sql(
        c,
        "DELETE FROM idempotency_records WHERE scope=? AND key=? AND expires_at<=?",
        scope,
        key,
        now,
      ),
      sql(
        c,
        "INSERT INTO idempotency_records VALUES(?,?,?,?,?)",
        scope,
        key,
        hash,
        JSON.stringify(receipt),
        now + 86400000,
      ),
      sql(c, "DELETE FROM mutation_guard WHERE id=?", batch),
    ]);
    return send(receipt);
  } catch (error) {
    if (String(error).includes("FR_RECONFIRM")) fail(403, "RECONFIRM");
    if (String(error).includes("FR_MUTATION_GUARD")) {
      const current = await access(c);
      if (current.maintenance_job) fail(423, "MAINTENANCE_LOCKED");
      const result = await previous();
      if (result) return send(result);
      fail(409, "VERSION_CONFLICT");
    }
    throw error;
  }
}
