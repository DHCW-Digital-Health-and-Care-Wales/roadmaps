# Roadmap drafting and publishing — shared UX sample world

Shared sample data for the three linked API-mode drafting and publishing UX prototype
passes ([`docs/backlog/_archive/slices/roadmap-drafting-and-publishing.md`](../backlog/_archive/slices/roadmap-drafting-and-publishing.md)):

1. **Pass 1 — [`scratch-and-draft-save-ux-analysis`](scratch-and-draft-save-ux-analysis.md)** (`STY-186`, `STY-198`, `STY-187`, `STY-228`, `STY-217`): `RoadmapDetailPage` live private server scratch, Save to shared draft, secondary Save-and-publish, co-lead conflict review and quiet detail header status cue.
2. **Pass 2 — `snapshots-and-publication-ux-analysis`** (`STY-229`, `STY-188`, `STY-218`): browse all snapshots or published versions, read a saved version, publish it or unpublish the roadmap.
3. **Pass 3 — `draft-and-scratch-navigation-cues-ux-analysis`**: roadmap cards (`STY-189`), then navigation cues, count and filter (`STY-219`) across reloads.

Every later pass only adds to this sheet; every state, revision and count below stays true
across all three passes.

## Date and tenant

- **Today**: Monday **14 December 2026** (`14 Rhagfyr 2026`), morning session `09:30`–`10:15` GMT. No date shown anywhere is after today.
- **Tenant**: **Digital Health and Care Wales** (slug `dhcw`; Welsh: **Iechyd a Gofal Digidol Cymru**).

## Cast (people)

Extends the DHCW cast from [Members, invitations and roadmap assignments UX analysis](members-and-assignments-ux-analysis.md) and [Assigned-roadmaps visibility UX analysis](assigned-roadmaps-visibility-ux-analysis.md):

| Person             | Role         | Permissions relevant here                                                                                                    | Assigned roadmaps (active)                                                                                     |
| ------------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Carys Evans**    | Product lead | `roadmaps:create`, `roadmaps:edit`, `roadmaps:publish`, `tags:edit`                                                          | 3 (`NHS Wales App`, `Patient messaging`, `Shared care record`)                                                 |
| **Rhys Pritchard** | Product lead | `roadmaps:create`, `roadmaps:edit`, `roadmaps:publish`, `tags:edit`                                                          | 4 (`NHS Wales App` [co-lead with Carys], `Cancer informatics`, `Electronic prescribing`, `Radiology requests`) |
| **Dafydd Owen**    | Product lead | `roadmaps:create`, `roadmaps:edit`, `roadmaps:publish`, `tags:edit`                                                          | 3 (`Appointment booking`, `Hospital discharge summaries`, `Welsh Clinical Portal`)                             |
| **Nia Williams**   | Product lead | `roadmaps:create`, `roadmaps:edit`, `roadmaps:publish`, `tags:edit`                                                          | 0                                                                                                              |
| **Gareth Davies**  | Admin        | `roadmaps:edit-any`, `roadmaps:publish`, `assignments:manage`, `members:manage`, `lists:edit`, `tags:edit`, `content:redact` | 0 (edits every roadmap without an assignment)                                                                  |
| **Huw Owen**       | Viewer       | Read-only (`[]`)                                                                                                             | 0                                                                                                              |

## The 12 active roadmaps (baseline moment: `09:30`, 14 December 2026)

All 12 active roadmaps across four product families plus `No product family` match the
established cast of `assigned-roadmaps-visibility-ux-analysis.md`. Prototype family
swatches use `globals.css` semantic tokens (`--link-hover`, `--status-success-border`,
`--link`, `--destructive`, `--border`) so prototype stylesheets carry zero colour literals.

