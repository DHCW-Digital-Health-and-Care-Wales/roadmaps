# ADR-015: The roadmap database is PostgreSQL 18, scoped by tenant and keeping every version

- Status: Accepted (owner, 2026-11-20, three reviews and grilling rounds 1–7)
- Date: 2026-11-20 (last amended 2026-12-29, STY-288)

## Binding rules

_Synced through: STY-288 amendments; sections below are authoritative on conflict._

- **Engine**: PostgreSQL 18 (`europe-west2`, UK backups/PITR), `uuidv7()` keys;
  personal data once in `people` (pseudonymisable); tests use real PostgreSQL as
  `roadmaps_app`.
- **Schema**: Normalised tables, `CHECK` not enums, tenant lists (API caps with
  retired: 10,000 tags, 200 per other list), item `position`, immutable `categories.key`
  and `organisations.key`, `position >= 1`, global `roadmap_items.id` (no
  `public_id`), free-text Product Lead, `last_updated` `date <= UTC+14`. Roadmaps/list
  entries retire (names reserved, never deleted; members may read retired
  categories/organisations); clearing optional English clears
  `*_cy`; independent hyphen-per-level `details_en`/`_cy` (`<= 8000` chars,
  whole-outline fallback).
- **Tenancy**: `tenant_id` on tenant-owned rows/FKs; shared tables: `tenants`,
  `people`, `identities`, `sessions`, `sign_in_transactions`. Forced fail-closed RLS on
  all tables (even `migrator`) except `alembic_version`; per-transaction
  `app.tenant_id`/`app.person_id`; `security_invoker` views. Unset-tenant policies read
  active `memberships`/`tenants`/`roles`/`role_permissions`; `people` active/ended,
  `identities` own/active.
- **Roles**: Mutually exclusive no-login caller roles (`migrator`, `app`, `platform`,
  `purge`, `roadmaps_site_reader`), one per login; only `migrator` `SET ROLE`s to
  no-login `roadmaps_owner`; `app` runs no DDL/RLS bypass. Closed-list
  `SECURITY DEFINER` routines pin `search_path`, revoke `PUBLIC`, under dedicated owners
  (`auth`, append-only `history`, `platform`, `scratch`, future `redaction`). Platform
  creates tenants; shared-table audit log is append-only, never purged.
- **Access**: `(issuer, subject)` identities (explicitly linked, never email-merged),
  invite-only join (one `NOT NULL role_id`), soft-ended
  `memberships`/`roadmap_assignments` (active-only `UPDATE` RLS, no cascade). Roadmap
  writes `FOR SHARE`-lock active `memberships` (and assignments unless `edit-any`) in
  order `tenant_scopes('access')` (several by `tenant_id`), `roadmap`, `memberships`,
  `roadmap_assignments`, lists, `roadmap_scratches` (bounded by timeouts, rate ceiling,
  `disable-person`), refusing a disabled caller `404`; `'lists'` writes lock
  `tenant_scopes('lists')`, `memberships` alike, then entries. Platform and redemption
  routines lock access scopes by `tenant_id`, then `people`.
- **Scratch**: Owner-only JSONB per person/roadmap (no change set, schema v1);
  `'save'` reads it (`'create'` precedes it). `GET /scratch` runs in one
  `REPEATABLE READ READ ONLY` snapshot (no row lock), returning `null` or typed payload
  (including private `newTags` and dormant edits beneath removals) plus
  referenced active/retired tenant `tags` (explicit `tenant_id` filter + RLS, excluding
  `newTags` IDs). `PUT /scratch` requires `expectedVersion` (`null` create-only, UUID
  update-only; mismatch `409`) and rotates `uuidv7()` `version`; `DELETE /scratch`
  (optional `?expectedVersion`) discards the caller's scratch under `FOR SHARE` edit-right
  holds; saves check `scratchVersion` and three-way merge carried bases. One reader
  refuses unreadable scratches `409 scratch.unreadable`
  (`roadmap_scratch.unreadable` log, parsed UUIDs only). `roadmaps_scratch_definer`
  deletes uneditable scratches (revocation/demotion/unassignment; later retirement/expiry)
  in open `'access'` change sets under tenant `SELECT`/`DELETE` RLS (no `payload`).
- **History**: Draft/list/access writes open one attributed, idempotent change set
  raising scope revision (triggers guard scope/sign-off; invitation purge exempt).
  Invitation replays omit raw tokens; `POST /roadmaps` replays return current rows
  (`ADR-019` visibility); convergent no-ops (`PATCH`, `publish`/`unpublish`,
  `retire`/`reinstate`, saves) keep no change set (dropping any `note`). Standalone
  `publish`/`unpublish` accept optional notes (in `request_hash`); a save's `note` sits
  on `'save'` when it commits (paired `'publish'` `NULL`), else on the `'publish'` it
  alone commits.
  `change_sets` (including `note` of every kind), `snapshots`, non-secret/non-PII
  `change_summaries` are append-only (`TRUNCATE` revoked; DB-checked `content:redact` sole
  rewrite, `request_hash` alongside other hashed inputs); `note` never enters logs
  or error `params`. Interim owner redaction also rewrites
  item/product-detail `change_summaries`.
- **Snapshots**: Commit routines build JSONB snapshots by list key (`'lists'` v4, no
  `tags`; none from `publish`/`unpublish`/`access` or tag-only/empty `'lists'`: read
  latest `<= lists_revision`). Tag history: `change_summaries` alone. Live-only item-ID
  checks (open `'save'`) let removed IDs recur (accepted): history uses
  `(roadmap, id)`; restores mint new IDs only on live conflict.
- **Publication**: `publications` pins `snapshot_id`, soft-ends (never deletes),
  refuses retired roadmaps; `roadmaps.published` frozen until `CHO-074`. Standalone
  `POST …/publish` pins a valid v2 snapshot under `expectedPublishedSnapshotId`
  (converging `200` when already active, else `409 roadmap.publication_conflict` on
  mismatch), and every publish path validates via the shared v2 parser and list resolver
  (`409 roadmap.snapshot_unreadable`, rolling back saves, preserving scratches).
  Public site reads only via API under `roadmaps_site_reader` (restrictive
  published-only RLS, live list names, exact-slug `tenants` GUC).
  `GET …/snapshots/{snapshotId}` previews with current tenant lists (retired included)
  through that parser/resolver (`PublicReadService` omits internal IDs and
  `short_name`; `lists_revision` history: `STY-283`). Until `EPC-028` item 4,
  `roadmaps-import-sheets` runs as `migrator`→`owner` (forced RLS/triggers, owner
  `EXECUTE`/slug policy) into an empty tenant (lists/roadmaps/publications,
  never access).

## Context

Google Sheets is a temporary data source; a PostgreSQL-backed HTTP API replaces it
behind the roadmap repository (ADR-002, `docs/operations/replacing-google-sheets.md`).
Much of today's domain code exists because a spreadsheet has no keys, constraints,
transactions or history: items without IDs, copied family cells that drift out of step
(ADR-013), row order as item order (ADR-012), tags as delimited text in one cell,
pending edits held in the browser, and client-side conflict detection with a re-read to
settle a lost answer (ADR-012). The database must not inherit those workarounds.

The requirements (owner direction, 2026-11-20: PostgreSQL 18 on Google Cloud, full
attributable history, and nothing precluding a tenancy per NHS Wales organisation;
technical detail settled during EPC-022): every change is attributable to a person and
every past version of a roadmap can be seen; DHCW may later host other NHS Wales
organisations, each with its own roadmaps; the first deployment holds one organisation,
DHCW. The scale is small:
dozens of roadmaps, hundreds of items, a handful of editors per organisation. The API's
framework, ORM and migration tool are decided in their own ADR, identity and
authorisation in theirs; this one binds the database, whatever writes to it.

## Decision

### Engine

- **Cloud SQL for PostgreSQL 18, in `europe-west2` (London).** AlloyDB is rejected as
  cost and capability this scale does not use. Use core features; extensions only as
  Cloud SQL supports them and a stated rule needs them (`pgaudit` is optional).
- PostgreSQL 18's `uuidv7()` generates keys. Its temporal constraints are not relied on:
  versions are ordered by revision number, not by time ranges (_History_).
- **Rejected:** a document store or JSON-first schema (the domain is relational, and
  constraints are the point); a backend-as-a-service (ties the data model to a vendor).

### Model the domain, not the spreadsheet

- **Normalised working tables with foreign keys** for roadmaps, items, families,
  categories, tags and organisations, with join tables linking items to tags and to
  organisations. A roadmap references its family and category by key, and an item its
  tags and organisations; names and colours are never copied, so "out of step" cannot
  happen.
- **Every list is the tenant's own** (Options 6, 7): families, categories, tags and
  organisations, each with English and Welsh names. A tag renamed is renamed on every
  item.
- **An item's details are text**, an English and a Welsh column (Option 10): one detail
  per line, nested by a `- ` marker after two spaces per level. The API parses it; a
  `CHECK` on the line format is the database's guard. Details are owned by their item
  and referenced by nothing, so text is enough.
- **The database enforces the rules it can**: `NOT NULL`, `CHECK`, `UNIQUE`, foreign
  keys. Constrained values (horizon, section, change-set kind) are `CHECK` constraints or
  lookup tables, not enum types, whose values cannot be removed. An item is never
  unplaced. The API validates too, but the database is the last line.
- **Typed columns**: a calendar date is `date` (a roadmap's Last updated, set by its
  Product Lead), a moment is `timestamptz` (stored in UTC), a colour is checked text.
- **Bilingual text as an English and a Welsh column per field** (ADR-008: exactly two
  languages), English required where the domain requires it, Welsh optional. A
  translations table is rejected as joins for no second axis of variation.
- **Order is stored**: each item has an integer position within its placement, `1..n`;
  a save that reorders rewrites its placement's positions under the roadmap lock
  (Option 14).
- **The public "Product Lead" is free text** on the roadmap, separate from who is
  assigned to edit it (Option 18).
- **Nothing a roadmap shows is deleted** (Options 8, 15): a roadmap or a list entry is
  retired, and can be reinstated.
  - A retired roadmap leaves the editor's roadmap list and the public site; its
    assigned leads and the tenant's admins see it in a retired view, read its history
    and reinstate it (Option 33).
  - A retired list entry can no longer be chosen; what already references it keeps it.
  - **Names stay reserved** (Option 31): a short name's address and a list entry's name
    are unique within their tenant across current and retired rows alike, so an old
    public address never shows another product and history never shows two entries
    with one name. A short name is not editable (STY-040); if it ever becomes so, its
    past addresses stay reserved. A retired entry's name returns by reinstating it.
- **Not carried over**: a template to copy, organisation codes the list doesn't hold,
  items without an ID, a lock on editing Welsh tags or details, a re-read to settle a
  lost answer. The import from Sheets reports every row these rules refuse (an unplaced
  item, an unknown organisation code, Welsh tags with no English) and quarantines it for
  the owner to fix; it never loosens a constraint to make a row fit.

### Identity of rows

- **Every row has a UUIDv7 surrogate key**, generated by `uuidv7()` or supplied by the
  client and validated, unique per tenant. A client-supplied key lets the editor name a
  new item before it is written. Keys appear in the API, never in the interface.
