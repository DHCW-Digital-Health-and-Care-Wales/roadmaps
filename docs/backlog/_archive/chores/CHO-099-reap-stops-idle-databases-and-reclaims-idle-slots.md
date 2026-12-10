# CHO-099: Reap stops idle worktree databases and reclaims idle slots without deleting worktrees

- **Status**: Done — 2026-12-10; `worktree.sh reap` stops idle database containers after 6h
  (keeping volume, `.env.worktree` and slot) and reclaims idle live worktree slots after
  3d without deleting the worktree, with fast slot re-allocation on resume
- **Type**: Chore
- **Area**: Infrastructure + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — worktree slot lifecycle, Docker idle guards and preflight/T3 resume wiring
- **Delivered**: _(PR link in merge history)_

## Summary

`t3.json` runs `./scripts/worktree/worktree.sh reap` on settle (`CHO-027`), which only
reclaims slots and databases of deleted worktrees. Because settling a thread in T3 Code
leaves the git worktree on disk, idle PostgreSQL containers stay running indefinitely
after `api:test`, `api:dev` or `api:e2e`, and settled worktrees hold their numbered port
slots until all 99 slots are exhausted. Done extends `reap` with two safe idle-reclaim
tiers that never break shared worktrees or `orchestrate`: stop idle database containers
(keeping their volume, `.env.worktree` and slot) after 6 hours idle, and reclaim slots
and databases of live worktrees idle for 3+ days without deleting the worktree, with fast
slot re-allocation (`worktree.sh claim`, wired into `preflight.sh` and `t3.json`) when a
settled thread resumes.

## Measurement

At commit `6a26e567`, on the owner's Linux host running rootless Docker and T3 Code.

| Area                                    | Measurement                                                                                                    | Verdict                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Running PostgreSQL containers           | 21 running (`19` `roadmaps-slot-*-db-1`, `roadmaps-api-db-1`, 1 unrelated repo); 16 slot DBs aged 9h–2d 22h    | Stopping the 18 containers older than 6h freed ~1.1 GiB of swap (1.5G → 417M)  |
| Slot registry (`worktree-slots`)        | 97 of 99 slots claimed across 119 live worktrees; 0 deleted; 47 live slots idle ≥ 3 days, 50 active < 3 days   | 2 worktrees away from `all 99 slots are taken`; reclaiming 3d+ frees 47 slots  |
| `scripts/worktree/worktree.sh` (`reap`) | Skips every entry whose directory still exists (`[ -d "$path" ] && continue`)                                  | Neither idle DBs nor 3+ day idle slots are ever reclaimed on settle            |
| `apps/api/scripts/api.sh` (`db_up`)     | Starts Postgres for `dev`, `public`, `test`, `migrate`, `seed`, `e2e`, `e2e-image`, `image-smoke`; never stops | Every API test or dev run leaves a running container behind until manual clean |

## Acceptance criteria

### S1: `reap` stops idle database containers while keeping active slots, `.env.worktree` and volumes

- [x] **Given** a live worktree holding a registered slot whose PostgreSQL container is running
      **When** `worktree.sh reap` runs (directly, via `t3.json` `runOnSettle`, or during `setup`/`claim`)
      **Then** if the database has been idle for at least `RE_WORKTREE_DB_IDLE_HOURS` (default 6
      hours, overridable via `RE_WORKTREE_DB_IDLE_SECONDS`), no non-DB port in the slot is
      listening, and the container reports zero active PostgreSQL client backends
      (`backend_type = 'client backend'`, excluding the probe), `reap` stops and removes only
      the container (`docker compose --project-name <project> down` without `--volumes`),
      keeping the slot file, `.env.worktree`, data volume and worktree intact
      **And** if the database was used more recently, any non-DB port in the slot is listening,
      any client backend is connected, or the client-count probe fails, `reap` leaves the
      container running.

### S2: `reap` reclaims slots of live worktrees idle for 3+ days without deleting the worktree

- [x] **Given** another live worktree (`path != $ROOT`) holding a registered slot whose newest
      activity (slot registry file, `.db-used` stamp, `.env.worktree`, or linked gitdir's
      `HEAD`/`index`) is at least `RE_WORKTREE_SLOT_IDLE_DAYS` (default 3 days, overridable via
      `RE_WORKTREE_SLOT_IDLE_SECONDS`)
      **When** `worktree.sh reap` runs
      **Then** if no non-DB port in the slot is listening and either no database container is
      running (with `DB_PORT` free) or the running database container reports zero active client
      backends, `reap` removes the slot's database container, volume and image containers via
      `remove_database`, deletes `$path/.env.worktree` only if it still names that slot, removes
      the slot registry entry and `.db-used` stamp, and leaves the worktree directory and all
      other files untouched
      **And** if the worktree is the checkout running `reap`, has recent activity, has a
      listening port, has an active database client, or Docker fails to remove its database,
      `reap` keeps the slot and `.env.worktree`.

### S3: `api.sh` stamps database activity in `db_up()`