| Family (`en` / `cy`)                                         | Roadmap (`en` / `cy`)                            | Status label | Public product lead (free text) | Assigned leads              | Last updated     | Latest snapshot | Active publication                                         | `hasUnpublishedChanges`     | Carys `hasScratch`                    | Notes / planted cases                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------ | ------------ | ------------------------------- | --------------------------- | ---------------- | --------------- | ---------------------------------------------------------- | --------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Citizen Services** / _Gwasanaethau Dinasyddion_            | **Appointment booking**                          | Beta         | Outpatients programme           | Dafydd Owen                 | 9 December 2026  | `rev 4`         | `rev 4` (9 December 2026)                                  | `false`                     | `false`                               | Published & up to date                                                                                        |
| **Citizen Services** / _Gwasanaethau Dinasyddion_            | **NHS Wales App** / _Ap GIG Cymru_               | Live         | Citizen Services team           | Carys Evans, Rhys Pritchard | 10 December 2026 | `rev 4`         | `rev 4` (published 10 December 2026 in change set `rev 5`) | `false` → `true` at `09:35` | `true` (4 edits) → `false` at `09:35` | Primary focus roadmap for Passes 1 & 2; planted mismatch between public lead & assigned leads; co-led by Rhys |
| **Citizen Services** / _Gwasanaethau Dinasyddion_            | **Patient messaging** / _Negeseuon cleifion_     | Beta         | Citizen Services team           | Carys Evans                 | 8 December 2026  | `rev 2`         | `null` (Not published)                                     | `false`                     | `false`                               | Never published (`publication: null`), assigned to Carys; clean Not-published showcase                        |
| **Data & Analytics** / _Data a Dadansoddeg_                  | **Cancer informatics**                           | Live         | Cancer data team                | Rhys Pritchard              | 2 December 2026  | `rev 4`         | `rev 4` (2 December 2026)                                  | `false`                     | `false`                               | Published & up to date                                                                                        |
| **Data & Analytics** / _Data a Dadansoddeg_                  | **National Data Resource**                       | Live         | NDR architecture                | None (0 leads)              | 11 December 2026 | `rev 4`         | `rev 2` (25 November 2026)                                 | `true`                      | `false`                               | 0 assigned leads; Admin Gareth saved draft `rev 4` ahead of published `rev 2`                                 |
| **Medicines & Diagnostics** / _Meddyginiaethau a Diagnosteg_ | **Electronic prescribing**                       | Live         | ePMA team                       | Rhys Pritchard              | 13 December 2026 | `rev 7`         | `rev 5` (1 December 2026)                                  | `true`                      | `false`                               | **Owner-only RLS test**: Rhys holds a private scratch here; invisible to Carys, Gareth & Huw                  |
| **Medicines & Diagnostics** / _Meddyginiaethau a Diagnosteg_ | **Pathology results**                            | Beta         | Diagnostics programme           | None (0 leads)              | 27 November 2026 | `rev 2`         | `rev 2` (27 November 2026)                                 | `false`                     | `false`                               | Published & up to date, 0 assigned leads                                                                      |
| **Medicines & Diagnostics** / _Meddyginiaethau a Diagnosteg_ | **Radiology requests**                           | Discovery    | Diagnostics programme           | Rhys Pritchard              | 4 December 2026  | `rev 2`         | `rev 2` (4 December 2026)                                  | `false`                     | `false`                               | Published & up to date                                                                                        |
| **Single Record** / _Cofnod Sengl_                           | **Community nursing notes**                      | Discovery    | Community Services              | None (0 leads)              | 20 November 2026 | `rev 2`         | `rev 2` (20 November 2026)                                 | `false`                     | `false`                               | Published & up to date, 0 assigned leads                                                                      |
| **Single Record** / _Cofnod Sengl_                           | **Hospital discharge summaries**                 | Live         | Secondary care team             | Dafydd Owen                 | 3 December 2026  | `rev 6`         | `rev 6` (3 December 2026)                                  | `false`                     | `false`                               | Published & up to date                                                                                        |
| **Single Record** / _Cofnod Sengl_                           | **Shared care record** / _Cofnod gofal a rennir_ | Live         | Single Record team              | Carys Evans                 | 12 December 2026 | `rev 5`         | `rev 3` (2 December 2026)                                  | `true`                      | `true` (1 edit)                       | **Combined-state case**: BOTH unpublished shared-draft changes AND Carys's private scratch                    |
| **No product family**                                        | **Welsh Clinical Portal**                        | Live         | Clinical portal team            | Dafydd Owen                 | 1 December 2026  | `rev 2`         | `null` (Not published)                                     | `false`                     | `false`                               | Never published, unassigned to Carys                                                                          |

### Derived tenant counts