- **Natural keys are unique constraints, not primary keys** (a short name address, a
  list entry's name), so renaming a list entry is an update.
- **Public addresses outlive the move**: a roadmap's public address is its short name's
  address, unchanged by the import. Each item keeps today's eight-character item ID as a
  column unique within its roadmap, and new items get one too, until no reader outside
  the database uses it.

### Tenancy: one database, a tenant on every row

- **A `tenant_id` on every tenant-owned table**, `NOT NULL`, referencing `tenants`. DHCW
  is the first tenant.
- **Shared tables are named**: `tenants`, `people` and people's sign-in identities.
  Every other table is tenant-owned.
- **No reference crosses a tenant**: uniqueness is scoped by tenant, every tenant-owned
  parent has `UNIQUE (tenant_id, id)`, and every foreign key between tenant-owned tables
  includes `tenant_id`.
- **Row-level security, enabled and forced, from the first migration**, on every table:
  - a tenant-owned table's policy has `USING` and `WITH CHECK`, matching `tenant_id` to
    `current_setting('app.tenant_id', true)`, and fails closed when it is unset or empty;
  - shared tables are protected too (Option 27): a person is visible to themselves and
    to the tenants they are a member of; a sign-in identity is visible to its person,
    and found at sign-in only by its exact provider and subject, through a definer
    function; the memberships policy keyed on the person, which lets the API read a
    person's tenants and pending invitations before it sets a tenant, is read-only;
  - the tenant and the person are set per transaction only (`set_config(…, true)`),
    never per session, so neither leaks through a pooled connection;
  - views are created with `security_invoker = true`; the only `SECURITY DEFINER`
    functions are the commit path, the sign-in lookup, the tenant procedure and the
    redaction procedure, each with a pinned `search_path` and `EXECUTE` revoked from
    `PUBLIC`;
  - forced RLS binds the migration role too: a data fix or import sets its tenant.
- **Tenants are created by a platform procedure**, run by platform operators with the
  tenant's first admin (Option 21); the application's role cannot create one.
- **Rejected:** a schema or a database per tenant (migrations once per tenant, harder
  cross-tenant reporting, more connection pools), and leaving tenancy out "until needed"
  (adding it to every row, key, policy and snapshot later is a rewrite). A shared
  database with `tenant_id` throughout can still move a large tenant out later.

### People, access and permissions

The database holds who may do what; the API checks it on every request, and the
database enforces tenant isolation (Option 20), except for redaction, which the
database also checks (Option 34). How people sign in belongs to the identity ADR (ADR-018); the
permission catalogue and the shipped roles belong to the authorisation ADR (ADR-019) (Option 35).

- **A person has one or more sign-in identities** (Option 11): a provider (Microsoft or
  Google) and that provider's subject, unique together. A second identity is linked
  explicitly, by the person while signed in or by an admin; identities are never merged
  by matching email.
- **Access is a membership, granted by a tenant admin's invitation** (Option 12); nobody
  belongs to a tenant by default.
- **Permissions are a fixed catalogue defined by the application, bundled into roles
  each tenant defines** (Option 19); members hold roles. The schema keeps room for a
  permission granted to one person directly, later, without reworking roles.
- **Editing a roadmap needs an assignment to it** (Option 13), except for a tenant's
  admins, who edit every roadmap (Option 23). Who may assign, and that whoever adds a
  roadmap is assigned to it, are the authorisation ADR's (ADR-019; Options 16, 17).
- **Every change to memberships, roles, grants and assignments is a change set** of the
  tenant's access scope, so who gave whom access is history like any other.
- **Writes to shared tables go to a platform audit log** (Option 27): a person created,
  an identity linked or unlinked, a tenant created, each with who, when and why. They
  have no tenant, so they are not change sets.

### Editing: a private scratch, a shared draft and publications

- **Every save reads from the saver's scratch** (Options 3, 28): a private scratch on
  the server, one per person per roadmap, holding that person's unsaved edits as one
  schema-versioned JSONB row with the draft revision it started from.
  - It is visible to its owner alone, by a policy on the person as well as the tenant,
    never public, and never history: scratch writes are exempt from the change-set
    rules (_History_).
  - It is deleted on Save or Discard, when its owner's assignment or membership ends,
    when its roadmap is retired, and on expiry after a period without activity, with a
    warning first, both run by a scheduled API job (Option 29; 30 days, warned at 23,
    implemented in EPC-026).
  - A second tab or device editing the same scratch is refused by the scratch's
    version, and refreshes.
  - EPC-027's adapter maps today's publish onto the API as a scratch write, then "save
    and publish", so the scratch is exercised from the first delivery.
- **Saving promotes the scratch to the roadmap's shared draft** as one change set
  (Option 3). Each roadmap has one draft, which its assigned leads edit together; the
  working tables hold it.
- **Saves merge field by field** (Options 3, 25): under the roadmap lock, the API
  compares the snapshot of the save's base revision, the current draft and the save's
  changes. A field the save changes, unchanged since its base, is written; a field
  changed since to another value is a conflict. A field means a roadmap's field or an
  item's, an item's tags or organisations as one set each, and a placement's order,
  which has its own version, so a reorder changes no item. Changing a removed item is a
  conflict, and so is removing an item changed since the base; a new item never is. These are ADR-012's conflicts, worked out on the
  server. A conflicted save writes nothing and returns its conflicts.
- **"Save and publish" is one transaction** of two change sets, a save then a publish
  (Option 3). A "Save all" across roadmaps is one change set per roadmap, in one
  transaction or several, as the editing-model epic decides; change sets saved together
  share a batch reference (Option 30).
- **Discarding the draft returns it to the published version**, as a change set, by any
  assigned lead (Option 3). A roadmap never published discards to empty.
- **Rejected:** pending edits held in the browser, as today (no attribution between
  co-leads before a publish, and lost with the tab); browser storage (unsaved content
  left on shared workstations); a draft per person (a merge at every publish); autosave
  straight into the draft (history noise); a save that bypasses the scratch (a second
  save path, tested late).

### History: a change set, a snapshot and a change summary per write

- **Every write to a draft, a list or access is a change set**: a tenant-owned row
  recording the person who made it, when, its scope (one roadmap, the tenant's lists, or
  the tenant's access), its kind, an optional note, an optional batch reference, and the
  revision it was based on and produced. Scratch writes and shared-table writes are not
  change sets.
- **Idempotency**: a change set's key is supplied by the client. A retry with the same
  key, tenant, person and request hash returns the first result and writes nothing; the
  same key with anything else is refused; a refused write leaves no change set, so its
  retry is judged afresh.
- **Revisions order everything** (Option 32): each roadmap has a revision, and the
  tenant's lists and its access each have their own. A change set locks its scope's row
  and increments its revision. List and access change sets are serialised by that lock
  and conflict only when they change the same entry. A transaction that takes several
  locks takes the tenant's first, then roadmaps by key, so concurrent writers never
  deadlock.
- **Snapshots and kinds**: save, discard, restore, retire, reinstate, list change,
  import and migration store a new snapshot of their scope; publish, unpublish and
  access change reference an existing one. A redaction that changes a draft or a list
  stores a new snapshot of that scope, as any other write to it does.
- **The commit function builds each snapshot itself** (Option 1), from the working
  tables, after the write: the whole roadmap (or the whole of the tenant's lists) in one
  JSONB document carrying its schema version, the list revision it was written against,
  and list entries by key, never by name. Past content is a snapshot read, with names
  resolved through the list snapshot of exactly that revision; nothing is reconstructed
  from rows. A snapshot is never rewritten except by redaction.
- **Sign-off is per change set** (Option 26): the commit function marks each change set
  complete in a row only it writes. A transaction may complete one change set and open
  the next. Triggers refuse:
  - at commit (deferred), a transaction that changed a working table outside a
    completed change set;
  - at once, a write to a working table in a change set already completed;
  - at once, a write outside the change set's scope, such as a roadmap change set
    writing another roadmap's rows.
- **Each change set has a change summary**: one row per field or entry changed, with its
  old and new value, derived from the previous snapshot and the new one, and rebuildable
  from them. "Who changed what", "everything one person did" and "who last changed this
  field" are queries on summaries.
- **History is written only by the commit function and the redaction procedure**:
  change sets, snapshots and summaries are readable by the application's role, never
  updated, deleted or truncated by it.
- **Restoring writes forward**: a past version's snapshot is upgraded to the current
  schema and written to the draft as a change set of kind `restore`; a retired list
  entry it references is kept and flagged for the lead to replace before publishing.
- **Redaction is the one exception to immutability** (Options 9, 34): an audited
  procedure, run by a tenant admin and checked by the database against that person's
  roles, replaces named content with a `[redacted]` marker wherever it is held: in
  snapshots, summaries, the draft, scratch and the current publication. It records one
  change set of kind `redaction` per scope it touches, sharing a batch reference,
  saying who, when, why and where, never the content.
  Backups keep the content until they expire.
- **The guarantee covers every ordinary writer**: the schema owner can disable triggers,
  and a database restore bypasses them. `TRUNCATE` is revoked, and the migration role's
  data fixes open a change set of kind `migration`.
- **Rejected:** row history tables kept by triggers, one per working table, with time
  ranges and a reconstruction function (more machinery to keep in step with every
  schema change, for answers snapshots and summaries give directly at this scale); an
  API-built snapshot (nothing proves it matches the data); a generic audit log of row
  images; event sourcing; versioning in the ORM (misses writes the ORM does not make).
  `pgaudit` statement logging may be added for security; it is not content history.

### Publication

- **A publication pins a snapshot**: a tenant-owned row naming a roadmap, the change set
  whose snapshot is public, who published it and when. Unpublishing is a change set that
  leaves the roadmap with no current publication; a roadmap never published, or retired,
  has none.
- **The public site reads through the API, never the database** (Option 4): the API
  sets the tenant from the tenant's public address (Option 5: one public site, each
  tenant under its own address) and reads current publications. The database has no
  public role.
- **List names are live** (Option 2): a published snapshot holds list entries by key,
  and the public read joins the tenant's current lists, so a family, category or tag
  renamed goes public at once on every published roadmap, with no republishing. A past
  version shows the names of its recorded list revision.

### Roles, operation and data protection

- **Database roles**: a plain, no-login role owns tables and functions (technical set);
  migrations run as a login role that switches to it. The application's role reads and
  writes data under RLS, writes history only through the commit function, and runs no
  DDL. No runtime role owns a table or bypasses RLS. `cloudsqlsuperuser` is for instance
  administration and optional `pgaudit` only.
- **Every schema change is a migration**, reviewed with its RLS policies, its tests and
  the snapshot schema version it introduces, if any.
- **Backups and point-in-time recovery stay in the UK**: Cloud SQL's backup location is
  set to a UK location, not left to its default, and checked at provisioning, with
  PostgreSQL 18's availability in `europe-west2`. Storage is encrypted as Cloud SQL
  provides.
- **Personal data is held once**: change sets, memberships and assignments reference a
  person by key; a person's name lives in `people`, which an audited privileged
  procedure can correct or pseudonymise without touching history. The retention period
  for people's records is set with the owner's data protection assessment.

### What enforces this

Tests run against a real PostgreSQL 18, never an in-memory substitute, as the
application's own role, and prove:

- one tenant cannot read or write another's rows; an unset tenant reads nothing; people
  and identities of another tenant are invisible; the person-keyed memberships policy
  cannot write;
- the tenant and person settings do not survive their transaction on a pooled
  connection;
- every draft, list or access write produces one completed change set, with a snapshot
  where its kind stores one and a summary; a write outside a change set, after its
  sign-off, or outside its scope cannot commit, and no setting the application can make
  satisfies the triggers;
- two change sets in one transaction ("Save and publish") commit;
- scratch writes need no change set, and a scratch is visible to its owner only;
- change sets, snapshots and summaries cannot be updated, deleted or truncated, except
  by the redaction procedure, which refuses a person without the permission, records
  itself, and leaves snapshots readable and restorable;
- two saves on one base revision merge when their fields don't overlap, and the second
  is refused when they do;
- a list change concurrent with a roadmap save completes without deadlock;
- a retried change set returns its first result; the same key with another payload is
  refused;
- a retired roadmap's short name and a retired entry's name stay reserved;
- a restore across a snapshot schema version works and flags retired entries;
- the import quarantines the rows the constraints refuse.

EPC-024 (`STY-103`) and EPC-026 name the suite.

### ADR-018 and ADR-019 amendments

Accepted by the owner on 2026-11-21 with ADR-018 (identity) and ADR-019
(authorisation). Where these bullets differ from the text above, they hold; the rest
stands.

- **Sign-in identities** (Option 11): an identity is `(issuer, subject)`, never an
  email. Only the person attaches one, through a guarded link (ADR-018); the person
  (never their last) or a platform operator removes one, never a tenant admin.
- **Shared tables** (_Tenancy_): sessions and sign-in transactions join `tenants`,
  `people` and identities, each with row-level security.
- **Definer functions** (_Tenancy_): beside the four above, the closed list gains
  ADR-018's functions for sign-in transactions, sessions, the invitation lookup,
  redemption and the retention purges, and ADR-019's platform procedures (issuing an
  operator invitation, disabling a person and revoking their sessions, removing an
  identity). ADR-018's functions are owned by a dedicated no-login role with only the
  grants each needs, not by the schema owner.
- **Invitations** (_People, access and permissions_): an invitation names an address,
  not a person, until it is redeemed, rather than being a pending membership the
  person-keyed policy reads; creating, revoking and redeeming one are access change
  sets. A tenant keeps at least one admin, and admins review members every six months.
- **The platform audit log** (Option 27) also records a person disabled and invitations
  a platform job issues; it stays append-only and is never purged.
- **Permissions** (Options 16, 22, 23, 33): the Product Lead role also holds
  `roadmaps:edit` and `roadmaps:publish`; an admin's right to edit every roadmap is the
  `roadmaps:edit-any` permission; a co-lead must hold `roadmaps:edit`, and a lead may
  unassign themselves, even as the last; retired roadmaps are seen by their assigned
  leads and holders of `roadmaps:edit-any`, and retired or reinstated by assigned
  holders of `roadmaps:edit` and by holders of `roadmaps:edit-any`.
- **Roles** (_Roles, operation and data protection_): platform jobs run under their
  own database role and service account.

### STY-091 amendments

From the owner's STY-091 review questions (2026-11-24, STY-091 D26 and D28). Where these
bullets differ from the text above, they hold; the rest stands.

- **Roles** (_Roles, operation and data protection_): the migration and application
  roles are no-login roles holding every grant, and each login, a password login locally
  or an IAM principal where the API is hosted, is a member of exactly one. Migrations
  run as a login of the migration role, switched to the owner.
- **Row-level security on every table** (_Tenancy_) has one exception, a closed list of
  one: Alembic's `alembic_version`, which holds one revision string and no tenant's
  data, read by the application's role and written only by the owner.

### STY-102 amendments

From the owner's STY-102 review follow-up answers (2026-11-26, STY-102 D13 and D17).
Where these bullets differ from the text above, they hold; the rest stands.

- **Dedicated definer owner roles across the closed list** (_Tenancy_, _Roles, operation
  and data protection_): every `SECURITY DEFINER` routine on the closed list is owned by
  a dedicated no-login definer role owning only its routines, holding minimal grants and
  no `CREATE` on any database or schema once a migration completes, never by
  `roadmaps_owner` — `roadmaps_auth_definer` for ADR-018's auth, session, invitation and
  purge routines; `roadmaps_history_definer` for the change-set commit/sign-off routines
  and the future redaction procedure (`EPC-026`); and `roadmaps_platform_definer` for
  ADR-019's platform procedures.
- **Invitation-create idempotency omits the raw token** (_History_, confirming `STY-110`
  D1): an idempotent retry of invitation creation with the same key, tenant, person and
  request hash writes nothing and returns the invitation metadata **without** the raw
  token, preserving ADR-018's hash-only storage invariant; an Admin whose initial
  response was lost revokes and reissues.

### STY-103 amendments

From the owner's STY-103 grilling and review follow-up (2026-11-26, STY-103 D3, D6, D7,
D8, D9, D10, D11, D12 and D16). Where these bullets differ from the text above (including
_STY-102 amendments_), they hold; the rest stands.

