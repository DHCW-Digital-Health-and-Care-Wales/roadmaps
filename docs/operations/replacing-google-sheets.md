# Replacing Google Sheets with an HTTP API

Google Sheets is a temporary data source. The plan is a PostgreSQL-backed HTTP API
behind an `ApiRoadmapRepository`; the UI, hooks and routes do not change (ADR-002), except
the sign-in flow that ADR-018 reshapes (step 4). The port is `RoadmapRepository` in `apps/editor/src/domain/roadmap/roadmap-repository.ts`: read its
doc comments first, since they are the contract.

The database behind the API is decided by ADR-015: scoped by tenant, keeping every
version as change sets and snapshots, with a private scratch, a shared draft and
publications. EPC-022 built the foundation; EPC-024 to EPC-028 build the API and this
adapter incrementally (starting with sign-in and optional API mode in EPC-024, members
and invitations in EPC-025, then roadmaps in EPC-026 and EPC-027).

1. **Adapter.** Build on `apps/editor/src/infrastructure/roadmaps-api/`, which holds
   `toApiError` (a non-2xx answer as an `AppError`, by the envelope's code, mapped for
   every code the contract names, else by the status, ADR-017's amendments) and
   `createApiHttpClient` (STY-107): each call passes the caller's `signal` through, sends
   the signed-in person on a signed-in `POST`, maps a fetch failure to `network` and a
   success that breaks its schema to `invalid-response`, and refuses a path that would
   leave the route it names, so encode each segment built from an ID. Add:
   - a status or code for a write the API refuses because part of what it changes is
     locked to this account, though the account may change the rest: that is
     `protected` (STY-051). The Sheets client knows Google's by its message, as Google
     gives it no status of its own; an API that has no such lock never answers so;
   - the generated `zod/mini` schemas of `@roadmaps/api-types` for the responses, which
     only `infrastructure/` may import;
   - `ApiRoadmapRepository implements RoadmapRepository`:
     - `listRoadmaps` maps each roadmap to the domain's `Roadmap` (ADR-009), in the
       API's order, with ids that are URL-safe slugs;
     - `listRoadmapItems` returns one roadmap's items as `RoadmapItem`s (ADR-011), each
       naming its organisations by `organisationIds` (below), and saying by
       `hasWelshTags` whether it holds any Welsh for its tags, paired with the English or
       not: the editor changes no tags that have Welsh (STY-037); `hasWelshDetails`
       says the same of its details (STY-039), which are written as `detailsValue`
       holds them, a line each at the level it shows at;
     - `listOrganisations` returns the organisations table as `Organisation`s (`id`,
       `abbreviation` or `null`, `shortName` and `name`, each in English and Welsh, and a
       `national` column, true for All Wales and any other a tenant marks national), in any order: the screens sort them. Items link to it by
       `organisationIds` through a join table (ADR-014). Every id an item holds is in
       the list, so one the list doesn't hold never reaches `organisationIds`; the
       Sheets adapter keeps those a cell names as `unknownOrganisations`, which the API can
       leave empty. A list that can't be read rejects with an `AppError`, which a
       roadmap's page shows as its load failure;
     - `listFamilies` and `listCategories` return the family and category tables, in
       their order, as `Family` and `Category` (ADR-013); `listRoadmaps` links each
       roadmap to them by `familyId` and `categoryId`, taking the family's name and
       colour and the category's name. With keys, nothing is out of step:
       `outOfStep` and `familyNotListed` stay `false`, and a missing table is `null`
       only if the API can lack one;
     - `publishRoadmapChanges` writes one roadmap's changes all or nothing and refuses
       on a co-lead's change (ADR-012). `planRoadmapPublish` and `heldWrites`
       (`apps/editor/src/domain/roadmap/publish-plan.ts`) are the rules both current repositories
       share; reuse them unless the API enforces them itself. A chosen `familyId` or
       `categoryId` is resolved from the API's own tables, and an ID they don't hold,
       or one chosen while its table is missing, is rejected with `invalid-data`
       (STY-028). An item's chosen `organisationIds` replace its join rows as a set;
       the snapshot's `organisationIds` are the organisations table's ids, and the plan
       rejects any other with `unknown` (STY-034). A published move also puts the item
       last in its new placement: `listRoadmapItems` then returns it after every other
       item of that placement, and several moved into one in the order they were
       moved. The plan's `moves` say which items go where among the roadmap's items
       (`planItemMoves`, `movedItems` in `apps/editor/src/domain/roadmap/item-moves.ts`); an API
       that stores each item's position writes those positions in the same
       transaction as the placement, and needs no row to move (STY-051). A placement's
       pending order (`RoadmapChanges.orders`, STY-050) is published the same way:
       the plan settles it against the snapshot, reports a co-lead's change to the
       placement's items as an `OrderConflict` among the refusal's `conflicts`, and
       gives the order to write as `moves`, a new item that is not last with the item
       it goes `before`, and `PublishWrites.orders`, each reordered placement's items
       once written, by ID. An API that stores positions may write a reordered
       placement's from `orders` in place of its moves; `orders` names no other
       placement, so an item moved into one that was not reordered still goes last
       there, by `moves`, as above. `listRoadmapItems` then returns each placement's
       items in the order written. `heldWrites` judges a lost answer by those IDs, so
       the API's ids must be the ones the plan gave: an item's own, and a new item's
       the one it was added with. An item with no ID is found by what it held
       (`findOrderedItems`), which an API whose items always have ids never needs;
     - `addRoadmap` adds a roadmap and its empty list of items together or not at
       all, not published (STY-040). `planNewRoadmap` and `settleLostNewRoadmap`
       (`apps/editor/src/domain/roadmap/new-roadmap.ts`) are the rules both current repositories
       share; the short name is the roadmap's key, unique by its address
       (`shortNameAddress`), and `names` are whatever else the API keeps under a name
       (none, if roadmaps alone have one). The Sheets adapter copies a `Template` tab
       and rejects with `invalid-data` without a usable one; an API that needs no
       template never does. A lost answer is settled by something only that write
       made, such as a key the client chose, never by the short name or the values;
   - the stub `ApiRoadmapRepository`'s methods replaced, one by one, behind its export
     from the `index.ts` barrel. The existing ESLint rules already keep this folder
     away from React, TanStack and features.
2. **Tests.** The shared contract (`describeRoadmapRepositoryContract`,
   `apps/editor/src/domain/roadmap/testing/roadmap-repository-contract.ts`) holds the
   Sheets adapter and the in-memory repository (ADR-002 _CHO-079 amendments_).
   `ApiRoadmapRepository` is held at its HTTP boundary by stateless MSW tests
   (`api-roadmap-repository*.test.ts`), one
   answer per handler, and against the real API by the full-stack E2E suite (step 6);
   `api-error.test.ts` holds `toApiError`'s status and code mappings. No test copies the
   API's rules into a fake (ADR-006 _CHO-079 amendments_).
3. **Config.** The API shares the editor's origin in every environment (ADR-020), so the
   adapter calls relative `/api` paths and needs no API address setting. The build picks
   the data source: `VITE_DATA_SOURCE=api` in `apps/editor/src/app/config.ts`, with Sheets
   the default until the switch-over flips it. The sign-in providers are no build setting:
   the editor asks the API for them (`GET /api/v1/auth/providers`, STY-123), so one build
   serves every environment.
4. **Swap it in.** `composeApp` (`apps/editor/src/app/composition.ts`) already wires
   `ApiAuthClient` and, per tenant, `ApiRoadmapRepository` in API mode (STY-107,
   STY-117); the repository's `listRoadmaps`, `listFamilies`, `listCategories`,
   `listOrganisations`, `listRoadmapItems` and `matchRoadmapToLists` read the API, and its
   `addRoadmap`, `addFamily` and `changeFamily` write to it (STY-129, STY-133, STY-134,
   STY-138), as `publishRoadmapChanges` (STY-149) and `setRoadmapPublished`, with pending
   edits or without, do (STY-142, STY-150). Each roadmap's `canEdit` and `canPublish` are
   the API's answer, which the roadmap's page follows; a spreadsheet, with no roles,
   gives both to everyone (STY-139). The auth port holds no token, `signIn(provider)` posts the sign-in start
   and navigates to the address it returns, and the signed-in state comes from a "who am
   I" call. `ApiRoadmapRepository` has no stub method left (EPC-027): each calls the API
   through `createApiHttpClient`, which keeps the session in its `HttpOnly` cookie, so
   passes no token. ADR-018 also requires a state-changing request to name the person the editor believes is signed in. Whenever a tab holds a confirmed person, returning to focus, visibility or a back/forward-cache restore re-checks "who am I", and a confirmed sign-out, a different person or a removed URL tenant discards held forms unsent and drops that session's cached data (_Sessions_ and _The editor_; `STY-107` D10 & D13, `STY-109` S4 & D8–D10). In API mode the session warning (STY-017) and the reconnect flow (STY-057) already take the API's shape: "Stay signed in", and "Sign in again" in a new tab (STY-109). Owner-recorded DHCW cyber security sign-off of ADR-018's threat model (`STY-102`) gates any hosted deployment except the isolated fake-data `dev` (ADR-018 _EPC-023 amendments_) and the Google Workspace client or real data (Phase 1) and any hosted Entra registration, credential or issuer (Phase 2; ADR-018 _EPC-024 amendments_).
5. **Copy.** Some strings name the spreadsheet or Google Sheets, because that is what
   users must act on today. API mode's failure messages already send the reader to an
   admin: `useFailureMessages()` picks `errorsApi` and `roadmaps.writeFailureApi` there
   (DEF-046). Retiring Sheets folds those into `errors` and `roadmaps.writeFailure`, and
   deletes the strings only Sheets mode shows: search `apps/editor/src/i18n/locales/en.ts`
   for "spreadsheet" and "Google", and change `en.ts` and `cy.ts` together.
6. **E2E.** Add each journey the editor moves onto the API to the full-stack suite
   (`pnpm editor:test:e2e:full-stack`, CHO-061), which runs the API-mode build against the
   real API in CI, injecting a fault the API cannot produce on cue (a lost answer) around
   a real request with `page.route` and `route.fetch()`. API mode's faked suite
   (`pnpm editor:test:e2e:api`) and its `FakeApi` in `apps/editor/tests/e2e/api/fixtures/`
   (STY-109; the hermetic guard fails on any unfaked origin) stub only the session,
   sign-in and reads, for browser, clock, sign-in refusal and read-only states
   the real API cannot reach on cue (CHO-079). Retire the Sheets fake when it is no
   longer used.
7. **Deploy.** The API serves the editor's built files on the same origin as its
   endpoints (one Cloud Run service per environment, ADR-020), so the editor's endpoints send no CORS
   headers and the editor sends no `Authorization` header: the session cookie carries the
   sign-in (ADR-018). Any hosted API deployment (except the isolated fake-data `dev`,
   ADR-018 _EPC-023 amendments_) and the Google Workspace client wait for
   owner-recorded DHCW cyber security Phase 1 sign-off in the sign-off table of
   [docs/analysis/identity-threat-model.md](../analysis/identity-threat-model.md) §7 (and
   hosted Entra waits for Phase 2), and real data additionally waits for the custom
   domain and its load balancer and the edge rate limits (ADR-016, ADR-020). The
   independent penetration test comes before the deployed editor switches to the API
   (ADR-018).
   Import the live spreadsheet, into `pre-prod` (`STY-328`, with `STY-329`'s job) or at
   switch-over, only once a dry run (`apps/api/README.md`, _Import a
   spreadsheet_) reports no `text.invisible_character` warning (`CHO-080`):
   `roadmaps-import-sheets --tenant-slug <slug> --sheet-id <id> --dry-run --report-path <file>`.
   Each warning names a family's or tag's name holding a character that can't be seen,
   which the import would store but the API refuses from an editor, and a tag has no
   rename yet. The report file gives the cell's first 200 characters with the hidden one
   escaped, so one further on is not shown. Retype the name in the spreadsheet wherever
   it appears, then run the dry run again: it names only the first such tag in each
   cell. A `family.over_limit_additions_refused_until_raised` or `tag.over_limit_additions_refused_until_raised`
   warning does not stop the import, but nobody can add another until the limit in
   `apps/api/src/roadmaps_api/list_limits.py` is raised (`CHO-082`).
   Record the change in an ADR that amends ADR-002, then delete
   `apps/editor/src/infrastructure/google-sheets/` once nothing uses it.