| Count                                                         | At `09:30` (before Carys saves `NHS Wales App`)                                  | At `09:35` (after Carys saves `NHS Wales App` to shared draft) |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Total active roadmaps                                         | **12**                                                                           | **12**                                                         |
| Not published (`publication === null`)                        | **2** (`Patient messaging`, `Welsh Clinical Portal`)                             | **2** (`Patient messaging`, `Welsh Clinical Portal`)           |
| Published & up to date (`!hasUnpublishedChanges`)             | **7** (includes `NHS Wales App`)                                                 | **6** (`NHS Wales App` moved to draft ahead)                   |
| Published with unpublished shared-draft changes               | **3** (`National Data Resource`, `Electronic prescribing`, `Shared care record`) | **4** (+ `NHS Wales App`)                                      |
| Roadmaps with **Carys's** private scratch (`hasScratch`)      | **2** (`NHS Wales App`, `Shared care record`)                                    | **1** (`Shared care record`)                                   |
| Roadmaps with **Rhys's** private scratch (hidden from others) | **1** (`Electronic prescribing`)                                                 | **1** (`Electronic prescribing`)                               |
| Roadmaps with **Gareth's** or **Huw's** private scratch       | **0**                                                                            | **0**                                                          |

> **Pass 1 sidebar note (`STY-186` / `STY-187` before `STY-219`)**: Pass 1 keeps the shipped
> `RoadmapNavigation` sidebar unchanged (Pass 3 owns server-backed `hasScratch` and
> `hasUnpublishedChanges` sidebar cues). In Pass 1's desktop frames on `NHS Wales App` at
> `09:30`, Carys's active tab holds edits on `NHS Wales App` alone, so the shipped sidebar
> displays `1 roadmap has unpublished changes` (yellow dot on `NHS Wales App`).

## Primary focus roadmap: `NHS Wales App` (`nhs-wales-app`)

- **Family**: Citizen Services (_Gwasanaethau Dinasyddion_)
- **Category**: Public Health & Apps (_Iechyd y Cyhoedd ac Apiau_)
- **Status label**: `Live` (_Byw_)
- **Public product lead**: `Citizen Services team`
- **Assigned leads**: `Carys Evans` and `Rhys Pritchard`
- **Last updated**: `10 December 2026` (changes to `14 December 2026` when Carys ticks `"Mark as updated today"` at `09:35`)
- **Vision**: `"Everyone in Wales can manage their health and care from their phone."`
- **Service description**: `"The national app for GP bookings, repeat prescriptions, hospital reminders and health records."`

### Stored snapshots on `NHS Wales App` (supports Pass 1 & Pass 2)

Revision numbers carry realistic gaps because `'publish'` and `'unpublish'` change sets
increment `roadmaps.revision` without inserting a `snapshots` row (`STY-184` D2, `STY-188` D2).

| Snapshot revision | Kind      | Local time in Wales  | Author           | Save note                                                                          | Status at `09:30`      | Status at `09:35` (after Save to shared draft) |
| ----------------- | --------- | -------------------- | ---------------- | ---------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------- |
| `rev 6`           | `save`    | `14 Dec 2026, 09:35` | Carys Evans      | `"Clarified outpatient reminders and prescription outcomes ahead of comms review"` | _(does not exist yet)_ | **Latest draft**                               |
| _(rev 5)_         | _publish_ | _10 Dec 2026, 11:12_ | _Carys Evans_    | _(no snapshot stored)_                                                             | _pins `rev 4`_         | _pins `rev 4`_                                 |
| `rev 4`           | `save`    | `10 Dec 2026, 11:05` | Carys Evans      | `"Updated winter GP booking outcomes and accessibility tags"`                      | **Published & Latest** | **Published**                                  |
| _(rev 3)_         | _publish_ | _18 Nov 2026, 14:30_ | _Rhys Pritchard_ | _(no snapshot stored)_                                                             | _ended by `rev 5`_     | _ended by `rev 5`_                             |
| `rev 2`           | `save`    | `18 Nov 2026, 14:20` | Rhys Pritchard   | `"Added autumn prescription tracking items"`                                       | Earlier snapshot       | Earlier snapshot                               |
| `rev 1`           | `create`  | `14 Oct 2026, 10:15` | Carys Evans      | _(none)_                                                                           | Initial snapshot       | Initial snapshot                               |

### Items on `NHS Wales App` (9 items across 6 placements, 0 unplaced)

Placement counts: **Recently delivered** `1`, **Now** `3`, **Next** `2`, **Later** `2`,
**Delivered this year** `1`, **Not doing** `0`.