- **One `NOT NULL` role per membership and invitation in v1** (_People, access and
  permissions_): `memberships` and `invitations` each carry one `NOT NULL role_id`
  referencing `roles` rather than a join table; `roles` and `role_permissions` stay
  normalised so a future migration can introduce a join table if composable custom roles
  are ever needed.
- **Ended memberships and shared-table RLS** (_Tenancy_): memberships are soft-ended
  with `ended_at`. `memberships`'s tenant-keyed `SELECT` policy stays `TENANT_POLICY` (so
  historical reads and `people`'s ended-member subquery work), while `roadmaps_app`'s
  `UPDATE` policy adds `ended_at IS NULL` with column-scoped `UPDATE (role_id, ended_at,
updated_at)` and no `INSERT` grant (so an active membership can be ended or have its
  role changed, an ended membership cannot be un-ended by the app, and ADR-018 invitation
  redemption remains the only runtime creation path). RLS also enforces `ended_at IS NULL`
  on the person-keyed `memberships` `SELECT` policy, `tenants`'s person-keyed `SELECT`
  policy (both requiring `app.tenant_id` unset so a multi-tenant member inside one tenant
  never reads another tenant's rows) and `identities`'s tenant `SELECT` policy. `people`'s
  tenant `SELECT` policy permits active or ended members of `app.tenant_id` so historical
  change-set attribution stays readable; `identities`'s `SELECT` policy permits
  `person_id = app.person_id` or an active (`ended_at IS NULL`) member of `app.tenant_id`,
  letting the API serve ADR-019 Option 9's member emails and last sign-in to
  `members:manage` holders while isolating other tenants and ended members' live identities.
- **Caller roles, summary trigger definers and redaction owner** (_Tenancy_, _Roles,
  operation and data protection_, refining _STY-102 amendments_): `bootstrap.sql` creates
  the separate `roadmaps_platform` and `roadmaps_purge` no-login caller roles with
  pairwise mutual exclusivity across all four caller roles. The access commit-guard,
  deferred sign-off verification and `change_summaries` trigger functions are
  `SECURITY DEFINER`, owned by `roadmaps_history_definer` (pinned `search_path` ending in
  `pg_temp`, `EXECUTE` revoked from `PUBLIC`, added to the closed list; the unconditional
  history-immutability trigger runs `SECURITY INVOKER`); `roadmaps_app` holds no `INSERT`
  on `change_sets` or `change_summaries`, and its application-callable commit routine
  takes no actor argument (always recording `'person'` from `app.person_id`). Future
  `EPC-026` redaction moves to its own dedicated no-login `roadmaps_redaction_definer`
  role when `EPC-026` lands so `roadmaps_history_definer` stays strictly append-only (zero
  `UPDATE`/`DELETE` grants on history).
- **Access-scope `change_summaries` and invitation purge** (_History_): derived
  automatically inside PostgreSQL by the summary triggers above on `roles`,
  `role_permissions`, `memberships` and `invitations` from an explicit allow-list of
  columns that are neither secret nor direct personal data (referencing people by
  `person_id` key as above, and excluding `invitations.token_hash` and
  `invitations.email`). `roadmaps_app` holds no `DELETE` on `invitations`, and
  `roadmaps_auth_definer`'s 90-day retention purge (`DELETE`) is exempt from the access
  commit-guard and summary triggers.

### STY-106 amendments

From the owner's STY-106 grilling (2026-11-27, STY-106 D7). Where this bullet refines
_Tenancy_ and _STY-103 amendments_ above, it holds; the rest stands.

- **Read-only `person_select` RLS on `roles` and `role_permissions`** (_Tenancy_): when
  `app.tenant_id` is unset or empty, `roles` and `role_permissions` gain a narrow
  `SELECT`-only `person_select` policy matching only `roles` referenced by an active
  (`ended_at IS NULL`) membership of `app.person_id` and `role_permissions` belonging to
  those roles (mirroring the unset-tenant person-keyed `SELECT` policies on `memberships`
  and `tenants`). When `app.tenant_id` is
  set, `TENANT_POLICY` remains the sole matching policy so a multi-tenant member inside
  Tenant A reads none of Tenant B's roles; when both `app.tenant_id` and `app.person_id`
  are unset, both tables fail closed. `roadmaps_app` retains `SELECT`-only grants on both
  tables.

### STY-115 and STY-116 amendments

From the owner's STY-115 and STY-116 grilling (2026-11-30, STY-115 D2 and STY-116 D1–D2),
and the bound a review proposed and the owner confirmed (2026-11-30, STY-115 D6 and
STY-116 D7). Where these bullets refine _History_ and _Publication_ above, they hold as an
interim only; the rest stands.

- **Interim deferral of `snapshots` and `publications`** (_History_, _Publication_;
  owner, 2026-11-30, STY-115 D2 and STY-116 D1–D2): `STY-115` (`families`, `categories`)
  and `STY-116` (`roadmaps`) sign off `'lists'` and `'roadmap'` change sets with
  `change_sets` and `change_summaries` before the `snapshots` table exists, and `roadmaps`
  carries an interim `published boolean` column until the `publications` table lands (after
  which `roadmaps.published` is dropped across two releases per `ADR-017`). Pre-snapshot
  revisions cannot be viewed or restored from snapshots.
- **Only the seeder writes lists and roadmaps before snapshots** (_History_; owner,
  2026-11-30, confirming STY-115 D6 and STY-116 D7 from the Round 1 security review): no
  HTTP write route, spreadsheet import or non-seeder job may write to `families`,
  `categories` or `roadmaps` until the `snapshots` table and commit-built snapshots land in
  `EPC-026`, keeping pre-snapshot rows strictly to local seeded data (or, since EPC-023,
  the seeded fake data of `dev`'s ephemeral database, ADR-021).

### CHO-005 amendments

From the owner's chore triage (2026-12-01, `CHO-005` D1, after consulting Opus):

- **`Last updated` stays a timezone-less calendar `date` (`YYYY-MM-DD`)**: neither the
  editor nor the API converts `last_updated` to UTC, keeping the column `date` and the wire
  type `date | None` (`STY-116`). Write routes in `EPC-026` bound future dates to
  `date <= (datetime.now(UTC) + timedelta(hours=14)).date()` so any honest client's local
  "today" passes worldwide without a timezone database, while `updated_at`, `committed_at`
  and `published_at` remain UTC `timestamptz` moments.

### STY-127 and STY-128 amendments

From the owner's grilling of `STY-127` and `STY-128` (2026-12-04, grilling R1 #2a–#4a and
R2 #1a–#2a, #6a, after consulting Opus, with `ADR-019` replay visibility from Round 1
security review). Where these bullets refine _Tenancy_, _People, access and permissions_,
_Editing_, _History_ and _STY-115 and STY-116 amendments_ above, they hold; the rest
stands.

- **Commit-built `snapshots` land in `STY-127`** (_History_, closing the pre-snapshot
  deferral of _STY-115 and STY-116 amendments_): `STY-127` introduces the append-only
  `snapshots` table under forced RLS (`roadmaps_app` `SELECT` only,
  `roadmaps_history_definer` `SELECT, INSERT` only, protected by
  `forbid_immutable_history_mutation`) and builds `schema_version = 1` JSONB snapshots
  inside `sign_off_lists_change_set[_internal]` and `sign_off_roadmap_change_set[_internal]`
  ahead of `STY-128`'s `POST /roadmaps`.
- **`'create'` roadmap change-set kind** (_Editing_, _History_): initial roadmap creation
  (`POST /roadmaps`, before any per-roadmap server scratch can exist) opens a `'roadmap'`
  change set of `kind = 'create'` (`base_revision = 0 -> revision = 1`, requiring no
  existing `roadmaps` row after checking `change_sets` for an idempotent replay, and raising
  SQLSTATE `23505` with no constraint name if the row already exists under another key,
  in any tenant since `STY-128`'s revision `0007`) and
  stores a new `'roadmap'` snapshot on sign-off. `'save'` and `'retire'` require an existing
  `roadmaps` row (`base_revision >= 1`, raising `P0001` if missing), keeping `'save'`
  strictly scratch-backed once server scratch lands (Option 28, with no exception).
- **Soft-ended `roadmap_assignments` and `lock_tenant_scope`** (_Tenancy_, _People, access
  and permissions_, _History_): `roadmap_assignments` mirrors `memberships` (_STY-103
  amendments_) with `ended_at` (`uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active`
  `WHERE ended_at IS NULL`), forced RLS requiring `ended_at IS NULL` on `INSERT WITH CHECK`
  and `UPDATE USING`, column-scoped `roadmaps_app` grants (`SELECT`,
  `INSERT (tenant_id, roadmap_id, person_id)`, `UPDATE (ended_at, updated_at)` and no
  `DELETE`), and `'roadmap_assignment'` rows in `change_summaries` (`roadmap_id`,
  `person_id`, `ended_at`) under `'access'` change sets; no database cascade trigger ends
  assignments when a membership ends (`ADR-019` joins active membership and active
  assignment, and `STY-111` D9 soft-ends active assignments in the
  membership-removal `'access'` change set). `roadmaps_history_definer` provides
  `lock_tenant_scope(p_scope)` so a multi-scope transaction (`POST /roadmaps` auto-assigning
  a `roadmaps:edit` creator) locks the tenant's `'access'` scope before taking any roadmap
  advisory lock.
- **HTTP replay response on `POST /roadmaps`** (_History_, refined with `ADR-017` _STY-128
  amendments_): `open_roadmap_change_set` still returns `(change_set_id, revision, true)` on
  an exact replay, while the HTTP route answers `201 Created` by reading the roadmap's
  current `(tenant_id, id)` row (rather than reconstructing the revision-1 snapshot),
  subject to `ADR-019`'s retired-roadmap visibility check (`404` when retired and the
  caller holds neither `roadmaps:edit-any` nor an active lead assignment while holding
  `roadmaps:edit`).

### EPC-026 amendments

From the owner's answers during Sheets-mode parity planning (2026-12-05, after consulting
Opus). Where this bullet refines _Editing_ and Option 25 above, it holds; the rest
(including `item_tags` and `item_organisations` remaining unordered sets, and scratch
version refusal across concurrent tabs) stands.