- [x] **Given** a linked worktree holding a registered slot
      **When** `apps/api/scripts/api.sh` runs `db_up()`
      **Then** it updates `$REGISTRY/.db-used/$SLOT` (stored under a dot-prefixed directory so
      older worktrees' `[0-9]*` registry globs ignore it) without failing if the stamp cannot be
      written, keeping active worktrees' databases and slots from being treated as idle.

### S4: A resumed worktree re-allocates a fresh slot without reinstalling dependencies

- [x] **Given** a linked git worktree whose idle slot was reclaimed (leaving no `.env.worktree`,
      while dependencies and worktree files remain on disk)
      **When** the user or an agent resumes work via `worktree.sh claim` (`pnpm worktree:claim`),
      `scripts/agent/preflight.sh` (or Claude's SessionStart hook), or `t3.json`'s _Start dev
      server_ / _Start API_ scripts
      **Then** a fresh free slot is claimed and `.env.worktree` is written without running
      `pnpm install` or `uv sync`
      **And** in a main checkout (`.git` is a directory with no `.env.worktree`), `worktree.sh
claim` is a no-op so canonical ports are kept
      **And** `dev-ports.ts` and `api.sh` keep refusing a linked worktree without `.env.worktree`
      when invoked directly (`CHO-027` S2).

## Decisions

- **D1** (owner, 2026-12-10, chat): Do not delete old worktrees; instead free idle
  worktrees' ports/slots (3+ days) without deleting the worktree, let an unsettled thread
  re-allocate a fresh slot on resume, and tie this into idle PostgreSQL container cleanup
  on settle without breaking shared worktrees or `orchestrate`.
- **D2** (owner, 2026-12-10, chat): Draft the chore, implement it, raise a PR and babysit
  it to merge.

## Out of scope

- Automatic pruning of git worktree directories on disk.
- Stopping the main checkout's `roadmaps-api-db-1` or containers belonging to other
  repositories.
- Host-level `systemd` timers or cron jobs (outside the repository).

## Delivery

### Departures

- S2's activity signal uses git `HEAD` and reflog `logs/HEAD` (for both linked worktrees
  and main checkouts' `.git` directories) plus container `StartedAt`, and excludes `index`:
  on the host, periodic `git status` sweeps rewrite `index` in every worktree and kept 13
  slots idle for weeks from being reclaimed.
- `preflight.sh` runs the **launch** checkout's `worktree.sh --root <session> claim`
  rather than the session checkout's copy, closing an untrusted-checkout boundary crossing
  in `.claude/hooks/session-start.sh` and serialising resume activity with concurrent
  `reap` under the registry lock.

### Contract for dependents

- `scripts/worktree/worktree.sh` accepts `--root <dir>`, canonicalises `ROOT` with
  `pwd -P` and compares registry owners via `same_dir`, reads `.env.worktree` without
  sourcing it, adds `claim [--quiet]` (exposed as `pnpm worktree:claim`, a no-op in a
  main checkout without `.env.worktree`, skipping `reap` and preserving valid extra
  entries when the checkout already holds its slot), holds the registry lock across
  `teardown` and `info`'s timestamp refresh, and extends `reap` with two idle cleanups
  controlled by `RE_WORKTREE_DB_IDLE_HOURS` (default `6`, or `RE_WORKTREE_DB_IDLE_SECONDS`)
  and `RE_WORKTREE_SLOT_IDLE_DAYS` (default `3`, or `RE_WORKTREE_SLOT_IDLE_SECONDS`),
  validated as bounded ASCII integers (`0`–`999999`) so multiplication cannot overflow.
- `apps/api/scripts/api.sh` defines `REGISTRY` once, initialises `SLOT=""`, and acquires
  `$REGISTRY/.lock` to revalidate `holds_slot` and stamp `$REGISTRY/.db-used/$SLOT`
  before `compose up` in `db_up()`.
- `scripts/agent/preflight.sh` (invoked by `.claude/hooks/session-start.sh`) calls the
  launch checkout's `worktree.sh --root <root> claim` when `.git` is a file or
  `.env.worktree` is present, so neither the session checkout's preflight nor its
  `worktree.sh` runs at session start and failures report `==> Warning: …`.
- `t3.json` prefixes _Start dev server_ and _Start API_ with
  `{ ./scripts/worktree/worktree.sh claim --quiet || test $? -eq 2; } &&`, tolerating
  older worktree branches whose `worktree.sh` predates `claim`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `scripts/worktree/worktree.test.ts` (idle DB stop + 5 keep-running/keep-slot guards + app-port listening guard); live run `RE_WORKTREE_DB_IDLE_SECONDS=0 ./scripts/worktree/worktree.sh reap` stopped slot 97's container while keeping `roadmaps-slot-97_db-data`, `.env.worktree` and slot 97                                  |
| S2       | `scripts/worktree/worktree.test.ts` (3+ day idle slot reclaim with recent `index` ignored + 4 keep-slot guards including `logs/HEAD` and concurrent-reap re-check + oversized-override overflow guard); live run `./scripts/worktree/worktree.sh reap` reclaimed 47 idle slots (97 → 50) without deleting any worktree directory |
| S3       | `apps/api/tests/test_api_script.py` (`test_api_script_db_up_stamps_database_activity_before_compose_up`, `test_api_script_db_up_waits_for_registry_lock_and_refuses_if_slot_was_reclaimed`)                                                                                                                                      |
| S4       | `scripts/worktree/worktree.test.ts` (`claim`, main-checkout no-op), `scripts/agent/preflight.test.ts` (launch `worktree.sh --root <realpath(session)> claim`, session checkout's `worktree.sh` never executed), `scripts/worktree/dev-ports.test.ts` (CHO-027 S2 intact)                                                         |
