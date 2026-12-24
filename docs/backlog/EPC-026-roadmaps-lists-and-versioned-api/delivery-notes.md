# EPC-026 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **A table-level grant appears per column in `information_schema.column_privileges`**:
  `test_schema_and_privileges.py`'s `EXPECTED_APP_COLUMN_WRITE_PRIVILEGES` lists every
  column of a table `roadmaps_app` may `INSERT` into, beside its column-scoped `UPDATE`
  (`STY-115`).
- **Sign-off builds the snapshot** (`STY-127`): a write route signs off through its
  scope's routine and never writes `snapshots`. `STY-115` D7 and `STY-116` D8 narrowed
  each scope's routines to the kinds its scenarios use, with no grantee for the internal
  ones; a later story widens them from its own scenarios. A routine
  `roadmaps_history_definer` owns is replaced as that role (`ddl.as_definer` in
  `apps/api/src/roadmaps_api/migrations/ddl.py`), and a column it reads for a snapshot
  needs its column grant and the table's `history_definer_select` policy; it bypasses
  `app.tenant_id`, so its reads filter on the tenant themselves.
- **A transaction writing two scopes locks its tenant's first**: call
  `AccessChangeSetRepository(…).lock()` (`lock_tenant_scope`) before opening a
  `'roadmap'` change set, then open and sign off each (`STY-127` S3, ADR-015).
- **Give a new CHECK constraint its bare name in a revision** (`name="slug_format"`):
  Alembic adds the convention's prefix, and the drift check compares no CHECKs;
  `test_check_constraint_names.py` fails a name that differs from its model's (DEF-045).
- **A list write route bounds and normalises names at its wire model too**: the
  database's non-blank check uses `btrim`, which strips only spaces; its length checks
  (`STY-130`) count code points, as `wire.REQUEST_TEXT` does, against the bounds in
  `models.py` (`LIST_NAME_MAX_LENGTH`, `TAG_NAME_MAX_LENGTH`, `ORGANISATION_*_MAX_LENGTH`),
  and a tag's name holds no comma, carriage return or line feed (`ck_tags_name_*_format`).
- **Every new `text` column needs a bounding CHECK** (`STY-130` D5, `CHO-076`):
  `test_every_text_column_is_bounded` (`test_schema_and_privileges.py`, through
  `tests/text_bounds.py`) fails on one without `char_length(col) <= N`, a value list or an
  anchored pattern with no unbounded quantifier, alone or behind `col IS NULL OR`, and
  exempts no column. Declare a length bound with `_max_length` in `models.py`, beside the
  revision's bare-named `<col>_max_length`;
  `test_the_models_bound_text_lengths_as_the_migrations_do` (`test_migrations.py`) fails
  when the two differ. The guard reads `text`, `varchar` of no length and text arrays only:
  a new `jsonb` or `bytea` column (such as a scratch payload) passes it, so its story
  bounds that column itself, at the wire and in the database.
- **A new change-set scope's repository subclasses `ChangeSetRepository`**
  (`apps/api/src/roadmaps_api/repositories/change_set.py`) with its open and sign-off
  statements, and `_scope_params` for any further open parameter, as
  `RoadmapChangeSetRepository` passes its roadmap and kind; its seed helper sits beside
  `system_roadmap_change_set` in `tools/seed/factories.py`. A scope the tenant holds one
  of, locked by its `tenant_scopes` row, subclasses `TenantScopeChangeSetRepository`
  for `lock()`.
- **Opening a `'roadmap'` change set moves `roadmaps.revision` in the database**, and the
  guard refuses a roadmap row at any other revision (`STY-116` D6): a `Roadmap` loaded
  before the open holds the old revision, so write it back only through changed columns,
  and insert a new roadmap at the change set's revision, 1. Opens on one roadmap queue on
  its id, and sign-off refuses a change set whose roadmap is not at its revision (D11).
- **The first roadmap write route holds what the database does not** (`STY-116` round 1
  review): a `save` change set may still change `retired_at`, either way, though
  reinstating is a kind and permission of its own (ADR-019), and the database refuses a
  retirement only while the roadmap stays published (`STY-140`);
  a retry replays
  only with the same key on the same roadmap; and SQLSTATE 23505 answers a key reused with
  another payload or roadmap (no constraint name, or
  `uq_change_sets_tenant_id_idempotency_key`) as well as a revision collision
  (`uq_change_sets_roadmap_revision`). An open queued behind a stalled writer on the same
  roadmap waits until the route's lock timeout (`ROUTE_DEADLINES`, `CHO-049`), then
  answers `503 service.unavailable`.