- **Three-way saves merge against per-field bases carried in the scratch** (_Editing_,
  Option 25): each edited roadmap or item field, reordered placement (`base` item order)
  and item removal (`item` baseline) in `roadmap_scratches.payload` carries the base value
  it was edited from (matching `ADR-012`), and the server merges each changed field against
  its carried base and the current working row under the roadmap lock rather than looking
  up `base_revision`'s snapshot or storing per-placement order versions. The scratch still
  records `base_revision` as metadata, and `roadmap_items.position` stays a plain integer
  column (`1..n`) per placement.

### STY-130 and STY-132 amendments

From the owner's approval (2026-12-05) of the amendment notes `STY-130` and `STY-132`
raised in delivery (`STY-130` D1 and S3; `STY-132` D3, grilling Q5B-a, after consulting
Opus). Where these bullets refine _History_ and _STY-127 and STY-128 amendments_ above,
they hold; the rest stands.

- **`'lists'` snapshots are `schema_version = 2`** (_History_, _STY-127 and STY-128
  amendments_; `STY-130` D1, S3): `sign_off_lists_change_set[_internal]` builds each new
  `'lists'` snapshot at `schema_version = 2`, its `content` holding all four of the
  tenant's lists (`families`, `categories`, `organisations` and `tags`), each ordered by
  `id`, with `retired_at` in UTC ISO-8601 (`null` when active), read for `p_tenant_id`
  alone. Snapshots stored at `schema_version = 1` (`families` and `categories` only) stay
  valid and as stored (stored as it was written, since the immutability trigger refuses
  any rewrite: `apps/api/tests/integration/test_snapshots.py`,
  `test_the_app_reads_its_tenant_s_snapshots_and_nobody_rewrites_one`), so a reader of
  past snapshots handles both.
- **A convergent no-op `PATCH`, `POST /publish` or `POST /unpublish` keeps no change
  set** (_History_'s "returns the first result"; `STY-132` D3, Q5B-a; broadened by
  `STY-141` D3, grilling R1 Q6a): when a `PATCH` (today a family's, category's or
  organisation's) asks only for values the stored row already holds (a co-Admin made the
  identical change), or a state-only `POST /roadmaps/{roadmapId}/publish` finds the roadmap already
  published at its latest snapshot or `…/unpublish` finds it already unpublished (checked
  under the scope's lock, after the open), the transaction rolls back without committing
  an empty change set or moving the scope's revision, and answers `200 OK` with the
  current row. Because no change set is stored, a later retry with the same
  `Idempotency-Key` is judged afresh against the row as it is then, not replayed
  (`apps/api/tests/integration/test_family_writes.py`,
  `test_a_change_already_made_answers_the_family_and_keeps_no_change_set`;
  `apps/api/tests/integration/test_publish_roadmap.py`,
  `test_a_call_already_made_keeps_no_change_set_and_its_key_is_judged_afresh`;
  `ADR-017` _STY-130 and STY-132 amendments_).

### STY-135 to STY-138 amendments

From the owner's grilling of `STY-135`–`STY-139` (2026-12-05, rounds 1–2, after consulting
Opus). Where these bullets refine _Model the domain, not the spreadsheet_, _Identity of
rows_ and Option 10 above, they hold; the rest stands.

- **Item details use canonical hyphen-per-level text** (_Model the domain, not the
  spreadsheet_, Option 10): `roadmap_items.details_en` and `details_cy` store the editor's
  canonical `detailsValue` format (level 0 has no prefix; level 1 starts with `- `; level 2
  starts with `-- `; the first line is level 0; a `-- ` line follows only `- ` or `-- `;
  lines are separated by `\n` with no blank lines, carriage returns, control characters or
  leading/trailing spaces), rather than two-space indentation (` -`). PostgreSQL enforces
  the structure with a format `CHECK` alongside a separate `char_length <= 8000` `CHECK`
  (satisfying `STY-130`'s unbounded-`text` guard), and internal whitespace collapsing stays
  in API canonicalisation.
- **No `public_id` column on `roadmap_items` and global item PK** (_Identity of rows_):
  the original exit condition ("until no reader outside the database uses it") is met —
  `apps/public-site/` reads no item ID and no URL carries one. "Public addresses outlive
  the move" covers a roadmap's short name/slug only, and refining _Identity of rows_'s
  earlier "unique per tenant" phrasing, `roadmap_items.id` is a global UUIDv7 primary key
  unique across tenants (like `roadmaps.id` after migration `0007`), serving as the single
  item identity across PostgreSQL, the API, the editor and any future public-site feature.
  Sheets's 8-character `Item ID` stays inside the temporary Sheets adapter until `EPC-028`
  removes it.
- **Independent per-language details outlines** (_Model the domain, not the spreadsheet_,
  Option 10): `details_en` and `details_cy` are independent outlines (never zipped
  line-by-line across languages), with whole-outline fallback to English in Welsh UI,
  matching every other bilingual field (`description`, `expectedOutcome`, `vision`,
  `serviceDescription`). `apps/public-site/`'s snapshot and `DetailList` hold the same
  per-language outlines (`STY-160`), ahead of its switch to the public read API
  (`EPC-028`).

### STY-140 amendments

From the owner's grilling of `STY-140` (2026-12-05, round 1, with Opus; D3–D5). Where
these bullets refine _Publication_ and the _STY-115 and STY-116_ interim deferral above,
they hold; the rest stands.

- **A publication pins a snapshot by its id, and its actor is its change set's**
  (_Publication_): a `publications` row names its roadmap and `snapshot_id`, which a
  composite foreign key onto `snapshots (tenant_id, scope_id, id)` holds to its own
  roadmap's snapshots alone, and the `'publish'` change set that added it
  (`published_by_change_set_id`), whose actor is who published it, so the row carries no
  person column. `published_at` is always the database's time.
- **Unpublishing and republishing end the current publication, never delete it**
  (_Publication_): a publication is ended once, by a `'publish'`, `'unpublish'` or
  `'retire'` change set on its roadmap (`ended_at`, `ended_by_change_set_id`), and is
  otherwise immutable; at most one per roadmap is current, and ended ones are its
  publication history. The database refuses a publication for a retired roadmap and any
  roadmap sign-off that leaves a retired roadmap published, and `'publish'` and
  `'unpublish'` change sets write no draft content and store no snapshot (_History_).
- **`roadmaps.published` is frozen, then dropped** (_STY-115 and STY-116 amendments_):
  from `STY-140` nothing updates or snapshots it and the API derives a roadmap's
  published state from its current publication; the release before keeps inserting its
  default while a deploy migrates, and `CHO-074` drops the column a release later
  (`ADR-017` _Migrations_).

### STY-143 to STY-150 amendments

From the owner's grilling of `STY-143`–`STY-150` (2026-12-06, rounds 1–3, with Opus;
`STY-143` D3–D4, `STY-147` D4–D5, `STY-148` D3–D4, `STY-149` D5). Where these bullets
refine _Tenancy_, _Editing_ and _EPC-026 amendments_ above, they hold; the rest stands.

- **Parity `PUT /scratch` omits `expectedVersion` and rotates a `uuidv7()` `version`**
  (_Editing_, _EPC-026 amendments_; `STY-143` D3–D4, `STY-149` D5): while browser memory
  holds pending edits before `GET /scratch` and live multi-tab scratch UX land,
  `PUT /scratch` is an unconditional upsert generating a fresh `uuidv7()` `version` on
  every insert and update (never repeating across deletion and recreation). `POST /save`
  and `POST /save-and-publish` require `scratchVersion` (`409 scratch.version_conflict` on
  mismatch or missing non-replay scratch), and the parity editor retries `PUT /scratch` +
  save once with a new `Idempotency-Key` before showing a non-destructive failure;
  optional `expectedVersion` on `PUT /scratch` and refresh-on-conflict return with live
  server-scratch UX.
- **Clearing an optional English bilingual field clears its paired `*_cy` column**
  (_Model the domain, not the spreadsheet_; `STY-147` D4): while the editor edits English
  only, clearing any of the seven optional bilingual columns (`roadmaps`: `status_label`,
  `vision`, `service_description`; `roadmap_items`: `description`, `expected_outcome`,
  `phase`, `details`) to `NULL` clears its paired `*_cy` column in the save apply step
  (preserving `*_cy IS NULL OR *_en IS NOT NULL` natively, with history snapshots retaining
  previous Welsh); non-empty English edits leave `*_cy` untouched.
- **Upfront cross-tenant `roadmap_items.id` collision check (`TM-40`)** (_Tenancy_;
  `STY-147` D5): `roadmaps_history_definer`'s closed definer list gains one narrow
  boolean-only `SECURITY DEFINER` helper, `roadmap_item_ids_taken_elsewhere(uuid, uuid[])`
  (pinned `search_path`, `EXECUTE` granted to `roadmaps_app` alone, reading
  `roadmap_items(id, tenant_id, roadmap_id)`), so `POST /save` detects `newItems[].id`
  collisions across all tenants before domain checks under forced RLS. The delivery bounds
  it further: it answers only inside the transaction's open `'save'` change set on its
  roadmap (`STY-147` _Departures_).
- **Cross-person scratch deletion waits for post-parity `EPC-026`** (_Editing_; `STY-143`
  D3): parity enforces strictly owner-only forced RLS on `roadmap_scratches` for
  `roadmaps_app` (`ondelete="RESTRICT"`), deleting scratches on Save only; membership-end,
  assignment-end, retirement and 30-day expiry deletion land in post-parity `EPC-026`
  scratch-lifecycle work via a dedicated `SECURITY DEFINER` role with a `DELETE`-only RLS
  policy and its own amendment.

### STY-147 amendments

From the owner's decision after `STY-147`'s delivery (2026-12-07, `STY-147` D7). Where
these bullets refine _History_'s "Restoring writes forward", _STY-135 to STY-138
amendments_' "single item identity" and the item-ID check in _STY-143 to STY-150
amendments_, they hold; the rest stands.

- **The item-ID check guards live items alone**: `roadmap_item_ids_taken_elsewhere` and
  the `roadmap_items` keys compare a save's new ids with live rows, so an id removed from
  a draft can later name another roadmap's item while the first roadmap's history (its
  snapshots and change summaries) still holds it. The owner accepts that residual
  (ADR-018 _Consequences_).
- **A history read names an item by its roadmap and id**: `roadmap_items.id` names one
  live item; in snapshots and change summaries, an item is the pair of its roadmap and
  its id, never its id alone.