| Placement           | Pos | Item title                             | Phase     | Shared draft (`rev 4`) fields                                                                                                                                                                                                              | Carys's private scratch (`09:30`–`09:32`)                                                                                                                                                                                                                                     |
| ------------------- | --- | -------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recently delivered  | 1   | **Order repeat prescriptions**         | Live      | Description: _"Request repeat medicines from your GP practice without calling."_ Tags: `Accessibility`, `Patients`. Organisations: `All Wales`.                                                                                            | _(unchanged)_                                                                                                                                                                                                                                                                 |
| Now                 | 1   | **Hospital appointment reminders**     | Beta      | Description: _"Send notifications before outpatient clinic appointments."_ Expected outcome: _"Fewer missed hospital appointments and earlier cancellations."_ Tags: `Patients`. Organisations: `Cardiff and Vale`, `Betsi Cadwaladr`.     | **Changed** (2 fields): Description → _"Send SMS and app notifications 7 days and 24 hours before outpatient appointments."_ Tags → `Patients`, **`Outpatients`** _(newly typed private tag in `payload.newTags`, not yet in tenant tag list — planted alongside `Patients`)_ |
| Now                 | 2   | **View GP health record**              | Beta      | Description: _"Read allergies, current medicines and test results recorded by your GP."_ Tags: `Data sharing`, `Patients`. Organisations: `All Wales`.                                                                                     | _(unchanged at `09:30`; edited by Carys on Tab B in the `09:34` stale-tab branch)_                                                                                                                                                                                            |
| Now                 | 3   | **Book GP appointments**               | Live      | Description: _"See and book available appointments at your GP practice online."_ Expected outcome: _"Patients book routine slots without waiting in morning phone queues."_ Tags: `Accessibility`, `Patients`. Organisations: `All Wales`. | _(unchanged)_                                                                                                                                                                                                                                                                 |
| Next                | 1   | **Repeat prescription status updates** | Discovery | Description: _"Show when a repeat request has been approved and sent to a pharmacy."_ Expected outcome: _"Patients know when medicines are ready."_ Tags: `Patients`. Organisations: `All Wales`.                                          | **Changed** (2 fields): Phase → **`Beta`**. Expected outcome → _"Patients can see when their pharmacy has dispensed a repeat prescription without calling the GP practice."_                                                                                                  |
| Next                | 2   | **Proxy access for carers**            | Discovery | Description: _"Let an approved carer manage appointments and prescriptions on a patient's behalf."_ Tags: `Accessibility`, `Carers`. Organisations: `All Wales`.                                                                           | _(unchanged)_                                                                                                                                                                                                                                                                 |
| Later               | 1   | **Child immunisation record**          | Discovery | Description: _"Show a child's routine NHS vaccinations in one timeline."_ Tags: `Patients`. Organisations: `All Wales`.                                                                                                                    | _(unchanged)_                                                                                                                                                                                                                                                                 |
| Later               | 2   | **Hospital letters in Welsh**          | Discovery | Description: _"Deliver digital clinic letters in Welsh and English."_ Tags: `Accessibility`, `Welsh language`. Organisations: `All Wales`.                                                                                                 | _(unchanged)_                                                                                                                                                                                                                                                                 |
| Delivered this year | 1   | **NHS login sign-in**                  | Live      | Description: _"Sign in securely with one NHS Wales account."_ Tags: `Cyber security`. Organisations: `All Wales`.                                                                                                                          | _(unchanged)_                                                                                                                                                                                                                                                                 |

- **Count of Carys's private edits at `09:30`–`09:32`**: **4 private edits** (4 edited fields across 2 items — `Hospital appointment reminders` [Description, Tags] in **Now**, `Repeat prescription status updates` [Phase, Expected outcome] in **Next** — matching shipped `countChanges()` in `apps/editor/src/features/roadmaps/editing/pending-changes.ts`). On Tab B (`09:34` stale-tab branch), an unsaved edit to `View GP health record` (Description) brings the count to **5 private edits**. Placements marked with a pending dot: **Now** and **Next**.

## Secondary focus roadmap: `Patient messaging` (`patient-messaging`)