- **A write route that opens a change set** (`STY-128`, refined in `STY-132`): it takes
  `Idempotency-Key` as a typed `Header(alias=…)` parameter, hashes its normalised body
  with `services/idempotency.request_hash` — for scopes that share one tenant-wide slot
  (`scope_id IS NULL`, such as `'lists'`), include an operation tag (`"op"`) and any path
  entity ID in the hashed object so a key cannot replay across different operations or
  rows — derives a second scope's key as `<key>:<scope>`, and answers SQLSTATE 23505 by
  constraint name from its own table through `services/unique_violations.answering_conflicts`,
  re-raising any other. A table spreads `IDEMPOTENCY_CONFLICTS` (`unique_violations.py`,
  `STY-141`) and adds only its own constraints; a write whose only conflict is a reused key
  passes it alone. Its `CALL_SPECS` entry in `test_authorisation.py` gives a fresh body and
  key per call through `new_request`.
- **Request text is trimmed as the editor trims it** (`STY-128`): `wire.REQUEST_TEXT`
  (`text.trim`, ECMAScript's white space, not `str.strip`'s, refusing a NUL or unpaired
  surrogate as `text_not_storable`) placed before a `Field` bound, so the bound counts
  code points of the trimmed value; bilingual request text is `LocalisedTextRequest`.
- **A test that names sort ignoring case and outer spaces needs near-equal names**
  (`STY-252`): the database's `en_US.utf8` collation already gives case and spaces little
  weight, so `alpha`, ` Mid` and `Zeta` keep their order without the fold. `On site` and
  `onsite` swap without `lower`, and `e mail` and ` email` without `btrim`
  (`test_tenant_tags_read.py`, `test_tenant_lists_read.py`).
- **Find a tag by name in SQL** (`STY-144`): only through
  `TenantListsRepository.tag_named`, which folds as `uq_tags_tenant_id_name_en_key` does
  (`lower(btrim(name_en))`), never with Python's case folding; a name collapsed as the
  editor's tag input collapses it takes `wire.COLLAPSED_TEXT`, after refusing what it must
  not collapse.
- **A tenant list's name is collapsed at its wire model** (`STY-144`, `CHO-077`): every
  list's name a request writes is trimmed with each inner run of white space one space, then
  bounded. A family's, category's or organisation's takes `wire.ListNameRequest` (or
  `wire.ListNameChange` for a rename, `STY-273`); a tag's takes `COLLAPSED_TEXT` after
  refusing its separators. A rename's `base` stays `LocalisedTextRequest`, trimmed only, so it
  matches a name stored before names were collapsed (`CHO-077` D2).
- **A tenant list's name holds no character that cannot be seen** (`CHO-080`):
  `wire.VISIBLE_TEXT` comes last in `ListNameValue` and `TagNameValue`, after the length
  bound, answering `text_invisible_character`; the editor's twin is `isVisibleText`
  (`lib/text.ts`), and both sides test `fixtures/list-names/vectors.json`, so a change to
  either updates the vectors. The database does not hold it, so an import, a seed or a test
  can store such a name: a change form judges only a name that was changed, and a rename's
  `base` never takes the rule.
- **The public read and the public site know a category or organisation by its `key`**
  (`DEF-065`); the tenant API and the editor use its `id` and never see the key. A row is
  inserted with one, `roadmaps_app` can never update it, and the site's schema refuses a
  snapshot whose roadmaps give one key different content.
- **A `'lists'` snapshot holds no tags, and not every `'lists'` revision has one**
  (`CHO-134`): it is `schema_version = 4`, stored only when the change set has a
  `change_summaries` row that is not a tag's, so a test that needs one writes a family,
  category or organisation. Look up the latest at or below a revision, never that revision
  exactly. A tag's only history is its change summaries. A column added to one of the three
  lists goes in both routines, or
  `test_a_lists_snapshot_holds_what_the_summary_of_each_entry_added_records` fails. The
  latest copy of the sign-off is `0028_tag_history_in_summaries.sql`, and of the summary
  routine `0027_bilingual_organisations.sql`.
