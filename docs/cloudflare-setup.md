# FamilyRoots · Deploy from GitHub with Cloudflare Workers Builds

[简体中文](cloudflare-setup.zh-CN.md) · [Upgrades and recovery](deployment.md) · [Acceptance checklist](ga-checklist.md)

Every push or merge to `main` triggers installation, code checks, the web and API build, reviewed D1 migrations and deployment to one Worker. No local build, Wrangler login or GitHub Actions runner is needed.

**One production site.** Set `FR_ENV=production`. A single `familyroots` Worker serves one HTTPS origin with one D1 database and one private R2 bucket. Both Admin and User sign in through the same passcode field. Admin manages the tree. User has read-only access to authorised content.

> **Upgrading an existing configuration** Check that the Worker, hostname, D1 name and ID, bucket and instance ID are intended for production. Back up existing data. Reuse those resources, keep the same Secrets and `FR_INSTANCE_ID`, set `FR_ENV=production` in Build variables and rebuild the latest `main`. Other values stop the build before migrations. This setting does not move or clear data. Skip completed provisioning and initialisation steps.

## 1. Prepare the account

Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/). Select an account with an active zone and choose an unused hostname. Attach it only after the application has deployed.

- In Storage & databases → D1 SQL database, create an empty database such as `familyroots-prod-db`. Save its name and Database ID.
- In R2 object storage, create a Standard bucket such as `familyroots-prod-media`. Keep public access, development URL and bucket custom domains disabled. Check [R2 pricing](https://developers.cloudflare.com/r2/pricing/) and any subscription or billing prompts before proceeding.
- In Workers & Pages → Create application, create a Hello World Worker named **familyroots**. Deploy the placeholder. In Settings → Domains & Routes, disable workers.dev and Preview URLs. Do not overwrite an existing unrelated Worker.

The Worker name matches the root Wrangler configuration. Connect only this Worker. Review write access to main before connecting.

## 2. Add runtime Secrets

From a trusted checkout or the GitHub file page for the [offline generator](credentials-offline.html), choose **Download raw file**. Open the saved HTML on a trusted device using a `file://` URL. The page works offline. Click Generate and save the entire set in a password manager before clearing and closing the page.

Use Admin and User as the two sign-in passcodes. Keep them out of Cloudflare, build logs and Git. Under **Workers & Pages → familyroots → Settings → Variables and Secrets**, add each of these four entries with type **Secret**, copy the complete matching value without quotes or labels, then save and deploy the changes.

| Worker Secret | Expected value |
| --- | --- |
| `ADMIN_PASSCODE_VERIFIER` | Admin verifier starting with `v1:` |
| `VIEWER_PASSCODE_VERIFIER` | User verifier (internal role `viewer`) starting with `v1:` |
| `CSRF_SECRET` | 43 characters |
| `RATE_KEY_SECRET` | A distinct 43-character value |

Keep the generated `FR_INSTANCE_ID` for step 3. Wrangler checks for required secret names on deployment. The app checks formats on access. Never put runtime secrets into build variables or prefix them with `VITE_`.

## 3. Connect the repository

On the existing Worker choose **Settings → Builds (or Build) → Connect**. Limit the Cloudflare GitHub App to the target repository. Select `victorunique/family-roots` and confirm that the commit contains this guide.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | Repository root, default or `/` |
| Build command | `pnpm build:cloudflare` |
| Deploy command | `pnpm deploy:cloudflare` |
| Automatic builds | Enabled for all paths including documentation |
| Branch control → Enable Preview Builds | Disabled. Also disable legacy non-production branch builds |
| API token | A deployment user token that can edit D1 in the selected account |

The [default Builds token permissions](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token) omit D1 editing. Use a scoped deployment token with **Account → D1 → Edit** or create the Builds token, then select My Profile → API Tokens → Edit and add that permission while retaining the Worker deployment permissions. Restrict it to the correct account. Select the matching token in Builds. Keep its value out of Git, commands and application secrets.

Add eight ordinary variables under **Settings → Build → Build variables and secrets**. Use Advanced settings during connection if available. If the first build ran before configuration was complete, retry the latest commit after saving the settings.

| Variable | Value |
| --- | --- |
| `FR_ENV` | Required, only `production` is accepted |
| `FR_ORIGIN` | Your HTTPS origin including the scheme and lowercase ASCII hostname, without a port, path, query or trailing slash |
| `FR_DATABASE_NAME` | The D1 database name from step 1 |
| `FR_DATABASE_ID` | D1 Database ID from step 1, distinct from the account ID |
| `FR_BUCKET` | Private R2 bucket name |
| `FR_INSTANCE_ID` | The generated UUID. Keep it stable on upgrades and rotation |
| `FR_NAMESPACE_ID` | Unshared rate limit namespace, e.g. `71001`. Use 1–9 digits with no leading zero |
| `FR_AUTH_VERSION` | Start at `1`. Increment on credential rotation |

Use database and bucket names of 3–63 lowercase letters, digits or hyphens starting with a letter and ending with a letter or digit. Keep automatic dependency installation enabled. The project pins Node 24.24.0 and pnpm 10.32.1. For an explicit frozen install, set `SKIP_DEPENDENCY_INSTALL=1` and use `pnpm install --frozen-lockfile && pnpm build:cloudflare` as the build command. Include development dependencies.

Leave `WORKERS_CI*`, `WRANGLER_CI_*` and `CLOUDFLARE_ENV` alone. Workers Builds supplies the commit, build ID and branch. No manual binding edits or changes to the root Wrangler config are needed. Builds run `pnpm test:production` with temporary data to check configuration, passcodes and access control. A failure blocks deployment.

## 4. Check deployment and attach the hostname

1. Save the connection. In **Deployments → View build history**, check the latest `main` build and its commit. If necessary retry the latest build or push a change from GitHub.
2. Look for `FamilyRoots cloud build ready`, then `D1 ready`. Wait for a successful deployment and check the Active Deployment. Inspect the Worker bindings DB, MEDIA and AUTH_RATE_LIMIT.
3. In the D1 console run the following read-only query. Expect `0001_core.sql` through `0006_person_fields.sql` for this version. Later builds skip applied migrations.

```sql
SELECT name, applied_at FROM d1_migrations ORDER BY id;
```

4. Under **Settings → Domains & Routes → Add → Custom Domain**, enter just the hostname from `FR_ORIGIN`. Check the hostname is unused before saving. Cloudflare creates DNS records and issues a certificate. Wait for HTTPS to become available. Keep R2 private.
5. Check `/api/v1/health` for HTTP 200, `data.status = ok` and the version. This only tests Worker reachability. In a private window, direct visits to `/tree` and `/admin/setup` must prompt for a passcode. On first use of an empty database, sign in as Admin and initialise with fictional data. Sign out and sign back in as User. Check private fields and admin controls are hidden. Sign out and refresh to confirm the login page returns. Complete the [acceptance checklist](ga-checklist.md).
6. Merge a small change into `main` and confirm the new commit deploys automatically with existing records and files intact. Protect the branch and review deploy scripts and SQL. Anyone who can change the branch can change the code running in the account.

## Upgrading an existing test tree

Keep the current domain and bindings. Migration 0006 adds columns only. For an initialised Schema 1 tree, follow the [administrator switch and cleanup steps](deployment.md). Do not deploy this release over data that must be migrated. It cannot restore Schema 1 archives.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Missing build or Worker name mismatch | Check GitHub access, branch, automatic triggers, watch paths, repository root and the exact Worker name `familyroots` |
| Missing or invalid settings | Check the eight build variables, scope and formatting. Replace example UUIDs and hostnames |
| D1 permission or database error | Verify account, Database ID and D1 Edit. Check the migration table before retrying |
| Unreviewed migration | Stop and follow the [review process](deployment.md). Do not skip the guard |
| Missing secrets | Add the four runtime Secrets to the existing Worker, save and retry |
| Unreachable site | Verify the custom hostname, HTTPS certificate and active deployment. workers.dev is disabled |
| Health works but login returns 403 or 503 | For 403 compare the browser origin with `FR_ORIGIN`. For 503 check secret formats, rate limit binding and D1 migrations. Rebuild after changing build variables |
| Failed upgrade | Inspect the active version and applied migrations. Follow [recovery instructions](deployment.md) without clearing D1 or R2 |

See [Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/), [branch control](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/), [build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/), [runtime Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