- **A restore gives an item a new id when another roadmap's live item holds its own**:
  it keeps every other snapshot item's id, so the roadmap's own items keep theirs.

### STY-157 amendments

From the owner's grilling of `STY-157`–`STY-159` (2026-12-07, rounds 1–2, after consulting
Opus; `STY-157` D3, D4 and D8). Where these bullets refine _Publication_, _Roles, operation
and data protection_, _Tenancy_, _Model the domain, not the spreadsheet_ and _STY-103_ /
_STY-130 and STY-132 amendments_ above, they hold; the rest stands.

- **Dedicated read-only caller role `roadmaps_site_reader` with restrictive published-only
  RLS** (_Publication_, _Roles, operation and data protection_, _STY-103 amendments_;
  `STY-157` D3): refining _Publication_'s "the database has no public role" (which meant
  PostgreSQL's `PUBLIC` and a direct database connection from the public site, still refused),
  `bootstrap.sql` adds a fifth mutually exclusive no-login caller role `roadmaps_site_reader`
  for the internet-facing `ROADMAPS_SERVE_MODE=public` API process. It holds `SELECT` only on
  `tenants (id, slug, name_en, name_cy)`, `publications`, `snapshots`, `families`,
  `categories`, `organisations`, `tags` and `alembic_version`, with zero grants on `roadmaps`,
  `roadmap_items`, `roadmap_scratches`, `people`, `identities`, `sessions`, `memberships`,
  `invitations`, `change_sets`, `change_summaries`, `roles`, `role_permissions` or any
  write/definer routine. Two `AS RESTRICTIVE` `FOR SELECT TO roadmaps_site_reader` policies
  enforce published-only reads inside PostgreSQL itself: `ended_at IS NULL` on `publications`,
  and `scope = 'roadmap'` joined to an active `publications` row (`snapshot_id = snapshots.id`
  and `ended_at IS NULL`) on `snapshots`.
- **Exact-slug GUC `tenants` policy scoped to `roadmaps_site_reader`** (_Tenancy_; `STY-157`
  D4): `tenants` gains a `FOR SELECT TO roadmaps_site_reader` policy matching
  `slug = NULLIF(current_setting('app.public_tenant_slug', true), '')`, and the existing
  `tenant_or_active_member_select` policy on `tenants` (which sub-selects `memberships`) is
  rescoped via `ALTER POLICY … TO roadmaps_app, roadmaps_owner` so `roadmaps_site_reader`
  never evaluates the `memberships` subquery and never holds any privilege on `memberships`,
  while `roadmaps_app` and `roadmaps_owner` keep identical behaviour. This lets the public
  API resolve `{tenantSlug}` to `tenant_id` in a short lookup transaction before opening the
  tenant-scoped read transaction without adding a `SECURITY DEFINER` routine.
- **`categories` gains immutable `key` and display `position`; `'lists'` snapshots bump to
  `schema_version = 3`** (_Model the domain, not the spreadsheet_, _STY-130 and STY-132
  amendments_; `STY-157` D8): `categories` carries a tenant-unique slug `key`
  (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, derived once from `name_en` and never changed on rename,
  leaving room for future editor-managed category descriptions, colours and icons) and an
  integer `position >= 1` for landing-page display order. `sign_off_lists_change_set[_internal]`
  writes `schema_version = 3` `'lists'` snapshots including `key` and `position` while keeping
  existing v1 and v2 `'lists'` snapshots valid.

### STY-165 amendments

From `STY-164` D4 and `STY-165` D1–D3, accepted by the owner on 2026-12-09: "A
(Recommended): Accept all five points as the `STY-165` amendment to `ADR-015`". Where
these bullets refine _History_, _Roles, operation and data protection_, _Tenancy_,
_Consequences_ and the _STY-115 and STY-116 amendments_ above, they hold; the rest stands.
The bullets marked _temporary_ hold only until `EPC-028` item 4 retires the importer
after cut-over, revoking the grants and dropping the policy; the first bullet outlasts it,
since _History_'s data fixes open `'migration'` lists change sets.

- **Lists change sets of kind `'import'` and `'migration'`** (_History_, _STY-115 and
  STY-116 amendments_): with snapshots in place, `open_lists_change_set_internal` accepts
  `'import'` and `'migration'` beside `'list_change'`, lifting `STY-115` D7's interim guard;
  `open_lists_change_set`, which `roadmaps_app` calls, still opens only a person's
  `'list_change'`.
- **`roadmaps_owner` calls the lists and roadmap internal change-set routines**
  (_Roles, operation and data protection_; temporary): `roadmaps_history_definer` grants
  `EXECUTE` on `open_lists_change_set_internal`, `sign_off_lists_change_set_internal`,
  `open_roadmap_change_set_internal` and `sign_off_roadmap_change_set_internal` to
  `roadmaps_owner` and no other role, as it already grants the owner the access pair
  (which the auth and platform definers hold too); no caller role (`roadmaps_app`,
  `roadmaps_platform`, `roadmaps_purge`, `roadmaps_site_reader`) holds it.
- **`roadmaps_owner` finds a tenant by its exact slug** (_Tenancy_; temporary): `tenants`
  gains a `FOR SELECT TO roadmaps_owner` policy matching
  `slug = NULLIF(current_setting('app.public_tenant_slug', true), '')`, as
  `roadmaps_site_reader`'s does, finding none with the setting unset or empty; no other
  role's policy changes.
- **The Google Sheets import job runs as `roadmaps_migrator` switched to
  `roadmaps_owner`** (_Roles, operation and data protection_; a temporary exception to
  "Migrations run as a login of the migration role, switched to the owner", _STY-091
  amendments_): `roadmaps-import-sheets` connects as a migration login from
  `ROADMAPS_MIGRATION_DATABASE_URL` and switches to `roadmaps_owner` for its one
  transaction, under forced row-level security with every trigger on; it refuses a
  superuser, a `BYPASSRLS` login, a login of another role and a session with triggers off,
  and writes as a `'system'` actor (`actor_ref` `sheets-import:<run>`).
- **The import fills an existing tenant whose access already exists** (_Consequences_:
  "the import is each tenant's first batch of change sets … its lists, its access, then
  one per roadmap"): the import writes only lists, roadmaps and publications, into a tenant
  `create-tenant` (`STY-104`) or the local seed made, refusing one with any lists history,
  list entry or roadmap; one `batch_ref` joins its `'lists'` `'import'` change set, one
  `'roadmap'` `'import'` change set per roadmap and a `'publish'` change set per roadmap
  the sheet publishes, which pins that roadmap's first snapshot. Access is never imported.

### STY-166 amendments

From the owner's grilling of `STY-166` (2026-12-10, round 1 #1a–#6a, after consulting
Opus; `STY-166` D2–D7). Where these bullets refine _Tenancy_, _Editing_, _Roles,
operation and data protection_ and _STY-143 to STY-150 amendments_ above, they hold; the
rest stands.