- **Test an organisation's `abbreviation` for being there, never `national`** (`STY-272`): any
  organisation may have none. Only the Sheets adapters and the import know how a cell spells
  one (`sheetValue`, `sheet_code`). The 14 built-in organisations are written out three times
  (`sheet-lists.ts`, `built-in-organisations.ts`, `sheets_import/lists.py`, which the seeder
  reads), so change them together; a new Welsh abbreviation needs a source on the body's own
  Welsh-language site.
- **A backfill on a lists table** (`STY-272`) runs inside `ddl.lists_backfill(table)`, which
  lifts the change-set triggers and forced row-level security and puts both back. Never for
  a tag's names or `retired_at`, whose only history is the summary it would not record
  (`CHO-134`): change those in a `'migration'` lists change set.
- **The save's merge is held twice** (`STY-145`, `STY-146`): `roadmaps_api/roadmap_merge.py`
  and the editor's `planRoadmapPublish` run `fixtures/roadmap-merge/vectors.json`; a merge
  rule changed or added adds its vectors, and a case only the API holds, such as tags as
  a set, stays in `apps/api/tests/test_roadmap_merge.py`. A move, removal or new item
  changes its placements too, so its vector names their `placements`.
- **The short-name rule is held twice** (`STY-128`): `roadmaps_api/short_name.py` and the
  editor's `domain/roadmap/short-name.ts`, both tested against
  `fixtures/short-names/vectors.json`; a change to either updates the vectors.
- **A trigger routine on several tables reads columns they do not share by name**
  (`STY-135`): `test_plpgsql_check.py` checks it against each table it fires on, so
  `record_roadmap_item_change_summary()` reads a link's `item_id` through
  `to_jsonb(NEW)`.
- **Foreign-key checks run before the item triggers** (`STY-135`): PostgreSQL fires
  `RI_ConstraintTrigger_*` first by name, so a write a key refuses never meets the guard;
  a guard test writes on a row no key can refuse.
- **Item details are split on `\n` alone** (`STY-135`): the details CHECK refuses ASCII
  control characters only, so a reader that also splits on other line breaks, as Python's
  `splitlines()` does on `U+2028`, sees lines the database never checked; match
  `ROADMAP_ITEM_DETAILS_PATTERN` in Python with `re.fullmatch`, as `$` also matches before
  a final `\n`.
- **Write routes refuse retired roadmaps with `404` (`request.not_found`)** (`STY-141`
  D3): even for callers (`roadmaps:edit-any` or assigned `roadmaps:edit`) whose reads
  return `200` (`STY-137` D4), roadmap write routes (`STY-141`, `STY-153`, `STY-147`,
  `STY-148`) check `retired_at IS NULL` before `can_edit_roadmap()`
  (`services/edit_rights.py`, which never reads `retired_at`) and re-check under the lock,
  so retired roadmaps answer `404` uniformly and never leak retirement status to
  unassigned leads. A write takes its right through `services/edit_rights.hold_edit_right`
  (`STY-175`), never `refuse_unless_editable` alone, which only reads and is the check
  before a lock; both check with `RoadmapsRepository.is_active` and read no `Roadmap`: a
  `Roadmap` the session still holds from before the open would answer the re-check with
  its stale `retired_at`. A change to a roadmap opens through
  `edit_rights.open_editable_change` (`STY-141`), which checks, opens and holds the right
  under the lock, or, when it reads under the lock before any open, as a save does, locks
  through `edit_rights.lock_editable` (`STY-148`) first.
- **A roadmap write holds the caller's access until it commits** (`STY-175`, `STY-220`):
  under the roadmap's lock, `lock_editable` and `open_editable_change` ask `hold_edit_right`,
  which holds the caller's membership and any assignment it rests on `FOR SHARE`;
  `PUT /scratch` and `DELETE /scratch` ask it alone and `POST /roadmaps` holds the membership
  (`hold_caller_membership`) after its open. A test's `TenantContext` therefore carries the
  person's real membership `role_id`, as `tests/roadmap_saves.as_caller` does, and a test
  hook that ends or changes that membership or assignment after the hold waits on its own
  transaction; a race against an access change follows `test_access_change_races.py`.