- **Family**: Citizen Services
- **Category**: Public Health & Apps
- **Status label**: `Beta`
- **Public product lead**: `Citizen Services team`
- **Assigned leads**: `Carys Evans`
- **Last updated**: `8 December 2026`
- **Publication state**: **Not published** (`publication: null`, `latestSnapshot: rev 2`, `hasUnpublishedChanges: false`, `hasScratch: false`).
- **Items (3 items)**: **Now** `2` (`Appointment confirmation alerts` [tags: `Patients`, `Accessibility`], `Clinic cancellation notices` [tags: `Patients`]), **Next** `1` (`Two-way pre-clinic questionnaire`), **Recently delivered** `0`, **Later** `0`, **Delivered this year** `0`, **Not doing** `0`. _(Uses existing tenant tags only so `Outpatients` stays strictly uncreated in the tenant tag list until Carys saves `NHS Wales App` at `09:35`.)_

## Named moments and branch scenarios (Pass 1)

| Moment / branch                      | Time    | Actor / Reader             | Exact state shown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | ------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Published & up to date (`09:30`)** | `09:30` | Rhys Pritchard (Co-lead)   | Opens `NHS Wales App` before Carys saves; sees `Published · 10 December 2026 · No unpublished draft changes` and zero private edits (proving owner-only RLS hides Carys's private scratch from her co-lead).                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Hydrated / synced**                | `09:32` | Carys Evans (Product lead) | Opens `NHS Wales App` after editing on her laptop yesterday (or after confirming an edit); 4 private edits across 2 items synced to server (`Saved privately · 09:32`), `Outpatients` private tag shown on card.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Sync failed**                      | `09:33` | Carys Evans (Product lead) | Network drops while saving a follow-up rewording of `Description` on `Hospital appointment reminders` (still `4 private edits` total, `1 edit not saved` since `09:32`); whole-payload `PUT …/scratch` fails; local edits preserved, explicit **Retry** offered; background queue paused (no unattended retry loop).                                                                                                                                                                                                                                                                                                                    |
| **Stale second tab (`409`)**         | `09:34` | Carys Evans (Product lead) | Office desktop (Tab B) edits `View GP health record` (`Description`, bringing Tab B to `5 private edits`) after laptop (Tab A) synced a newer scratch at `09:32`; `PUT …/scratch` returns `409 scratch.version_conflict`, `GET …/scratch` confirms newer scratch exists; editing, auto-save and `Discard` pause (`aria-disabled`) and offer **Load latest** (refresh-only, dropping Tab B's unsaved edit to `View GP health record`). _(Sub-case noted in analysis: if `GET …/scratch` returns `null`, copy explains the edits were already saved or discarded in another tab and offers **Load latest** to refresh the shared draft.)_ |
| **Unreadable scratch (`409`)**       | `09:34` | Carys Evans (Product lead) | Opening a roadmap whose stored server scratch fails schema validation (`409 scratch.unreadable`, `STY-183` D3) shows the shared draft with edit controls held and offers explicit **Discard private edits** (`DELETE …/scratch`) to start fresh.                                                                                                                                                                                                                                                                                                                                                                                        |
| **Mid-edit `403` access loss**       | `09:34` | Carys Evans (Product lead) | Admin Gareth Davies ends Carys's assignment to `NHS Wales App` in another session (which immediately deletes her saved server scratch per `ADR-015` _STY-166 amendments_); Carys's next `PUT …/scratch` gets `403 authz.forbidden`; sync stops, page switches to `View only — led by Rhys Pritchard…`, alert states plainly that her saved private edits were deleted when her access ended and remaining edits exist only in this tab, tab-close warning stays active, and **Discard** clears the tab only (no server `DELETE`).                                                                                                       |
| **Discard confirmation**             | `09:34` | Carys Evans (Product lead) | Carys selects **Discard**; dialog confirms deleting all 4 private edits on `NHS Wales App` across browsers and devices without changing the shared draft.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Save to shared draft**             | `09:35` | Carys Evans (Product lead) | Carys saves her 4 private edits (across 2 items) with optional note `"Clarified outpatient reminders and prescription outcomes ahead of comms review"` (`78 / 1,000 characters`) and `Mark as updated today` ticked (updating `Last updated` to `14 December 2026`); calls `POST …/save` (`republishIfPublished: false`), creating `rev 6` while public site stays on `rev 4` (`10 December 2026`).                                                                                                                                                                                                                                     |
| **Secondary Save & publish**         | `09:35` | Carys Evans (Product lead) | Carys (`canPublish: true`) chooses the secondary **Save and publish** shortcut; confirmation keeps the inline optional note (with counter and tenant-visibility hint) and ticked `Mark as updated today`, and warns explicitly that it saves her private edits together with any changes co-leads have already saved to the shared draft and publishes that version (`POST …/save-and-publish`).                                                                                                                                                                                                                                        |
| **Co-lead conflict (`409`)**         | `09:36` | Carys Evans (Product lead) | Co-lead Rhys Pritchard saved an overlapping edit to `Hospital appointment reminders` → **Description** (`"Send reminders 5 days before hospital clinic appointments."`) into the shared draft first (making `hasUnpublishedChanges: true`); `POST …/save` returns `409 roadmap.conflict`, opening `ConflictReviewDialog` framed around `"Current shared draft"` vs `"Your private edit"` while preserving Carys's note and date choice.                                                                                                                                                                                                 |
| **Draft ahead (Editor)**             | `09:35` | Carys Evans (Product lead) | After saving `rev 6` to the shared draft, `NHS Wales App` has 0 private edits, `Last updated: 14 December 2026`, `latestSnapshot: rev 6`, `publication: rev 4` (`10 December 2026`), `hasUnpublishedChanges: true`. Header shows calm draft-ahead cue.                                                                                                                                                                                                                                                                                                                                                                                  |
| **Draft ahead (Viewer)**             | `09:40` | Huw Owen (Viewer)          | Arrives via a shared link to `NHS Wales App` (`viewer.md` V2/V3); sees the unmistakable draft-ahead cue (`Shared draft` ahead of `10 December 2026` published version), `View only — led by Carys Evans and Rhys Pritchard. Ask an admin if you need edit access.`, `Refresh` alone, and zero edit/publish/scratch controls.                                                                                                                                                                                                                                                                                                            |
| **Not published**                    | `09:45` | Carys Evans (Product lead) | Opens `Patient messaging` (`publication: null`, `hasScratch: false`); sees `Not published` header state with `Publish roadmap` button (`canPublish`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Rules settled for drawing (asked in `_Decisions needed_` where still open)

1. **Private edit count**: uses shipped `countChanges()` (`apps/editor/src/features/roadmaps/editing/pending-changes.ts`) without changing Sheets mode — counting each edited field on each item, each roadmap field, each new item, each reordered placement and each removal. Carys's edits to 2 items (Description + Tags on `Hospital appointment reminders`; Phase + Expected outcome on `Repeat prescription status updates`) therefore count as **`4 private edits`** (and **`5 private edits`** on Tab B in the stale-tab branch).
2. **Zero-edit cleanup**: undoing the last private edit automatically deletes the server scratch and hides the foot bar (settled in `STY-186` D5).
3. **Private-edit phrasing**: UI copy speaks plain English (`private edits`, `saved privately`, `Discard your private edits`), keeping **Scratch** as the internal domain/API glossary term (`STY-186` D3, `STY-187` D3).
4. **Initial scratch-load network failure**: if `GET …/scratch` fails with a retryable network/5xx error (not `409 scratch.unreadable`), edits are held with a retryable alert until `GET …/scratch` succeeds, preventing a fresh tab from clobbering an existing server scratch.
5. **Welsh width checks**: reuse `apps/editor/src/i18n/locales/cy.ts` strings verbatim and mark every new Pass 1 Welsh string clearly as **draft Welsh** (listed below).

## Welsh strings used in Pass 1 width checks (`2A5`, `3A5`)

- **Reused verbatim from `apps/editor/src/i18n/locales/cy.ts`**: `Iechyd a Gofal Digidol Cymru`, `Golygydd Mapiau Trywydd`, `Mapiau Trywydd`, `Mae hwn yn wasanaeth newydd. Bydd eich adborth yn ein helpu i'w wella.`, `Sefydliad`, `Chwilio`, `Plygu'r llywio`, `Dewislen`, `Cyfrif, {{name}}`, `Pob map trywydd`, `Cau pob un`, `Dim teulu cynnyrch`, `Teuluoedd, categorïau a sefydliadau`, `Aelodau`, `Ychwanegu eitem`, `Mwy`, `Adnewyddu`, `Manylion y cynnyrch`, `Arweinwyr penodedig:`, `Gweld yn unig`, `Heb ei gyhoeddi`, `Wedi newid`, `Beth sy'n newid`, `Nodi ei fod wedi'i ddiweddaru heddiw`, `Canslo`, `Gwaredu`, `Statws:`, `Diweddarwyd …`, `Cardiau`, `Cryno`, `Neidio i`, `Nawr`, `Nesaf`, `Hwyrach`.
- **Draft Welsh (requires fluent Welsh review before launch, `ADR-008`)**: `4 golygiad preifat`, `Cadwyd yn breifat · 09:32`, `Cadw i'r drafft a rennir`, `Cadw i'r drafft a rennir?`, `Bydd eich 4 golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar 10 Rhagfyr 2026.`, `Nodyn ar gyfer hanes fersiynau (dewisol)`, `95 / 1,000 o nodau`, `Gall pawb yn Iechyd a Gofal Digidol Cymru, gan gynnwys Gwylwyr, ddarllen y nodyn hwn.`, `Yn barod i gyhoeddi nawr?`, `Cadw a chyhoeddi…`, `Cyhoeddwyd · 10 Rhagfyr 2026 · Dim newidiadau drafft heb eu cyhoeddi.`, `Newidiadau drafft heb eu cyhoeddi`, `Rydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar 10 Rhagfyr 2026.`

## Pass 2 · Inspecting and publishing saved versions

[Pass 2 review](snapshots-and-publication-ux-analysis.md) starts from the version
Carys saved at 09:35. All displayed times are local to Wales, including 10:15 BST
on 14 October. The four dates in the NHS Wales App history are **save times**.
On 10 December Carys saved at 11:05 and published at 11:12. On 14 December she
saves at 09:35 without publishing. A link always identifies one saved version, even
if its Published marker moves.

### What is in each version

- **NHS Wales App, 14 October, 10:15** (rev 1). Carys created the roadmap with its
  title, short name, family, category and public product lead. No items, status label,
  last updated date, vision, service description or note yet.
- **18 November, 14:20** (rev 2). Same nine items in the same positions as rev 4
  above. The roadmap was last updated on 18 November. The expected outcome for
  **Book GP appointments** was “Patients can book an appointment outside practice
  hours.” The only tag on that item and **Order repeat prescriptions** was
  `Patients`. Other fields match rev 4.
- **10 December, 11:05** (rev 4) and **14 December, 09:35** (rev 6). Use the table
  above, applying exactly the four edits and new last updated date to rev 6. Each
  has nine public items. An omitted field on an item is empty.
- **Patient messaging** was imported by the system on 1 December at 08:00 (rev 1,
  no note, last updated 1 December, the two Now items below). Carys added the Next
  item on 8 December at 15:10 (rev 2, note “Added a questionnaire for upcoming
  appointments”, last updated 8 December). Both have the product facts above and
  no vision or service description. Patient messaging is still unpublished at 09:45.

| Patient messaging in saved order          | Description                                             | Expected outcome                                                 | Phase     | Tags                    | Organisations |
| ----------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------- | --------- | ----------------------- | ------------- |
| Now 1 · Appointment confirmation alerts   | Send a message when a clinic books an appointment.      | Patients can check the date and time without phoning the clinic. | Beta      | Accessibility, Patients | All Wales     |
| Now 2 · Clinic cancellation notices       | Tell patients when a clinic cancels their appointment.  | Patients can avoid an unnecessary journey.                       | Beta      | Patients                | All Wales     |
| Next 1 · Two-way pre-clinic questionnaire | Ask patients what support they need before their visit. | Clinics can arrange support in advance.                          | Discovery | None                    | All Wales     |

### Separate branches after the save

Each row starts afresh from 09:35 unless it names another branch. The 12 roadmaps
stay active. Counts are **not published / matching / draft ahead**. Only the active
tab's edits affect the existing sidebar. The private edits on Shared care record and
Electronic prescribing stay in other tabs throughout.

| Branch            | NHS Wales App state or action                                                                                                                                                                                                                                                            | Latest / published | Counts    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------- |
| Review            | Huw follows a link at 09:40. At 09:41 Nia opens the empty October version while December is still published. Gareth can also inspect and publish. The first page contains both December versions. Loading older snapshots adds November and October.                                     | 6 / 4              | 2 / 6 / 4 |
| Private work      | At 09:48 Carys changes the description of Hospital appointment reminders to “Send app reminders a week before an appointment.” One field saved privately. In the failed-sync alternative the same change exists only in this tab. Carys has edits on two roadmaps, only one in this tab. | 6 / 4              | 2 / 6 / 4 |
| Publish earlier   | From private work, Carys publishes the November version at 09:50 (change set 7). Her edit stays private. Nia opens the old December link at 09:52 and sees the same content, now an earlier version.                                                                                     | 6 / 2              | 2 / 6 / 4 |
| Publish latest    | At 09:50 Carys publishes the version she saved at 09:35 (change set 7). Gareth checks history after publication. In the race alternative Rhys publishes it first while Carys is confirming November against rev 4. Her request fails and the editor reads the new publication.           | 6 / 6              | 2 / 7 / 3 |
| Unpublish         | Gareth takes the roadmap off the public site at 09:50 (change set 7). All four snapshots remain.                                                                                                                                                                                         | 6 / none           | 3 / 6 / 3 |
| Lost access       | From private work, Gareth removes Carys's assignment. Rhys is the remaining lead. Carys retains the local edit for review only, loses her saved private copy and has two assignments left.                                                                                               | 6 / 4              | 2 / 6 / 4 |
| First publication | Carys considers publishing Patient messaging at 09:45. Its three items are in rev 2 and it stays unpublished until she confirms. NHS Wales App is unchanged.                                                                                                                             | 6 / 4              | 2 / 6 / 4 |

Loading, failed reads, an unavailable link, an unreadable payload, an expired session
and a lost answer are independent alternatives. None establishes a new publication.
An unreadable October payload replaces the readable one only in that failure example.
Carys also considers unpublishing, once with no private edit (`2A6`–`2A7`) and once
from Private work with her 09:48 edit (`2B5`). Both dialogs precede confirmation,
so December is still published and the counts remain 2 / 6 / 4.

In the alternative unpublish conflict, Gareth acts first while Carys is confirming
November against the December publication. The result is the Unpublish row. In the
expired-session frame Carys is checking November with her private edit still held.

The empty roadmap is a real creation snapshot. A valid active roadmap always has a
latest snapshot. The two-row page size exercises pagination on a short history. The
review asks about that choice and the proposed labels and actions.

## Pass 3 · Finding changes

The [navigation frames](draft-and-scratch-navigation-cues-ux-analysis.md) use the
same Monday and branches. The sidebar still counts **roadmaps** once each. It now
includes shared draft changes and private edits saved in another tab and read
back, as well as edits in this tab. The list heading still counts all 12 and the two
not published. Carys has three assignments, one not published.

| Reader and moment                            | Unpublished draft changes | Own private edits | Both | Navigation total |
| -------------------------------------------- | ------------------------- | ----------------- | ---- | ---------------- |
| Carys at 09:30, after reload                 | 3                         | 2                 | 1    | 4                |
| Carys with a local edit to Patient messaging | 3                         | 3                 | 1    | 5                |
| Carys after saving at 09:35                  | 4                         | 1                 | 1    | 4                |
| Huw after the 09:35 save                     | 4                         | 0                 | 0    | 4                |
| Carys after Publish earlier                  | 4                         | 2                 | 2    | 4                |
| Huw at 09:30 or Gareth after Publish latest  | 3                         | 0                 | 0    | 3                |

The three shared rows at 09:30 are National Data Resource, Electronic prescribing and
Shared care record. Only the last has Carys's edits. The fourth row for Carys is
NHS Wales App: private only, then shared only after the 09:35 save (card screen 3),
then both on the November publication branch (card screen 2). Both screens show
**Unpublished draft changes**. Rhys's private work does not affect any of these readers.

In the independent local-edit example, start at 09:30. Carys changes the description
of Clinic cancellation notices to “Tell patients straight away when a clinic cancels
their appointment.” This field is in her tab only. Patient messaging stays at
revision 2, not published. Sync keeps the count at five; discard returns it to four.

For the list, Shared care record has the description “Health and care teams can
see the same record when they care for someone.” Only this card and
[NHS Wales App](#primary-focus-roadmap-nhs-wales-app-nhs-wales-app) show a summary. Only NHS Wales App and
Patient messaging show a category. Where Welsh content is absent, use the English
text. The service description and product stage are not publication indicators.
