# Snapshots and publication — UX analysis

**14–15 December 2026 · Pass 2 · Design settled · Base `79c3898b`**

[Open the selected desktop and phone design, F · Framed paper](snapshots-and-publication-ux-analysis/read-only-framed-paper-prototypes.html),
[compare the five original phone treatments](snapshots-and-publication-ux-analysis/read-only-versions-phone-prototypes.html)
or [open the original desktop and phone frames](snapshots-and-publication-ux-analysis/snapshots-and-publication-ux-prototypes.html).
All three pages have working review bars and zoom. The editor screens are static.
On the original page each code identifies a pair of frames at 1280 and 375 px.
**M** means phone and **D** means desktop.

**How should a member find the exact roadmap discussed at a meeting, and how should
a lead choose which version the public site will show?** This covers one active
roadmap at a time in API mode for [STY-229](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-229-open-a-shareable-read-only-roadmap-snapshot.md),
[STY-188](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md)
and [STY-218](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md).
Only the documentation and three self-contained prototype pages change.

In the [shared example](roadmap-drafting-and-publishing-ux-sample-world.md#pass-2--inspecting-and-publishing-saved-versions),
Carys saved NHS Wales App at 09:35 on 14 December. Its nine items include new reminder
wording. The public site still shows the 10 December version. In one branch she has
since changed the wording again, privately. Read each alternative from that starting
point. The different outcomes are separate examples.

## Settled design

The owner chose **1B** and **2B** on 14 December 2026 and **F** on 15 December
([STY-188 D5–D7](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md#decisions)).

- STY-229 adds the shareable page and **View published version** first.
  STY-188 adds the panel and both filters; STY-218 adds publication review.
- Browse saved versions in a side panel on desktop or a bottom sheet on a phone.
  Select a date to open its read-only page. Each version has a shareable editor link.
- The 16 December decisions added a two-way filter (ten distinct versions per
  page, preserved while on the same roadmap). On 19 December the owner
  superseded `STY-188` D4/D12's **Snapshots** labels in
  [STY-251](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-251-replace-snapshots-with-version-history-in-editor-copy.md):
  interface copy uses **History** for the trigger, **Version history** for the
  panel, **All versions** (by save order) or **Published versions** (by most
  recent publication) for the filter and **Load older versions** for pagination,
  keeping `snapshot` as the internal code, API and route term.
- Review the version before confirming publication, including first publication.
  Keep **Unpublish roadmap** in **More** (**Manage** from STY-306) on the draft.
  STY-311 retires **Save and publish**.
  [STY-293 and STY-294](review-before-publishing-ux-analysis.md#settled-design)
  change publication review and the post-save shortcut.
- Private edits stay private. Offer a route to save them to the shared draft first.
- Use [F · Framed paper](#f--framed-paper-on-desktop-and-phone) for **every**
  read-only saved snapshot view, including the latest shared draft and a
  published latest draft ([STY-250](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-250-unify-read-only-snapshot-framing-and-slim-pinned-header.md),
  superseding STY-188 D7's plain latest-draft view on 19 December 2026). Show
  one mutually exclusive heading (**Published version** for the active
  publication only, **Latest draft** for an unpublished newest save, or
  **Earlier version**), and omit **Latest draft** on published snapshots in
  both the banner and the **Version history** panel. Keep the plum frame, stacked sheets,
  folded corner, save time, **Back to shared draft** and **Copy link** pinned
  while scrolling; author text, inline notices and everything below the
  banner's dotted line scroll out of view on all widths. **Read only**
  is plain words beside **Copy link**, or after the save time on a phone (STY-305,
  replacing a tilted stamp). In a review, STY-308 pins less.

## Readers and where they are

- **Huw**, a [Viewer](../backlog/personas/viewer.md), follows a link on his phone
  before a meeting. On a laptop he wants to check what the public can see. **Nia**,
  an unassigned Product Lead, opens the same link after publication has changed.
- **Carys**, an [assigned Product Lead](../backlog/personas/product-lead.md), works
  on a laptop and checks an urgent correction on her phone. She needs to recognise
  co-lead **Rhys Pritchard**’s November version and keep her own unfinished sentence.
- **Gareth**, a [Tenant Admin](../backlog/personas/tenant-admin.md), steps in for
  the leads. He checks who is responsible and which version is published before
  replacing it or taking it off the site.
- The [public reader](../backlog/personas/public-reader.md) sees the chosen content
  after the site's next update. A save note and the identity of the person who saved
  it are for colleagues in the editor.

## Journeys covered

| Group                      | Journey                                                                                                                                    | Story                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| 1. Find a saved version    | Browse earlier versions, follow a published or shared link, inspect details and items, return to work.                                     | STY-229 S2, S6, S8 and STY-188 S1, S6–S8. STY-223 and STY-184 supply the reads. |
| 2. Choose what goes public | Publish for the first time, replace a publication with the latest or an earlier version, keep private edits or save them first, unpublish. | STY-218 S3–S8. STY-185 supplies the writes.                                     |
| 3. Recovery in all designs | Recover from a failed read, a stale choice, a lost response, session expiry or a change of access. These examples apply to A, B and C.     | STY-229, STY-188, STY-218, STY-109, STY-181 and STY-186.                        |

[Pass 1](scratch-and-draft-save-ux-analysis.md#settled-design) owns editing, private
saves, discard, conflict review and Save and publish. Pass 3 owns list and sidebar
changes (STY-189 and STY-219 respectively; STY-219 moved the API-mode sidebar onto the
reconciled cues while keeping Google Sheets tab-only).
The public site, Sheets, sign-in setup, retired roadmaps, restoring content into the
draft, live updates, comparisons, change history, resetting the draft, expiry and
bulk actions are outside this pass.

## What every design shares

### A link identifies one saved version

The draft header keeps **View published version** while a publication exists. It
opens the snapshot identified by that publication. A date in the list opens its
own snapshot. Both arrive at a full read-only roadmap with a dated banner, a
**Copy link** action and **Back to shared draft**. In `1C2` and `1C3` the link still
opens 10 December. Only the status and available routes have changed.

The chosen route under the existing hash router (ADR-004) is
`#/$tenantSlug/roadmaps/$roadmapId/snapshots/$snapshotId`. The editor uses the
roadmap slug and resolves it to its UUID for the API. A child path survives the
[sign-in return path](../../apps/editor/src/features/auth/return-path.ts), which
drops the query. A query parameter would lose the meeting selection on a signed-out
visit. Only 1C also needs a list route ending in `/snapshots`. 1A and 1B keep the
disclosure or panel local. No confirmation, private content or pending write belongs
in the address. Copy announces success or directs the reader to the address bar.

Back and Forward follow visits. **Back to shared draft** goes straight to the roadmap,
even from a cold link. In the same tab, preserve the edit, scroll position and
return focus. On a new visit use the title and Pass 1's private-save recovery.
A local-only change cannot be recovered from a different tab or a reload.

### What the dates and labels mean

- **All versions** (originally **All snapshots**, renamed by
  [STY-251](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-251-replace-snapshots-with-version-history-in-editor-copy.md))
  reads `GET …/snapshots` in descending revision order. A publish consumes
  a revision without adding a snapshot. Use the local save time, author and optional
  note, never a made-up sequence number. Increase time precision for collisions.
  Show **System**, **Platform job** or **Name unavailable** as appropriate. Wrap
  notes and keep their original language. Every member can read them.
- **Published versions** includes a republished snapshot once. For example, if Carys
  publishes November again after December, November comes first. Both filters show
  **Last published** from `lastPublishedAt` where present. Only the active choice is
  **Published**. Selection for publication does not prove the site deployed it.
- **Load older versions** (originally **Load older snapshots**, renamed by `STY-251`)
  appends using `beforeRevision = nextBeforeRevision`
  until the cursor is null. In `1A2` the example requests two rows to exercise the
  boundary. The other complete lists show the same four versions after loading.
- In the original frames (`1C4`, dark theme), **Latest draft** and **Published**
  sat together; [STY-250](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-250-unify-read-only-snapshot-framing-and-slim-pinned-header.md)
  (19 December 2026) supersedes that pairing so published snapshots omit **Latest
  draft** in both the banner and the history panel.
  A draft is ahead when `publication` exists and its `snapshotId` differs from
  `latestSnapshot.id`. With no publication, show **Not published** and omit the
  shortcut. An active roadmap has at least its creation or import snapshot.
- Read `GET …/snapshots/{snapshotId}` for the saved roadmap, ordered items and
  count. Use current list labels, even for retired entries, per STY-184 D6.
  Assignment and access come from the current roadmap. The product's public lead
  and Last updated belong to the saved content. The publication date comes from
  `publishedAt`. Publishing never advances Last updated.
- All members can read. There is no edit action, private overlay or save bar on a
  snapshot, even for an Admin. Only `roadmap.canPublish` exposes publication
  actions. A link grants no rights. The banner and the assignment line answer
  separate questions about the version and the person's access.

### Before and after confirmation

The confirmation names the chosen version, the version it replaces if any and when
readers will see the result. Resolve the chosen snapshot before confirmation, even
from a row. Fetch the currently published version by ID if its save time is missing
from the loaded pages. An empty snapshot is legal (`1C5`). Warn about **0 public
items** before publishing it (`2A5`).

Publishing the latest draft (`2A4`) or an earlier version (`2A2`) leaves private
edits private. Carys can publish November's version immediately.
**Return to draft to save** closes the dialog without publishing and clears any
picker selection (`2C11`). Saving adds the edit to the current shared draft,
creating a new version. It cannot change November's version. To make the edit
public, Carys can review and publish the new version.
STY-299 replaces manual **Retry** (`2B4`) with safe recovery. Check her own private
state on a direct visit too, allowing for a local edit that has yet to reach the server.

`POST …/publish` sends the chosen `snapshotId` and the `expectedPublishedSnapshotId`
she confirmed, including explicit `null` on first publication. If a newer draft is
discovered, retain the chosen ID and correct any “latest” wording before confirming.
If the choice is already public, show that state without claiming a new publication.
Refresh the roadmap, banners and list markers from the result and current reads.
Announce the outcome immediately. A later change takes precedence over a stale success.

`POST …/unpublish` takes `{}` without a note. It ends the active publication and
keeps every version. **There is no expected version check on unpublish.** Refresh before
asking. If a co-lead publishes between that check and confirmation, their version
can be taken down too. Warn that the action removes whichever version is published
when processed. No separate warning for the tenant's last published roadmap.

### Focus

The captions mark keyboard focus. Use the version banner on arrival and the current
row on reopening history when present. Keep focus in a panel or dialog, start a
confirmation on **Cancel** and return focus to its trigger on cancellation. Give
repeated **View** and **Publish** controls the save date in their accessible names.
Use arrow keys in the radio group, announce status changes once and keep focused
content above the bottom bar. The frames illustrate the intended results.

## 1. Find a saved version

Huw has a date from a meeting. Carys recognises Rhys's note faster than the date.
Try finding November, checking the tags on **Order repeat prescriptions**, then
returning to Carys's unfinished reminder in **Now**.

| Design                              | Idea                                                                                                                                                     | Strengths                                                                                                                                                                                             | Risks                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **1A · Inline** (`1A1`–`1A4`)       | Expand **Snapshots** below the draft status. Load older rows in place. A date opens the full saved version.                                              | Huw can check the two December dates without leaving the roadmap or opening a dialog.                                                                                                                 | Each page pushes the items further down. On a phone the history can fill the space between the sticky controls and the save bar. |
| **1B · Panel** (`1B1`–`1B6`)        | Use the editor's side panel on desktop and bottom sheet on phone. Choosing a date closes it. Reopen from the banner with **Viewing** on the current row. | Keeps the draft in place. The list scrolls separately. The date stays visible above the earlier wording (`1B4`). Carys can move from one version to another without passing through her edited draft. | Checking several versions means reopening the panel each time. Long notes leave little room for other dates on a phone.          |
| **1C · History page** (`1C1`–`1C5`) | Give history a page with aligned columns on desktop and stacked rows on phone. **All snapshots** returns to the list.                                    | Good for checking multiple authors and longer notes. Huw can send a link to the whole list as well as one saved version.                                                                              | A separate destination adds a return step. The list needs to remember loaded pages and the reader's position.                    |

**Recommendation — 1B**, with the direct published link and a full-width version
page. Most meeting links bypass the list entirely. For an occasional search, this
keeps the items still while the reader scans dates. Preserve loaded rows on reopen.
If the linked version is off the loaded page, show its date in the panel heading and
mark its row when reached.

## 2. Choose what goes public

Carys needs to replace December's published wording with November's today. The
14 December version must stay available for review. Her 09:48 edit must stay private.
A second task is to publish the latest version. A third is to take the roadmap off the
site without deleting it.

| Design                                        | Idea                                                                                                                                                                                                                                      | Strengths                                                                                                                                                                    | Risks                                                                                                                                                       |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2A · Act from the list** (`2A1`–`2A7`)      | A dated row on the draft opens confirmation directly. **Publish latest** skips the list. Use **More** to unpublish.                                                                                                                       | Fast when Carys already knows the date. `2A3` shows both the unchanged draft and her remaining edit.                                                                         | Adjacent rows have similar buttons. A note may be too vague to identify the right wording. A lead who inspects first must return to the list.               |
| **2B · Read before publishing** (`2B1`–`2B5`) | **Publish latest** opens the saved draft for review. An earlier date leads to the same view. **Publish this version** opens confirmation. Unpublish from **More** on the draft.                                                           | The target is the version in front of Carys, including its actual items. The same path works from a colleague's link.                                                        | Adds a page for a familiar latest version. **View only** needs to make clear that the content is fixed while a lead can still publish it.                   |
| **2C · Separate selection** (`2C1`–`2C11`)    | **Manage publication** separates the current publication from a radio list of alternatives. Start with no choice. **View** inspects without selecting. **Continue** confirms the selected date. **Unpublish roadmap** has its own action. | Gareth can see what will be replaced and change his choice before continuing. The selection stays visible on a phone. First publication has no removal action (`2C7`–`2C9`). | A second list repeats the history. Returning from View must preserve the selection. A stale selection is easy to miss after looking at a different version. |

**Recommendation — 2B**, with **Unpublish roadmap** in **More** as in `2A6`.
The November note mentions prescriptions. Only the saved version lets Carys
check the reminder wording too. STY-294 replaces the original **Publish now…**
with review of that save. STY-311 retires Pass 1’s combined shortcut.

### Combining the choices

The first choice controls where the list opens. The second determines the actions.
To mix the alternatives, keep the list and apply these rules.

- **2A** puts a Publish button on the eligible rows of 1A, 1B or 1C. In a
  panel, close the sheet before opening confirmation and reopen it on Cancel.
  From a read-only version, return to the list to publish.
- **2B** keeps every list read-only. Put **Publish this version** on the version
  banner, regardless of which list led there. Both 2A and 2B keep **Publish latest**
  in the draft header and **Unpublish roadmap** in **More**.
- **2C** puts **Manage publication** in the draft header and the version banner.
  With 1C it also appears on the list page. With 1A or 1B, leaving the picker
  returns to the originating roadmap or version and restores its list if open.
  Those combinations need no extra list route.

## 3. Recovery in all designs

These examples apply to every design. L covers loading, R covers returning
to a version and W covers publishing or unpublishing. In `3L4`,
`3L5` and `3R2`, **Snapshots** or **Choose another version** goes to 1C's history
page. With 1A the action expands the list in place. With 1B it opens the sheet.

| Frames      | Recovery                                                                                                                                                                                                                                                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `3L1`–`3L5` | Announce loading. Retry just the failed list, page or version. Keep previously loaded rows. Focus the first newly appended date after loading more.                                                                                                                                                                           |
| `3R1`–`3R2` | An unavailable link gives no information about another roadmap or tenant. For `409 roadmap.snapshot_unreadable`, offer another version instead of retrying the same one. Use the date only when already known from the list. Apply the same refusal on publish.                                                               |
| `3R3`       | On session expiry during review or confirmation, keep the selected version on screen while the member signs in again in a new tab. Recheck the same person's access and current publication before a fresh confirmation. Never submit automatically. Follow the editor's existing clear-on-sign-out and account-change rules. |
| `3W1`       | Rhys published first. In `3W4` Gareth unpublished instead. On `409 roadmap.publication_conflict`, refresh, show what is published now (or that nothing is), keep Carys's choice visible and require confirmation again. This is separate from a draft merge.                                                                  |
| `3W2`       | After a lost response and one replay with the same key and request, hold further writes until **Refresh** resolves the outcome.                                                                                                                                                                                               |
| `3W3`       | On a 403, recheck permissions. Here Carys lost her assignment and the server removed her private copy. She can review or discard the remaining local edit. Remove write actions. A loss of publishing rights alone does not imply deletion.                                                                                   |

## Recognising an earlier version on a phone

[Open the separate phone study](snapshots-and-publication-ux-analysis/read-only-versions-phone-prototypes.html) (base `b26a57d2`, now STY-229 S2).
Compare **R** first. In the original `1B4M` the date and the small **View only** badge
are easy to miss while reading **Hospital appointment reminders**. Each alternative
shows Carys opening Rhys's 18 November version (**M1**), then reading **Now** (**M2**)
at 375 px. Look for **Read only**, the save time and a way back to the draft.
The label describes the content. Carys can still publish this version.

| Design            | Idea                                                            | Strengths                                                                              | Risks                                                                             |
| ----------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| A · Blue wash     | Tint the page and keep the cards white.                         | The space around every card signals the change.                                        | The draft already uses blue for unpublished changes.                              |
| B · Plum frame    | Join a dated strip to a continuous border.                      | The edges stay in sight while reading. The eye, label and date also work in greyscale. | Each edge takes 6 px. Check wrapping on narrower phones.                          |
| C · Stamped paper | Show stacked sheets with a folded corner and a read-only stamp. | The shape distinguishes a saved copy without relying on colour.                        | The stamp can look like approval. The stack takes space above the items.          |
| D · Filmstrip     | Frame the cards with navy perforated edges.                     | The pattern remains visible down the page.                                             | The pattern can distract from long text. Navy alone can look like a theme change. |
| E · Bottom bar    | Pin the date, label and return action below a striped edge.     | The way back stays within thumb reach.                                                 | Readers who look only at the header may miss it.                                  |

The initial recommendation was B because its frame stays visible even when
one item fills the screen. The owner asked to combine that frame with C's stamp
and selected the result, **F**. The cue identifies a saved version independently
of the reader's permission to edit the draft.

### F · Framed paper on desktop and phone

[See the selected combination of B and C](snapshots-and-publication-ux-analysis/read-only-framed-paper-prototypes.html) (15 December 2026,
base `f2b94f5b`). Carys is looking at the same 18 November version. In light
theme, compare opening it (`1F1`) with reading **Now** (`1F2`). In dark theme
use `1F3` and `1F4`. Each pair shows desktop at 1280 px and phone at 375 px.

B's frame surrounds only the saved roadmap. **Back to shared draft** and
**Copy link** sit on its top edge. C's folded sheet carries the save time and
a tilted **Read only** stamp with an eye icon. The frame, stamp and date stay
visible as Carys reads. The save note and publication actions scroll away.
On a phone the author's name scrolls away too (extended to all widths in STY-250).
STY-305 has since replaced the stamp with plain words, as the settled design says.

The border distinguishes the whole view. The stamp spells out what the border
means even without colour. On the 375 × 794 px phone, F leaves 564 px below
the pinned controls for reading, compared with 601 px in B. The full reminder
item fits in both at the default 16 px text size and at 20 px. At 24 px,
both require scrolling to finish reading it.

## Decisions needed

The owner accepted the recommendations below on 16 December (see [Outcome](#outcome)).

| Question                                | Options                                                                                                                                            | Recommendation                                                                                                                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 · How does a link survive sign-in?   | Put the snapshot ID in a child path or in a query. Keep **Copy link** in F.                                                                        | **Child path**. Keep panels and unconfirmed selections local.                                                                                                                                                                     |
| Q1 · What should the list be called?    | Use **Snapshots** for the list and **saved version** for an entry, or use **Saved versions** and **View version** throughout.                      | Keep **Snapshots** for the collection as in STY-188 D4 and use **version** in the actions. _(Superseded on 19 December by `STY-251`: **History** trigger, **Version history** panel, **All versions** / **Published versions**.)_ |
| Q1 · How much history at once?          | Two rows as in the pagination example, a longer batch, or the API default of 50.                                                                   | **Ten per request** in a panel, with Load older. Use the save time, author, note and text markers shown here, with extra time precision for ties.                                                                                 |
| Q1 · What goes in confirmation?         | Include the item count and the save note, or shorten the summary to author and date. Offer a separate publication note now or defer it.            | **Include count and save note**. Defer publication notes until STY-192 (now `STY-284`) can display them. Keep the zero-item warning and private-edit route together when both apply.                                              |
| Q1 · How should the warning explain D5? | Name only what stays private, or also explain where the edit goes if saved.                                                                        | **Explain both.** The chosen version stays fixed. Saving creates a new version of the shared draft (`2A2`, `2A5`, `2B4`, `2C11`).                                                                                                 |
| Additional choice · Unpublish race      | Show the current date alone, explicitly warn that the action removes whatever is published at confirmation, or revisit the API guard with STY-185. | **Say the action removes whichever version is published** in `2A7`, `2B5` and `2C5`. If the action must remove only the version seen, STY-185 needs a new precondition.                                                           |

## Not yet drawn

- A–E cover one earlier version in English and the light theme. F adds desktop
  and dark theme for the same version. Check F with Welsh labels, an older
  published snapshot and members who cannot publish. The original frames drew
  the latest draft without F's frame (superseded by STY-250, which applies F to
  every read-only snapshot view).
- Two versions saved in the same minute, a full-length note, a clipboard failure, a linked row beyond the
  loaded history and the platform-job or missing-name fallbacks. A long confirmation
  needs a scrollable body with the actions in reach.
- `2C10` checks Welsh widths. New interface wording there is **draft Welsh**.
  The notes remain as entered. Full bilingual copy, keyboard behaviour, screen-reader
  announcements, contrast and zero axe violations belong to S6 in both stories.
- STY-218 S5 is a full-stack test. Exercise private save, reload, draft save with note,
  publication, another save, Huw's view and the 403 path. For a real rollback,
  choose an earlier snapshot that differs from the current publication.
  Selecting the current one again would exercise the no-op. Verify the public read after each
  step. The frames show the editor checkpoints only.

## What does not change

Publication chooses a snapshot. It never restores that content into the draft.
This review changes no API, schema, permissions, public data, editor routes or
production UI. It relies on STY-222–224, STY-184 and STY-185 as planned, including their ADR-015
amendments. The API-only adapter stays behind the domain boundary (ADR-002).
Sheets keeps its existing publish flow.

## Related

- [Editor roadmap editing on the API](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md)
  and [STY-188 decisions](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md#decisions)
- [Snapshot reads](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md#decisions)
  and [publication writes](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-185-snapshot-pinned-publishing-and-optional-save-notes-api.md#decisions)
- [Pass 1 decisions](scratch-and-draft-save-ux-analysis.md#settled-design),
  [shared sample world](roadmap-drafting-and-publishing-ux-sample-world.md)
  and [glossary](../GLOSSARY.md)
- [ADR-015 on history and publication](../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md)
  and [ADR-019 on permissions](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)

## Outcome

[STY-300 and STY-311](automatic-editor-refresh.md#outcome) extend these
decisions. A newer draft alone does not block a reviewed publication.
Saving and publishing become separate actions in API mode.

The owner selected **1B** for browsing and **2B** for publication on 14 December
2026, then **F** for viewing older snapshots on 15 December.
[STY-188 D6–D7](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-188-editor-snapshots-list-read-only-view-and-choosing-published-version.md#decisions)
records the settled design. The original phone study shows how B and C led to F.

On 16 December the owner split reading (`STY-188` D9–D15) from
[publication](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-218-choose-the-published-roadmap-version.md#decisions)
(`STY-218`). [STY-184 D9–D10](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md#decisions)
define STY-223's published-only filter and last publication time. Full publication periods
and notes are now `STY-284`.

On 19 December the owner superseded `STY-188` D7's plain latest-draft appearance in
[STY-250](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-250-unify-read-only-snapshot-framing-and-slim-pinned-header.md):
every read-only snapshot view uses **F · Framed paper** with three mutually exclusive
headings (**Published version**, **Latest draft**, **Earlier version**), omits **Latest
draft** on published snapshots in both the banner and the history panel, keeps a
non-wrapping **Read only** stamp with author text in the scroll-away summary, and scrolls
inline notices and everything below the dotted line out of view on all widths.

Later on 19 December the owner superseded `STY-188` D4 and D12's user-facing **Snapshots**
labels in
[STY-251](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-251-replace-snapshots-with-version-history-in-editor-copy.md):
the editor trigger reads **History** (`Hanes`), the panel is titled **Version history**
(`Hanes fersiynau`), its filters read **All versions** and **Published versions**, and
pagination and recovery copy speak **versions** / **version history**, keeping `snapshot`
for internal code, API endpoints and shareable URLs.