- **A `'lists'` write opens through `list_changes.open_lists_change`** (`CHO-101`,
  `STY-242`), which holds its caller's membership too: answer a replay and read a list entry
  only after it, and add the write to `list_writes` in `test_access_change_races.py`.
- **A change to a list entry shares `services/list_changes.py`** (`STY-273`): each field is a
  `ListFieldChange` (a bilingual one a whole `LocalisedText`, so either language changed
  since is one conflict) for `canonical`, `refuse_conflicts`, `value_after` and `listed`. A
  language a change leaves as its base is kept as stored, whatever a new name may not
  hold (`wire.read_changed_languages`), which is safe only because `refuse_conflicts`
  compares the whole pair with the stored one. A bilingual field with a bound of its own
  annotates its change's `value` with `wire.KEEPS_UNTOUCHED_LANGUAGES` (`STY-243`). What a
  list's entry is used by is `repositories/list_usage.py`, read in `begin_one_snapshot`. A
  suite of a list's writes takes its caller, answers, history and races from
  `tests/list_writes.py`.
- **Retiring or reinstating a list entry goes through `services/list_changes.set_retired`**
  (`STY-244`), which a category and an organisation share: it finds the entry active or
  retired, answers a replay as the entry is now and never moves it again, and keeps nothing
  for one already so. `TenantListsRepository.set_retired` reads `retired_at` back before the
  commit, so the answer holds the time the history does. Another list's retirement adds its
  model there, an entry to `LISTS` in `test_list_retirement.py`, and its race against a
  roadmap write to `RetirementRace` in `test_roadmap_save.py`.
- **A new category's or organisation's key comes from `list_key.free_list_key`** (`STY-242`,
  `STY-243`), given every key the tenant's list holds, retired entries' included, read
  after the open: the lists lock makes it free, so `uq_<table>_tenant_id_key` is left out
  of the route's conflicts and answers `500`. Nothing about the id, name or abbreviation is
  read before the insert, or an id another tenant holds would answer differently from one
  of the caller's own.
- **A route that adds a list entry calls `refuse_past_cap` right before the insert**
  (`CHO-082`): after the replay and any match on an existing entry, with the list's
  constant from `list_limits.py` and an `ErrorCode` of its own. At the cap an ID already
  taken answers the limit, and so does a name on every list but tags, so test those
  refusals below it. A test of the refusal lowers the constant on the service module
  (`monkeypatch`).
- **A roadmap write already made rolls back, then reads the roadmap again** (`STY-141`,
  `STY-183`): the no-op is checked under the lock, after `open_roadmap_change_set` moved
  `roadmaps.revision`, so a roadmap read in that transaction holds the moved revision;
  answer from a read after `session.rollback()` in one snapshot, as
  `services/roadmaps.roll_back_unchanged` does (`publish`/`unpublish`). A converged save
  (`roadmap_save._converged`) splits that sequence so `scratches.delete(version)` runs
  after `session.rollback()` and before `can_edit_roadmap` + `roadmap_now` + `session.commit()`,
  so `hasScratch` reflects the deletion instead of reading stale `true`.
- **A roadmap's draft-vs-published status comes from its latest snapshot and active publication**
  (`STY-140`, `STY-222`): read it from `RoadmapsRepository`'s `ReadRoadmap.latest_snapshot`
  and `ReadRoadmap.publication` (never from `roadmaps.revision`, which `'publish'` and
  `'unpublish'` also increment without storing a snapshot), and share
  `repositories/publications.py:latest_roadmap_snapshot_select` for the latest snapshot.
  `Roadmap.published` is the frozen interim column, and loading it raises. A `'publish'`
  change set inserts a publication pinning a snapshot, ending any active one first in the
  same change set; `'unpublish'` ends it. Neither writes the roadmap or its items, and
  sign-off stores no snapshot for either but refuses one that leaves nothing changed. In
  tests, `seeding.roadmap(..., published=True)`, `seeding.publish`,
  `seeding.publish_snapshot` or `seeding.unpublish` write publications over the admin
  session.
