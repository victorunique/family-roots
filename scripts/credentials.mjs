import { createHash, randomBytes } from "node:crypto";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function credentials() {
  const code = () => randomBytes(20).toString("base64url");
  const viewer = code(),
    admin = code();
  if (viewer === admin) throw Error("Duplicate passcode");
  const verifier = (p) => {
    const salt = randomBytes(16);
    const hash = createHash("sha256")
      .update("familyroots:v1:")
      .update(salt)
      .update(p)
      .digest("base64url");
    return ["v1", salt.toString("base64url"), hash].join(":");
  };
  return {
    viewer,
    admin,
    bindings: {
      VIEWER_PASSCODE_VERIFIER: verifier(viewer),
      ADMIN_PASSCODE_VERIFIER: verifier(admin),
      CSRF_SECRET: randomBytes(32).toString("base64url"),
      RATE_KEY_SECRET: randomBytes(32).toString("base64url"),
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { viewer, admin, bindings } = credentials();
  const local = process.argv.includes("--local");
  if (!local && !process.stdout.isTTY)
    throw Error("Interactive output required");
  const vars = Object.entries(bindings)
    .map(([k, v]) => k + "=" + v)
    .join("\n");
  if (local) {
    mkdirSync(".private", { recursive: true, mode: 0o700 });
    if (existsSync(".private/local-access.txt"))
      throw Error("Local passcodes already exist");
    writeFileSync(".dev.vars", vars, { mode: 0o600, flag: "wx" });
    writeFileSync(
      ".private/local-access.txt",
      "Admin " + admin + "\nViewer " + viewer + "\n",
      { mode: 0o600, flag: "wx" },
    );
    console.log("Local only. See .private/local-access.txt");
  } else
    console.log(
      "Record privately, then configure the four Worker secrets and rotate AUTH_VERSION.\nAdmin",
      admin,
      "\nViewer",
      viewer,
      "\n" + vars,
    );
}
