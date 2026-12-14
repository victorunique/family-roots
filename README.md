# FamilyRoots

[简体中文](README.zh-CN.md) · [Delivery record](docs/delivery.md) · [Security](SECURITY.md)

Bilingual, self-hosted family tree for one household. Version 1.0.0 is under review for [manual acceptance](docs/ga-checklist.md). Use fictional records until sign-off.

## Local development

Use Node 24.24.0 and pnpm 10.32.1.

```sh
pnpm install --frozen-lockfile
pnpm secret:generate --local
pnpm db:migrate:local
pnpm dev
```

Open [localhost](http://localhost:5173). Generate credentials once per checkout. The local-only generator writes ignored files `.dev.vars` and `.private/local-access.txt` with user-only permissions. Start with the Admin passcode. The Viewer passcode grants read-only access. Keep the local server on loopback. Local D1 and R2 state lives in .wrangler. Keep this folder private.

Install browser binaries with `pnpm exec playwright install --only-shell chromium firefox webkit`. Run `pnpm verify` for the local suite. Run `pnpm build` before standalone `pnpm test:e2e`. Tests use transient storage and separate credentials. See [test matrix](tests/traceability.json). This checkout contains **local configuration only**. Never deploy its default configuration.

MIT. See [dependency notices](docs/third-party.md).

## Using this build

The private application uses a React client and Hono Worker at one origin. D1 stores versioned records and R2 stores private files. The browser computes relationships using the authorised graph. Open Administration to edit family details, review changes, restore deleted records and manage backups. Gender is shared initially. Administrators can hide it for each person. Birth and death dates, places, biographies and media start private.

Run `pnpm build:demo` then `pnpm preview:demo` for the separate fictional demo on port 4173. It has no login, backend bindings or uploads. Reset or reload to discard edits. The private development site stays on port 5173.

Read [Deployment and upgrades](docs/deployment.md), [Data transfer](docs/backup.md) and [Outstanding acceptance](docs/delivery.md) before considering any external installation. The deployment check uses a placeholder configuration and a dry run. Cloud validation and release approval remain open.
