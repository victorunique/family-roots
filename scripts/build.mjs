import { createBuilder } from "vite";
import { rmSync, readFileSync, readdirSync } from "node:fs";
const builder = await createBuilder();
try {
  await builder.buildApp();
} finally {
  // Preview credentials copied by the Vite plugin are never deployment artifacts.
  rmSync("dist/familyroots/.dev.vars", { force: true });
}
for (const file of readdirSync("dist/client", {
  recursive: true,
  withFileTypes: true,
})) {
  if (file.isFile() && /\.(js|html|css)$/.test(file.name)) {
    const text = readFileSync(file.parentPath + "/" + file.name, "utf8");
    if (
      /v1:[\w-]{22}:[\w-]{43}|PASSCODE_VERIFIER|ADMIN_PASSCODE|CSRF_SECRET|RATE_KEY_SECRET/.test(
        text,
      )
    )
      throw Error("Private configuration in assets");
  }
}
