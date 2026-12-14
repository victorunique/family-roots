import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const path = "dist/demo";
for (const file of readdirSync(path, { recursive: true })) {
  if (/\.(js|html|css)$/.test(file))
    assert(
      !/\/api\/v1|PASSCODE_VERIFIER|CSRF_SECRET|\.dev.vars|api\.cloudflare/.test(
        readFileSync(path + "/" + file, "utf8"),
      ),
    );
}
const cfg = JSON.parse(readFileSync("wrangler.demo.jsonc", "utf8"));
assert.deepEqual(Object.keys(cfg).sort(), [
  "assets",
  "compatibility_date",
  "name",
  "preview_urls",
  "workers_dev",
]);
const file = path + "/_headers";
writeFileSync(
  file,
  readFileSync(file, "utf8").replace(
    "default-src 'self';",
    "default-src 'self'; connect-src 'none';",
  ),
);
console.log("Demo isolation checked");