- **Dedicated `roadmaps_scratch_definer` role with tenant-scoped paired `SELECT` +
  `DELETE` RLS** (_Tenancy_, _Editing_, _Roles, operation and data protection_, correcting
  _STY-143 to STY-150 amendments_'s `"DELETE-only RLS policy"`): PostgreSQL requires a
  paired `SELECT` privilege and `SELECT` RLS policy for `DELETE … WHERE …` predicates.
  `bootstrap.sql` adds a fourth dedicated no-login definer owner role
  `roadmaps_scratch_definer` (held only by `roadmaps_owner` with `SET` and without
  `INHERIT`, no `CREATE` post-migration, `ALTER DEFAULT PRIVILEGES REVOKE EXECUTE … FROM PUBLIC`,
  keeping `roadmaps_history_definer` strictly append-only with zero `DELETE` grants). On
  `roadmap_scratches`, it receives tenant-scoped (`TENANT_POLICY`, never `USING (true)`)
  `SELECT` and `DELETE` policies, `GRANT DELETE`, and column-scoped
  `GRANT SELECT (tenant_id, roadmap_id, person_id)` only (never `payload`; deleted counts
  use `GET DIAGNOSTICS`). On the five precondition tables (`change_sets`,
  `change_set_signoffs`, `memberships`, `roadmap_assignments`, `role_permissions`), it
  holds minimal column-scoped `SELECT` grants reusing their existing `PUBLIC`
  tenant-scoped `SELECT` policies with zero new RLS policies.
- **State-checked cross-person scratch deletion routines covering membership end, role
  demotion and unassignment** (_Tenancy_, _Editing_, aligned with `ADR-019` _STY-111 /
  STY-167 amendments_): `roadmaps_scratch_definer` owns two `SECURITY DEFINER` routines
  with pinned `search_path` and `EXECUTE` granted to `roadmaps_app` alone (revoked from
  `PUBLIC`) — `delete_person_uneditable_scratches(p_person_id uuid) RETURNS integer` and
  `delete_person_roadmap_scratch(p_roadmap_id uuid, p_person_id uuid) RETURNS integer` —
  each reading `app.tenant_id` and `app.person_id` (refusing unset/empty with `22023`) and
  requiring an open, unsigned-off person `'access'` change set for `app.person_id` in the
  current transaction (`P0001` otherwise). Both evaluate current effective edit rights
  directly from `memberships`, `role_permissions` and `roadmap_assignments` (no
  `change_summaries` join or grant): deleting scratches on every roadmap the target can no
  longer edit across membership end, all role demotions off edit rights (`Admin → Product Lead`,
  `Admin → Viewer`, `Product Lead → Viewer` and any future custom role) and
  unassignment, preserving scratches on still-editable roadmaps (`Product Lead → Admin`),
  and refusing (`P0001`) in the per-roadmap routine if the target still holds edit rights
  to `p_roadmap_id`. Future roadmap-retirement (`STY-048`) and 30-day expiry callers add
  their own routines to `roadmaps_scratch_definer`.
- **`FOR SHARE` access-change race guard and contended-row lock order** (_Editing_,
  _History_): roadmap write paths (`PUT /scratch`, the post-lock check of `lock_editable`
  and `open_editable_change` for `save`, `save-and-publish`, `publish` and `unpublish`,
  and `POST /roadmaps` after `change_sets.open` before replay) lock the caller's active
  `memberships` row with `SELECT role_id … FOR SHARE` (`with_for_update(read=True)`, never
  `key_share=True`, under `READ COMMITTED`, reusing `roadmaps_app`'s column-level `UPDATE`
  and `app_update` RLS) — refusing with `404` when ended and `403` when `role_id` changed
  — and, for `roadmaps:edit` callers without `roadmaps:edit-any`, lock their active
  `roadmap_assignments` row `FOR SHARE` (`403` when ended). All read paths stay read-only.
  Contended existing rows follow one lock order: `tenant_scopes('access')` → `roadmap` →
  `memberships` → `roadmap_assignments` → list entries → `roadmap_scratches`; access
  writers (`STY-111`) update `memberships` before `roadmap_assignments` and invoke scratch
  deletion as a separate SQL statement after the `UPDATE` (never inside one CTE). Delay of
  a revocation by overlapping `FOR SHARE` writes from the departing member is bounded by
  short write transactions (`ADR-017`'s `statement_timeout`), each blocked access write
  failing closed at `lock_timeout` for retry, `EPC-023`'s global per-address ceiling
  (`STY-257`, superseding `STY-120`), and platform `disable-person` (`STY-259`, which
  revokes sessions without touching `memberships`). Any future custom-role permission editor must lock `roles` or
  sweep affected members' scratches.

### STY-220 amendments

From the owner's `STY-183` grilling and `STY-220` split (2026-12-13 and 2026-12-16,
`STY-220` D1–D2, `STY-183` D4–D5). Where these bullets refine _Editing_, _STY-143 to
STY-150 amendments_ and _STY-166 amendments_ above, they hold; the rest stands.

- **`PUT …/scratch` requires `expectedVersion` (`UUID | null`)** (_Editing_, _STY-143 to
  STY-150 amendments_; `STY-183` D4): ends parity's unconditional upsert on
  `PUT …/scratch`. `expectedVersion: null` creates only when absent
  (`INSERT … ON CONFLICT DO NOTHING`), and a UUID updates only when matched
  (`UPDATE … WHERE version = :expected_version`); an omitted field answers `422`, and
  either mismatch answers `409 scratch.version_conflict` (`params: {}`, version-generic
  detail) without overwriting. Every accepted write still rotates `version` to a fresh
  `uuidv7()` and clears `warned_at`. Until `STY-186` activates live server-scratch sync,
  the parity editor Save path stays green with a temporary unconditional
  `DELETE …/scratch` then `PUT …/scratch` (`expectedVersion: null`) shim inside its `409`
  retry block.
- **`DELETE …/scratch` joins the `FOR SHARE` write-path list** (_Editing_, _STY-166
  amendments_; `STY-183` D5): `DELETE /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
  takes no `Idempotency-Key`, returns `200 { "status": "ok" }`, opens no change set, and
  holds the caller's edit right (`memberships` and, for `roadmaps:edit` without
  `roadmaps:edit-any`, `roadmap_assignments`) `FOR SHARE` via `hold_edit_right` before
  touching `roadmap_scratches` under owner-only RLS (in ADR-015's lock order). Optional
  `?expectedVersion=<uuid>` (strict `ApiRequestModel` `Query()`) deletes on match (`200`),
  converges `200` when absent, and refuses a mismatch with `409 scratch.version_conflict`
  without deleting; omitting it deletes unconditionally and converges `200` (escape hatch
  for unreadable scratches).

### STY-221 amendments

From the owner's `STY-183` grilling and `STY-221` split (2026-12-13 and 2026-12-16,
`STY-221` D1–D2, `STY-183` D2–D3, D6, D8). Where these bullets refine _Editing_, _STY-143
to STY-150 amendments_ and _STY-166 amendments_ above, they hold; the rest stands.

- **Shared stored-scratch reader and `409 scratch.unreadable`** (_Editing_, _STY-143 to
  STY-150 amendments_; `STY-183` D3): `GET …/scratch`, `POST …/save` and
  `POST …/save-and-publish` validate stored rows through one shared reader
  (`read_stored_scratch` in `apps/api/src/roadmaps_api/services/roadmap_scratches.py`). An
  unreadable row (unsupported `schema_version` or invalid `payload`) logs
  `roadmap_scratch.unreadable` with parsed row UUIDs (`tenant_id`, `person_id`,
  `roadmap_id`) and a closed `reason`, never payload text, and answers
  `409 scratch.unreadable` (`params: {}`) rather than `409 scratch.version_conflict`,
  distinguishing corruption from stale-tab races so the editor can offer explicit
  unconditional `DELETE …/scratch` recovery.
- **Read-only `GET …/scratch`, referenced tenant tags and private `newTags`** (_Editing_,
  _STY-166 amendments_; `STY-183` D2, D6, D8): `GET …/scratch` runs in one
  `REPEATABLE READ READ ONLY` snapshot (`begin_one_snapshot`) with `refuse_unless_editable`
  (taking no row lock; unknown or retired roadmaps answer `404` before uneditable ones
  answer `403`), returning `200 { "scratch": null }` when absent and typed
  `{ version, baseRevision, updatedAt, payload, tags }` when present (`schema_version`
  stays internal). `tags` resolves all active and retired tenant `tags` rows named by
  `tagIds.base`, `tagIds.value`, `newItems[].tagIds` or `removals[].baseline.tagIds`
  (excluding `payload.newTags` IDs) in the same snapshot, with an explicit `tenant_id`
  filter beside tenant RLS (`TenantListsRepository.tags`). `SCRATCH_SCHEMA_VERSION` stays
  `1`, adding optional `newTags` (bounded, deduplicated by ID and coarse `str.lower()`
  English name, validated against tenant tag rules within the 2 MiB `jsonb::text` bound)
  without writing `tags` or opening a `'lists'` change set; `POST …/save` and
  `POST …/save-and-publish` suppress dormant `items` edits beneath `removals` and refuse
  unresolved pending tag IDs only on non-removed `items` and `newItems` with
  `409 roadmap.choice_not_listed` (UUIDs only).

### STY-184 amendments

From the owner's `STY-184` grilling and sizing approval (2026-12-13 and 2026-12-16,
`STY-184` D6, D7 and D12). Where this bullet refines _History_ ("with names resolved
through the list snapshot of exactly that revision") and _Publication_ ("A past version
shows the names of its recorded list revision") above, it holds; the rest stands.

- **Publication-preview snapshot reads resolve current tenant lists** (_History_,
  _Publication_; `STY-184` D6, D7, D12): `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots/{snapshotId}`
  is a publication-preview read, so it joins the tenant's **current** list rows (active
  and retired, ordering tags by `lower(name_en) COLLATE "C", name_en COLLATE "C", id`
  and organisations by `national DESC, key COLLATE "C", id`) in one
  `REPEATABLE READ READ ONLY` transaction via the shared v2 roadmap snapshot parser
  (`apps/api/src/roadmaps_api/roadmap_snapshot.py`, requiring `short_name` and
  `items[].id`, omitting `retired_at`) and shared list-entries-by-ID repository
  (`apps/api/src/roadmaps_api/repositories/snapshot_lists.py`, separate from
  `PublicReadRepository`). `PublicReadService` shares the same parser and repository
  while continuing to omit internal IDs and `short_name` on the public wire, and
  `STY-185` reuses them for publish-time validation. Historical list-name reconstruction
  from `snapshots.lists_revision` across `schema_version` 1–3 `'lists'` snapshots is
  reserved for showing the names lists had at the time (`STY-283`). Any non-v2
  (`schema_version != 2`), corrupt-JSONB or missing-list-entry snapshot is refused on
  preview with `409 roadmap.snapshot_unreadable` (logged at `error` level as
  `roadmap_snapshot.unreadable` with parsed UUIDs `tenant_id`, `roadmap_id`,
  `snapshot_id`, closed `reason` and `code` alone, never payload text), while
  `GET …/snapshots` stays unfiltered by `schema_version`.
- **Interim redaction state for historical snapshot reads** (_History_; `STY-184`,
  `ADR-019` Option 1): `GET …/snapshots/{snapshotId}` makes earlier saved snapshot
  content readable to every active tenant member. Until the audited `content:redact`
  procedure (`roadmaps_redaction_definer`, reserved in `EPC-026`) is delivered,
  removing text saved in error from a stored snapshot is an owner data fix under a
  `'migration'` change set; shipping `content:redact` (or confirming acceptance of the
  manual procedure) belongs before production cut-over (`EPC-028`).

### STY-224 amendments

From the owner's `STY-185` grilling and `STY-224` sizing split (2026-12-13 and 2026-12-16,
`STY-224` D1–D2, `STY-185` D4, D6, D7, D10). Where these bullets refine _History_ and
_STY-130 and STY-132 amendments_ above, they hold; the rest stands.

- **`change_sets.note` across every change-set kind is within `content:redact` scope**
  (_History_; `STY-224` D2, `STY-185` D7): optional caller-supplied notes stored in
  `change_sets.note` are validated at the wire by `wire.ChangeSetNote` (trimmed via
  `wire.REQUEST_TEXT`, bounded by `NOTE_MAX_LENGTH` in `apps/api/src/roadmaps_api/models.py`,
  held by `apps/api/tests/test_save_roadmap_request.py`) and guarded in PostgreSQL by
  `ck_change_sets_note_max_length` and `ck_change_sets_note_non_blank`. Notes on
  snapshot-storing roadmap change sets are visible to every active tenant member through
  `GET …/snapshots`; notes on snapshot-less change sets (including publish-only convergence
  `'publish'` change sets and future standalone `'publish'`/`'unpublish'` notes in
  `STY-185`) are stored and unread by any HTTP route until `STY-284` ships that read.
  Every change-set kind's `note` (every kind `ChangeSet`'s `kind` check in `models.py`
  admits) sits explicitly within `content:redact` (`roadmaps_redaction_definer`) scope alongside
  snapshots, summaries, the shared draft, scratches and publications. Because append-only
  `change_sets.request_hash` hashes user-typed inputs (including `note`), redaction design
  handles `request_hash` alongside other hashed user-typed inputs (such as titles and names)
  rather than treating `note` as an unredacted exception. Because `change_sets` is protected
  by `forbid_immutable_history_mutation` with no `UPDATE` grant or policy, removing a stored
  note before `content:redact` ships requires an owner-level database fix outside the
  application roles; shipping `content:redact` (or owner acceptance of that manual
  procedure) belongs before production cut-over (`EPC-028`, as _STY-184 amendments_ notes).
- **Save-note ownership across publish modes and non-leakage** (_History_, _STY-130 and
  STY-132 amendments_; `STY-224` D1–D2, `STY-185` D4, D6, D7): `POST …/save`
  (`PublishMode.NONE` and `PublishMode.IF_PUBLISHED`) and `POST …/save-and-publish`
  (`PublishMode.ALWAYS`) accept optional `note` (`null` or omitted normalised to `None`)
  and hash it into `request_hash` across every mode (`services/roadmap_save.py`, held by
  `test_roadmap_save.py`, `test_save_and_publish.py` and `test_roadmap_save_api.py`). When
  `'save'` commits, `note` is stored on `'save'` and any paired `'publish'` in the same
  `batch_ref` keeps `note = NULL` (avoiding duplicate notes in history); when `'save'`
  converges and only `'publish'` commits, `note` is stored on `'publish'` with no empty
  `'save'` change set written; when the whole call converges to a no-op, no change set is
  kept and `note` is dropped cleanly. `note` never enters structured logs
  (`apps/api/src/roadmaps_api/logs.py`) or error `params` (`422` validation refusals,
  `409` conflicts, `403`/`404` or any other error response).

### STY-185 amendments

From the owner's `STY-185` grilling and sizing approval (2026-12-13 and 2026-12-16,
`STY-185` D3–D5, D8, D10). Where these bullets refine _History_, _Publication_,
_STY-130 and STY-132 amendments_, _STY-184 amendments_ and _STY-224 amendments_ above,
they hold; the rest stands.

- **Snapshot-pinned standalone publication, precondition and notes** (_History_,
  _Publication_, _STY-130 and STY-132 amendments_, _STY-224 amendments_; `STY-185` D3,
  D4, D8): `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` requires a
  JSON body naming `snapshotId`, `expectedPublishedSnapshotId` (`null` when expecting
  unpublished) and an optional `note`, and `POST …/unpublish` requires a JSON body
  (`{}` for no note) carrying an optional `note` (`routes/roadmaps.py`,
  `services/roadmaps.py`, held by `test_publish_roadmap_request.py` and
  `test_publish_roadmap.py`). Both routes hash their normalised inputs (`snapshotId`,
  `expectedPublishedSnapshotId` and `note` for publish; `note` for unpublish) into
  `change_sets.request_hash`. Under the roadmap lock, standalone publish executes
  `open_editable_change` (`hold_edit_right` and replay check) → explicit
  tenant/roadmap/`'roadmap'`-scope snapshot lookup (`404 request.not_found` for unknown,
  foreign or `'lists'` snapshots, never relying on FK violations) → v2 snapshot
  validation → convergent no-op → precondition check comparing active
  `publications.snapshot_id` with `expectedPublishedSnapshotId` (mismatch rolls back and
  raises `409 roadmap.publication_conflict` with empty `params`, leaving
  `roadmap.conflict` strictly for save merges per `ADR-017`) → end any active publication
  and insert the new active publication pinning `snapshotId` without modifying the shared
  draft, its items or `roadmaps.last_updated`. Refining _STY-130 and STY-132 amendments_,
  standalone `POST …/publish` converges when the active publication already pins the
  requested `snapshotId` (rolling back with no change set, dropping `note`, and leaving
  `Idempotency-Key` unpersisted), checked before the precondition so an already-achieved
  pin converges `200 OK`; `POST …/unpublish` likewise rolls back and drops `note` when
  already unpublished. Notes on standalone `'publish'` and `'unpublish'` change sets
  follow _STY-224 amendments_ for `content:redact` scope and non-leakage across logs and
  error `params`.
- **Shared publish-time v2 snapshot validation across every publish path** (_Publication_,
  _STY-184 amendments_; `STY-185` D5): standalone `POST …/publish` and save-backed
  publication (`POST …/save-and-publish` and `POST …/save` with
  `republishIfPublished: true`) share one publish-time validation helper
  (`services/roadmaps.py:pin_snapshot` delegating to
  `services/roadmap_snapshots.py:load_resolved_snapshot`, held by
  `test_publish_roadmap.py`, `test_save_and_publish.py` and `test_roadmap_save_api.py`).
  Every publish path refuses non-v2, corrupt-JSONB or missing/foreign list-entry
  snapshots with `409 roadmap.snapshot_unreadable` (logging
  `roadmap_snapshot.unreadable` with parsed UUIDs, `reason` and `code` only, never
  payload text or `note`) while allowing valid earlier v2 snapshots naming still-stored
  retired tenant list entries. When save-backed publication refuses an unreadable
  snapshot, the entire transaction rolls back and the caller's private scratch is
  preserved (including on a converging `save-and-publish`).
- **Interim redaction residual for publishable earlier snapshots** (_History_,
  _Publication_, _STY-184 amendments_; `STY-185`): because `POST …/publish` lets any
  caller who may publish a roadmap pin an earlier v2 snapshot, un-redacted text in past
  snapshots is reachable on the public read as well as by tenant members. Until
  `content:redact` (`roadmaps_redaction_definer`) ships, the manual owner data fix under a
  `'migration'` change set must rewrite every stored snapshot holding the withdrawn text
  and verify the active publication; accepting this manual procedure or shipping
  `content:redact` belongs before `EPC-028` production cut-over.

### STY-259 amendments

From the owner's `STY-104` grilling (2026-12-22, `STY-259` D2, with Opus), recorded by
`CHO-144`. Where these bullets refine the lock order and the access-change race guard in
_STY-166 amendments_, they hold; the rest stands.

- **`people` is locked after every `tenant_scopes('access')` row**: `disable_person` locks
  the access scope of each tenant the person is an active member of, or has issued an open
  invitation to, in `tenant_id` order, then their `people` row. `redeem_invitation` takes
  its one tenant's scope first and the `people` row last, in `create_session`. A routine
  that needs several tenants' scopes takes them in that same order, before any `people` row.
- **Whatever makes someone a member of a tenant locks their `people` row** before it
  commits, `FOR NO KEY UPDATE`. `disable_person` reads their tenants again once it holds
  that row, and refuses with `person.access_changed` if they have gained one, since taking its
  scope then could deadlock. A membership written without the lock would be missed.
- **A write that finds its caller disabled is answered `404`**, as a removed member's is:
  `caller_role_id` and `hold_caller_role_id` find no role for them. An access write and
  `disable_person` wait for each other on the access scope, so a write that comes second
  always finds out, as does creating a roadmap that assigns its creator, which takes that
  scope too. Any other roadmap write and `disable_person` do not wait for each other: a write
  that has already checked its caller commits. `roadmaps_app` never locks `people`, on which
  it holds no `UPDATE`.

### CHO-101 amendments

From `STY-166` D5 and `CHO-101` D1 and D3. It extends the access-change race guard in
_STY-166 amendments_ and _STY-259 amendments_ to the tenant's lists; the rest stands.

- **A `'lists'` write holds its caller's membership `FOR SHARE`** (`POST /families`,
  `PATCH /families/{familyId}`, `POST /tags` and each later one), right after its open and
  before it answers a replay: `404` when it has ended or the caller is disabled, `403` when
  the role changed. Its lock order is `tenant_scopes('lists')` → `memberships` → list
  entries, and it takes neither the access scope nor an assignment. It and
  `disable_person` do not wait for each other.

### DEF-065 amendments

From `DEF-065` D1, D6, D8 and D9. Where these bullets refine _STY-130 and STY-132_,
_STY-157_ and _STY-184 amendments_ above, they hold; the rest stands.

- **`organisations` gains an immutable `key`**, as `categories` has: the same slug format
  and bound, unique within its tenant across active and retired rows, and outside
  `roadmaps_app`'s column-scoped `UPDATE`. The public site identifies an organisation by it,
  so two whose codes differ only in punctuation (`P&I` and `PI`) stay apart there. The
  tenant API does not expose it.
- **Snapshot and public reads order organisations by key**: `national DESC,
key COLLATE "C", id`, in place of by `code`.
- **New `'lists'` snapshots and summaries hold it at `schema_version = 3`**: stored
  snapshots are never rewritten, so a version 3 one from before this holds no organisation
  `key`. That is accepted only before launch, while no production data exists; `CHO-134`
  defines version 4.

### STY-272 amendments

From `DEF-065` D2–D4 and D7, built in `STY-272`. Where these bullets refine _Schema_, _STY-130
and STY-132_ and _DEF-065 amendments_ above, they hold; the rest stands.

- **`organisations.code` gives way to an optional bilingual abbreviation**:
  `abbreviation_en` and `abbreviation_cy`, at most 32 characters each, Welsh only beside
  English. All Wales has none.
- **No two organisations in a tenant show the same abbreviation in either language**, active
  or retired (Option 31). Two partial unique indexes hold what each language's screens show:
  `lower(btrim(abbreviation_en))`, and the same of `coalesce(abbreviation_cy,
abbreviation_en)`. One organisation may use the same abbreviation in both. The English index
  is created first, so it is the one PostgreSQL names when a row meets both.
- **`short_name` becomes `short_name_en` and an optional `short_name_cy`**, at most 100
  characters each.
- **New `'lists'` snapshots and summaries hold the new columns at `schema_version = 3`**, in
  place of `code` and `short_name`. A version 3 snapshot from before this keeps those: stored
  snapshots are never rewritten. As for `key`, that is accepted only before launch, and a
  reader may assume this shape from version 4 (`CHO-134`) alone.

### CHO-134 amendments

From the owner's `CHO-134` grilling (2026-12-20, `CHO-134` D2–D5, with Opus). These bullets
replace what was written before version 4: the _Binding rules_ as they then stood,
_Snapshots and kinds_ and the rest of _History_ (a list change always stores a snapshot,
names resolve through the list snapshot "of exactly that revision", "nothing is
reconstructed from rows", summaries are "rebuildable" from snapshots, a redaction that
changes a list stores one), _Publication_ ("the names of its recorded list revision"),
_What enforces this_ ("with a snapshot where its kind stores one"), _STY-130 and STY-132
amendments_ (all four lists; readers handle versions 1 and 2), _STY-157 amendments_
(version 3, earlier ones kept valid), _STY-184 amendments_ (history across versions 1–3),
_DEF-065_ and _STY-272 amendments_ (new snapshots at version 3) and _Consequences_ (readers
handle every version). The rest stands.

- **`'lists'` snapshots are `schema_version = 4`** and hold `families`, `categories` and
  `organisations`, never `tags`. A tag is added by any Product Lead and never deleted, so
  copying them all on each list write grew storage with the square of their number.
- **A `'lists'` change set stores one only when it wrote more than tags**: when it has a
  `change_summaries` row whose `entity_type` is not `'tag'`. A tag-only or empty one is still
  signed off and still raises `tenant_scopes('lists').revision`, so the revisions that have a
  `'lists'` snapshot have gaps, and a reader takes the latest at or below the one it wants.
- **No reader or redaction handles a `'lists'` snapshot from before version 4**, as _STY-184
  amendments_ read version 2 roadmap snapshots alone. No production data exists before it:
  those rows are only in ephemeral or seeded non-production databases (`EPC-028`).
- **`change_summaries` is the authoritative history of `tags`**, written by
  `trg_tags_02_lists_summary`. It adds no table, and no snapshot can rebuild it.
- **Names at `snapshot.lists_revision = R`** (`STY-283`):
  - Families, categories and organisations come from the latest version 4 `'lists'` snapshot
    whose change set has `revision <= R`; with none, each of the three lists is empty.
  - A referenced tag is replayed from its `change_summaries` (`entity_type = 'tag'`) joined
    to `change_sets` (`scope = 'lists'`, `revision <= R`, the revision produced), in
    `(change_sets.revision, change_summaries.id)` order. The replay starts at the latest
    `'added'` row and applies each `'changed'` row to its field; `'removed'` means absent.
    `retired_at` is parsed as a `timestamptz` instant, since `to_jsonb` writes it in the
    session's `TimeZone`.
  - An entry that cannot be resolved shows a safe placeholder. It never falls back to the
    live list, and never fails the read with `409`.
- **Ordering by `change_summaries.id` within one change set is a narrow exception**, as
  `ChangeSetRepository.summaries_for` already does. One change set is one transaction on one
  backend, where PostgreSQL 18's `uuidv7()` always rises by at least `SUBMS_MINIMAL_STEP`
  (`REL_18_STABLE`, `src/backend/utils/adt/uuid.c`, `get_real_time_ns_ascending()`). Its
  manual does not promise that, so a database test holds it (`test_lists_change_sets.py`,
  `test_one_change_set_s_tag_summaries_read_back_in_the_order_written`).
- **`content:redact` (`roadmaps_redaction_definer`) keeps a tag's history replayable**:
  - It never deletes a tag's summary or clears its `entity_type`, `entity_id`, `action` or
    `field`. It replaces the redacted strings inside `old_value` and `new_value`, keeping an
    `'added'` row's JSONB object shape and `ck_change_summaries_action_payload`.
  - Its own `UPDATE public.tags` makes `trg_tags_02_lists_summary` write the old name as an
    `old_value`, which it also redacts or avoids recording. That holds for every table with
    summaries; for `tags` nothing else keeps the history.
  - A redaction that changes tags alone stores no `'lists'` snapshot.
- **Accepted residual: a tag write made with triggers off stays out of history.** The schema
  owner, a migration's `ddl.lists_backfill` or a database restore can make one (_History_).
  The next `'lists'` snapshot still picks up such a write to one of the other three lists,
  but nothing now does for a tag.
  Mitigated by a catalog test that all four `trg_*_02_lists_summary` triggers are on, by
  `roadmaps-import-sheets` refusing a session whose `session_replication_role` is not
  `'origin'`, and by the placeholder above for a tag added that way. A tag renamed or retired
  that way replays as it was before, so a migration changes a tag's recorded columns in a
  `'migration'` change set with the triggers on.
- **`roadmaps_history_definer` holds no `SELECT` and no policy on `tags`**: the lists
  triggers read only the row being written.
- **Rejected:** a `'tag_change'` kind (it would split `change_sets.kind` by table, and miss a
  `'migration'` or `'redaction'` that writes tags alone); rebuilding the snapshot and
  comparing it with the last on every sign-off (each `POST /tags` would read three lists and
  the previous snapshot).

### CHO-082 amendments

From the owner's `CHO-082` grilling (2026-12-19, `CHO-082` D1–D7, with Opus). They add to
_Model the domain, not the spreadsheet_ and _History_, and replace nothing.

- **The API adds no entry past a list's cap**: 10,000 tags, and 200 each of families,
  categories and organisations, per tenant. The caps are constants
  (`roadmaps_api.list_limits`), the same for every tenant. Retired entries count, since
  their names stay reserved and, for the last three, `'lists'` snapshots hold them.
- **The service counts under the `'lists'` lock**, after the replay and any existing-tag
  check and right before the insert, so two requests cannot both take the last place. A
  refusal is `409` with the list's own code (`tag.limit_reached`, `family.limit_reached`)
  and empty `params`, and stores nothing. At the cap it also hides an ID already taken,
  and a name for every list but tags, whose names are matched first.
- **No database constraint holds the caps**: `roadmaps-import-sheets` and the seeder can
  pass them (the importer warns), and changes to entries work at or past a cap.
- **Accepted residual: one person can use up a tenant's tags.** Any `tags:edit` holder, or
  whoever has taken over their session, can add tags until nobody in that tenant can add
  another. No per-person write limit stops them, and retiring tags frees no place. Other
  tenants, existing tags and saves that add no tag are unaffected. Nothing raises an alarm:
  it shows as `409`s in the request log, so an operator most likely hears from the tenant.
  The operator recovers by:
  1. running `disable-person` (`ADR-018`) to stop them;
  2. finding what they added through `change_sets` and `change_summaries`;
  3. raising the constant for every tenant and releasing it, until an operator can raise it
     for one (`IDA-008`).

### STY-244 amendments

From `STY-244` D7 and D8. They extend _History_, _STY-130 and STY-132 amendments_ and
_CHO-101 amendments_ above to retiring and reinstating a category or an organisation; the
rest stands.

- **Retiring an entry already retired, or reinstating one already active, is a convergent
  no-op**, as a `PATCH` to values already held is: the transaction rolls back, keeps no
  change set, moves no revision and answers `200` with the entry. Its `Idempotency-Key` stays
  unused, so a later retry is judged afresh.
- **A replay answers the entry as it is now and never moves it again**: retire, reinstate,
  then the first retire sent once more leaves the entry active.
- **Lock order**: a retirement takes `tenant_scopes('lists')`, its caller's `memberships` row
  `FOR SHARE`, then the entry, as every `'lists'` write does. No writer asks for
  `tenant_scopes('lists')` while it holds another contended lock, so no cycle passes through
  it. A roadmap write that newly chooses the entry holds it `FOR SHARE`: whichever commits
  first, the other waits, and the roadmap write is refused only when the entry was retired
  first. Accepted residual: a retirement waiting for a slow save, or for overlapping writes
  that newly choose the entry (each may take `FOR SHARE` while it waits), holds the lists
  scope, so other `'lists'` writes queue behind it until its `lock_timeout` (`503`).
- **Any tenant member may read retired categories and organisations**, with when each was
  retired, through `?includeRetired=true`; without it the list reads answer active entries
  alone. A roadmap's category and a snapshot's lists carry the same `retiredAt`. Accepted
  residual: a Viewer, or someone who joined since, sees entries that no roadmap they may read
  uses. The lists are small and Admin-curated, and retiring an entry is not a way to hide it.
  The public read says nothing of retirement.

### STY-281 amendments

From `STY-281`'s security review (2026-12-28). It adds to the interim redaction bullets in
_STY-184_, _STY-224_ and _STY-185 amendments_; the rest stands, and what `content:redact`
covers is unchanged.

- **An item's `change_summaries` values are readable by every active member**
  (_History_): `GET …/roadmaps/{roadmapId}/items/{itemId}/history` returns the `old_value` and
  `new_value` of the item's rows, so text withdrawn from the snapshots alone is still read
  there: on the edits that brought it in and took it out, and in the whole item of the save
  that added or removed it.
- **Until `content:redact` ships, the manual fix rewrites those rows as well**: each
  `old_value` and `new_value` of a `'roadmap_item'` row holding the withdrawn text, beside the
  stored snapshots, keeping the row and the shape of its value as _CHO-134 amendments_ keep a
  tag's. They are rewritten last: taking the text out of the draft itself records it, as
  the `old_value` of a new row. `forbid_immutable_history_mutation` refuses this to the
  application's roles, so it is an owner-level database fix, as one for `change_sets.note`
  is. Accepting that manual procedure, or shipping `content:redact`, still belongs before
  cut-over (`EPC-028`).

### STY-288 amendments

From `STY-288` (2026-12-29). It extends _STY-281 amendments_ to the product details; the rest
stands.

- **The product details' `change_summaries` values are readable by every active member too**
  (_History_): `GET …/roadmaps/{roadmapId}/product-details/history` returns the `old_value` and
  `new_value` of the roadmap's own rows for its title, status, product lead, vision, service
  description, family and category, and all of these from the row of the save that created it.
- **Until `content:redact` ships, the manual fix rewrites those rows as well**: each
  `old_value` and `new_value` of a `'roadmap'` row holding the withdrawn text, its `'added'`
  row's included, at the same point as an item's and likewise keeping the row and the shape of
  its value. A history can't be read once an `'added'` row lacks a field or its English title.

## Consequences

- One write path: every draft, list and access write opens a change set and ends in the
  commit function. It must stay the only path; a second one would write unrecorded
  changes.
- Snapshots are copies: storage grows with every save, small at this scale, and readers
  handle every snapshot schema version for as long as snapshots are kept.
- The editor's editing model changes before switch-over: pending edits in the browser
  (ADR-012) become a server scratch, a shared draft and publications, with permissions
  and assignments, in EPC-027. `RoadmapRepository` gains calls for them then; until
  then, EPC-024's stub repository fails unimplemented roadmap calls cleanly and EPC-027
  wires roadmaps through the scratch.
- Sheets-era rules leave as the API takes over: ADR-009, ADR-011, ADR-013 and ADR-014
  describe the spreadsheet, and ADR-012's pending edits, conflict detection and
  lost-answer settlement move to the API and database. Each is superseded, in whole or
  in part, by the ADR that switches the data source; until then they stand.
- History begins when the API holds the data: the import is each tenant's first batch of
  change sets, of kind `import`, by a system actor: its lists, its access, then one per
  roadmap; a final export of the spreadsheet is
  archived rather than its revision history imported.
- CHO-005 (Last updated in UTC) closed Won't do (owner, 2026-12-01, CHO-005 D1); see
  _CHO-005 amendments_ above for the settled `date` contract and UTC+14 write bound.
- STY-048 (removing a roadmap) is bound by Options 8 and 33: retired, never deleted, and
  reinstated from a retired view.
- Follow-on records: the API stack ADR (ADR-017); an identity ADR for Microsoft and
  Google sign-in (successor to ADR-003; ADR-018); an authorisation ADR (ADR-019) holding the permission
  catalogue, the shipped roles (Option 22) and who assigns leads (Options 16, 17);
  EPC-022 set the scratch's expiry (Option 24) and database harness; EPC-024 (`STY-103`)
  delivers the first schema and EPC-026 delivers the roadmap schema and expiry job.
  Infrastructure as code is EPC-023.
- The glossary gains the terms this introduces (tenant, assignment, scratch, draft,
  change set, snapshot, publication, retired), and
  `docs/operations/replacing-google-sheets.md` points here.

## Options (owner's choice marked ✅, 2026-11-20)

Grilling rounds 1–5 after the second review, and rounds 6–7 after the third.

1. **Who builds a snapshot** (round 1)
   - ✅ (a) The commit function, from the working tables.
   - (b) The API, passed in. Lost: nothing proves a snapshot matches the data.
2. **How list names reach a published roadmap** (round 1)
   - ✅ (a) Keys in snapshots; the public read joins the current lists. _A family
     renamed goes public at once on all its published roadmaps._
   - (b) Republish every affected roadmap. Lost: snapshots matching no working state,
     and conflicts for open editors.
   - (c) Names frozen until republished. Lost: ADR-013's "goes public at once".
3. **Where unpublished edits live** (rounds 1–4)
   - ✅ A private server scratch per person per roadmap (round 4: over browser storage,
     which leaves content on shared workstations, and memory); Save promotes it to one
     shared draft per roadmap as a change set (round 2: over a draft per person; round
     3: the owner's own model, over saving each confirmed edit, an explicit "Save draft"
     from the browser, and autosave); non-overlapping saves merge (round 2); "Save and
     publish" in one step (round 3); any assigned lead discards the draft (round 3).
   - Lost: pending edits in the browser, as today: no attribution between co-leads.
4. **How the public site reads** (round 1)
   - ✅ (a) Through the API.
   - (b) A read-only database role. (c) Static files exported on publish. Lost: a schema
     the public site depends on; an export pipeline.
5. **Tenants and the public site** (round 1)
   - ✅ (a) One public site, each tenant under its own address.
   - (b) A deployment per tenant. (c) Decided later.
6. **Organisations** (round 1)
   - ✅ (b) Each tenant keeps its own list.
   - (a) One shared list. Lost (owner's choice): each tenant's control of its list.
7. **Tags** (round 1)
   - ✅ (a) A tenant's tag list with English and Welsh names, referenced by items.
   - (b) Free text per item. (c) Free text now, a list later.
8. **Removing a roadmap** (round 1)
   - ✅ (a) Retired, never deleted; reinstatable.
   - (b) Deleted, history kept unlinked. (c) Deleted with its history.
9. **Redaction** (rounds 1–2)
   - ✅ (a) An audited procedure, run by a tenant admin.
   - (b) None. Lost: a route to remove personal data published in error.
10. **Item details** (rounds 3–4)
    - ✅ Free text per language, one line per detail, format-checked.
    - JSONB with a check function. Lost (owner's choice): line-by-line pairing, which
      nothing needs.
11. **Sign-in identities** (round 2) — ✅ one or more per person, linked explicitly;
    over matching by email, and one identity per person.
12. **Access** (round 2) — ✅ invited by a tenant admin; over by email domain.
13. **Edit rights** (round 2) — ✅ assigned roadmaps only; over any roadmap, as today.
14. **Positions** (round 3) — ✅ integers rewritten per placement; over gapped or
    fractional.
15. **List entries** (round 2) — ✅ retired, never deleted; over deleting when unused.
16. **Assigning leads** (round 3) — ✅ an admin, or an assigned lead adding co-leads.
    Recorded in the authorisation ADR (ADR-019).
17. **Adding a roadmap** (round 3) — ✅ any Product Lead, assigned to it. Recorded in the
    authorisation ADR (ADR-019).
18. **The public Product Lead field** (round 3) — ✅ free text, over derived from
    assignments.
19. **Permissions** (round 4) — ✅ a fixed catalogue bundled into tenant roles, not
    precluding direct grants to a person later (the owner's own answer).
20. **Where permissions are enforced** (round 4) — ✅ the API checks; the database
    isolates tenants.
21. **Creating tenants** (round 5) — ✅ platform operators; over self-service.
22. **The Product Lead role** (round 5) — ✅ `roadmaps:create` and `tags:edit`; every
    other permission is admin-only by default. Recorded in the authorisation ADR (ADR-019).
23. **Admins and roadmaps** (round 5) — ✅ admins edit every roadmap.
24. **Scratch expiry** (round 5) — ✅ 30 days, warned at 23. Recorded in EPC-022.
25. **The unit of a merge** (round 6) — ✅ a field, as ADR-012's conflicts are; over an
    item (more conflicts than today). Merged three-way, with a version per placement's
    order (round 7, as walked through).
26. **Sign-off** (round 7) — ✅ per change set, several per transaction, scope-checked;
    over one change set per transaction (a combined kind, a coarser history).
27. **Shared tables** (round 6) — ✅ RLS on people and identities, and a platform audit
    log; over API-only protection, and a person per tenant (which undoes linked
    identities across tenants).
28. **A save without a scratch** (round 7) — ✅ every save reads from a scratch; over
    edits in the request (a second save path, tested late).
29. **Scratch expiry job** (round 6) — ✅ a scheduled API job; over `pg_cron` (which
    cannot send the warning).
30. **"Save all"** (round 7) — ✅ change sets share a batch reference.
31. **Retired names** (round 6) — ✅ reserved, returned by reinstating; over freed.
32. **List and access revisions** (round 6) — ✅ separate, conflicting only on the same
    entry; over one shared revision.
33. **Retired roadmaps** (round 6) — ✅ seen and reinstated by their leads and admins;
    over admins only.
34. **Redaction checks and scope** (round 6) — ✅ the database checks the permission
    too; the marker replaces content everywhere it is held; over an API-only check, and
    history only.
35. **What ADR-015 holds** (round 6) — ✅ the schema's shape; the permission catalogue
    and roles move to the authorisation ADR (ADR-019), the expiry to EPC-022.

The technical set (round 3, the owner's walk-through of the second review's findings):
✅ a plain no-login schema owner; ✅ a replay matches key, tenant, person and request
hash; ✅ restore upgrades and flags retired entries rather than refusing; ✅ integer
positions (Option 14); details as text (Option 10).
