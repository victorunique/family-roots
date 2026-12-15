import { appVersion } from "../../../packages/domain/version";
import { Hono } from "hono";
import { type Runtime, fail, ok, Problem, readBody } from "./core";
import { access, config, login, confirm, logout } from "./auth";
import { getSettings, updateSettings } from "./family";
import { createPerson, getPeople, editPerson, impact } from "./people";
import { graph, relation, override, getOverrides } from "./relations";
import { capacity, change, list, upload, files } from "./memories";
import { history, recover, cleanup } from "./history";
import {
  maintenance,
  upgradeTree,
  discard,
  exportRows,
  exportFile,
  begin,
  stage,
  commit,
  cancel,
} from "./transfer";
const app = new Hono<Runtime>();
app.use("*", async (c, next) => {
  const id = crypto.randomUUID();
  c.set("requestId", id);
  c.header("X-Request-Id", id);
  c.header("Cache-Control", "private, no-store");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'",
  );
  c.header("Strict-Transport-Security", "max-age=31536000");
  await next();
});
app.onError((err, c) => {
  const { code, status } =
    err instanceof Problem ? err : new Problem(503, "UNAVAILABLE");
  return c.json(
    {
      error: { code, messageKey: "errors." + code, requestId: c.var.requestId },
    },
    status,
  );
});
app.notFound(() => fail(404, "NOT_FOUND"));
const api = app.basePath("/api/v1");
api.get("/health", (c) => ok(c, { status: "ok", version: appVersion }));
api.use("*", async (c, next) => {
  await config(c);
  const write = !["GET", "HEAD"].includes(c.req.method);
  const origin = new URL(c.req.url).origin;
  if (write && c.req.header("Origin") !== origin) fail(403, "FORBIDDEN");
  if (c.req.path !== "/api/v1/auth/login") {
    const s = await access(c);
    if (
      ((write && c.req.path !== "/api/v1/auth/logout") ||
        c.req.path.startsWith("/api/v1/admin/")) &&
      s.role !== "admin"
    )
      fail(403, "FORBIDDEN");
    if (
      s.initialized &&
      s.person_schema === 1 &&
      !c.req.path.startsWith("/api/v1/auth/") &&
      c.req.path !== "/api/v1/admin/upgrade-tree"
    ) {
      if (!write && c.req.path === "/api/v1/settings")
        return ok(c, { initialized: false, upgradeRequired: true });
      fail(409, "UPGRADE_REQUIRED");
    }
  }
  if (
    write &&
    c.req.path !== "/api/v1/media" &&
    !c.req.path.startsWith("/api/v1/admin/import/file/")
  )
    await readBody(c);
  await next();
});
api.post("/auth/login", login);
api.get("/auth/session", (c) =>
  ok(c, {
    role: c.var.session.role,
    expiresAt: c.var.session.expires_at,
    csrfToken: c.var.csrf,
  }),
);
api.post("/auth/logout", logout);
api.post("/auth/reconfirm", confirm);
api.get("/settings", getSettings);
api.patch("/settings", updateSettings);
api.post("/people", createPerson);
api.get("/people", getPeople);
api.get("/people/:id", getPeople);
api.patch("/people/:id", editPerson);
api.delete("/people/:id", editPerson);
api.get("/people/:id/impact", impact);
api.get("/graph", graph);
api.get("/relationships/:id", graph);
api.post("/relationships", relation);
api.patch("/relationships/:id", relation);
api.delete("/relationships/:id", relation);
api.get("/kinship-overrides", getOverrides);
api.post("/kinship-overrides", override);
api.patch("/kinship-overrides/:id", override);
api.delete("/kinship-overrides/:id", override);
api.get("/memories", list);
api.get("/memories/:id", list);
api.post("/memories", change);
api.patch("/memories/:id", change);
api.delete("/memories/:id", change);
api.get("/media/:id", files);
api.post("/media", upload);
api.get("/admin/capacity", capacity);
api.get("/admin/audit", history);
api.get("/admin/trash", history);
api.post("/admin/trash/:id", recover);
api.delete("/admin/trash/:id", recover);
api.post("/admin/cleanup", cleanup);
api.get("/admin/backup", exportRows);
api.get("/admin/backup/:id", exportFile);
api.post("/admin/import", begin);
api.post("/admin/import/:job/rows", stage);
api.post("/admin/import/file/:job/:file", stage);
api.post("/admin/import/:job/commit", commit);
api.delete("/admin/import/:job", cancel);
api.get("/admin/copies", maintenance);
api.post("/admin/discard", discard);
api.post("/admin/upgrade-tree", upgradeTree);
export default app;
