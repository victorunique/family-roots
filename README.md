# FamilyRoots

[简体中文](README.zh-CN.md) · [Delivery record](docs/delivery.md) · [Security](SECURITY.md)

Bilingual, self-hosted family tree for one household. Version 1.0.0 is under review for [manual acceptance](docs/ga-checklist.md). Use fictional records until sign-off.

## Deploy from GitHub

Follow the [Cloudflare dashboard guide](docs/cloudflare-setup.md) to configure one production instance (`FR_ENV=production`) and connect GitHub. Set `pnpm build:cloudflare` and `pnpm deploy:cloudflare` as the platform commands. Cloudflare builds, applies reviewed migrations and deploys every push to `main`. Setup needs no local development tools. Then follow the [acceptance checklist](docs/ga-checklist.md).

## Adding relatives

As Admin, select a person in Family tree and choose a parent, spouse or partner, child, or sibling to add. Create a person or choose **Link existing person** and search by name or nickname. Check the relationship direction before saving. Each save links just two people. Use **Save and add another** for several relatives of the same person.

In People, you can add a person with or without a family link. To connect two existing people, select them in Relationships and choose **Link these two people in Family tree**. User access remains read-only.

## Person profiles and upgrades

Enter both Given name(s) and Surname in any language, or select Name unknown to leave both blank. English shows given names first. Chinese shows the surname first and joins all-Han names without a space. Search accepts either order and nicknames. Surnames are shared by default and can be hidden individually. The single Biography in Additional details starts private. Kinship terms retain pinyin.

**Upgrading a test tree requires administrator action.** This release accepts only Schema 2 backups. Existing Schema 1 trees cannot be opened here. Confirm the switch to an empty tree, sign in again and set it up. Deleting the old copy requires separate confirmation. See the [upgrade instructions](docs/deployment.md).

## Optional local development

Use Node 24.24.0 and pnpm 10.32.1.

```sh
pnpm install --frozen-lockfile
pnpm secret:generate --local
pnpm db:migrate:local
pnpm dev
```

Open [localhost](http://localhost:5173). Generate credentials once per checkout. The local-only generator writes ignored files `.dev.vars` and `.private/local-access.txt` with user-only permissions. Start with the Admin passcode. The User passcode grants read-only access. Keep the local server on loopback. Local D1 and R2 state lives in .wrangler. Keep this folder private.

Install browser binaries with `pnpm exec playwright install --only-shell chromium firefox webkit`. Run `pnpm verify` for the local suite. Run `pnpm build` before standalone `pnpm test:e2e`. Tests use transient storage and separate credentials. See [test matrix](tests/traceability.json). The root wrangler.jsonc uses local placeholders. Workers Builds generates a separate deployment configuration.

MIT. See [dependency notices](docs/third-party.md).

## Using this build

The private application uses a React client and Hono Worker at one origin. D1 stores versioned records and R2 stores private files. The browser computes relationships using the authorised graph. Open Administration to edit family details, review changes, restore deleted records and manage backups. Gender is shared initially. Administrators can hide it for each person. Birth and death dates, places, biographies and media start private.

Admin and User must each sign in with their own passcode on the same production site. User has read-only access and retains the `VIEWER_PASSCODE_VERIFIER` binding. Anonymous visitors cannot access family data or media.

Read [Deployment and upgrades](docs/deployment.md), [Data transfer](docs/backup.md) and [Outstanding acceptance](docs/delivery.md) before considering any external installation. Use `pnpm test:cloudflare` to rehearse builds and migrations locally without modifying cloud resources. Cloud validation and release approval remain open.
