# DHCW Roadmaps API

The [editor](../editor/README.md) uses the API to save private edits, share drafts
and publish a chosen version of a roadmap. The [public site](../public-site/README.md#build-from-the-api)
can build from those published versions. Both live apps still use Google Sheets.

The API runs on FastAPI (Python 3.15) and PostgreSQL 18. You can try it locally
with example data and a simulated sign-in.

## Run locally

[Set up the workspace](../../README.md#getting-started), install
[uv](../../docs/operations/machine-setup.md#uv) and start
[Docker](../../docs/operations/machine-setup.md#docker) with Compose. From the
repository root, install the Python dependencies:

```sh
(cd apps/api && uv sync --locked)
```

**Seeding replaces the local API data.** Clones using the same Docker daemon
share the default database. Each worktree slot has its own database.
Run `pnpm api:seed` once for example accounts and roadmaps. Starting the API
applies migrations but keeps your data.

Choose one mode at a time. Both use <http://127.0.0.1:8000> by default. In a linked
worktree, use the API and editor addresses from `pnpm worktree:info` instead.

| Command           | What to try                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm api:dev`    | Run `pnpm editor:dev:api` in another terminal and open <http://localhost:5173>.                                    |
| `pnpm api:public` | Open [DHCW’s published roadmaps](http://127.0.0.1:8000/api/v1/public/dhcw/roadmaps) as JSON. No sign-in is needed. |

`/health` tells you the process is running. If `/ready` returns `503`, check the
API log for a database connection, migration or role problem.

Stop the API with Ctrl+C. `pnpm api:db:down` stops PostgreSQL and keeps its data. The local
database trades durability for speed (`compose.yaml`). If the machine crashes or loses power
while PostgreSQL runs, its data may be corrupt even if it starts again, so delete it with
`docker compose --project-name <project> down --volumes`, where `<project>` is
`API_DB_PROJECT` in `.env.worktree`, or `roadmaps-api` in a main checkout. Then run
`pnpm api:seed`, which brings back the example data but not your own changes.
`pnpm worktree:teardown` deletes the worktree’s database. By default, when
`pnpm worktree:reap` runs, it can stop a worktree database after six idle hours
and delete it when reclaiming a slot after three idle days.

### Test accounts

Choose **Lowri Williams** (Product Lead) to edit the **NHS Wales App** roadmap,
**Huw Thomas** (Viewer) to see it without editing controls or **Rhiannon Davies**
(Admin) to manage members. See [all example accounts](tools/seed/personas.py).

To test an invitation, invite a made-up address such as `alex@team.example`.
Follow the invitation link and enter that address under **Invited test account**.
Entering a new address alone doesn’t give it access.

### Create another organisation

With the database running, create an organisation and invite its first Admin:

```sh
pnpm api:create-tenant -- --tenant-slug example-trust --name-en "Example Trust" \
  --email alex@team.example --provider local_mock
```

The last line printed is the invitation link, which works once and for seven days.
`pnpm api:create-tenant -- --help` lists the options.

If an organisation loses its last Admin, invite another. Someone who is already a member
becomes an Admin when they accept:

```sh
pnpm api:invite-admin -- --tenant-slug example-trust --email alex@team.example \
  --provider local_mock
```

An organisation can have one open invitation to each email address. Revoke it before
sending another:

```sh
pnpm api:revoke-invitation -- --tenant-slug example-trust --email alex@team.example
```

### Find, disable or enable a person

Find someone by an organisation they belong to, or used to, and their email address.
The last line printed is what the API holds about them, in every organisation, as JSON:

```sh
pnpm api:lookup-person -- --tenant-slug example-trust --email alex@team.example
```

Disabling someone signs them out everywhere and revokes the open invitations they sent.
It doesn’t end their memberships. Enabling them lets them sign in again, but restores
neither their sessions nor those invitations. Use the `personId` from the lookup:

```sh
pnpm api:disable-person -- --person-id <personId>
pnpm api:enable-person -- --person-id <personId>
```

To take away one of the ways someone signs in, name its provider. Their last one can’t
be removed, so disable them instead. If you need to keep its email address, such as after
an incident, look them up first:

```sh
pnpm api:remove-identity -- --person-id <personId> --provider google
```

## The contract

The two modes have separate OpenAPI documents:

- [Editor](openapi.json): sign-in, sessions and each organisation’s members, lists
  and roadmaps. The editor sends requests to `/api/v1` on its own origin.
  With `pnpm api:dev`, the live contract is at `/api/v1/openapi.json`.
- [Public](openapi-public.json): `GET /api/v1/public/{tenantSlug}/roadmaps` reads
  published versions only, using a read-only database role.

JSON uses camelCase. API errors return `detail`, `code` and `params`, except for
plain-text responses to an invalid host (`400`) or oversized body (`413`).

After changing a route, wire model or error code, run `pnpm api:contract`.
Commit both the changed documents and the generated [TypeScript types and validation
schemas](../../packages/api-types/). `pnpm api:contract:check` checks for drift
without a database.

## Import a spreadsheet

Try the [example CSVs](../../fixtures/sheets/README.md) without starting PostgreSQL:

```sh
pnpm api:import-sheets -- --tenant-slug dhcw --input-dir fixtures/sheets --dry-run
```

To write the examples, first stop the API. The first command below **resets the
local database**, keeping the new example accounts but leaving lists and roadmaps
empty. The import needs an existing organisation with no lists, list history or
roadmaps.

```sh
pnpm api:seed -- --access-only
pnpm api:import-sheets -- --tenant-slug dhcw --input-dir fixtures/sheets
```

For a public spreadsheet, replace `--input-dir fixtures/sheets` with `--sheet-id`
and the spreadsheet ID. Rehearse with `--dry-run` first. A dry run without a source
reads the live DHCW sheet. Keep `--report-path` outside the checkout: the report
includes cell contents and records validation, not whether the write succeeded.

Quarantined rows stop the whole import unless you explicitly choose
`--skip-quarantined`. Skipping a roadmap also skips its items. A successful import
writes everything in one transaction and publishes only roadmaps with `Enabled`
set to `Yes`. Check for exit status `0` to confirm success. The
[import command](src/roadmaps_api/sheets_import/cli.py) lists the failure codes.

An import can bring in more families or tags than the API lets an organisation add.
It warns with `family.over_limit_additions_refused_until_raised` or
`tag.over_limit_additions_refused_until_raised`, and imports them all.

In `pre-prod` before DHCW's colleagues join (`STY-329`), and in `prod` at
[switch-over](../../docs/backlog/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md),
run `roadmaps-import-sheets` once per organisation as a Cloud Run Job from the
production image. Use the migration service account with `ROADMAPS_MIGRATION_DATABASE_URL`
set. Rehearse with `--dry-run` and a private `--report-path` before writing.

## Develop and diagnose

- **Database:** `pnpm api:migrate` starts PostgreSQL, [sets up roles](src/roadmaps_api/bootstrap.sql)
  and applies [Alembic revisions](src/roadmaps_api/migrations/versions/). Migrations
  run separately from the server. Keep them forward-only and compatible with the
  previous release. See [database and route conventions](AGENTS.md).
- **Tests:** `pnpm api:test` runs [pytest](tests/) against separate databases in
  Docker. Use `pnpm api:lint` and `pnpm api:typecheck` for static checks.
- **Traces:** run `pnpm api:jaeger` before starting the API. In
  [Jaeger](http://127.0.0.1:16686), look up the response’s `X-Request-ID` as the
  trace ID. Worktrees share Jaeger but have separate `roadmaps-api-<slot>` services.
  Successful health checks don’t appear.

## Hosting

The [production image](../../Dockerfile) serves the built editor and API together
or the public API alone, depending on `ROADMAPS_SERVE_MODE`. The server reads
[environment variables](src/roadmaps_api/settings.py), not `.env` files.
`pnpm image:verify` builds and checks the image locally.

The [hosted development services](../../infra/envs/dev/README.md) have separate,
temporary databases. An edit in one won’t appear in the other.