- **Snapshot reads and publish validation share v2 parsing, list resolution and visibility**
  (`STY-223`, `STY-184`): share `repositories/roadmap_snapshots.py:latest_publications_select`
  (accepting optional `snapshot_id`, executed with `include_ended=True` per `SoftEndMixin`)
  for per-snapshot `last_published_at`, `services/edit_rights.py:readable_roadmap` for
  retired-roadmap visibility (`404` before any snapshot lookup), `roadmaps_api/roadmap_snapshot.py`
  (`ROADMAP_SNAPSHOT_VERSION = 2`, `Unreadable`, `UnreadableSnapshotError`,
  `parse_roadmap_snapshot`, `ResolvedSnapshotLists`, `resolve_roadmap_snapshot`) and
  `repositories/snapshot_lists.py:SnapshotListsRepository` (separate from
  `PublicReadRepository`, reading active and retired tenant lists by ID in `COLLATE "C"`
  public-read order) across `PublicReadService`, `GET …/snapshots/{snapshotId}` and
  publish-time validation (`STY-185` D5). Authenticated callers load and validate a stored
  snapshot through `services/roadmap_snapshots.py:load_resolved_snapshot(session, *, tenant_id, roadmap_id, snapshot_id)`,
  which raises `404 request.not_found` when absent/foreign/`'lists'`, or logs
  `roadmap_snapshot.unreadable` (`tenant_id`, `roadmap_id`, `snapshot_id`, `reason`, `code`
  — parsed UUIDs only, never payload text) and raises `409 roadmap.snapshot_unreadable`.
- **A read that pairs a roadmap's revision with its rows takes one snapshot** (`STY-137`
  S2): its service begins the session with `REPEATABLE READ` and `postgresql_readonly`
  before the first statement, calling `begin_one_snapshot` (`apps/api/src/roadmaps_api/database.py`),
  since a save may commit between two `READ COMMITTED` statements; a test can commit a
  save from a `before_cursor_execute` hook to prove it
  (`test_a_save_between_the_reads_is_not_half_seen`).
- **A scratch is its session's person's alone** (`STY-143`, `STY-183`): build
  `RoadmapScratchesRepository` with the caller's tenant and person, in a session whose
  `session_info` carries both; owner-only row-level security answers any other with
  `42501`, and no policy lets `roadmaps_app` reach another person's scratch, a Tenant
  Admin's session included. Keep `RoadmapsRepository` strictly tenant-scoped: caller
  scratch presence (`RoadmapResponse.hasScratch`) comes from
  `RoadmapScratchesRepository.roadmap_ids()` (for `list_roadmaps`, inside
  `begin_one_snapshot`) and `.exists()` (for single-roadmap reads, never reading
  `payload`), with explicit `(tenant_id, person_id)` filters alongside RLS and gated by
  `can_edit`. Only `roadmaps_scratch_definer`'s routines delete another
  person's scratches (`STY-166`), and its policies on `roadmap_scratches` match
  `app.tenant_id`, so a routine running without a tenant, as an expiry job would, needs a
  policy of its own.
- **A scratch's 2 MiB bound covers `jsonb::text` spacing alone** (`STY-143` D4):
  `roadmaps_api/scratch_payload.py` (`STY-153`) refuses with a `422` what the database
  would refuse as a `500`: a dump past 2 MiB, measured by `jsonb_text_bytes` (equal to
  `octet_length(payload::text)`), and a NUL in any string, each checked storable. A field
  added to the payload keeps both: a string through `REQUEST_TEXT` or `STORED_TEXT`
  (`wire.py`), a number bounded, no float, and a list carrying `FailFast()`.
- **A scratch's `value` is trimmed, its `base` and `baseline` kept as read** (`STY-153`):
  compare a base with the stored column exactly (`STY-145`), never trimmed; a details
  `value` is already canonical, its lines parted as the editor's `parseDetailLines` parts
  them and their white space collapsed as its `detailText` does. Bilingual roadmap and
  item field changes carry English text alone (`STY-147` D4), `null` for none; `tagIds`
  and `organisationIds` are id lists to compare as sets, with no duplicate.
- **Every scratch reader trusts nothing in a scratch but its owner** (`STY-143`, `STY-221`):
  the database holds only "a JSON object of at most 2 MiB", so `GET …/scratch`,
  `POST …/save` and `POST …/save-and-publish` share `read_stored_scratch`
  (`services/roadmap_scratches.py`), which parses the stored payload through
  `RoadmapScratchPayload.model_validate` at `SCRATCH_SCHEMA_VERSION` (`1`, optional
  `newTags` using shared `TagNameRequest` in `wire.py`), logs `roadmap_scratch.unreadable`
  (`tenant_id`, `person_id`, `roadmap_id` — parsed row UUIDs only — and `reason`), and
  raises `409 scratch.unreadable`. A save still deletes the scratch by the `version` it
  read, asserting one row, since a `PUT /scratch` landing mid-save rotates it and a
  mismatched delete affects no row silently.
