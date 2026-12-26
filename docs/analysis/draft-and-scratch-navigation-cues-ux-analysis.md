# Finding private edits and unpublished drafts

**15 December 2026 · [Open the desktop and phone frames](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html) · API editor · Base `e60d4d69`.**

Can I see what only I have changed and what colleagues can already read, without
opening every roadmap? This third review compares **cards** and **navigation**
separately. These are static frames because the question is what people notice,
not how they operate a new control. Only documents and one prototype page change.
The [shared example](roadmap-drafting-and-publishing-ux-sample-world.md#pass-3--finding-changes)
follows 12 roadmaps in one organisation. `1C2M` means journey 1, design C,
screen 2 on a phone (`D` for desktop).

## Settled design

The owner chose [**1C**](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d3)
and [**2C**](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d6)
on 15 December 2026 ([STY-189 D3–D7](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#decisions)).

- **1C:** give changes their own line on the card, shared changes first, then
  **Your private edits** with the person and pen. Omit product-stage tags.
- **2C1 and 2C2M:** right-align the icons in the full sidebar and phone drawer.
  A lone person and pen lines up vertically with a lone file and pen. When
  both appear, put the person and pen immediately to the left of the file
  and pen. Use the same layout on closed families.
- **2C2D:** keep the count, family colours and initials on the folded rail, but
  no change icons. The tooltip and accessible name still describe the changes.
- **All navigation:** use solid family colour bars, as in **2C5D**, in both
  themes, with a thin light outline
  ([STY-277 D3](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-277-choose-a-family-colour-from-swatches.md#decisions)).
  Keep the card colours separate.
- **2C3–2C5:** leave 12 px between the active filter's yellow bar and its
  text. Show the reasons below each name. The family colour bar spans the
  name and all lines of the explanation.
- **1C2 and 1C3:** use **Unpublished draft changes** after publishing an
  earlier version or saving a newer draft. Count each roadmap once, even
  with both kinds of change.
- **Wording agreed 16 December:** use **Your private edits** before and after
  sync. Name both possible reasons in the editor count, only shared changes
  for Viewers. A closed family's accessible name describes what it contains.
  Text search keeps icons; only the changes filter spells out the reasons.

## Readers and where they are

- **Carys**, a [Product Lead](../backlog/personas/product-lead.md) with three assignments,
  returns on a laptop after a break. On her phone she checks which work she still
  needs to share. A colleague can edit NHS Wales App too.
- **Huw**, a [Viewer](../backlog/personas/viewer.md), looks for drafts before a
  meeting. He needs to know which plans differ from the public site and who to ask.
- **Gareth**, a [Tenant Admin](../backlog/personas/tenant-admin.md), checks the
  draft and assigned leads before stepping in. He can edit every roadmap but cannot
  see anyone else's private edits.

## Journeys covered

| Group             | What to compare                                                                                                                   | Story                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Scan cards     | Assigned after reload, All after publishing an earlier version, Welsh in dark mode, a Viewer's list and a change in this tab only | [STY-189](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md) S1, S3, Q1, Q3 |
| 2. Find a roadmap | Closed families, folded rail, phone drawer and narrowing after a save, as a Viewer and as an Admin                                | [STY-219](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md) S2–S6         |

The first two passes cover editing, recovery and publication (STY-186–188, STY-198, STY-217–218, STY-225–229).
Assignment management and Account have their own journeys (STY-168, 169, 197).
No polling, comparisons, expiry or Save all (STY-191, 192, 194, 195), restoring
or discarding a shared draft (STY-190, 193), or retirement (STY-048).

## What every design shares

**One roadmap, one result.** The owner chose Q2(a) in
[STY-189 D3](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#decisions).
At 09:30 Carys sees **four**, not five: three have unpublished shared changes,
two have her private edits, and Shared care record belongs to both sets. Huw sees
**three**. Neither sees Rhys's private edits on Electronic prescribing.

| What the reader sees                 | What it means                                                                                  | Counted in navigation?                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Not published                        | No version is public, including after unpublishing.                                            | Only if the reader also has private edits. |
| No change cue on a published roadmap | The public version matches the shared draft and the reader has no private edits.               | No                                         |
| Unpublished draft changes            | A version is public, but it is not the latest shared draft.                                    | Yes, for every member                      |
| Your private edits                   | You have edits in this tab or saved privately. This says nothing about whether sync succeeded. | Yes, for you alone                         |

The page count **12 roadmaps, 2 not published** and the **Assigned to you (3)**
switch answer different questions. Neither changes when the navigation narrows.
Per [STY-189 D4](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#decisions),
cards omit product-stage tags such as **Beta** and **Live**. The **Beta** banner
describes the editor, not a roadmap. **Updated** is the roadmap's own date, not
the publication date.

The count describes the filter, not a breakdown. Editors see both possible
reasons even when none of the matches has private edits, as in Gareth's example.
Viewers see just **roadmaps with unpublished draft changes**. The longer wording
costs up to four lines in the sidebar but stays stable as edits are shared.

Cards keep one link named by the title. Its description gives each fact once;
keep the editor's separate `aria-describedby` references when building it.
In full navigation, family arrows sit to the left of the name and change
indicators sit together at the right edge. The folded rail omits the icons.
Navigation names include the changes; the rail starts with the visible initials,
then the full name and states. A closed family summarises what is inside, not
necessarily on the same roadmap. The phone Menu button carries a dot and speaks
the same count. The shell announces changes in the total, not every keystroke.
Keep the yellow focus treatment, with dark marks on yellow. A drawer opens on
**Close menu**; closing returns focus to Menu, choosing a link to the page.

The frames use the editor's DHCW tokens, 1280 px desktop and 375 px phone.
`1A4`–`1C4` and `2A5`–`2C5` test space in dark mode with Welsh labels. New Welsh
copy is **draft**: _Eich golygiadau preifat_, _Newidiadau drafft heb eu cyhoeddi_
and the combined count. English content can appear where no Welsh text exists.

## 1. Which changes are mine?

Start at **Shared care record** in screen 1 of each design. NHS Wales App has
private edits alone. Patient messaging has never been published. Then compare
screens **2 and 3**. In **2**, Carys has put November's version back on the
public site. December's draft and her next private edit both remain. **3** shows
the earlier moment just after saving the draft, before that private edit.
NHS Wales App shows the same draft label in both. Navigation stays at 2C.

| Design                                                                                                                                | Idea                                                                                                  | Strengths                                                                          | Risks                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [1A. Equal badges](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d1)             | Put both labels with the existing badges.                                                             | The same glance finds assignment and changes.                                      | Three badges compete on NHS Wales App. On a phone, the yellow badge looks like a warning even after sync. |
| [1B. Private edits first](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d2)      | Put private edits under the title and shared changes above the assigned leads.                        | Easy to find work to resume. Shared changes sit beside the people to contact.      | A description separates the two facts. Huw has to look low on each card.                                  |
| [1C. A status line of its own](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d3) | Give changes a separate line below the existing badges. Put shared changes first, then private edits. | Both facts stay together, even when they wrap. No extra line on an unchanged card. | Adds height, especially when both labels wrap on a phone.                                                 |

Screen 5 shows Huw after the save: four shared changes, no private cues or
editing controls. Screen 6 is a separate branch: editing Patient messaging makes
it the fifth match **without** making it public. Sync leaves it at five. Discard
returns to screen 1. Reload can recover saved private edits, not an unsynced tab.

**Selected: 1C with “Unpublished draft changes” (Q3a).** The public
version differs in both cases. The list can tell that from the two snapshot IDs.
With the planned API, the list can also spot **a recent choice** of an older
version. For NHS Wales App, roadmap revision 7 follows the latest draft (6)
but publishes November (2). At 09:35, by contrast, the roadmap and latest draft
were both at 6. Publishing changes the roadmap revision without saving a draft.

That clue disappears on the next save. It also doesn't say which version was
public before: publishing an older version for the first time is not a rollback.
The alternative **Published earlier version** would need that history to
distinguish a rollback reliably. Keep version details on the roadmap.

## 2. Which roadmaps should I open?

Compare the open Single Record family in screen 1 with the **SC** rail entry
and closed family in screen 2. After Carys saves NHS Wales App in screen 3,
the private mark goes away and a draft cue appears. **Four stays four.** The filter shows
the reason each roadmap qualifies, including both reasons for Shared care record.
Cards stay at 1C. Screen 4 shows Huw **before** the save. In screen 5 Gareth checks
after the latest version was published: NHS Wales App no longer qualifies for him.

| Design                                                                                                                                      | Idea                                                                                                | Strengths                                                                       | Risks                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [2A. Paired marks and a key](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d4)         | Explain the circle and diamond once under the count. Repeat the shapes on rows and closed families. | Short rows with distinct shapes.                                                | The key scrolls away. Readers have to remember it.                                   |
| [2B. Private edits first](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d5)            | Spell out changes below each name. Use one symbol, giving private edits priority.                   | No key to learn. A phone user can read both reasons without filtering.          | Tall rows. On the rail the second reason is only in the tooltip and accessible name. |
| [2C. Symbols that expand into words](draft-and-scratch-navigation-cues-ux-analysis/draft-and-scratch-navigation-cues-ux-prototypes.html#d6) | Right-align the symbols, private first. Show the words when the count narrows navigation.           | A single symbol leaves more room for the name. Narrowing explains both reasons. | Long names may wrap. Neither icon should look like a separate button.                |

**Selected: 2C with the person and pen** (`UserRoundPen`). The padlock suggested
the roadmap was locked, the pencil looked like an Edit button and the notebook
resembled the shared draft. On the folded rail, give the roadmap name and
changes on hover and keyboard focus. Keep the full text when narrowed, including on touch.
Retain the existing count behaviour: hide zero, link to one unless already on its draft,
and toggle filtering for two or more. The rail opens narrowed with focus on the
count. Narrowing clears search and reveals matches inside closed families. Typing
a search replaces the filter. Fewer than two matches ends it.

## Decisions needed

The owner accepted all three recommendations on 16 December (see [Outcome](#outcome)).

| Question                                 | Choice for the owner                                                                 | Recommendation                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| STY-219 S2 · count wording               | Name both possible reasons for editors, or only reasons present?                     | **Both for editors**, shared only for Viewers.                                                                           |
| STY-219 S3 · closed families             | Keep the short family names with states as drawn, or explicitly name the contents?   | **Name the contents** in the accessible name, e.g. “Data & Analytics, contains roadmaps with unpublished draft changes”. |
| STY-189 S1, STY-219 S2 · private wording | Use one presence label before and after sync, or distinguish tab-only work here too? | **Your private edits** for both. Keep sync failures and recovery on the roadmap (STY-186).                               |

## Not yet drawn

The frames show results, not the act of syncing, discarding or publishing. They
do not simulate search, zero or one result, resizing, focus movement, announcements,
or a change of role. Loading, empty lists, failed reads and retry, expired sessions
and access loss keep their existing or Pass 1 paths. Do not present a failed read as
zero changes. The editor build still needs keyboard, screen-reader, axe and both
language and theme checks, including at the narrowest sidebar width. Add English
and Welsh copy with each story.

## What does not change

No new save action, access rule, data write, Google Sheets behaviour or public
site change. STY-183 D7 supplies caller-only `hasScratch`; STY-222 (STY-184 D2–D3) supplies
`hasUnpublishedChanges`, false without a publication. STY-183 and STY-227
respectively map these into the editor. STY-189 combines them with local
edits for this person and tenant. Update the same set on confirmed sync, discard,
save, publish and unpublish. Use the returned state, not the action's name:
publishing can leave private edits intact. Do not use this combined total for
warnings about losing work when signing out or changing roles.

## Related

- [STY-189 and owner decisions](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#decisions)
- [Private edits and saving](scratch-and-draft-save-ux-analysis.md#settled-design) and [Snapshots and publication](snapshots-and-publication-ux-analysis.md#settled-design)
- [Assigned roadmaps](assigned-roadmaps-visibility-ux-analysis.md#settled-design) and [Navigation sidebar](navigation-sidebar-ux-analysis.md)
- [Scratch presence](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md#decisions) and [Publication status](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md#decisions)

## Outcome

[STY-189 D3–D7](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-189-editor-roadmap-list-and-sidebar-draft-and-scratch-cues.md#decisions)
record the combined count (Q2), the 1C and 2C layouts (Q1) and the shared
**Unpublished draft changes** label (Q3a). D6 replaces D5's fixed icon
columns with a right-aligned group. The folded rail still omits change icons.
D7 applies 2C5D's solid bars throughout navigation and increases the gap
between the active filter's yellow bar and its label. STY-277 D3 later
outlined the bars, so a dark family colour shows on navy.

On 16 December the owner split Pass 3. STY-189 D9–D15 cover the shared
calculation, card wording and recovery boundaries.
[STY-219 D1–D7](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-219-find-private-edits-and-unpublished-drafts-in-navigation.md#decisions)
cover navigation wording, filtering, focus and announcements.