- **A save's refusals are typed, and the route answers them** (`STY-147`, `STY-154`):
  `services/roadmap_save.py` raises `ScratchVersionConflictError`,
  `RoadmapSaveConflictError` and `ChoicesNotListedError` (`services/roadmaps.py`, which
  `POST /roadmaps` raises too) beside `ApiError`; a route over it calls the service inside
  `_answering_save_refusals()` (`routes/roadmaps.py`), as `POST /save` does, and enters
  nothing else around it, since it opens its own session inside
  `answering_conflicts(SAVE_CONFLICTS)`. Refusal `params` are built as
  `ApiResponseModel`s and dumped: `roadmap.conflict` carries the draft's values, never a
  submitted `base` or `value`, and `roadmap.choice_not_listed` only ids the scratch chose.
- **The role matrix saves a seeded scratch once per caller** (`STY-154`, `STY-148`,
  `STY-220`, `STY-221`): `test_authorisation.py` seeds Tenant A's Admin's and Product
  Lead's empty scratches of `ROADMAP_A_ID` for `POST /save` and of
  `ROADMAP_A_PUBLISHING_ID` for `POST /save-and-publish`, and each route's first admitted
  call deletes them: a further route that saves a scratch needs scratches of yet another
  roadmap, or its matrix answers `409 scratch.version_conflict`, not `200`. `GET …/scratch`
  targets `ROADMAP_A_ID` (sorting before `POST /save` and reading the real seeded scratch
  in a read-only snapshot without disturbing it), while `PUT …/scratch` (with
  `expectedVersion: null`) and `DELETE …/scratch` target `ROADMAP_A_SCRATCH_ID` (which has
  no seeded scratch), so neither interferes with `POST /save` regardless of route sort
  order.
- **A write that locks a roadmap before opening takes its queue first** (`STY-148`):
  `RoadmapsRepository.lock` takes the advisory queue `open_roadmap_change_set` takes, then
  the row, as the open does, so the two never wait in a cycle; a change set opened in a
  savepoint (`session.begin_nested()`) and rolled back to it leaves both held. A test
  landing a write just before such a lock hooks `before_first` on `pg_advisory_xact_lock`,
  not on the open, which then waits on the hook's own transaction.
- **A revision's ID fits 32 characters** (`STY-147`): `alembic_version.version_num` is a
  `varchar(32)`, so a longer `NNNN_<slug>` fails the template build on its version update.
- **A test that writes while a save holds its lock needs a second connection**
  (`STY-147`): the shared `engine` fixture pools one, so `test_roadmap_save.py` defines its
  own of three for `before_first` writes and co-leads' threads.
- **Optional change-set notes share wire validation and pass-through** (`STY-224`,
  `STY-185` D4/D6/D7): reuse `wire.ChangeSetNote` (nullable `= None`) on request models
  and `edit_rights.open_editable_change(..., note=...)` for standalone write routes,
  hashing normalised `note` into `request_hash`; ownership, redaction scope and
  non-leakage follow `ADR-015` _STY-224 amendments_ and _STY-185 amendments_.
- **Every publish path calls `services/roadmaps.py:pin_snapshot`** (`STY-185` D5, D8):
  it delegates lookup and validation to `services/roadmap_snapshots.py:load_resolved_snapshot`,
  whose reads take no row locks and so stay safe under the roadmap lock (ADR-015 lock order);
  pass `PublicationPrecondition(...)` when guarding active publication. See archived
  `STY-185`'s _Contract for dependents_ for wire shapes and status codes.
- **`test_authorisation.py`'s `CallSpec.new_request(data)` receives `AuthzFixture`**
  (`STY-185`): routes needing seeded IDs (such as `POST …/publish`) read them from `data`
  without putting `Sec-Fetch-Site` in returned headers so the missing-origin sweep stays
  unmasked. For `ApiRoadmapRepository`'s temporary `#snapshots` cache (retired in
  `STY-227`/`STY-187`), see archived `STY-185`'s _Contract for dependents_.
